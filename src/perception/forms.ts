// The model without its colors, as sculptors check it: grey clay, then only light / half / shade, then its
// outline. With numbers: which masses lead, what stands between them and the details, and which forms are
// still raw tubes and balls.

import { ArtDocument } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { CellInfo, formsIn, readSculpt, renderSculpt, Rendered3, Sculpt } from "../core/sculpt.js";
import { cellInfo, posedAs } from "../core/sculptnode.js";

const WILD = new Set(["bark", "stone", "hide", "fur", "leaves", "rough", "cracks", "wood"]);
/** The longest straight border between two materials where at least one of them grew. */
function ruled(doc: ArtDocument, id: number, surface: (l: string) => string | undefined): { a: string; b: string; n: number } | null {
  const rows = doc.get(id).props.rows.split("/"), h = rows.length, w = rows[0].length, at = (x: number, y: number) => rows[y]?.[x] ?? "."; let out: { a: string; b: string; n: number } | null = null;
  const wild = (l: string) => WILD.has(surface(l) ?? ""), scan = (W: number, H: number, get: (u: number, v: number) => string) => { const open = new Map<string, number[][]>();
    for (let u = 0; u < W; u++) { const next = new Map<string, number[][]>(); for (let v = 0; v + 1 < H; v++) { const p = get(u, v), q = get(u, v + 1); if (p === q || p === "." || q === "." || !(wild(p) || wild(q))) continue; const k = p + q; let run: number[] | undefined;
      for (const r of open.get(k) ?? []) { const last = r[r.length - 1]; if (Math.abs(v - last) > 2) continue; const c = [...r, v], n = c.length, s = (c[n - 1] - c[0]) / Math.max(1, n - 1); if (c.every((y, i) => Math.abs(y - c[0] - s * i) <= 1.05) && (!run || c.length > run.length)) run = c; }
      run ??= [v]; next.set(k, [...(next.get(k) ?? []), run]); if (run.length > (out?.n ?? 0)) out = { a: p, b: q, n: run.length }; } open.clear(); for (const [k, r] of next) open.set(k, r); } };
  scan(w, h, (x, y) => at(x, y)); scan(h, w, (y, x) => at(x, y)); const o = out as { a: string; b: string; n: number } | null; return o && o.n >= Math.max(16, 0.13 * Math.max(w, h)) ? o : null;
}
export interface Clay { name: string; m: Sculpt; r: Rendered3; text: string; advice: string[] }
export function clayOf(doc: ArtDocument, node?: string): Clay {
  const n = [...doc.nodes.values()].find((q) => q.props.sculpt && (!node || q.id === doc.find(node))); if (!n) throw new ArtError("there is no sculpt here", { hint: "view kind=form shows a sculpt in grey clay; help sculpt" });
  const m: Sculpt = { ...readSculpt(n.props)!, shadow: undefined, lights: undefined, levels: undefined }, pose = posedAs(n.props), real = cellInfo(doc, n.props), info = (l: string): CellInfo => ({ n: 7, base: 3, finish: "matte", fixed: false, group: "clay", ...(real(l).relief ? { relief: real(l).relief } : {}) });
  const r = renderSculpt(m, pose, n.props.light ?? "top_left", info), forms = formsIn(m, pose, info), px = new Map<string, { n: number; text: string; part: string }>(); let all = 0, light = 0, shade = 0;
  r.who.forEach((k, i) => { if (k < 0 || r.tones[i] === "." || r.tones[i] === undefined) return; all++; const t = +r.tones[i]; if (t >= 4) light++; else if (t <= 1) shade++; const f = forms[k]; if (!f || f.cut) return; const id = `${f.part}:${f.line}:${f.joint.endsWith("_r") ? "r" : "l"}`, e = px.get(id) ?? { n: 0, text: f.text, part: m.parts[f.part].name }; e.n++; px.set(id, e); });
  const L = [...px.values()].sort((a, b) => b.n - a.n), pc = (v: number) => Math.round((100 * v) / Math.max(1, all)), short = (t: string) => t.replace(/\s+/g, " ").slice(0, 34), big = L.filter((e) => e.n >= 0.16 * all), mid = L.filter((e) => e.n < 0.16 * all && e.n >= 0.03 * all), small = L.filter((e) => e.n < 0.03 * all), sum = (l: typeof L) => pc(l.reduce((a, e) => a + e.n, 0));
  const advice: string[] = [], size = Math.max(m.w, m.h), lines = m.parts.flatMap((p) => p.lines.map((l) => ({ part: p.name, t: l.text })));
  if (L.length > 2 && !big.length) advice.push(`no mass leads: the largest form (${short(L[0].text)}) shows only ${pc(L[0].n)}% of the figure. Make one ribcage, hip or shell clearly the biggest`);
  if (L.length > 2 && size >= 48 && sum(mid) < 15) advice.push(`only ${sum(mid)}% are middle-sized forms: between the big masses and the details nothing tells how it is built. Add what the big form is made of (shoulder, thigh, cheek, belly) as muscle or limb lines on it`);
  if (sum(small) > 40) advice.push(`${sum(small)}% are forms too small to be read. Join them, or leave some out`);
  const tubes = lines.filter(({ t }) => { const q = /^\S\s+limb\b(.*)$/.exec(t); if (!q || /\bcut\b/.test(t)) return false; const p = [...q[1].matchAll(/(?<!=)\(([^()]*)\)/g)].map((e) => +e[1].split(",").pop()!); return p.length > 1 && Math.max(...p) >= 2 && Math.max(...p) - Math.min(...p) < 0.12 * Math.max(...p); });
  if (tubes.length) advice.push(`${tubes.length === 1 ? "a limb is" : `${tubes.length} limbs are`} equally thick from end to end (${tubes.slice(0, 3).map((q) => `${q.part}: ${short(q.t)}`).join("; ")}): a pipe. Thicker where the muscle lies, thinner at the joint, with a point between`);
  const solid = lines.filter((q) => /^\S\s+(ball|limb|box|muscle|lathe|panel|rock|torso|arm|leg|head)\b/.test(q.t) && !/\bcut\b/.test(q.t)), balls = solid.filter((q) => /^\S\s+ball\b/.test(q.t)); if (solid.length >= 6 && balls.length > 0.6 * solid.length) advice.push(`${balls.length} of ${solid.length} forms are balls: it will look like beads. Limbs of three points and muscles run over the joints and tie the masses together`);
  if (pc(light) < 12) advice.push(`only ${pc(light)}% of it is in the light: turn the body or the lamp, or move what throws the shadow`); if (pc(shade) > 55) advice.push(`${pc(shade)}% lies in shade: the forms are lost there; about a third is enough`);
  // what grows is no egg, what lies in the body is not there, and nature draws no ruler lines
  const eggs = lines.filter((q) => /^\S\s+(ball|limb)\b/.test(q.t) && !/\bcut\b/.test(q.t) && real(q.t[0]).surface === "leaves"); if (eggs.length) advice.push(`leaves drawn as ${eggs.length > 1 ? `${eggs.length} smooth eggs` : "a smooth egg"} (${eggs.slice(0, 2).map((q) => `${q.part}: ${short(q.t)}`).join("; ")}). LETTER foliage (PLACE,R) builds masses of leaf bundles with an open outline; LETTER cover (PLACE,R) form=moss|grass|hang grows on the skin`);
  const best = new Map<string, { n: number; R: number; text: string; part: string }>(); forms.forEach((f) => { if (f.cut || f.kind === "coat" || f.mass <= 0) return; const e = best.get(`${f.part}:${f.line}`) ?? { n: 0, R: 0, text: f.text, part: m.parts[f.part].name }; e.R = Math.max(e.R, Math.cbrt(f.mass)); best.set(`${f.part}:${f.line}`, e); }); for (const [k, e] of px) { const b = best.get(k.replace(/:[lr]$/, "")); if (b) b.n = Math.max(b.n, e.n); }
  const lost = [...best.values()].filter((e) => e.R > 2.2 * Math.max(1, m.scale) && e.n < 5); if (lost.length) advice.push(`${lost.length === 1 ? "a line does" : `${lost.length} lines do`} not show (${lost.slice(0, 3).map((e) => `${e.part}: ${short(e.text)}`).join("; ")}): swallowed by another form or on the far side. Move it out (+lift2, larger, a paw instead of toes inside the ankle) or drop it`);
  const seam = ruled(doc, n.id, (l) => { try { return real(l).surface; } catch { return undefined; } }); if (seam) advice.push(`the border between ${seam.a} and ${seam.b} runs straight for ${seam.n} px, as if cut with a ruler. Give the upper form ragged=2, or let something grow over it (cover)`);
  const text = [`${n.name} in clay: ${pc(light)}% light, ${pc(all - light - shade)}% half, ${pc(shade)}% shade`, `large forms ${sum(big)}% (${big.map((e) => `${e.part}: ${short(e.text)} ${pc(e.n)}%`).join("; ") || "none"}) · middle ${sum(mid)}% in ${mid.length} · small ${sum(small)}% in ${small.length}`, ...(advice.length ? ["look at:", ...advice.map((t) => `  - ${t}`)] : ["sizes and light are in order."])].join("\n");
  return { name: n.name, m, r, text, advice };
}
