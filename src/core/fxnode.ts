// An effect as a node: a sprite whose map is a function of time. It may hang on a joint of a sculpt.

import { ArtDocument, ArtNode } from "./document.js";
import { ArtError } from "./errors.js";
import { fxOrigin, fxPower, fxRows, readFx } from "./fx.js";
import { readSculpt } from "./sculpt.js";
import { posedAs, sculptProps } from "./sculptnode.js";
import { resolveLayout } from "./layout.js";

export const fxNodes = (doc: ArtDocument): ArtNode[] => [...doc.nodes.values()].filter((n) => n.props.fx && !n.hidden);

/** Show the effect at time t (0..1 of its loop); null = not burning now. */
export function setFx(n: ArtNode, t: number | null, young = 0, old = 1): void {
  const q = readFx(n.props)!; n.props = { ...n.props, rows: t === null ? Array(q.h).fill(".".repeat(q.w)).join("/") : fxRows(q, t, young, old).join("/") };
}
/** Put every effect that hangs on a joint where that joint is now. */
export function followJoints(doc: ArtDocument, only?: ArtNode): void {
  const who = (only ? [only] : fxNodes(doc)).filter((n) => readFx(n.props)?.follow); if (!who.length) return; const boxes = resolveLayout(doc).boxes;
  for (const n of who) {
    const q = readFx(n.props)!, m = /^(.+)\.([a-z_][a-z0-9_]*)$/i.exec(q.follow!), id = m && doc.tryFind(m[1]), host = typeof id === "number" ? doc.get(id) : null, model = host && readSculpt(host.props);
    if (!m || !host || !model) throw new ArtError(`"${q.follow}" is not a joint of a sculpt`, { hint: "follow=SCULPT.JOINT" });
    const j = sculptProps(doc, host.props, posedAs(host.props), model).r.joints.find((k) => k.name === m[2].toLowerCase()), b = boxes.get(host.id);
    if (!j) throw new ArtError(`${host.name} has no joint "${m[2]}"`, { hint: `joints: ${model.joints.map((k) => k.name).join(", ")}` }); if (!b) continue;
    const [ox, oy] = fxOrigin(q); n.place = { mode: "at", at: `(${Math.round(b.x + j.x + q.dx - ox)},${Math.round(b.y + j.y + q.dy - oy)})` };
  }
}
/** Glows and point lights that take an effect as their source grow and shrink with it. */
export function breathe(doc: ArtDocument, times: Map<string, [number, number]>): void {
  const by = (src?: string) => { const n = src ? doc.tryFind(src) : null, q = n !== null ? readFx(doc.get(n).props) : null; if (!q) return 1; const [t, on] = times.get(doc.get(n!).name) ?? [0, 1]; return fxPower(q, t, on); };
  for (const n of doc.nodes.values()) if (n.effects.some((e) => e.type === "glow")) n.effects = n.effects.map((e) => (e.type === "glow" ? { ...e, radius: Math.max(1, Math.round(e.radius * by(e.source))) } : e));
  doc.lights = doc.lights.map((l) => (l.kind === "point" && l.radius ? { ...l, radius: Math.max(1, Math.round(l.radius * by(l.source))) } : l));
}
