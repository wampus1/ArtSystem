// A sculpted sprite node: turns its model plus a pose into the letter map every sprite has.

import { castAll } from "./castpool.js";
import { ArtDocument } from "./document.js";
import { decodeLegend } from "./sprite.js";
import { CellInfo, Known, readSculpt, Rendered3, renderSculpt, Sculpt, veilLetters, SPose, stillPose } from "./sculpt.js";

export const posedAs = (props: Record<string, string>): SPose => (props.spose ? JSON.parse(props.spose) : stillPose());

const memo = new Map<string, Rendered3>();
const keep = (key: string, r: Rendered3) => { memo.set(key, r); if (memo.size > 200) memo.delete(memo.keys().next().value!); };
/** What a picture depends on, and what each letter is. */
function setting(doc: ArtDocument, props: Record<string, string>) {
  const lg = decodeLegend(props.legend), pal = doc.palette, seen = new Map<string, CellInfo>();
  const info: Known = (c: string): CellInfo => {
    let i = seen.get(c); if (i) return i;
    const e = lg.get(c)!, en = pal.entry(pal.resolve(e.color))!, flat = e.fixed || en.step < 0;
    i = { n: flat ? 1 : pal.ramps.get(en.group)!.indices.length, base: Math.max(0, en.step), finish: e.finish, fixed: flat, surface: e.surface, relief: e.relief, group: en.group ?? e.color, ...(e.shine !== undefined ? { shine: e.shine } : {}) };
    seen.set(c, i); return i;
  };
  info.letters = [...lg.keys()];
  const tones = [...lg.keys()].map((c) => { const q = info(c); return [q.n, q.base]; });
  return { info, letters: [...lg.keys()], keyOf: (model: Sculpt, pose: SPose, only?: string) => JSON.stringify([model, pose, only, props.legend, props.light, tones]) };
}
export const cellInfo = (doc: ArtDocument, props: Record<string, string>) => setting(doc, props).info;
/** Cast several poses side by side; sculptProps finds them ready. */
export function prepare(doc: ArtDocument, want: { props: Record<string, string>; pose: SPose; model: Sculpt; only?: string }[]): void {
  const todo = want.map((q) => { const s = setting(doc, q.props); return { ...q, s, key: s.keyOf(q.model, q.pose, q.only) }; }).filter((q, k, l) => !memo.has(q.key) && l.findIndex((o) => o.key === q.key) === k);
  castAll(todo.map((q) => ({ model: q.model, pose: q.pose, only: q.only, light: q.props.light ?? "top_left", info: q.s.letters.map((c) => [c, q.s.info(c)]) }))).forEach((r, k) => { if (r) keep(todo[k].key, r); });
}
export function sculptProps(doc: ArtDocument, props: Record<string, string>, pose: SPose, model: Sculpt = readSculpt(props)!, only?: string): { props: Record<string, string>; r: Rendered3 } {
  const { info, keyOf } = setting(doc, props), key = keyOf(model, pose, only); let r = memo.get(key); if (!r) { r = renderSculpt(model, pose, props.light ?? "top_left", info, only); keep(key, r); if (!model.levels) keep(keyOf({ ...model, levels: r.levels }, pose, only), r); }
  const out: Record<string, string> = { ...props, rows: r.rows.join("/"), tones: r.tones, shading: "simple", sculpt: JSON.stringify(model) };
  if (Object.keys(pose.rot).length + Object.keys(pose.move).length + Object.keys(pose.to).length || pose.yaw || pose.pitch || pose.dir || pose.size || pose.lamps || pose.light) out.spose = JSON.stringify(pose); else delete out.spose;
  if (model.shadow && r.shadow.length) out.ground = `${model.shadow}|${r.shadow.join(",")}`; else delete out.ground;
  const thin = veilLetters(model); if (thin) out.veil = thin; else delete out.veil;
  delete out.joins;
  return { props: out, r };
}
