// The model without its colors, as sculptors check it: grey clay, then only light / half / shade, then its
// outline. With numbers: which masses lead, what stands between them and the details, and which forms are
// still raw tubes and balls.

import { ArtDocument } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { CellInfo, formsIn, readSculpt, renderSculpt, Rendered3, Sculpt } from "../core/sculpt.js";
import { cellInfo, posedAs } from "../core/sculptnode.js";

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
  const text = [`${n.name} in clay: ${pc(light)}% light, ${pc(all - light - shade)}% half, ${pc(shade)}% shade`, `large forms ${sum(big)}% (${big.map((e) => `${e.part}: ${short(e.text)} ${pc(e.n)}%`).join("; ") || "none"}) · middle ${sum(mid)}% in ${mid.length} · small ${sum(small)}% in ${small.length}`, ...(advice.length ? ["look at:", ...advice.map((t) => `  - ${t}`)] : ["sizes and light are in order."])].join("\n");
  return { name: n.name, m, r, text, advice };
}
