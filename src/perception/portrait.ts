// What still keeps a portrait from looking finished, said in terms of what to change.

import { ArtDocument } from "../core/document.js";
import { rgbToOklab } from "../core/color.js";
import { decodeLegend } from "../core/sprite.js";
import { Portrait, PortraitCast } from "../core/portrait.js";
import { ArtError } from "../core/errors.js";
import { render } from "../core/render.js";
import { readPortrait } from "../core/portraitnode.js";
import { ClusterStats, clusterStats } from "./clusters.js";

export function reviewPortrait(doc: ArtDocument, props: Record<string, string>, m: Portrait, r: PortraitCast): string[] {
  const out: string[] = [], has = (k: string) => m.forms.filter((f) => f.kind === k), U = m.head / 20, lg = decodeLegend(props.legend), rgb = (l: string) => { const e = lg.get(l), p = doc.palette; return e ? rgbToOklab(p.entry(p.resolve(e.color))!.rgb) : null; }, far = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return x && y ? Math.hypot(x.L - y.L, x.a - y.a, x.b - y.b) : 1; };
  const face = has("face")[0], eyes = has("eyes")[0], all = r.rows.join(""), count = (l?: string) => (l ? all.split(l).length - 1 : 0);
  if (!face) out.push("there is no face: LETTER face is the skull everything else is placed on"); if (face) for (const k of ["eyes", "brows", "mouth"]) if (!has(k).length) out.push(`no ${k}: moods are read from brows, lids and mouth together`);
  if (Math.abs(m.turn[0]) < 8 && !m.turn[2]) out.push("the head looks straight ahead: seen from the front a face shows no depth and looks like a mask. Turn it 15 to 40 degrees, and the shoulders less or the other way");
  if (m.turn[0] === m.body && m.turn[0]) out.push("head and shoulders turn by the same amount: a stiff pose. Let the neck do something: another body=, a few degrees of pitch or roll");
  if (eyes) { if (!eyes.kv.white) out.push("eyes have no white=LETTER: without it one cannot see where they look"); if (!eyes.kv.iris) out.push("eyes have no iris=LETTER: they stay black dots"); if (face && eyes.kv.white && r.eyes.length && count(eyes.kv.white) + count(eyes.kv.iris) < U * U * 1.2 && !((m.mood.laugh ?? 0) + (m.mood.blink ?? 0) + (m.mood.pain ?? 0))) out.push("the eyes are nearly hidden: something lies over them (fringe, brim, helmet edge). They are what a portrait is looked at for"); }
  const hair = [...has("hair"), ...has("beard")][0]; if (hair && face && far(hair.letter, face.letter) < 0.085) out.push("hair and skin are almost one color: from a step away the head becomes one lump. Move the hair lighter, darker or to another hue");
  if (!has("garment").length) out.push("no garment: bare shoulders; clothes tell who this is"); else if (!has("panel").length && has("garment").length < 2 && !has("garment")[0].kv.open && !has("garment")[0].kv.trim) out.push("the clothes are one plain sheet: give the garment an opening (open=), an edge (trim=), a collar, a second layer or a strap");
  if (r.rows[0].replace(/\./g, "").length > 2) out.push("the top is cut off by the frame: a smaller head=, or at= lower down"); const e = r.eyes[0]; if (e && e[1] > m.h * 0.6) out.push("the eyes sit in the lower half of the frame: about 0.4 to 0.52 of its height looks natural");
  if (m.head > m.h * 0.76) out.push("the head fills the frame and leaves no room for shoulders: head= 0.5 to 0.66 of the height"); if (m.head < 26) out.push(`a head of ${m.head} px has room for two dots and a line: 36 px and more shows a mood`);
  if (m.head < m.h * 0.44) out.push("the head is small in the frame: portraits are about the face, let it fill 0.55 to 0.65 of the height (0.5 with a hat or armor)");
  { const plate = m.forms.filter((f) => ["lathe", "panel", "ball", "limb"].includes(f.kind) && /:metal/.test(doc.palette ? `:${lg.get(f.letter)?.finish ?? ""}` : "") && (f.kv.on === "body" || f.kind === "panel")); if (plate.length > 1 && !plate.some((f) => Number(f.kv.lames ?? 0) > 1 || f.kv.ridge)) out.push("the armor is smooth all over: plates bend where the body bends. lames=2 to 4 on shoulders and neck, ridge= on a breastplate or helmet, trim= on edges"); }
  if (new Set(m.forms.map((f) => f.letter)).size < 6) out.push("very few materials: decide on one thing only this person has (a scar, a clasp, a scarf, a pin, a strand of another color)"); return out;
}

// ---------------------------------------------------------------- next to portraits drawn by people
interface Norm { key: keyof ClusterStats; what: string; t: number[]; low?: string; high?: string }
/** 10th, 25th, 50th, 75th, 90th percentile of 63 portraits of 48 to 144 px by several artists */
const NORMS: Norm[] = [
  { key: "crumbs", what: "pixels alone or in pairs", t: [0.011, 0.014, 0.028, 0.045, 0.072], high: "single pixels read as noise. Fewer textured surfaces (:scales :weave :rough), fewer stitches, rivets and dots, w= of the hair larger" },
  { key: "mass", what: "size of the areas (1 = one flat shape)", t: [0.031, 0.054, 0.086, 0.142, 0.165], low: "the picture is cut into small pieces. Leave one large thing plain: a garment without surface, hair with a larger w=, face detail= lower" },
  { key: "busy", what: "borders per pixel", t: [0.266, 0.399, 0.564, 0.747, 0.951], low: "large empty areas: give cloth a second layer, a fold (loose=, carve) or a seam", high: "lines and changes everywhere, so nothing stands out: keep detail for face and one crafted thing" },
  { key: "runs", what: "borders that run 3 px and more", t: [0.354, 0.38, 0.411, 0.453, 0.493], low: "borders jump from pixel to pixel. Fewer textures; a larger head= gives lines room to run" },
  { key: "range", what: "light to dark, 5th to 95th percentile", t: [0.426, 0.512, 0.537, 0.646, 0.707], low: "everything sits in the middle tones: make hair or collar clearly darker or lighter than the skin" },
  { key: "dark", what: "share of very dark pixels", t: [0, 0, 0.14, 0.236, 0.274], high: "too much of it is nearly black: lift the hair or the clothes, black belongs to lines and pupils" },
];
/** measure what=portrait: the whole and every material in it, so that one sees WHICH thing is off. */
export function measurePortrait(doc: ArtDocument, a?: string): string {
  const found = a ? doc.get(doc.find(a)) : [...doc.nodes.values()].find((n) => n.props.portrait); if (!found?.props.portrait) throw new ArtError(a ? `${a} is not a portrait` : "there is no portrait here", { hint: "measure what=portrait a=NAME, NAME made with portrait" });
  const m = readPortrait(found.props)!, l = render(doc).nodes.get(found.id)?.raster; if (!l) throw new ArtError(`${found.name} has nothing drawn`); const T = doc.palette.lightnessTable(), n = l.data.length, key = new Int32Array(n), L = new Float32Array(n), rows = found.props.rows.split("/"), ox = Math.round((l.w - m.w) / 2), oy = Math.round((l.h - m.h) / 2);
  for (let i = 0; i < n; i++) { key[i] = l.data[i] ? l.data[i] : -1; L[i] = T[l.data[i]]; } const s = clusterStats(key, L, l.w, l.h); if (!s) throw new ArtError(`${found.name} is too small to compare`);
  const tips: string[] = [], lines = NORMS.map((q) => { const v = s[q.key], lo = v < q.t[0] - 1e-9, hi = v > q.t[4] + 1e-9, tip = lo ? q.low : hi ? q.high : undefined; if (tip) tips.push(`${q.what}: ${tip}`); return `  ${tip ? "!" : " "} ${q.what.padEnd(40)} ${v.toFixed(3)}   drawn ${q.t[0].toFixed(3)}-${q.t[4].toFixed(3)}, middle ${q.t[2].toFixed(3)}`; });
  const at = (i: number) => rows[((i / l.w) | 0) - oy]?.[(i % l.w) - ox] ?? ".", letters = [...new Set(found.props.rows.replace(/[./]/g, ""))], kinds = (c: string) => [...new Set(m.forms.filter((f) => f.letter === c || Object.values(f.kv).includes(c)).map((f) => f.kind))].join("+");
  const parts = letters.map((c) => ({ c, s: clusterStats(key, L, l.w, l.h, (i) => at(i) === c) })).filter((q): q is { c: string; s: ClusterStats } => !!q.s && q.s.n > s.n * 0.03).sort((p, q) => q.s.n - p.s.n);
  const worst = parts.filter((q) => q.s.crumbs > 0.072).sort((p, q) => q.s.crumbs * q.s.n - p.s.crumbs * p.s.n)[0], flat = parts.filter((q) => q.s.n > s.n * 0.12 && q.s.busy < 0.1)[0], close = parts.flatMap((p, i) => parts.slice(i + 1).map((q) => [p, q] as const)).filter(([p, q]) => p.s.n + q.s.n > s.n * 0.25).map(([p, q]) => { const mean = (k: string) => { let v = 0, c = 0; for (let i = 0; i < n; i++) if (key[i] >= 0 && at(i) === k) { v += L[i]; c++; } return v / c; }; return [p.c, q.c, Math.abs(mean(p.c) - mean(q.c))] as const; }).filter((q) => q[2] < 0.05)[0];
  if (worst) tips.push(`most of the noise is in ${worst.c} (${kinds(worst.c)}): start there`); if (flat) tips.push(`${flat.c} (${kinds(flat.c)}) is one flat patch: a fold (carve), a hem (trim=, stitch=) or a layer over it`); if (close) tips.push(`${close[0]} and ${close[1]} are equally light: seen small they are one shape. Move one of them`);
  { // hair that hangs is drawn with lines along the locks; lines across them cut it into stacked pieces
    const f = m.forms.find((q) => q.kind === "hair"), kv = (k: string, d: number) => Number(f?.kv[k] ?? d); if (f && kv("len", 12) >= 7 && kv("back", 0) < 0.45 && kv("curl", 0) < 0.3) { let across = 0, along = 0; for (let i = l.w; i < n - l.w; i++) { if (at(i) !== f.letter) continue; const line = (p: number, q: number) => at(p) === f.letter && at(q) === f.letter && L[p] - L[i] > 0.03 && L[q] - L[i] > 0.03, v = line(i - 1, i + 1), h = line(i - l.w, i + l.w); if (h && !v) across++; else if (v && !h) along++; }
      if (across + along > 60) { const v = across / (across + along), bad = v > 0.1; lines.push(`  ${bad ? "!" : " "} ${"hair: lines across the locks".padEnd(40)} ${v.toFixed(3)}   up to 0.100 reads as one mass`); if (bad) tips.push("the hair falls into pieces: lines run across the locks. Fewer separate lock forms laid over it, less wave= and rough=, or draw locks from the root to the tip"); } } }
  return [`${found.name}, head ${m.head} px, next to 63 drawn portraits of 48-144 px:`, ...lines, "each material (share, crumbs, borders per pixel, light to dark):", ...parts.map((q) => `    ${q.c} ${kinds(q.c).padEnd(22)} ${String(Math.round((100 * q.s.n) / s.n)).padStart(3)}%  ${q.s.crumbs.toFixed(3)}  ${q.s.busy.toFixed(2)}  ${q.s.range.toFixed(2)}`), tips.length ? `what to change:\n${tips.map((t) => `  - ${t}`).join("\n")}` : "all values lie within what people draw.", "Not measured: likeness, expression, appeal. Look at it (view kind=actual)."].join("\n");
}
