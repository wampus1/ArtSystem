// Semantic palette. Pixels store palette *indices* (Uint8, 0 = transparent), never raw RGB.
// Every entry has a full name ("skin.2", "outline") and an auto-assigned short key
// ("s2", "o") used in token-efficient grid I/O. Ramps are ordered darkest -> lightest.

import { RGB, generateRamp, parseHex, toHex, RampOptions, deltaE, lightness, rgbToOklab, oklabToRgb } from "./color.js";
import { ArtError, suggest } from "./errors.js";
import { MATERIALS } from "./materials.js";

export interface PaletteEntry {
  index: number;
  name: string; // "skin.2" or "outline"
  group: string; // "skin" or "outline"
  step: number; // ramp step, -1 for single colors
  rgb: RGB;
  key: string;
}

export interface RampInfo {
  name: string;
  indices: number[]; // darkest -> lightest
  baseStep: number;
  options?: Partial<RampOptions> & { base: string };
}

export const TRANSPARENT = 0;
export const MAX_COLORS = 255;
const NAME_RE = /^[a-z_][a-z0-9_]*$/;

export class Palette {
  entries: (PaletteEntry | null)[] = [null]; // index 0 = transparent
  ramps = new Map<string, RampInfo>();
  singles = new Map<string, number>();
  private explicitKeys = new Map<string, string>(); // group -> key prefix
  private keyIndex = new Map<string, number>();
  private nameIndex = new Map<string, number>();

  get size(): number { return this.entries.length - 1; }
  /** colors that still fit */
  get free(): number { return MAX_COLORS - this.entries.filter((e, i) => i > 0 && e !== null).length; }

  private checkName(name: string) {
    if (!NAME_RE.test(name)) throw new ArtError(`invalid palette name "${name}"`, { hint: "use lowercase letters, digits and _ (start with a letter)" });
    if (this.ramps.has(name) || this.singles.has(name)) throw new ArtError(`palette entry "${name}" already exists`, { hint: `use "palette set ${name} ..." to change it` });
  }

  private alloc(): number {
    // reuse freed slots first to keep indices dense
    for (let i = 1; i < this.entries.length; i++) if (this.entries[i] === null) return i;
    if (this.entries.length > MAX_COLORS) throw new ArtError(`palette is full (${MAX_COLORS} colors)`);
    this.entries.push(null);
    return this.entries.length - 1;
  }

  addColor(name: string, rgb: RGB, key?: string): number {
    this.checkName(name);
    const i = this.alloc();
    this.entries[i] = { index: i, name, group: name, step: -1, rgb, key: "" };
    this.singles.set(name, i);
    if (key) this.explicitKeys.set(name, key);
    this.rebuildKeys();
    return i;
  }

  addRamp(name: string, colors: RGB[], baseStep: number, key?: string, options?: RampInfo["options"]): number[] {
    this.checkName(name);
    const idx: number[] = [];
    colors.forEach((rgb, step) => {
      const i = this.alloc();
      this.entries[i] = { index: i, name: `${name}.${step}`, group: name, step, rgb, key: "" };
      idx.push(i);
    });
    this.ramps.set(name, { name, indices: idx, baseStep, options });
    if (key) this.explicitKeys.set(name, key);
    this.rebuildKeys();
    return idx;
  }

  generateRamp(name: string, base: string, opt: RampOptions, key?: string): number[] {
    const rgb = parseHex(base);
    if (!rgb) throw new ArtError(`"${base}" is not a hex color`, { hint: "e.g. base=#d9a066" });
    const colors = generateRamp(rgb, opt);
    const bi = opt.baseIndex ?? Math.ceil((colors.length - 1) / 2);
    return this.addRamp(name, colors, bi, key, { ...opt, base });
  }

  remove(group: string) {
    const r = this.ramps.get(group);
    const ids = r ? r.indices : this.singles.has(group) ? [this.singles.get(group)!] : null;
    if (!ids) throw new ArtError(`no palette entry "${group}"`, { suggestions: suggest(group, this.groupNames()) });
    for (const i of ids) this.entries[i] = null;
    this.ramps.delete(group); this.singles.delete(group); this.explicitKeys.delete(group);
    this.rebuildKeys();
    return ids;
  }

  /** bumped whenever an entry's color changes, so color-mixing memos know to start over */
  version = 0;

  setColor(index: number, rgb: RGB) {
    const e = this.entries[index];
    if (e) { e.rgb = rgb; this.version++; }
  }

  /**
   * Color-grade the whole palette toward a light color: every entry's chroma (OKLab a/b) moves
   * `amount` of the way toward the light's, lightness mostly kept. One warm grade makes a green
   * cactus, a red rock and a blue shadow belong to the same sunset; pros pick palettes this way.
   * Groups in `except` (e.g. the outline, a glowing lamp) are left alone. Returns entries changed.
   */
  grade(light: RGB, amount: number, except: Set<string> = new Set(), lightnessPull = 0.15): number {
    const T = rgbToOklab(light);
    let n = 0;
    for (const e of this.entries) {
      if (!e || except.has(e.group)) continue;
      const A = rgbToOklab(e.rgb);
      const rgb = oklabToRgb({ L: A.L + (T.L - A.L) * amount * lightnessPull, a: A.a + (T.a - A.a) * amount, b: A.b + (T.b - A.b) * amount });
      e.rgb = { r: Math.max(0, Math.min(255, Math.round(rgb.r))), g: Math.max(0, Math.min(255, Math.round(rgb.g))), b: Math.max(0, Math.min(255, Math.round(rgb.b))) };
      n++;
    }
    this.version++;
    return n;
  }

  /** Is this token a known key, name or ramp? */
  has(token: string): boolean { return this.keyIndex.has(token) || this.nameIndex.has(token) || this.ramps.has(token); }

  groupNames(): string[] { return [...this.ramps.keys(), ...this.singles.keys()]; }

  /** Assigned key prefixes. Kept STABLE once assigned so earlier references never change meaning. */
  private prefixOf = new Map<string, string>();

  /** Shortest unused prefix per group name; ramp keys get the step number appended. */
  private rebuildKeys() {
    const groups = this.groupNames();
    for (const g of [...this.prefixOf.keys()]) if (!groups.includes(g)) this.prefixOf.delete(g);
    for (const g of groups) { const ek = this.explicitKeys.get(g); if (ek) this.prefixOf.set(g, ek); }
    const used = new Set(this.prefixOf.values());
    for (const g of groups) {
      if (this.prefixOf.has(g)) continue;
      let chosen = g;
      for (let k = 1; k <= g.length; k++) {
        const cand = g.slice(0, k);
        if (!/[a-z]$/.test(cand)) continue; // keys must not end in a digit (ramp steps append digits)
        if (groups.some((n) => n.startsWith(cand) && /^\d+$/.test(n.slice(cand.length)))) continue; // "c46b0" is a ramp here, not step 0 of "c46b"
        if (!used.has(cand)) { chosen = cand; break; }
      }
      this.prefixOf.set(g, chosen);
      used.add(chosen);
    }
    const prefix = this.prefixOf;
    this.keyIndex.clear(); this.nameIndex.clear();
    for (const e of this.entries) {
      if (!e) continue;
      const p = prefix.get(e.group)!;
      e.key = e.step >= 0 ? `${p}${e.step}` : p;
      if (this.keyIndex.has(e.key)) e.key = e.name.replace(".", ""); // collision fallback
      this.keyIndex.set(e.key, e.index);
      this.nameIndex.set(e.name, e.index);
    }
  }

  /** Resolve ".", a key ("s2"), a full name ("skin.2"), a ramp name (-> base step) or "ramp.base". */
  resolve(token: string): number {
    if (token === "." || token === "transparent" || token === "none") return TRANSPARENT;
    const k = this.keyIndex.get(token); if (k !== undefined) return k;
    const n = this.nameIndex.get(token); if (n !== undefined) return n;
    const r = this.ramps.get(token);
    if (r) return r.indices[r.baseStep];
    const m = /^([a-z_][a-z0-9_]*)\.(base|darkest|lightest|-?\d+)$/.exec(token);
    if (m && this.ramps.has(m[1])) {
      const rr = this.ramps.get(m[1])!;
      if (m[2] === "base") return rr.indices[rr.baseStep];
      if (m[2] === "darkest") return rr.indices[0];
      if (m[2] === "lightest") return rr.indices[rr.indices.length - 1];
      throw new ArtError(`ramp "${m[1]}" has steps 0..${rr.indices.length - 1} (0 = darkest); got ${m[2]}`);
    }
    if (token.startsWith("#")) {
      const rgb = parseHex(token);
      const near = rgb ? this.nearest(rgb) : null;
      throw new ArtError(`raw hex colors can't be painted directly ("${token}")`, {
        hint: `add it first: palette color NAME ${token}` + (near ? ` — or use the nearest existing entry ${near.name} (key ${near.key}, ${toHex(near.rgb)})` : ""),
      });
    }
    const all = [...this.keyIndex.keys(), ...this.nameIndex.keys(), ...this.ramps.keys()];
    const preset = MATERIALS[token.split(".")[0]];
    if (preset) throw new ArtError(`"${token}" is not in this palette yet`, { hint: `it is a material preset: palette add ${token.split(".")[0]}` });
    const s = suggest(token, all);
    throw new ArtError(`unknown color "${token}"`, { suggestions: s, hint: s.length ? undefined : `the palette has: ${this.groupNames().slice(0, 24).join(", ") || "nothing yet"}; add one with palette color ${/^[a-z_]\w*$/.test(token) ? token : "NAME"} #hex` });
  }

  entry(index: number): PaletteEntry | null { return this.entries[index] ?? null; }

  nearest(rgb: RGB, only?: (e: PaletteEntry) => boolean): PaletteEntry | null {
    let best: PaletteEntry | null = null, bd = Infinity;
    for (const e of this.entries) {
      if (!e || (only && !only(e))) continue;
      const d = deltaE(rgb, e.rgb);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /** Shift an index along its ramp by `delta` steps (clamped). Non-ramp colors are returned unchanged. */
  shift(index: number, delta: number): number {
    const e = this.entries[index];
    if (!e || e.step < 0) return index;
    const r = this.ramps.get(e.group)!;
    const s = Math.max(0, Math.min(r.indices.length - 1, e.step + delta));
    return r.indices[s];
  }

  /** Per-index tables for hot loops: rampId[i] = 1-based ramp number (0 = not in a ramp),
   *  stepNorm[i] = step / (steps-1) in 0..1. Cheap (256 entries); build once per pass. */
  tables(): { rampId: Uint8Array; stepNorm: Float32Array } {
    const rampId = new Uint8Array(256), stepNorm = new Float32Array(256);
    let k = 0;
    for (const r of this.ramps.values()) {
      k++;
      r.indices.forEach((i, s) => { rampId[i] = k; stepNorm[i] = s / Math.max(1, r.indices.length - 1); });
    }
    return { rampId, stepNorm };
  }

  rampOf(index: number): RampInfo | null {
    const e = this.entries[index];
    return e && e.step >= 0 ? this.ramps.get(e.group) ?? null : null;
  }

  /** Flat RGBA lookup table for fast rendering: lut[i*4..i*4+3]. */
  lut(): Uint8Array {
    const lut = new Uint8Array(256 * 4);
    for (const e of this.entries) {
      if (!e) continue;
      lut[e.index * 4] = e.rgb.r; lut[e.index * 4 + 1] = e.rgb.g; lut[e.index * 4 + 2] = e.rgb.b; lut[e.index * 4 + 3] = 255;
    }
    return lut;
  }

  lightnessTable(): Float32Array {
    const t = new Float32Array(256);
    for (const e of this.entries) if (e) t[e.index] = lightness(e.rgb);
    return t;
  }

  /** Compact text listing for the model: key, name, hex, grouped by ramp. */
  describe(): string {
    const lines: string[] = [];
    for (const r of this.ramps.values()) {
      const cells = r.indices.map((i) => { const e = this.entries[i]!; return `${e.key}=${toHex(e.rgb)}${e.step === r.baseStep ? "*" : ""}`; });
      lines.push(`ramp ${r.name} (dark→light, *=base): ${cells.join(" ")}`);
    }
    for (const [name, i] of this.singles) { const e = this.entries[i]!; lines.push(`color ${name}: ${e.key}=${toHex(e.rgb)}`); }
    lines.push(`. = transparent   _ = keep (grid writes only)`);
    return lines.join("\n");
  }

  toJSON() {
    return {
      ramps: [...this.ramps.values()].map((r) => ({ name: r.name, base: r.baseStep, colors: r.indices.map((i) => toHex(this.entries[i]!.rgb)), key: this.explicitKeys.get(r.name), indices: r.indices })),
      colors: [...this.singles].map(([name, i]) => ({ name, color: toHex(this.entries[i]!.rgb), key: this.explicitKeys.get(name), index: i })),
      prefixes: Object.fromEntries(this.prefixOf) as Record<string, string>,
    };
  }

  static fromJSON(j: ReturnType<Palette["toJSON"]>): Palette {
    const p = new Palette();
    // restore exact indices so pixel data stays valid
    const max = Math.max(0, ...j.ramps.flatMap((r) => r.indices), ...j.colors.map((c) => c.index));
    p.entries = new Array(max + 1).fill(null);
    for (const r of j.ramps) {
      r.indices.forEach((idx, step) => { p.entries[idx] = { index: idx, name: `${r.name}.${step}`, group: r.name, step, rgb: parseHex(r.colors[step])!, key: "" }; });
      p.ramps.set(r.name, { name: r.name, indices: r.indices, baseStep: r.base });
      if (r.key) p.explicitKeys.set(r.name, r.key);
    }
    for (const c of j.colors) {
      p.entries[c.index] = { index: c.index, name: c.name, group: c.name, step: -1, rgb: parseHex(c.color)!, key: "" };
      p.singles.set(c.name, c.index);
      if (c.key) p.explicitKeys.set(c.name, c.key);
    }
    for (const [g, k] of Object.entries(j.prefixes ?? {})) p.prefixOf.set(g, k);
    p.rebuildKeys();
    return p;
  }

  clone(): Palette { return Palette.fromJSON(this.toJSON()); }
}

export const BUILTIN_PALETTES: Record<string, { name: string; hex: string }[]> = {
  pico8: [
    ["black", "#000000"], ["dark_blue", "#1d2b53"], ["dark_purple", "#7e2553"], ["dark_green", "#008751"],
    ["brown", "#ab5236"], ["dark_gray", "#5f574f"], ["light_gray", "#c2c3c7"], ["white", "#fff1e8"],
    ["red", "#ff004d"], ["orange", "#ffa300"], ["yellow", "#ffec27"], ["green", "#00e436"],
    ["blue", "#29adff"], ["lavender", "#83769c"], ["pink", "#ff77a8"], ["peach", "#ffccaa"],
  ].map(([name, hex]) => ({ name, hex })),
  db16: [
    ["black", "#140c1c"], ["plum", "#442434"], ["navy", "#30346d"], ["gray", "#4e4a4e"],
    ["brown", "#854c30"], ["forest", "#346524"], ["red", "#d04648"], ["stone", "#757161"],
    ["blue", "#597dce"], ["orange", "#d27d2c"], ["slate", "#8595a1"], ["grass", "#6daa2c"],
    ["skin", "#d2aa99"], ["sky", "#6dc2ca"], ["yellow", "#dad45e"], ["white", "#deeed6"],
  ].map(([name, hex]) => ({ name, hex })),
};
