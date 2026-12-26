// What makes a figure look thought through or thrown together, as far as that can be measured: is it
// a body of its own or an earlier one in other colors, is it built the way its material is, does the
// face stay free, does it stand on the ground, do the accents have a place, do the values form groups.

import { ArtDocument } from "../core/document.js";
import { lightness, oklabToOklch, RGB, rgbToOklab } from "../core/color.js";
import { render } from "../core/render.js";
import { clothJoints, extent, formsIn, formsOf, partAlone, readSculpt, SAnim, Sculpt, solveJoints, SPose, stillPose, unproject, V3 } from "../core/sculpt.js";
import { cellInfo, posedAs, sculptProps } from "../core/sculptnode.js";

/** The build of a body without its colors: where its joints are and the outline it makes, both in its own height. */
export interface Body { name: string; j: number[][]; s: string }
const N = 24, rgbToOklch = (c: RGB) => oklabToOklch(rgbToOklab(c));
export function bodyOf(name: string, m: Sculpt, rows: string[]): Body | null {
  const on = rows.map((r) => [...r].map((c) => c !== ".")); let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; on.forEach((r, y) => r.forEach((v, x) => { if (v) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } })); if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1; let s = ""; for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) s += on[y0 + Math.floor(((i + 0.5) * h) / N)][x0 + Math.floor(((k + 0.5) * w) / N)] ? "1" : "0";
  const at = solveJoints(m, stillPose()).at, P = m.joints.map((j) => at.get(j.name)!.p), lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k]))), H = Math.max(1, hi[1] - lo[1], hi[0] - lo[0]);
  return { name, j: P.map((p) => [0, 1, 2].map((k) => +((p[k] - (k === 1 ? lo[1] : (lo[k] + hi[k]) / 2)) / H).toFixed(3))), s };
}
/** How far two bodies are the same one: joints in the same places, and the same outline. */
export function likeness(a: Body, b: Body): { joints: number; outline: number; same: boolean } {
  const part = (p: number[][], q: number[][]) => p.filter((u) => q.some((v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) < 0.07)).length / (p.length || 1);
  let both = 0, any = 0; for (let i = 0; i < a.s.length; i++) { const u = a.s[i] === "1", v = b.s[i] === "1"; if (u && v) both++; if (u || v) any++; }
  const joints = Math.min(part(a.j, b.j), part(b.j, a.j)), outline = both / (any || 1); return { joints, outline, same: Math.min(a.j.length, b.j.length) > (outline >= 0.85 ? 2 : 4) && ((joints >= 0.8 && outline >= 0.66) || (joints >= 0.65 && outline >= 0.8)) };
}
const twin = (o: string, l: { joints: number; outline: number }) => `the same body as ${o} (${Math.round(100 * l.joints)}% of the joints in the same places, outlines ${Math.round(100 * l.outline)}% alike): in black they are one creature. New colors and horns don't make a new one. Change the build: how it stands, what is huge and what is tiny, how many limbs, where the head sits (help design, A FAMILY). If it is meant as a recolor: spec variant_of=${o}`;
export function twins(list: { body?: Body; variant?: string; /** bodies of one source were compared before */ file?: string }[]): Map<string, string> {
  const out = new Map<string, string>(); list.forEach((a, i) => { if (!a.body) return; const l = list.slice(0, i).filter((b) => b.body && !(a.file && a.file === b.file) && b.body.name !== a.variant && a.body!.name !== b.variant).map((b) => ({ b: b.body!, l: likeness(a.body!, b.body!) })).filter((q) => q.l.same).sort((u, v) => v.l.joints + v.l.outline - u.l.joints - u.l.outline)[0]; if (l) out.set(a.body.name, twin(l.b.name, l.l)); }); return out;
}
/** Every sculpt of a picture as a body. */
export const bodiesOf = (doc: ArtDocument): Body[] => [...doc.nodes.values()].filter((n) => n.props.sculpt && !n.hidden).flatMap((n) => { const m = readSculpt(n.props)!, b = bodyOf(n.name, m, sculptProps(doc, n.props, stillPose(), m).r.rows); return b ? [b] : []; });

const GROUND = /golem|stone|rock|boulder|gargoyle|crystal|geode|glacier|iceberg|statue|obsidian/i, MACHINE = /mech|machin|robot|steam|automat|engine|turret|drone|tank\b|clockwork/i;
/** How much of the mass has flat faces or turned forms: advice about fur and muscles is wrong for it. */
export function hardShare(doc: ArtDocument, id: number, m: Sculpt): number { let a = 0, b = 0; for (const f of formsIn(m, stillPose(), cellInfo(doc, doc.get(id).props))) { if (f.cut) continue; a += f.mass; if (f.hard) b += f.mass; } return a ? b / a : 0; }

export function reviewDesign(doc: ArtDocument, id: number, m: Sculpt): string[] {
  const n = doc.get(id), out: string[] = [], pose = posedAs(n.props), info = cellInfo(doc, n.props), forms = formsIn(m, pose, info), r = sculptProps(doc, n.props, pose, m).r, S = m.scale, H = r.box[3] - r.box[1], W = r.box[2] - r.box[0], size = Math.max(H, W);
  const all = r.who.reduce((a, w) => a + (w >= 0 ? 1 : 0), 0); if (size < 24 || !all) return out;
  // construction follows material
  const solid = forms.filter((f) => !f.cut && f.kind !== "coat"), mass = solid.reduce((a, f) => a + f.mass, 0) || 1, hard = solid.reduce((a, f) => a + (f.hard ? f.mass : 0), 0) / mass, says = `${n.name} ${doc.spec.subject ?? ""}`;
  const stone = solid.filter((f) => { const C = info(f.letter); return C.relief === "planes" || C.relief === "slab" || C.surface === "cracks"; }), balls = stone.filter((f) => !f.hard).reduce((a, f) => a + f.mass, 0) / mass;
  if ((GROUND.test(says) && hard < 0.3) || balls > 0.4) out.push("stone built from balls and limbs looks like muscle painted gray. LETTER rock (x,y,z,rx,ry,rz) is a stone with flat faces: few large ones that overlap and wedge into each other, small ones at the joints; crystal for ice, glass and gems; crack for a break that starts at an edge and forks");
  else if (MACHINE.test(says) && hard < 0.45) out.push("a machine built from balls and limbs looks like an animal in metal paint. Hulls from box (bevel= taper=) and disc (axis=), a joint you can see at every place that turns, pipes and rods from limb, plates in shell; let one drum, hull or wheel carry the whole");
  // nothing hovers by accident
  const real = solid.filter((f) => f.mass > 0 && !["cloth", "sheet", "fan", "line"].includes(f.kind)), group = real.map((_, i) => i), top = (i: number): number => (group[i] === i ? i : (group[i] = top(group[i])));
  for (let i = 0; i < real.length; i++) for (let k = i + 1; k < real.length; k++) { if (top(i) === top(k)) continue; const a = real[i], b = real[k]; if (Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1], a.c[2] - b.c[2]) > a.R + b.R + 1.5 * S) continue; if (a.skin.some((s) => b.dist(s.p) - s.r < 1.3 * S) || b.skin.some((s) => a.dist(s.p) - s.r < 1.3 * S)) group[top(i)] = top(k); }
  const part = new Map<number, number[]>(); real.forEach((_, i) => { const t = top(i); part.set(t, [...(part.get(t) ?? []), i]); }); const bits = [...part.values()].sort((a, b) => b.reduce((q, i) => q + real[i].mass, 0) - a.reduce((q, i) => q + real[i].mass, 0)).slice(1).filter((b) => b.some((i) => real[i].mass > 0.002 * mass)).filter((b) => b.some((i) => real[i].kind !== "rubble")).filter((b) => !(hard > 0.5 && b.some((i) => real[i].lo[1] < 1.2))); // houses of one row stand on the ground, each for itself
  if (bits.length && !/hover|float|orbit|levit/i.test(says)) out.push(`${bits.length} piece${bits.length > 1 ? "s hang" : " hangs"} in the air: ${bits.slice(0, 4).map((b) => `line ${real[b[0]].line} (${m.parts[real[b[0]].part].name})`).join(", ")}. Let each start inside its neighbor (measure what=space gives the distances), or say so in spec subject= if it floats on purpose`);
  // the ground
  if (!m.sunk && !m.place) { let low = 0; for (let i = 0; i < r.who.length; i++) if (r.who[i] >= 0 && unproject(m, pose, [(i % m.w) + 0.5, ((i / m.w) | 0) + 0.5, r.depth[i]])[1] < -2.2) low++; if (low > 0.02 * all) out.push(`${Math.round((100 * low) / all)}% of the picture lies under the ground (y below 0). Something that comes out of the earth: sculpt ... ground=cut, and rubble or a mound where it breaks through. Something that stands: raise it. Something that floats: as it should be`); }
  const poses = Object.entries(JSON.parse(n.props.poses ?? "{}") as Record<string, SPose>), anims = Object.entries(JSON.parse(n.props.anims ?? "{}") as Record<string, SAnim>), still = extent(m, stillPose())[1];
  const sunk = m.sunk ? [] : poses.slice(0, 10).filter(([, p]) => extent(m, { ...p, yaw: 0, pitch: 0 })[1] < still - Math.max(4, 0.05 * H)).map(([k]) => k); if (sunk.length) out.push(`${sunk.join(", ")}: the pose pushes the body through the ground. Raise the root (ROOT.move=(0,UP,0)) or hold the feet with JOINT.to=`);
  const root = m.joints[0].name, up = (j?: string): string[] => { const l: string[] = []; for (let k = j; k && k !== root; k = m.joints.find((q) => q.name === k)?.parent) l.push(k); return l; }, turns = [...poses.map(([, p]) => p), ...anims.flatMap(([, a]) => a.keys.map((k) => k.pose))], hung = clothJoints(m), at0 = solveJoints(m, stillPose()).at;
  for (const o of formsOf(m)) { if (o.kind !== "limb" || o.pts.length < 2) continue; const e = o.pts[o.pts.length - 1], b = o.pts[0], low = [b, e].sort((p, q) => y(p, o) - y(q, o))[0], wide = low.v[low.v.length - 1], J = low.joint ?? o.at; if (y(low, o) > 0.16 * H / S || wide * S < 0.13 * H || !J || J === root || hung.has(J)) continue;
    if (turns.some((p) => up(J).some((j) => Math.abs(p.rot[j]?.[0] ?? 0) + Math.abs(p.rot[j]?.[1] ?? 0) > 7))) { out.push(`line ${o.line}: the hem of this robe or skirt hangs on ${J}, which turns: the whole bell tips over and its edge leaves the ground. Give the lowest points a joint of their own that stands on ${root} (parent=${root}), the upper ones the hip or chest: then the cloth bends`); break; } }
  function y(p: { joint?: string; v: number[] }, o: { at?: string }): number { const a = p.joint ? at0.get(p.joint)!.p[1] : 0; return p.joint ? a + (p.v.length >= 4 ? p.v[1] : 0) : p.v[1] + (o.at ? 0 : 0); }
  // the face stays free
  const named = m.parts.findIndex((p) => /head|face|skull/.test(p.name)), hp = named >= 0 ? named : formsOf(m).find((o) => o.kind === "dot")?.part ?? -1;
  if (hp >= 0 && m.parts.length > 1) { const skull = m.parts[hp].lines.filter((l) => /^\S\s+head\b/.test(l.text)), m1 = skull.length ? { ...m, parts: m.parts.map((p, i) => (i === hp ? { ...p, lines: skull } : p)) } : m; // hair may lie behind an arm, a face may not
    const alone = partAlone(m1, pose, n.props.light ?? "top_left", info, hp), by = new Map<number, number>(); let whole = 0; alone.forEach((v, i) => { if (!v) return; whole++; const o = r.who[i] >= 0 ? forms[r.who[i]] : undefined; if (o && o.part !== hp && o.kind !== "shell" && /hand|wrist|arm|elb|fist|weapon|sword|axe|staff|pick|hammer|shield|sho/.test(o.joint)) by.set(o.part, (by.get(o.part) ?? 0) + 1); }); const t = [...by].sort((a, b) => b[1] - a[1])[0]; if (t && whole > 30 && t[1] > 0.1 * whole) out.push(`${m.parts[t[0]].name} covers ${Math.round((100 * t[1]) / whole)}% of ${m.parts[hp].name}. The face is what one looks for first: hold arms and weapon low, wide or behind, so that head, chest and weapon each show their own outline`); }
  // marks: strokes strewn over the skin are noise
  const strokes = formsOf(m).filter((o) => o.kind === "line" && !o.quiet && !o.loose), ends = (o: (typeof strokes)[number]) => o.pts.map((p) => { const a = p.joint ? at0.get(p.joint)!.p : [0, 0, 0]; return [0, 1, 2].map((k) => a[k] + (p.v[k] ?? 0)) as V3; }), short = strokes.filter((o) => { const e = ends(o); return e.reduce((q, p, i) => q + (i ? Math.hypot(...p.map((v, k) => v - e[i - 1][k])) : 0), 0) * S < 9; });
  const lone = short.filter((o) => !strokes.some((q) => q !== o && ends(q).some((a) => ends(o).some((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1.6)))); if (lone.length > 7) out.push(`${lone.length} short strokes lie strewn over the body: at size they are dirt. Say one thing with them: a crack that starts at an edge and forks (crack), or runes in one place that matters. Leave the rest of the surface calm`);
  out.push(...reviewColor(doc, id));
  return out;
}

/** Values and colors of one node: are there groups, and does the accent have a place? */
function reviewColor(doc: ArtDocument, id: number): string[] {
  const l = render(doc).nodes.get(id)?.raster, out: string[] = []; if (!l) return out; const lut = doc.palette.lut(), of = (v: number) => ({ r: lut[v * 4], g: lut[v * 4 + 1], b: lut[v * 4 + 2] }), cnt = new Map<number, number>(); let all = 0; const line = doc.palette.has("outline") ? doc.palette.resolve("outline") : -1;
  for (const v of l.data) if (v && v !== line) { cnt.set(v, (cnt.get(v) ?? 0) + 1); all++; } if (all < 300) return out;
  const hues = new Map<number, number>(), Ls: [number, number][] = []; for (const [v, k] of cnt) { const c = of(v), q = rgbToOklch(c); Ls.push([lightness(c), k]); if (q.C > 0.075 && q.L > 0.3) { const h = Math.round((((q.h % 360) + 360) % 360) / 40) % 9; hues.set(h, (hues.get(h) ?? 0) + k); } }
  const fam = [...hues].filter(([, k]) => k > 0.03 * all).length; if (fam > 4) out.push(`${fam} families of color share this figure and none leads. One hue for most of it, a neighbor of it for the second area, one opposite accent on a tenth or less`);
  Ls.sort((a, b) => a[0] - b[0]); const q = (f: number) => { let s = 0; for (const [L, k] of Ls) { s += k; if (s >= f * all) return L; } return 1; }; if (q(0.9) - q(0.1) < 0.24) out.push(`the values lie close together (${q(0.1).toFixed(2)} to ${q(0.9).toFixed(2)}): in gray it is one patch. Decide on a dark, a middle and a light group (view kind=read) and give each to a large area`);
  // a bright saturated color in many small places
  for (const [v, k] of cnt) { const c = rgbToOklch(of(v)); if (/\.\d+$/.test(doc.palette.nearest(of(v))?.name ?? "")) continue; if (k > 0.07 * all || k < 6 || c.C < 0.12 || c.L < 0.62) continue; const seen = new Uint8Array(l.data.length); let spots = 0; for (let i = 0; i < l.data.length; i++) { if (l.data[i] !== v || seen[i]) continue; spots++; const st = [i]; seen[i] = 1; while (st.length) { const a = st.pop()!, x = a % l.w; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const b = a + dy * l.w + dx; if (x + dx < 0 || x + dx >= l.w || b < 0 || b >= l.data.length || seen[b] || l.data[b] !== v) continue; seen[b] = 1; st.push(b); } } } if (spots > 8) { out.push(`the accent ${doc.palette.nearest(of(v))?.name ?? "color"} sits in ${spots} separate places, so nothing is the center. Gather it where the eye should land (face, core, blade), with one weaker echo elsewhere`); break; } }
  return out;
}
