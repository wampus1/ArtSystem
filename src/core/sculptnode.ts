// A sculpted sprite node: turns its model plus a pose into the letter map every sprite has.

import { ArtDocument } from "./document.js";
import { decodeLegend } from "./sprite.js";
import { CellInfo, readSculpt, Rendered3, renderSculpt, Sculpt, SPose, stillPose } from "./sculpt.js";

export const posedAs = (props: Record<string, string>): SPose => (props.spose ? JSON.parse(props.spose) : stillPose());

const memo = new Map<string, Rendered3>();
export function sculptProps(doc: ArtDocument, props: Record<string, string>, pose: SPose, model: Sculpt = readSculpt(props)!): { props: Record<string, string>; r: Rendered3 } {
  const lg = decodeLegend(props.legend), pal = doc.palette, seen = new Map<string, CellInfo>();
  const info = (c: string): CellInfo => {
    let i = seen.get(c); if (i) return i;
    const e = lg.get(c)!, en = pal.entry(pal.resolve(e.color))!, flat = e.fixed || en.step < 0;
    i = { n: flat ? 1 : pal.ramps.get(en.group)!.indices.length, base: Math.max(0, en.step), finish: e.finish, fixed: flat, surface: e.surface, relief: e.relief, group: en.group ?? e.color };
    seen.set(c, i); return i;
  };
  const keyOf = (model: Sculpt) => JSON.stringify([model, pose, props.legend, props.light, [...lg.values()].map((e) => { const q = info([...lg].find(([, v]) => v === e)![0]); return [q.n, q.base]; })]);
  const key = keyOf(model); let r = memo.get(key); if (!r) { r = renderSculpt(model, pose, props.light ?? "top_left", info); memo.set(key, r); if (!model.levels) memo.set(keyOf({ ...model, levels: r.levels }), r); if (memo.size > 200) memo.delete(memo.keys().next().value!); }
  const out: Record<string, string> = { ...props, rows: r.rows.join("/"), tones: r.tones, shading: "simple", sculpt: JSON.stringify(model) };
  if (Object.keys(pose.rot).length + Object.keys(pose.move).length + Object.keys(pose.to).length || pose.yaw || pose.pitch) out.spose = JSON.stringify(pose); else delete out.spose;
  if (model.shadow && r.shadow.length) out.ground = `${model.shadow}|${r.shadow.join(",")}`; else delete out.ground;
  delete out.joins;
  return { props: out, r };
}
