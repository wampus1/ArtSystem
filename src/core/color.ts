// Color science: sRGB <-> OKLab/OKLCH, perceptual distances, and ramp generation.
// OKLab is used because its L channel tracks perceived lightness far better than
// HSL/HSV, which matters for value structure, ramp spacing and readability lints.

export interface RGB { r: number; g: number; b: number } // 0..255 integers
export interface OKLab { L: number; a: number; b: number }
export interface OKLCH { L: number; C: number; h: number } // h in degrees

export function parseHex(hex: string): RGB | null {
  const m = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  let s = m[1];
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const n = parseInt(s, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function toHex(c: RGB): string {
  const h = (v: number) => v.toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

const srgbToLinear = (v: number) => {
  const x = v / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
};
const linearToSrgb = (x: number) => {
  const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return v * 255;
};

export function rgbToOklab(c: RGB): OKLab {
  const r = srgbToLinear(c.r), g = srgbToLinear(c.g), b = srgbToLinear(c.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

/** Returns linear-light components (may be out of [0,1] when out of gamut). */
function oklabToLinear(c: OKLab): [number, number, number] {
  const l = Math.pow(c.L + 0.3963377774 * c.a + 0.2158037573 * c.b, 3);
  const m = Math.pow(c.L - 0.1055613458 * c.a - 0.0638541728 * c.b, 3);
  const s = Math.pow(c.L - 0.0894841775 * c.a - 1.291485548 * c.b, 3);
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function oklabToRgb(c: OKLab): RGB {
  const [r, g, b] = oklabToLinear(c);
  const cl = (x: number) => Math.max(0, Math.min(255, Math.round(linearToSrgb(Math.max(0, Math.min(1, x))))));
  return { r: cl(r), g: cl(g), b: cl(b) };
}

export function oklabToOklch(c: OKLab): OKLCH {
  const C = Math.hypot(c.a, c.b);
  let h = (Math.atan2(c.b, c.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { L: c.L, C, h };
}

export function oklchToOklab(c: OKLCH): OKLab {
  const rad = (c.h * Math.PI) / 180;
  return { L: c.L, a: c.C * Math.cos(rad), b: c.C * Math.sin(rad) };
}

function inGamut(c: OKLCH): boolean {
  const [r, g, b] = oklabToLinear(oklchToOklab(c));
  const e = 1e-4;
  return r >= -e && r <= 1 + e && g >= -e && g <= 1 + e && b >= -e && b <= 1 + e;
}

/** Map an OKLCH color into sRGB by reducing chroma (keeps lightness and hue, which matter most). */
export function oklchToRgbGamut(c: OKLCH): RGB {
  if (inGamut(c)) return oklabToRgb(oklchToOklab(c));
  let lo = 0, hi = c.C;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut({ ...c, C: mid })) lo = mid; else hi = mid;
  }
  return oklabToRgb(oklchToOklab({ ...c, C: lo }));
}

/** Perceptual distance (Euclidean in OKLab). ~0.02 is barely noticeable, >0.1 clearly different. */
export function deltaE(a: RGB, b: RGB): number {
  const x = rgbToOklab(a), y = rgbToOklab(b);
  return Math.hypot(x.L - y.L, x.a - y.a, x.b - y.b);
}

export function lightness(c: RGB): number {
  return rgbToOklab(c).L;
}

/** Shortest signed hue rotation from `from` towards `to`, limited to `maxStep` degrees. */
function rotateToward(from: number, to: number, maxStep: number): number {
  let d = ((to - from + 540) % 360) - 180;
  if (Math.abs(d) > maxStep) d = Math.sign(d) * maxStep;
  return (from + d + 360) % 360;
}

export interface RampOptions {
  steps: number;
  /** Degrees of hue rotation per step. Lighter steps rotate toward warm (yellow, ~90°),
   *  darker steps toward cool (blue-violet, ~265°). This is the "hue shifting" technique. */
  hueShift: number;
  /** OKLab lightness change per step. */
  dl: number;
  /** Index of the base color in the ramp; default is just above the middle (more shadow steps than highlights). */
  baseIndex?: number;
  /** Yellows darken toward orange and brown, not through green. */
  warm?: boolean;
}

export const WARM_HUE = 90;
export const COOL_HUE = 265;

/**
 * Generate a shading ramp, darkest first (index 0 = darkest).
 * Steps are evenly spaced in perceived lightness; chroma tapers at the extremes so that
 * highlights don't look neon and shadows don't look muddy-saturated.
 */
export function generateRamp(base: RGB, opt: RampOptions): RGB[] {
  const n = Math.max(2, Math.min(12, Math.round(opt.steps)));
  const bi = opt.baseIndex ?? Math.ceil((n - 1) / 2); // more shadow steps than highlights
  const b = oklabToOklch(rgbToOklab(base));
  const out: RGB[] = [];
  for (let i = 0; i < n; i++) {
    const k = i - bi; // >0 lighter, <0 darker
    if (k === 0) { out.push({ ...base }); continue; }
    const L = Math.max(0.08, Math.min(0.98, b.L + k * opt.dl));
    const gold = !!opt.warm && k < 0 && b.C > 0.04 && b.h > 58 && b.h < 112, target = k > 0 ? WARM_HUE : gold ? 38 : COOL_HUE;
    const h = b.C < 0.02 ? b.h : rotateToward(b.h, target, Math.abs(k) * Math.abs(opt.hueShift) * (gold ? 1.5 : 1));
    // highlights keep most of their chroma: measured professional references keep or even raise
    // chroma toward the light (lightest-darkest chroma +0.00..+0.04), so the taper is gentle
    const taper = k > 0 ? 1 - 0.06 * k : 1 - 0.05 * -k;
    const C = Math.max(0, b.C * Math.max(0.35, taper));
    out.push(oklchToRgbGamut({ L, C, h }));
  }
  return out;
}
