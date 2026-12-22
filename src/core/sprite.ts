// Sprites: a small picture written as a MATERIAL MAP. Each cell names a material (one letter), and
// the engine decides every tone. At 16x16 geometry is the wrong tool (a head is 8 px wide: there is
// no "ellipse", only choices), while a map of letters is something a language model writes well:
// silhouette and materials are readable as text, tones are not.
//
// How tones are chosen:
//   1. cells of one letter that touch are one FORM (use two letters with the same color for two
//      forms, e.g. an arm in front of a torso);
//   2. every form is lit as a rounded solid from its own row and column runs, not a distance
//      field, so a 3 px arm gets light/base/shadow and an 8 px ball gets clean bands;
//   3. the material's finish maps light to ramp steps: metal is high-contrast with a reflected
//      edge, skin is soft and never very dark, gems have facets, a glow is brightest inside;
//   4. a form directly under another one gets a shadow row (hair on a face, a head on a chest);
//   5. two forms whose tones would merge at their border are separated by a darker edge;
//   6. single stray tones are merged. FIXED cells ("e=outline!") are drawn exactly and are
//      invisible to the lighting: an eye does not cut the face in two.

import type { Composed, Layer } from "./rig.js";
import { Palette } from "./palette.js";
import { ArtError } from "./errors.js";
import { lightDir } from "./effects.js";
import { Finish, FINISHES, Relief, Surface, SURFACES } from "./materials.js";
import { toneOf } from "./mapdraw.js";
import { lightVolume, Planes, VolumeForm } from "./volume.js";

export interface LegendEntry { color: string; finish: Finish; fixed: boolean; surface?: Surface; relief?: Relief; depth?: number; /** the lightest step it may take, counted from its base color */ shine?: number }
export interface SpriteSpec {
  rig?: { now: Composed; rest: Composed }; // a posed rig: parts that know their hidden cells
  rows: string[]; legend: Map<string, LegendEntry>; light: string; shading?: string; /** tones placed by hand (core/mapdraw.ts toneOf), one per cell */ tones?: string; /** circles where parts of one ramp flow together */ joins?: number[][] }

/** Maps wider or taller than this are lit as volumes (core/volume.ts). */
export const VOLUME_FROM = 21;
export const usesVolume = (sp: SpriteSpec) => sp.shading === "volume" || (sp.shading !== "simple" && (sp.rows.length >= VOLUME_FROM || sp.rows[0].length >= VOLUME_FROM || [...sp.legend.values()].some((e) => e.surface || e.relief || e.depth)));

/** `light → steps` per finish: thresholds on s (+1.4 = facing the light, −1.4 = away). */
const BANDS: Record<Finish, { hi: number; lo: number; deep: number }> = {
  matte: { hi: 0.72, lo: -0.38, deep: -1.12 },
  skin: { hi: 0.95, lo: -0.5, deep: -9 },
  metal: { hi: 0.42, lo: -0.28, deep: -0.8 },
  glass: { hi: 0.8, lo: -0.9, deep: -9 },
  gem: { hi: 0.4, lo: -0.4, deep: -1.0 },
  wet: { hi: 0.72, lo: -0.38, deep: -1.12 },
  glow: { hi: 9, lo: -9, deep: -9 },
  flat: { hi: 9, lo: -9, deep: -9 },
};
const CAP = [0, 0, 0.6, 0.8]; // how strongly a run of 1, 2, 3 px can turn (4+ = fully)

export function encodeLegend(l: Map<string, LegendEntry>): string {
  return [...l].map(([k, e]) => `${k}=${e.color}:${e.finish}${e.surface ? ":" + e.surface : ""}${e.relief ? ":" + e.relief : ""}${e.shine !== undefined ? ":shine" + e.shine : ""}${e.depth ? (e.depth > 0 ? "+" : "") + e.depth : ""}${e.fixed ? "!" : ""}`).join(" ");
}
export function decodeLegend(s: string): Map<string, LegendEntry> {
  const m = new Map<string, LegendEntry>();
  for (const t of s.split(" ")) {
    const q = /^(\S)=([a-z0-9_.]+)((?::[a-z]+\d?)+)([+-]\d+)?(!?)$/.exec(t);
    if (!q) continue;
    const e: LegendEntry = { color: q[2], finish: "matte", fixed: q[5] === "!" };
    // "flat" is a finish; a flat relief is only used by figure parts
    for (const x of q[3].slice(1).split(":")) if (/^shine\d$/.test(x)) e.shine = +x[5]; else if ((FINISHES as readonly string[]).includes(x)) e.finish = x as Finish; else if ((SURFACES as readonly string[]).includes(x)) e.surface = x as Surface; else e.relief = x as Relief;
    if (q[4]) e.depth = +q[4];
    m.set(q[1], e);
  }
  return m;
}

/** Letters for the geometry: fixed cells borrow the form around them (most common neighbor, grown
 *  inward); drawn lines (#) keep separating forms. */
function borrow(rows: string[], legend: SpriteSpec["legend"]): string[] {
  const h = rows.length, w = rows[0].length, N = w * h, letter = new Array<string>(N), fixed = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const c = rows[(i / w) | 0][i % w]; letter[i] = c; if (c !== "." && legend.get(c)!.fixed) fixed[i] = 1; }
  for (let pass = 0; pass < 4; pass++) {
    const next: [number, string][] = [];
    for (let i = 0; i < N; i++) {
      if (!fixed[i] || letter[i] === "#" || !legend.get(letter[i])?.fixed) continue;
      const x = i % w, y = (i / w) | 0, cnt = new Map<string, number>();
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const L = letter[yy * w + xx];
        if (L === "." || legend.get(L)!.fixed) continue;
        cnt.set(L, (cnt.get(L) ?? 0) + 1);
      }
      let best = "", bc = 0;
      for (const [L, n] of cnt) if (n > bc) { bc = n; best = L; }
      if (best) next.push([i, best]);
    }
    if (!next.length) break;
    for (const [i, L] of next) letter[i] = L;
  }
  return letter;
}

/** Connected areas of one letter (diagonal links count, so thin diagonals are one form). */
function areas(letter: string[], w: number, h: number): { comp: Int16Array; list: { letter: string; cells: number[] }[] } {
  const comp = new Int16Array(w * h).fill(-1), list: { letter: string; cells: number[] }[] = [];
  for (let i = 0; i < w * h; i++) {
    if (letter[i] === "." || comp[i] >= 0) continue;
    const L = letter[i], cells: number[] = [], st = [i]; comp[i] = list.length;
    while (st.length) {
      const j = st.pop()!, x = j % w, y = (j / w) | 0; cells.push(j);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy, k = yy * w + xx; if (xx >= 0 && yy >= 0 && xx < w && yy < h && comp[k] < 0 && letter[k] === L) { comp[k] = list.length; st.push(k); } }
    }
    list.push({ letter: L, cells: cells.sort((a, b) => a - b) });
  }
  return { comp, list };
}

interface RestLight { key: string; steps: Int8Array; body?: Float32Array | null; planes: Map<string, Planes> }
const restTones = new WeakMap<Composed, RestLight>();

/** Forms of a rigged sprite: complete ones, layer by layer, with the drawing's own cells for texture. */
function rigForms(sp: SpriteSpec, pal: Palette | undefined, form: Int16Array, letter: string[], area: number[], finish: Finish[], forms: VolumeForm[]): string[] {
  const names: string[] = [], { now, rest } = sp.rig!, w = now.w, h = now.h;
  // tones of the drawing itself (rest pose), kept for this rig, palette and light
  let tone: Int8Array | undefined, light: RestLight | undefined;
  if (now !== rest && pal) {
    const key = JSON.stringify([[...sp.legend], sp.light, sp.shading, pal.toJSON()]), hit = restTones.get(rest);
    if (hit?.key === key) light = hit;
    else {
      const t = spriteTones({ ...sp, rows: rest.rows, tones: rest.tones, joins: rest.joins, rig: { now: rest, rest } }, pal);
      light = { key, steps: t.steps, body: t.body, planes: t.homes ?? new Map() }; restTones.set(rest, light);
    }
    tone = light.steps;
  }
  const restOf = new Map(rest.layers.map((l) => [l.part.name, l]));
  now.layers.forEach((l: Layer, order) => {
    const lt = borrow(l.rows, sp.legend), { comp, list } = areas(lt, w, h), base = forms.length;
    const rk = rest.layers.indexOf(restOf.get(l.part.name)!), r = areas(borrow(restOf.get(l.part.name)!.rows, sp.legend), w, h).list, local = comp.map((v) => (v < 0 ? -1 : v + base));
    for (const q of list) {
      const E = sp.legend.get(q.letter)!, same = r.filter((c) => c.letter === q.letter);
      // the same form in the drawing: the one most of its cells come from
      const votes = same.map((c) => { const s = new Set(c.cells); return q.cells.reduce((n, i) => { const [x, y] = l.inverse(i % w, (i / w) | 0); return n + (s.has(Math.round(y) * w + Math.round(x)) ? 1 : 0); }, 0); });
      const home = same[votes.indexOf(Math.max(...votes))] ?? q;
      forms.push({ finish: E.fixed ? "flat" : E.finish, surface: E.fixed ? undefined : E.surface, relief: E.relief, depth: E.depth ?? 0, group: pal?.entry(pal.resolve(E.color))?.group, seed: q.letter.codePointAt(0)! * 31 + (home.cells[0] % w), whole: { cells: q.cells, local, order, rest: { cells: home.cells, at: l.inverse, angle: l.angle, step: tone && ((x, y) => { const [a, b] = l.inverse(x, y), X = Math.round(a), Y = Math.round(b), i = Y * w + X; return X >= 0 && Y >= 0 && X < w && Y < h && rest.top[i] === rk && rest.rows[Y][X] === q.letter ? tone[i] : undefined; }),
        planes: light?.planes.get(`${l.part.name} ${home.cells[0]}`), body: light?.body ? ((x, y) => { const [a, b] = l.inverse(x, y), X = Math.round(a), Y = Math.round(b), i = Y * w + X; return X >= 0 && Y >= 0 && X < w && Y < h && rest.top[i] === rk ? [light!.body![i * 3], light!.body![i * 3 + 1], light!.body![i * 3 + 2]] : undefined; }) : undefined } } });
      names.push(`${l.part.name} ${home.cells[0]}`); area.push(q.cells.length); finish.push(E.fixed ? "flat" : E.finish);
    }
    for (let i = 0; i < w * h; i++) if (now.top[i] === order) { form[i] = local[i]; letter[i] = lt[i]; }
  });
  return names;
}

/** Ramp steps relative to each cell's base color, before the palette is applied. */
export function spriteTones(sp: SpriteSpec, pal?: Palette): { w: number; h: number; steps: Int8Array; form: Int16Array; nearer?: (a: number, b: number) => boolean; apart?: (a: number, b: number) => boolean; joined?: (a: number, b: number) => boolean; seamless?: Uint8Array; homes?: Map<string, Planes>; body?: Float32Array | null } {
  const h = sp.rows.length, w = sp.rows[0].length, N = w * h;
  const cell = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? "." : sp.rows[y][x]);
  const fixed = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const c = cell(i % w, (i / w) | 0); if (c !== "." && sp.legend.get(c)!.fixed) fixed[i] = 1; }
  const letter = sp.rig ? new Array<string>(N).fill(".") : borrow(sp.rows, sp.legend);
  // 1. forms: 4-connected cells of one letter (plus diagonal links, so thin diagonals are one form)
  const form = new Int16Array(N).fill(-1);
  const area: number[] = [], finish: Finish[] = [], forms: VolumeForm[] = [];
  let names: string[] = [];
  if (sp.rig) names = rigForms(sp, pal, form, letter, area, finish, forms);
  else for (let i = 0; i < N; i++) {
    if (letter[i] === "." || form[i] >= 0) continue;
    const id = area.length, L = letter[i], st = [i];
    form[i] = id; let n = 0;
    while (st.length) {
      const j = st.pop()!; n++;
      const x = j % w, y = (j / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const k = yy * w + xx;
        if (form[k] < 0 && letter[k] === L) { form[k] = id; st.push(k); }
      }
    }
    const E = sp.legend.get(L)!;
    forms.push({ finish: E.fixed ? "flat" : E.finish, surface: E.fixed ? undefined : E.surface, relief: E.relief, depth: E.depth ?? 0, group: pal?.entry(pal.resolve(E.color))?.group, seed: L.codePointAt(0)! * 31 + (i % w) });
    area.push(n); finish.push(sp.legend.get(L)!.fixed ? "flat" : sp.legend.get(L)!.finish);
  }
  if (pal && usesVolume(sp)) {
    const up = new Uint8Array(N), down = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (letter[i] === ".") continue;
      const e = pal.entry(pal.resolve(sp.legend.get(letter[i])!.color));
      if (e && e.step >= 0) { down[i] = e.step; up[i] = pal.ramps.get(e.group)!.indices.length - 1 - e.step; }
    }
    const v = lightVolume({ w, h, form, forms, light: sp.light, up, down, noCast: fixed, joins: sp.joins, whole: true, span: sp.rig ? spanOf(sp.rig.rest) : undefined });
    return { w, h, form, apart: (a, b) => forms[a].depth - forms[b].depth >= 4, homes: new Map(names.flatMap((n, f) => (v.planes[f] ? [[n, v.planes[f]!] as [string, Planes]] : []))), ...v };
  }
  // 2. light from the runs through each cell
  const [lx0, ly0] = lightDir(sp.light), ll = Math.hypot(lx0, ly0) || 1, lx = lx0 / ll, ly = ly0 / ll;
  // how far the form reaches from this cell each way, passing over other forms that lie ON it (an
  // iris on an eyeball, a face framed by hair): the big form keeps one light across the inlay
  const reach = (x: number, y: number, dx: number, dy: number): number => {
    const f = form[y * w + x]; let far = 0;
    for (let k = 1; ; k++) {
      const xx = x + k * dx, yy = y + k * dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || form[yy * w + xx] < 0) return far;
      if (form[yy * w + xx] === f) far = k;
    }
  };
  const run = (x: number, y: number, dx: number, dy: number): [number, number] => [reach(x, y, -dx, -dy), reach(x, y, dx, dy)];
  const s = new Float32Array(N), thick = new Uint8Array(N), U = new Float32Array(N), V = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (form[i] < 0) continue;
    const [l, r] = run(x, y, 1, 0), [t, b] = run(x, y, 0, 1);
    const hw = l + r + 1, vh = t + b + 1;
    const u = hw > 1 ? ((l - r) / (hw - 1)) * (CAP[hw] ?? 1) : 0, v = vh > 1 ? ((t - b) / (vh - 1)) * (CAP[vh] ?? 1) : 0;
    // a long form turns across its short side: a leg is a cylinder, not a ball
    const wu = Math.min(1, Math.pow(vh / hw, 0.8)), wv = Math.min(1, Math.pow(hw / vh, 0.8));
    U[i] = u * wu; V[i] = v * wv; thick[i] = Math.min(hw, vh);
    s[i] = U[i] * lx + V[i] * ly;
    // 4. shadow row under another form, when there is room for it
    if (ly < 0 && t === 0 && vh >= 3 && y > 0) { const a = form[i - w]; if (a >= 0 && a !== form[i] && !(fixed[i - w])) s[i] -= 0.75; }
  }
  // thick forms: one smoothing pass inside the form, so uneven run lengths don't comb the bands
  const s2 = s.slice();
  for (let i = 0; i < N; i++) if (form[i] >= 0 && thick[i] >= 5) {
    const x = i % w, y = (i / w) | 0; let a = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const k = yy * w + xx; if (form[k] === form[i]) { a += s[k]; n++; } }
    s2[i] = 0.5 * s[i] + 0.5 * (a / n);
  }
  // 3. finish → steps
  const steps = new Int8Array(N);
  for (let i = 0; i < N; i++) {
    const f = form[i]; if (f < 0) continue;
    const fin = finish[f], B = BANDS[fin], q = s2[i];
    let st = q > B.hi ? 1 : q > B.lo ? 0 : q > B.deep ? -1 : -2;
    if (fin === "metal" && thick[i] >= 5 && q < -1.15) st = -1; // reflected light on the far edge
    if (fin === "gem" && thick[i] >= 3) {
      // facets: four planes meeting at the middle, plus light passing through to the far corner
      const a = U[i] * lx > 0, b = V[i] * ly > 0;
      st = a && b ? 1 : a || b ? (Math.abs(U[i]) > Math.abs(V[i]) === a ? 0 : -1) : -1;
      if (!a && !b && q < -0.85) st = 0;
      if (U[i] === 0 && V[i] === 0) st = 0;
    }
    if (fin === "glow") { const e = Math.max(Math.abs(U[i]), Math.abs(V[i])); st = thick[i] <= 1 ? 0 : e < 0.45 ? 1 : e < 0.95 ? 0 : -1; }
    steps[i] = st;
  }
  // 6. merge stray single tones (gems and thin forms keep theirs: there they are the drawing)
  for (let pass = 0; pass < 2; pass++) {
    const snap = steps.slice();
    for (let i = 0; i < N; i++) {
      const f = form[i]; if (f < 0 || area[f] < 9 || finish[f] === "gem" || thick[i] < 3) continue;
      const x = i % w, y = (i / w) | 0, cnt = new Map<number, number>(); let same = 0, diag = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const k = yy * w + xx; if (form[k] !== f) continue;
        if (snap[k] === snap[i]) { if (!dx || !dy) same++; else diag++; } else cnt.set(snap[k], (cnt.get(snap[k]) ?? 0) + 1);
      }
      if (same || diag >= 2) continue; // a diagonal line of one tone is a drawn edge, not a stray
      let b = snap[i], bc = 0; for (const [v, n] of cnt) if (n > bc) { bc = n; b = v; }
      steps[i] = b;
    }
  }
  return { w, h, steps, form };
}

function spanOf(c: Composed): [number, number] {
  let a = c.h, b = 0; c.rows.forEach((r, y) => { if (/[^.]/.test(r)) { a = Math.min(a, y); b = y; } }); return [a, b];
}

/** Palette indices of a sprite (0 = transparent). */
export function paintSprite(pal: Palette, sp: SpriteSpec): { w: number; h: number; data: Uint8Array; fixed: Uint8Array } {
  const { w, h, steps, form, nearer, apart: far, joined, seamless } = spriteTones(sp, pal);
  const N = w * h, data = new Uint8Array(N), fixed = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const c = sp.rows[(i / w) | 0][i % w];
    if (c === ".") continue;
    const e = sp.legend.get(c)!;
    const base = pal.resolve(e.color);
    if (e.fixed) { data[i] = base; fixed[i] = 1; } else {
      data[i] = pal.shift(base, e.shine === undefined ? steps[i] : Math.min(steps[i], e.shine)); // tones placed by hand may go higher
      const t = sp.tones && toneOf(sp.tones[i]);
      if (t) { const at = pal.entry(data[i])!.step; if (at >= 0) data[i] = pal.shift(data[i], t.step !== undefined ? t.step - at : t.shift!); }
    }
  }
  // 5. neighboring forms that end up (nearly) the same color: darken the one away from the light
  const L = pal.lightnessTable();
  const [lx, ly] = lightDir(sp.light);
  const out = data.slice();
  for (let i = 0; i < N; i++) {
    if (!data[i] || fixed[i] || (sp.tones && sp.tones[i] !== ".")) continue;
    const x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const k = yy * w + xx;
      if (!data[k] || fixed[k] || form[k] === form[i]) continue;
      if (seamless?.[i] === 1 && pal.entry(data[i])!.group === pal.entry(data[k])!.group) continue; // inside a joint
      if (joined?.(form[i], form[k])) continue; // one body: no line between a muscle and its limb
      // the form behind gets the line; when neither is known to be, the one away from the light
      if (nearer && nearer(form[i], form[k])) continue;
      if (!(nearer && nearer(form[k], form[i])) && dx * lx + dy * ly <= 0) continue;
      const a = pal.entry(data[i])!, b = pal.entry(data[k])!;
      if (nearer && nearer(form[k], form[i]) && a.group === b.group && a.step >= 0) {
        // two parts of one material: the farther one carries the line, dark on the shadow side of
        // the nearer part, only a step where the light falls on its edge
        // (parts several depths apart, a hand over a foot, get the full line all around)
        const apart = !!far?.(form[k], form[i]) && seamless?.[i] !== 2;
        const toLight = !apart && (seamless?.[i] === 2 || -dx * lx - dy * ly > 0.3), want = Math.min(a.step, b.step) - (toLight ? 1 : 2);
        if (Math.abs(a.step - b.step) <= 1 || !toLight) { out[i] = pal.shift(data[i], Math.max(toLight ? 1 : 0, want) - a.step); if (!toLight) break; }
        continue;
      }
      if (Math.abs(L[data[i]] - L[data[k]]) < 0.07 && Math.hypot(a.rgb.r - b.rgb.r, a.rgb.g - b.rgb.g, a.rgb.b - b.rgb.b) < 60) { out[i] = pal.shift(data[i], -1); break; }
    }
  }
  return { w, h, data: out, fixed };
}

/** Rows as written → full rows: compact or space-separated, optionally mirrored. All length errors
 *  are reported together, because miscounting a row is the usual slip. */
export function expandRows(raw: { text: string; line: number }[], mirror: "none" | "even" | "odd", size?: [number, number]): string[] {
  const rows = raw.map((r) => { const t = r.text.replace(/^\s*-?\d+:\s*/, "").trim(); return { s: (/\s/.test(t) ? t.split(/\s+/) : [...t]).map((c) => (c === "_" ? "." : c)), line: r.line }; });
  for (const r of rows) for (const c of r.s) if ([...c].length !== 1) throw new ArtError(`row on line ${r.line}: "${c}" is not a single letter`, { hint: "a sprite row is one letter per pixel, either packed (..bb..) or separated by spaces" });
  const n = new Map<number, number>();
  for (const r of rows) n.set(r.s.length, (n.get(r.s.length) ?? 0) + 1);
  const want = size ? (mirror === "none" ? size[0] : mirror === "odd" ? (size[0] + 1) / 2 : size[0] / 2) : [...n].sort((a, b) => b[1] - a[1])[0][0];
  const bad = rows.map((r, i) => ({ i, r })).filter(({ r }) => r.s.length !== want);
  if (bad.length) throw new ArtError(`rows must all be ${want} cells wide${mirror !== "none" ? " (half of the mirrored sprite)" : ""}; wrong: ${bad.map(({ i, r }) => `row ${i} has ${r.s.length} "${r.s.join("")}"`).join(", ")}`, { hint: "count the dots too; nothing was drawn" });
  if (size && rows.length !== size[1]) throw new ArtError(`size= says ${size[1]} rows but ${rows.length} were given`);
  return rows.map(({ s }) => { const left = s.join(""); if (mirror === "none") return left; const r = [...left].reverse().join(""); return left + (mirror === "odd" ? r.slice(1) : r); });
}
