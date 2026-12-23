// A portrait node: turns its model into the letter map every sprite has.

import { ArtDocument } from "./document.js";
import { castPortrait, Portrait, PortraitCast } from "./portrait.js";
import { cellInfo } from "./sculptnode.js";

export const readPortrait = (props: Record<string, string>): Portrait | null => (props.portrait ? (JSON.parse(props.portrait) as Portrait) : null);
const memo = new Map<string, PortraitCast>();
export function portraitProps(doc: ArtDocument, props: Record<string, string>, model: Portrait = readPortrait(props)!): { props: Record<string, string>; r: PortraitCast } {
  const info = cellInfo(doc, props), used = [...new Set(props.legend.split(" ").map((q) => q[0]))].map((l) => { const C = info(l); return [l, C.n, C.base, C.finish, C.surface, C.fixed]; }), key = JSON.stringify([model, used]);
  let r = memo.get(key); if (!r) { r = castPortrait(model, info); memo.set(key, r); if (memo.size > 120) memo.delete(memo.keys().next().value!); }
  return { props: { ...props, rows: r.rows.join("/"), tones: r.tones, shading: "simple", portrait: JSON.stringify(model) }, r };
}
/** The same portrait with another face. */
export function withMood(doc: ArtDocument, props: Record<string, string>, mood: Record<string, number>, plus = false): Record<string, string> { const m = readPortrait(props)!; return portraitProps(doc, props, { ...m, mood: plus ? { ...m.mood, ...mood } : mood }).props; }
