// Surfaces for ground, walls and plain bodies, made of the same stuff as AI Game Toolkit's models: a ramp of colors, and per
// texel a slope, how open the place is and a step lighter or darker. The ink shader lights them like everything else.

import { hash } from "./gen.js";

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), srgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function rgb(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex)); if (!m) throw new Error(`"${hex}" is not a color: write six hex digits after #`); const v = parseInt(m[1], 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
function lab([r, g, b]) { [r, g, b] = [r, g, b].map((v) => lin(v / 255)); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; }
function unlab([L, a, b]) { const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.round(255 * srgb(clamp(v, 0, 1)))); }
/** Six steps around a color, shadows toward blue and violet, lights toward yellow. In full light it shows a little lighter than asked for, in half light as asked. */
export function rampOf(color) { const [L, a, b] = lab(rgb(color)), C = Math.hypot(a, b), h = Math.atan2(b, a); return [-3.2, -2.3, -1.4, -0.6, 0.1, 0.9].map((k) => { const cold = k < 0 ? -k * 0.012 : 0, t = h + (C > 0.02 ? 0.09 * k * (Math.sin(h) > 0 ? 1 : -1) : 0), c = C * (1 - 0.07 * Math.abs(k)); return unlab([clamp(L + k * (k < 0 ? 0.105 : 0.08), 0.12, 0.98), Math.cos(t) * c + cold * 0.3, Math.sin(t) * c - cold]); }); }

const N = 128; // texels of one tile; it spans 128 / texels metres
const wrap = (v, n) => ((v % n) + n) % n;
/** Stones, tiles and tufts: the nearest of many middles, going on over the edge of the tile. */
function cells(x, y, n, seed, loose) { const X = Math.floor(x), Y = Math.floor(y); let f1 = 9, f2 = 9, id = 0, dx = 0, dy = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = wrap(X + i, n), b = wrap(Y + j, n), u = X + i + 0.5 + (hash(a, b, seed) - 0.5) * loose - x, v = Y + j + 0.5 + (hash(a, b, seed + 1) - 0.5) * loose - y, d = Math.hypot(u, v); if (d < f1) { f2 = f1; f1 = d; id = hash(a, b, seed + 2); dx = u; dy = v; } else if (d < f2) f2 = d; } return { id, dx, dy, edge: f2 - f1 }; }
const soft = (x, y, n, s) => { const X = Math.floor(x), Y = Math.floor(y), e = (t) => t * t * (3 - 2 * t), u = e(x - X), v = e(y - Y), h = (i, j) => hash(wrap(X + i, n), wrap(Y + j, n), s), a = h(0, 0), b = h(1, 0), c = h(0, 1), d = h(1, 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
/** Looks: each gives [slope x, slope y, openness, step lighter or darker] at u, v from 0 to 1. n: how many elements over a tile. */
const LOOKS = {
  plain: () => [0, 0, 1, 0],
  grain: (u, v, n) => { const a = soft(u * n, v * n, n, 3), b = soft(u * n * 3, v * n * 3, n * 3, 5); return [(soft(u * n + 0.3, v * n, n, 3) - a) * 0.8, (soft(u * n, v * n + 0.3, n, 3) - a) * 0.8, 0.92, Math.round((a - 0.5) * 5) / 5 * 0.12 + (b > 0.84 ? 0.07 : b < 0.12 ? -0.08 : 0)]; },
  tufts: (u, v, n) => { const c = cells(u * n, v * n, n, 11, 1), blade = Math.sin(Math.atan2(c.dy, c.dx) * 5 + c.id * 20); return [-c.dx * 0.4, -c.dy * 0.4 + 0.08, c.edge < 0.08 ? 0.75 : 0.95, (blade > 0.55 ? 0.1 : blade < -0.6 ? -0.1 : 0) + Math.round((c.id - 0.5) * 3) / 3 * 0.12]; },
  stones: (u, v, n) => { const c = cells(u * n, v * n, n, 17, 0.8); if (c.edge < 0.13) return [0, 0, 0.45, -0.22]; const r = Math.min(1, c.edge / 0.42); return [-c.dx * (1 - r) * 1.7, -c.dy * (1 - r) * 1.7, 0.7 + 0.3 * r, (c.id - 0.5) * 0.24]; },
  tiles: (u, v, n) => { const x = u * n, y = v * n, a = x - Math.floor(x), b = y - Math.floor(y), e = Math.min(a, b, 1 - a, 1 - b), id = hash(Math.floor(x), Math.floor(y), 23); return e < 0.05 ? [0, 0, 0.5, -0.2] : [e < 0.12 ? (a < 0.12 ? -0.5 : a > 0.88 ? 0.5 : 0) : 0, e < 0.12 ? (b < 0.12 ? -0.5 : b > 0.88 ? 0.5 : 0) : 0, 0.95, (id - 0.5) * 0.14]; },
  bricks: (u, v, n) => { const y = v * n, row = Math.floor(y), x = (u * n) / 2 + (row & 1) / 2, a = x - Math.floor(x), b = y - row, id = hash(wrap(Math.floor(x), n / 2), row, 29); if (a < 0.05 || b < 0.1) return [0, 0, 0.5, -0.2]; return [a < 0.1 ? -0.5 : a > 0.95 ? 0.5 : 0, b < 0.22 ? -0.5 : b > 0.9 ? 0.5 : 0, 0.95, (id - 0.5) * 0.26]; },
  boards: (u, v, n) => { const x = u * n, k = Math.floor(x), a = x - k, id = hash(k, 0, 31), y = (v + id) * 2, end = y - Math.floor(y), g = soft(u * n * 4, (v + id) * 4, n * 4, 37); if (a < 0.06 || end < 0.012) return [0, 0, 0.5, -0.24]; return [a < 0.14 ? -0.45 : a > 0.92 ? 0.45 : 0, 0, 0.95, (id - 0.5) * 0.2 + (g > 0.72 ? 0.07 : g < 0.25 ? -0.1 : 0)]; },
  grid: (u, v, n) => { const a = (u * n) % 1, b = (v * n) % 1; return Math.min(a, b) < (n / N) * 1.01 ? [0, 0, 0.7, -0.2] : [0, 0, 1, ((Math.floor(u * n) + Math.floor(v * n)) & 1) * 0.05]; },
};
export const LOOK_NAMES = Object.keys(LOOKS);
const USUAL = { plain: 1, grain: 12, tufts: 16, stones: 12, tiles: 4, bricks: 12, boards: 12, grid: 4 };
/** { color or ramp, look, size: metres of one element, texels: per metre } → what the shader and the picture maker read. */
export function paint(name, def, texels = 32) {
  const d = typeof def === "string" ? { color: def } : def ?? {}; for (const k of Object.keys(d)) if (!["color", "ramp", "look", "size", "glow", "walk"].includes(k)) throw new Error(`paint "${name}" has no "${k}"; it takes color, ramp, look, size, glow, walk`); if (d.walk !== undefined && !(d.walk > 0)) throw new Error(`paint "${name}": walk is ${d.walk}; it is how fast one gets on there, above 0, 1 as ever`);
  const look = d.look ?? "plain"; if (!LOOKS[look]) throw new Error(`paint "${name}": there is no look "${look}"; there are ${LOOK_NAMES.join(", ")}`); if (!d.color && !d.ramp) throw new Error(`paint "${name}" needs color="#..." or ramp=[dark, ..., light]`);
  const span = N / texels; let n = d.size ? Math.max(1, Math.round(span / d.size)) : USUAL[look]; if (look === "bricks" && n & 1) n++; const cells = new Float32Array(N * N * 4), f = LOOKS[look]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) cells.set(f((x + 0.5) / N, (y + 0.5) / N, n), (y * N + x) * 4);
  return { name, look, span, cells, glow: !!d.glow, walk: d.walk, ramp: d.ramp ? d.ramp.map(rgb) : rampOf(d.color) };
}
const put = (px, at, right, c, row, glow) => { const l = Math.hypot(c[0], c[1], 1); px[at] = 128 + (127 * c[0]) / l; px[at + 1] = 128 + (127 * c[1]) / l; px[at + 2] = 255 * c[2]; px[right] = row; px[right + 1] = clamp(128 + 255 * c[3], 0, 255); px[right + 2] = glow ? 7 : 1; };
/** All paints of a game as one ink map: patterns below each other, then their ramps. Everything made of paints shares it, and one material. */
export function stack(paints) {
  const w = N * 2, H = N * paints.length, h = H + paints.length + 1, px = new Uint8Array(w * h * 4).fill(255), c = [0, 0, 0, 0];
  paints.forEach((p, row) => { for (let i = 0; i < N * N; i++) { for (let k = 0; k < 4; k++) c[k] = p.cells[i * 4 + k]; const q = ((row * N + Math.floor(i / N)) * w + (i % N)) * 4; put(px, q, q + N * 4, c, row, p.glow); } for (let x = 0; x < 64; x++) { const c = p.ramp[Math.min(p.ramp.length - 1, Math.floor(((x + 0.5) / 64) * (p.ramp.length + 0.4)))], q = ((H + row) * w + x) * 4; px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2]; } });
  px.set([0, N, 0, 255, H >> 8, H & 255, 0, 255, 0, paints.length, 0, 255], (h - 1) * w * 4); return { px, w, h };
}
/** Which paint lies where on a ground, four to a metre (less on a large one): a byte each. */
export function groundKinds(land, names, old = null, box = null) { if (old) { const { px, w, h } = old, gx = w / land.size[0], gz = h / land.size[1], idx = new Map(names.map((n, i) => [n, i])), i0 = Math.max(0, Math.floor((box[0] - land.x0) * gx)), i1 = Math.min(w - 1, Math.ceil((box[2] - land.x0) * gx)), j0 = Math.max(0, Math.floor((box[1] - land.z0) * gz)), j1 = Math.min(h - 1, Math.ceil((box[3] - land.z0) * gz)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) px[j * w + i] = idx.get(land.kind(land.x0 + (i + 0.5) / gx, land.z0 + (j + 0.5) / gz)) ?? 0; return old; } const [W, D] = land.size, g = Math.min(4, 2048 / Math.max(W, D)), w = Math.max(1, Math.round(W * g)), h = Math.max(1, Math.round(D * g)), px = new Uint8Array(w * h), idx = new Map(names.map((n, i) => [n, i])); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px[j * w + i] = idx.get(land.kind(land.x0 + ((i + 0.5) * W) / w, land.z0 + ((j + 0.5) * D) / h)) ?? 0; return { px, w, h }; }
/** A slow noise in two channels that repeats. */
export function wander() { const J = 128, px = new Uint8Array(J * J * 4).fill(255); for (let i = 0; i < J * J; i++) { const x = i % J, y = Math.floor(i / J); px[i * 4] = 255 * (soft(x / 16, y / 16, 8, 41) * 0.7 + soft(x / 4, y / 4, 32, 43) * 0.3); px[i * 4 + 1] = 255 * (soft(x / 16, y / 16, 8, 47) * 0.7 + soft(x / 4, y / 4, 32, 53) * 0.3); } return { px, w: J, h: J }; }
/** The middle color of a paint at a place, for the quick picture. */
export const flat = (p, u, v, light = 0.55) => { const e = ((Math.floor(wrap(v / p.span, 1) * N) * N) + Math.floor(wrap(u / p.span, 1) * N)) * 4, L = clamp(light + p.cells[e + 3] + (p.cells[e + 2] - 1) * 0.15, 0, 0.99); return p.ramp[Math.min(p.ramp.length - 1, Math.floor(L * p.ramp.length))]; };
