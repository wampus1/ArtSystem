// Sculpts: a creature described in THREE dimensions and rendered as pixel art. Language models are
// good at coordinates and poor at drawing a turned, foreshortened body: measured against 1100 sprites
// drawn by people, ours stood flat on one line, filled their outline and stayed in the middle tones
// (DESIGN 47). Here the author says where a knee IS; which way it is seen, what covers what, where
// the light falls and which creases go dark follows from that.
//
// Space: x = forward (where the nose points), y = up (ground = 0), z = its own left; unit = 1 pixel.
// The result is an ordinary sprite: a letter map plus one ramp step per cell.

import { over, seat } from "./drape.js";
import { fit, FITS } from "./fittings.js";
import { around as evenly, Bundle, clumps, COVER_FORMS, coverDabs, Dab, leafDabs, LEAF_FORMS, rag3 } from "./growth.js";
import { hash3, textured } from "./surface.js";
import { brickAt, BUILDS, cushionDist, Drape, drapeDist, drapeFold, Hole, holeDist, HOLES, Mason, mason, masonDist } from "./structure.js";
import { Role, toneSmall } from "./smallfolk.js";
import { bone, cage, eye, fineHand, flesh, hull, strands, trunk } from "./anatomy.js";
import { carriedLoft, curved, Loft, loftDist, lofted } from "./loft.js";
import { hiddenParts } from "./group.js";
import { easeOf } from "./tween.js";
import { overPanel, overTurned, seamGap, Panel, panel, panelDist, panelSpot, Spot, stitched, Turned, turned, turnedDist, turnedSpot } from "./made.js";
import { ArtError } from "./errors.js";
import { lightDir } from "./effects.js";
import { applyDrives, Drive } from "./motion.js";
import type { Finish, Relief, Surface } from "./materials.js";

export type V3 = [number, number, number];
export interface SLine { text: string; line: number; /** what the author said, where text was worked out from it */ src?: string; /** a further line worked out from the one before it */ made?: true; /** where the engine moved it so that it touches what holds it */ nudge?: Nudge }
/** v: the whole line moves by this (in the space of its part), hang: it hangs on this joint now, end: one end of a limb goes on by this */
export interface Nudge { v?: V3; hang?: string; end?: { i: number; v: V3 } }
export interface SJoint { /** the group it belongs to, and its place there */ in?: string; loc?: V3; /** a piece of furniture or a building: how far it is turned where it stands */ turned?: number; name: string; p: V3; parent?: string; /** left or right of a mirrored pair */ side: 0 | 1 | -1; /** arms of a ring: the way this one points, in degrees; swing then curls it in its own plane */ az?: number; axis?: string; /** an arm of a staggered ring that stands behind the others */ back?: boolean }
export interface SPart { /** hangs in the air on purpose */ float?: boolean; /** runs through others on purpose */ pierce?: boolean; /** its lines are measured from this joint: a piece that is placed as a whole */ piece?: string; /** said as a relation: against=, on=, below= ... */ rule?: SLine; /** holds others instead of lines */ group?: boolean; /** has to touch something: "" whatever is next to it, or a part, group, line name, joint */ join?: string; /** the group it lies in */ in?: string; /** its place in that group */ loc?: { v: V3; deg: number }; name: string; lines: SLine[] }
export interface Sculpt { /** what hangs in the air: all = is drawn up to what is next to it however far that is, off = stays where it is */ join?: "all" | "off"; /** the one who walks here, in units: how wide, how high, how high a step they climb */ player?: { w: number; h: number; step: number }; /** made for looking at it from every side: fur grows on the far side too, blades have two faces */ round?: boolean; /** with round: yaw and pitch the author sees it from. What turns its flat side to the viewer of a picture keeps that side in 3D */ seen?: [number, number]; /** a working drawing: one look per pixel, no long shadows */ draft?: boolean; /** parts and groups that are there but not drawn */ hidden?: string[]; /** a room, a building, a landscape: lamps cast shadows, corners gather shade, tones keep one scale */ place?: boolean; /** light thrown back by the ground: 0 none, 1 usual */ bounce?: number; w: number; h: number; ox: number; oy: number; scale: number; yaw: number; pitch: number; right: boolean; joints: SJoint[]; parts: SPart[]; shadow?: string; /** nothing is drawn below the ground (y=0): what stands deeper is sunk into it */ sunk?: boolean; /** free pixels under the lowest point */ room?: number; levels?: Record<string, number[]>; /** letters for what lies near and deep inside a clear body: "inner letter + clear letter" */ tint?: Record<string, [string, string]>; /** letters a colored light turns others into, one table per color in `colors` */ lit?: Record<string, string>[]; colors?: string[]; /** letters of the ramps that key and fill light have tinted */ graded?: Record<string, string>; lights?: SLight[] }
/** key: the main light, fill: what the shadows take on, rim: from behind along the edges, lamp: a point in the scene */
export interface SLight { kind: "key" | "fill" | "rim" | "lamp" | "sun"; /** sun: how much of its way through the air shows */ beam?: number; color?: string; dir?: V3; at?: { joint?: string; v: V3 }; power: number; reach: number; /** a place said by name, or the opening it comes through and where it lands */ rule?: { line: number; at?: string; through?: string; to?: string } }
/** Angles in degrees: swing (what hangs goes forward), out (away from the body), twist (to its left). */
export interface SPose { rot: Record<string, V3>; move: Record<string, V3>; to: Record<string, V3>; yaw?: number; pitch?: number;
  /** worked out by motion rules: where a bone points (v = that bone in its own frame), how much the forms on a joint swell, lamps in space, a light of its own (picture space, length = strength) */
  dir?: Record<string, { d: V3; v: V3 }>; size?: Record<string, V3>; lamps?: { at: V3; power: number; reach: number; color?: number }[]; light?: V3 }
export interface SKey { f: number; pose: SPose; ease?: string }
export const EASES = ["smooth", "snap", "linear", "in", "out", "over"] as const;
export interface SWave { joints: string[]; amp: V3; move?: V3; lag: number; cycles: number; phase: number }
export interface SAnim { frames: number; fps: number; mode: "loop" | "once" | "pingpong"; keys: SKey[]; waves: SWave[]; spin?: number; drives?: Drive[] }
export const stillPose = (): SPose => ({ rot: {}, move: {}, to: {} });

type M3 = [V3, V3, V3]; // columns
const I3: M3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], RAD = Math.PI / 180;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]), unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ap = (m: M3, v: V3): V3 => [m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
const mm = (a: M3, b: M3): M3 => [ap(a, b[0]), ap(a, b[1]), ap(a, b[2])];
function turn([swing, out, twist]: V3): M3 {
  const a = swing * RAD, b = out * RAD, c = twist * RAD;
  const Z: M3 = [[Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
  const X: M3 = [[1, 0, 0], [0, Math.cos(b), -Math.sin(b)], [0, Math.sin(b), Math.cos(b)]];
  const Y: M3 = [[Math.cos(c), 0, Math.sin(c)], [0, 1, 0], [-Math.sin(c), 0, Math.cos(c)]];
  return mm(Y, mm(X, Z));
}
/** A turn around one axis: y sweeps from the nose to its left, z lifts the nose, x rolls. */
export const about = (axis: string, a: number): M3 => turn(axis === "y" ? [0, 0, a] : axis === "z" ? [a, 0, 0] : [0, a, 0]);
/** The smallest rotation that takes direction a to direction b. */
function between(a: V3, b: V3): M3 {
  const u = unit(a), v = unit(b), k = cross(u, v), c = dot(u, v), s = len(k);
  if (s < 1e-6) return c > 0 ? I3 : turn([180, 0, 0]);
  const n = mul(k, 1 / s), rot = (p: V3): V3 => add(add(mul(p, c), mul(cross(n, p), s)), mul(n, dot(n, p) * (1 - c)));
  return [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
}

/** The joints of a limb with three bones, from hip to foot: it starts where the body branches. */
export function legOf(s: Sculpt, foot: string): string[] | null {
  const J = (n?: string) => s.joints.find((j) => j.name === n), l = [foot]; for (let k = 0; k < 3; k++) { const p = J(l[0])?.parent; if (!p || (k < 2 && s.joints.filter((j) => j.parent === p).length > 1)) return null; l.unshift(p); }
  const up = J(l[0])!.parent; return up && s.joints.filter((j) => j.parent === l[0]).length === 1 && s.joints.filter((j) => j.parent === up).length > 1 ? l : null;
}
export interface Solved { at: Map<string, { r: M3; p: V3 }>; missed: { joint: string; by: number }[] }
/** Joints after the pose, in the creature's space. */
export function solveJoints(s: Sculpt, pose: SPose): Solved {
  const extra = new Map<string, M3>(), level = new Set(Object.keys(pose.to)), missed: Solved["missed"] = [];
  const fk = () => {
    const at = new Map<string, { r: M3; p: V3 }>();
    for (const j of s.joints) {
      const q = pose.rot[j.name] ?? [0, 0, 0], own0 = turn([q[0], j.side < 0 ? -q[1] : q[1], j.side < 0 ? -q[2] : q[2]]), own = j.az ? mm(about(j.axis ?? "y", j.az), mm(own0, about(j.axis ?? "y", -j.az))) : own0, P = j.parent ? at.get(j.parent)! : null, rest = j.parent ? s.joints.find((k) => k.name === j.parent)!.p : null;
      const mv = pose.move[j.name] ?? [0, 0, 0], p = add(P ? add(P.p, ap(P.r, sub(j.p, rest!))) : j.p, mv);
      let r = level.has(j.name) ? own : P ? mm(P.r, own) : own; if (j.turned) r = mm(r, about("y", j.turned));
      if (extra.has(j.name)) r = mm(extra.get(j.name)!, r);
      const way = pose.dir?.[j.name]; if (way) r = mm(between(ap(r, way.v), way.d), r);
      at.set(j.name, { r, p });
    }
    return at;
  };
  let at = fk();
  for (const [name, T] of Object.entries(pose.to)) {
    const leg = legOf(s, name); let done = false;
    if (leg) { // thigh, shank and hock fold together, as in a living leg: every bend grows or shrinks by the same share
      const P = leg.map((j) => at.get(j)!.p), v = [0, 1, 2].map((k) => sub(P[k + 1], P[k])), L = v.map(len), want = sub(T, P[0]), chord = unit(sub(P[3], P[0])), side = v.map((b) => { const q = sub(b, mul(chord, dot(b, chord))); return len(q) < 1e-6 ? ([0, 0, 0] as V3) : unit(q); }), bend = v.map((b, k) => Math.acos(Math.max(-1, Math.min(1, dot(b, chord) / (L[k] || 1)))));
      const fold = (f: number): V3[] => v.map((_, k) => add(mul(chord, L[k] * Math.cos(bend[k] * f)), mul(side[k], L[k] * Math.sin(bend[k] * f)))), size = (f: number) => len(fold(f).reduce(add)), goal = len(want); let lo = 0, hi = Math.min(3, (150 * RAD) / Math.max(0.05, ...bend));
      if (size(hi) < goal + 0.5) { done = true; // a leg drawn straight has no bend to fold: the two lower bones do it alone
      if (goal > size(0) + 0.6) missed.push({ joint: name, by: +(goal - size(0)).toFixed(1) });
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (size(m) > goal) lo = m; else hi = m; }
      const b = fold((lo + hi) / 2), all = between(b.reduce(add), want);
      for (let k = 0; k < 3; k++) { const now = sub(at.get(leg[k + 1])!.p, at.get(leg[k])!.p); extra.set(leg[k], mm(between(now, ap(all, b[k])), extra.get(leg[k]) ?? I3)); at = fk(); } }
    }
    if (done) continue;
    const c = s.joints.find((j) => j.name === name), b = c?.parent, a = b && s.joints.find((j) => j.name === b)!.parent;
    if (!b || !a) continue;
    const A = at.get(a)!.p, B = at.get(b)!.p, C = at.get(name)!.p, la = len(sub(B, A)), lb = len(sub(C, B)), dir = sub(T, A), d0 = len(dir), d = Math.min(d0, la + lb - 0.01);
    if (d0 > la + lb + 0.6) missed.push({ joint: name, by: +(d0 - la - lb).toFixed(1) });
    const u = unit(dir), x = Math.max(-la, Math.min(la, (la * la - lb * lb + d * d) / (2 * d || 1))), y = Math.sqrt(Math.max(0, la * la - x * x));
    let side = sub(sub(B, A), mul(u, dot(sub(B, A), u))); // the knee keeps pointing where it was drawn
    if (len(side) < 0.05) side = sub([1, 0, 0], mul(u, u[0]));
    extra.set(a, mm(between(sub(B, A), add(mul(u, x), mul(unit(side), y))), extra.get(a) ?? I3)); at = fk();
    const B2 = at.get(b)!.p; extra.set(b, mm(between(sub(at.get(name)!.p, B2), sub(add(A, mul(u, d)), B2)), extra.get(b) ?? I3)); at = fk();
  }
  return { at, missed };
}

// --- the author's lines ------------------------------------------------------------------------

const KINDS = ["limb", "ball", "box", "disc", "sheet", "spikes", "digits", "coat", "shell", "fan", "branch", "wing", "blade", "cloth", "hand", "foot", "torso", "arm", "leg", "head", "hair", "rock", "crystal", "rubble", "crack", "lathe", "panel", "strap", "wear", "muscle", "groove", "ridge", "foliage", "cover", "roots", "paw", "ear", "window", "door", "vent", "wheel", "dial", "tiles", "roof", "wall", "stairs", "column", "curtain", "cushion", "eye", "flesh", "body", "bone", "ribs", "mold", "hull", "dot", "line"] as const;
type Kind = (typeof KINDS)[number];
export interface SPoint { joint?: string; v: number[] }
export interface Shape3 { /** hull: which way is up on each section, edges, ends */ loft?: { up: V3[]; edge: number; cap: [number, number]; sharp?: boolean }; /** nothing lies beyond these faces through its middle */ clip?: V3[]; /** a thing of its own: never one skin with what it touches */ apart?: boolean; /** eye: the joint its upper lid hangs on */ lidOn?: string; /** hand: how far each finger is bent, the thumb last */ curls?: number[]; spreadSet?: boolean; /** mold: how far the skin is pushed out or in */ by?: number; /** walls, stairs, columns, hanging cloth, cushions */ arch?: { kind: string; build?: Mason["build"]; size?: [number, number]; gap?: number; rough?: number; holes: Hole[]; ring: number; up?: boolean; turned?: boolean; n: number; to: "x" | "z"; back?: boolean; flutes: number; tie: number; side: number; folds: number; cap: boolean }; /** a house roof instead of a box */ roof?: { form?: "gable" | "hip" | "shed"; ridge?: "x" | "z"; flare?: number; rows?: number; thick?: number; over?: number; done?: boolean; /** a gable wall ends before the eaves */ wall?: number }; /** thin skin light passes through: bright at its edges, dim in the middle, and what stands behind the figure shows */ veil?: boolean; /** lines from pole to pole of a ball or a turned form */ ribs?: number; /** limb: how much darker (and, as a veil, thinner) its end gets */ fade?: number; /** the same thing again: how many, how far apart, which are left out, which one this is */ again?: { n: [number, number]; by: V3; up: V3; skip: number[] }; index?: number; /** windows, doors, vents, wheels */ set?: { bars: [number, number]; form: string; lit: boolean; sill: boolean; teeth: number; face?: boolean; pair?: [number, number]; turned?: boolean }; /** wear: angles around the body, heights along it, and how much its left side is higher */ wrap?: { arc: [number, number]; span: [number, number]; rise: number }; /** line: light (or dark) on the side of it that faces away from the lamp */ lip?: number; /** outline and borders wander by so many pixels */ ragged?: number; /** leaves or cover: how its bundles look */ grow?: string; dense?: number; /** muscle: where along it it is thickest */ peak?: number; /** the hand of a small person */ mitt?: boolean; /** made things: what the author gave for a profile or an outline */ made?: Made; /** covers what is behind it but is not drawn: the head a hat is made for */ ghost?: boolean; /** line: so many pixels on, so many off */ dash?: [number, number]; /** what makes one torso, limb, face or head of hair differ from another */ body: Record<string, number>; ink: Record<string, string>; /** the form for people this bit belongs to */ of?: string; /** a foot or shoe */ tread?: boolean; /** limb of the body it is part of: limbs never melt into each other, arms not into the trunk either */ sep?: string; /** a line that only darkens what it crosses, by so many steps */ crease?: number; /** limb: ends in a straight edge instead of a dome (robe, sleeve, trouser leg) */ open?: boolean; /** cut with flat faces: a stone, a crystal, a box with beveled or slanted sides */ facet?: "rock" | "crystal" | "box"; sides: number; bevel: number; taper: number; seed: number; /** says nothing when it is out of sight */ quiet?: boolean; /** foot: what lies on the ground, and the heights between which a form exists */ sole: string; slab?: [number, number]; /** cloth: ripples across it and how deep they are */ folds: number; deep: number; /** hand: 0 open, 1 a fist */ grip: number; /** shell: bends with the body instead of keeping its form */ soft?: boolean; /** made by digits */ toe?: boolean; /** digits: how far each next one stands back */ stagger: number; /** coat: what stays free of it */ bare: { j?: string; l?: string; v?: number[] }[]; letter: string; kind: Kind; pts: SPoint[]; at?: string; blend?: number; cut: boolean; paint: boolean; on?: string; mirror: boolean; tilt: V3; round: number; step: number; dir: V3; thick: number; size: [number, number]; w: number; loose: boolean; r: number; n: number; len: number; spread: number; claw: string; lift: number; form: "hair" | "plate" | "bump"; pupil: string; trim: string; bands: number; ring: number; arc: number; axis: string; axisSet: boolean; rot?: M3; clear: boolean; dirSet: boolean; to: V3; toSet: boolean; cover: string; bone: string; tip: string; leaf: string; row: number; part: number; line: number; side: 0 | 1 | -1 }
export const isSculptLine = (t: string) => new RegExp(`^(\\S)\\s+(${KINDS.join("|")}|beams|fence)\\b`, "i").test(t);

interface Made { line: [number, number][]; holes: [number, number][][]; gaps: number[][]; bands: { c: string; y0: number; y1: number }[]; oval: number; curl: number[]; wave: number[]; lobes: number[]; seams: number; bend: number[]; puff: number; bevel: number; bow: number; sharp: boolean; face: string }
const MADE_KEYS = { lathe: "profile= thick= (0 = solid) oval= curl=SIDES,FRONT,BACK wave=N,HEIGHT lobes=N,DEPTH gap=[(ANGLE,WIDTH,TOP,LOW,ROUND)] band=[(LETTER,TOP,LOW)] seams=N ribs=N stitch=LETTER trim=LETTER w= lining=LETTER tilt= blend= ragged= · sharp (word)", panel: "shape= hole= thick= face=side|front|top bend=R or RA,RB puff= bevel= round= bow= vein=LETTER stitch=LETTER trim=LETTER w= tilt= blend= ragged= · sharp (word)", strap: "w= thick= on=LETTERS trim=LETTER stitch=LETTER" };
const FIT_KEYS = { window: "(PLACE,hw,hh) half sizes · dir=(x,y,z) where it looks (else the wall under it decides) frame=LETTER bars=NxM panes form=square|arch|round w= (frame) inside=LETTER (somebody behind some of them) · lit, sill (words)", door: "(PLACE,hw,hh) dir= frame=LETTER bars=NxM panels glass=LETTER (upper panels) knob=LETTER form=square|arch w= · lit, sill (words)", vent: "(PLACE,hw,hh) dir= frame=LETTER form=square|arch|round w=", wheel: "(PLACE,R,H) radius and half thickness · axis=z|x|y n=SPOKES (0 solid) rim=LETTER hub=LETTER gap=LETTER teeth=N", dial: "(PLACE,R,H) radius, and how far it stands off the wall · dir= time=HOUR,MINUTE rim=LETTER hand=LETTER n=MARKS", tiles: "(PLACE,hw,hh) half sizes of the area, only where the letter already is · dir= form=boards|square|checker|bricks|cobble size=WIDTH,LENGTH of one, turn=90 (they run the other way; dir=(0,1,0) for a floor, hw along x and hh along z), alt=LETTER (every second one)" };
const FLAT = new Set(["box", "disc", "sheet"]);
const isFit = (k: string) => (FITS as readonly string[]).includes(k);
/** Settings of the forms for people: a range, or one letter. */
const BODY: Partial<Record<Kind, Record<string, [number, number] | "letter">>> = {
  torso: { wide: [0.7, 2.2], waist: [0.4, 1.4], bust: [0, 1.5], belly: [0, 1.5], muscle: [0, 1.5], skirt: [0, 80], belt: "letter", hem: "letter", collar: "letter", hips: "letter", neck: "letter" },
  arm: { muscle: [0, 1.5], cuff: "letter", glove: "letter", sleeve: "letter", short: [0.15, 1], high: [0.1, 0.95], loose: [0, 1] }, leg: { muscle: [0, 1.5], cuff: "letter", boot: "letter", high: [0.1, 0.95], loose: [0, 1] },
  head: { jaw: [0, 1.5], nose: [0, 2.5], brow: [0, 2], chin: [-0.5, 1.5], ear: [0, 1], long: [0.7, 1.5], eye: "letter", white: "letter", brows: "letter", lips: "letter" },
  hair: { fringe: [0, 1], hat: [0, 1], vary: [0, 1] },
  eye: { iris: "letter", pupil: "letter", lid: "letter", glint: "letter", open: [0, 1], slant: [-45, 45], brow: [0, 1.5], wide: [0.25, 0.95] },
  flesh: { muscle: [0, 1.5], bone: [0, 1.5], edge: [0, 1] }, hand: { nail: "letter", bone: [0, 1.5] }, ribs: { wide: [0.3, 2], deep: [0.3, 2] },
  body: { wide: [0.4, 2.5], muscle: [0, 1.5], bone: [0, 1.5], ribs: [0, 14], spine: [0, 2], tuck: [0, 1], edge: [0, 1] }, hull: { edge: [0, 1], cap: [0, 2] },
};
/** Words that say what a line must touch; joins.ts reads them. */
export const JOINWORD = /\s(?:join|reach)(?:=\S+)?(?=\s|$)/gi;
function parse(l: SLine, part: number): Shape3 {
  const m = /^(\S)\s+([a-z]+)\s*(.*)$/i.exec(l.text.replace(JOINWORD, "")), kind = m?.[2].toLowerCase() as Kind;
  if (!m || !KINDS.includes(kind)) throw new ArtError(`line ${l.line}: "${l.text.slice(0, 40)}" is not a sculpt line`, { hint: `LETTER ${KINDS.join("|")} (points) [flags], joint NAME (x,y,z), or part NAME` });
  const o: Shape3 = { letter: m[1], kind, pts: [], cut: m[1] === ".", paint: false, mirror: false, tilt: [0, 0, 0], round: 0.8, step: 3, dir: [-0.5, 1, 0], thick: 0.45, size: [1, 1], w: 1, loose: false, r: 0.9, n: 4, len: 4, spread: 50, claw: "", lift: 0.35, form: "hair", pupil: "", trim: "", bands: 0, ring: 0, arc: 360, axis: "y", axisSet: false, sole: "", folds: 3, deep: 1, grip: 0.3, stagger: 0, bare: [], clear: false, dirSet: false, to: [0, 0, 0], toSet: false, cover: "", bone: "", tip: "", leaf: "", row: 0, sides: 0, bevel: 0, taper: 1, seed: 0, part, line: l.line, side: 0, body: {}, ink: {} };
  if (kind === "hair") { o.n = 16; o.dir = [-0.15, -1, 0]; }
  if (kind === "roots") { o.n = 5; o.len = 8; } if (kind === "paw") { o.n = 3; o.grow = "toes"; } if (kind === "ear") { o.len = 8; o.w = 2.5; o.dir = [-0.5, 0.8, 0.45]; } if (kind === "foliage") o.grow = "leaf"; if (kind === "cover") o.grow = "moss";
  if (kind === "rubble") o.n = 9; else if (kind === "crystal") { o.n = 1; o.spread = 35; } else if (kind === "crack") o.n = 2;
  if (kind === "limb") o.folds = 0; if (kind === "muscle") { o.n = 1; o.w = 0; } if (kind === "ribs") o.n = 7;
  if (isFit(kind)) { o.set = { bars: kind === "door" ? [1, 2] : [1, 1], form: "square", lit: false, sill: false, teeth: 0 }; o.w = 1; o.dir = [0, 0, 1]; if (kind === "wheel") { o.n = 0; o.axis = "z"; } if (kind === "dial") o.n = 0; }
  if (ARCH.has(kind)) { o.arch = { kind, holes: [], ring: 0, n: 0, to: "x", flutes: 0, tie: 0, side: 0, folds: 5, cap: true }; if (kind === "cushion") o.arch.n = 1; }
  let rest = m[3];
  if (kind === "lathe" || kind === "panel") { o.made = { line: [], holes: [], gaps: [], bands: [], oval: 1, curl: [], wave: [], lobes: [], seams: 0, bend: [], bow: 0, puff: 0, bevel: 0, sharp: false, face: "side" }; o.thick = kind === "lathe" ? 1.6 : 2; } else if (kind === "strap") { o.thick = 1; o.soft = true; o.w = 2; }
  if (kind === "wear") o.wrap = { arc: [0, 360], span: [0, 1], rise: 0 };
  const tuples = (v: string, n: number, word = false): string[][] => { const l = [...v.matchAll(/\(([^()]*)\)/g)].map((t) => t[1].split(",").map((q) => q.trim())); if (!l.length || l.some((t) => t.length < n || t.some((q, k) => (word && k === 0 ? q.length !== 1 : q === "" || Number.isNaN(Number(q)))))) throw new ArtError(`${kind}: "${v.slice(0, 40)}" is a list like [(${word ? "LETTER," : ""}${"N,".repeat(n - (word ? 1 : 0)).slice(0, -1)}), ...]`); return l; };
  const nums = (v: string, n: number[]) => { const q = v.replace(/[()]/g, "").split(/[,x]/).map(Number); if (q.some(Number.isNaN) || !n.includes(q.length)) throw new ArtError(`line ${l.line}: "${v}" needs ${n.join(" or ")} numbers`); return q; };
  rest = rest.replace(/(\w+)=(\([^)]*\)|\[[^\]]*\]|\S+)/g, (_, k: string, v: string) => {
    const M = o.made; if (M || kind === "strap") {
      const pairs = () => tuples(v, 2).map((t) => [+t[0], +t[1]] as [number, number]), some = (n: number[]) => nums(v, n);
      if (k === "stitch" || k === "lining" || (k === "vein" && kind === "panel")) { if (v.length !== 1) throw new ArtError(`line ${l.line}: ${k}= takes one letter`); o.ink[k] = v; return " "; }
      if (M && kind === "lathe") { if (k === "profile") { M.line = pairs(); return " "; } if (k === "oval") { M.oval = Math.max(0.2, Math.min(4, some([1])[0])); return " "; } if (k === "curl") { M.curl = some([1, 2, 3]); return " "; } if (k === "wave") { M.wave = some([2]); if (M.wave[0] % 1 || M.wave[0] < 1) throw new ArtError(`line ${l.line}: wave=${M.wave.join(",")}: the first number is how many waves go around (whole), the second how high they are in units`, M.wave[1] % 1 ? {} : { hint: `wave=${M.wave[1]},${M.wave[0]}?` }); return " "; } if (k === "lobes") { M.lobes = some([2]); M.lobes[1] = Math.max(0, Math.min(0.6, M.lobes[1])); return " "; } if (k === "gap") { M.gaps.push(...tuples(v, 4).map((t) => t.map(Number))); return " "; } if (k === "band") { M.bands.push(...tuples(v, 3, true).map((t) => ({ c: t[0], y0: +t[1], y1: +t[2] }))); return " "; } if (k === "seams") { M.seams = Math.max(0, Math.min(24, Math.round(some([1])[0]))); return " "; } }
      if (M && kind === "panel") { if (k === "shape") { M.line = pairs(); return " "; } if (k === "hole") { M.holes.push(pairs()); return " "; } if (k === "face") { if (!["side", "front", "top"].includes(v)) throw new ArtError(`line ${l.line}: a panel's face is side, front or top`); M.face = v; return " "; } if (k === "bend") { M.bend = some([1, 2]); return " "; } if (k === "bow") { M.bow = some([1])[0]; return " "; } if (k === "puff" || k === "bevel") { M[k] = Math.max(0, some([1])[0]); return " "; } }
      if (!["at", "blend", "ragged", "tilt", "round", "thick", "w", "trim", "ring", "arc", "axis", "on", "row", "by", "up", "skip", ...(kind === "lathe" ? ["ribs"] : [])].includes(k)) throw new ArtError(`line ${l.line}: ${kind} has no ${k}=`, { hint: MADE_KEYS[kind as keyof typeof MADE_KEYS] });
    }
    if (o.wrap) { if (k === "arc" || k === "span") { const q = nums(v, [2]); if (k === "arc" && q[1] <= q[0]) q[1] += 360; if (k === "span" && q[1] < q[0]) q.reverse(); o.wrap[k] = [q[0], q[1]]; return " "; } if (k === "rise") { o.wrap.rise = nums(v, [1])[0]; return " "; } if (!["on", "trim", "at", "row", "by", "up", "skip"].includes(k)) throw new ArtError(`line ${l.line}: wear has no ${k}=`, { hint: "arc=FROM,TO (degrees around the body: 0 front, 90 its own left, 180 back) span=LOW,HIGH (0 = first joint, 1 = second, beyond is allowed) rise=N on=LETTERS trim=LETTER" }); }
    if (k === "ribs" && (kind === "ball" || kind === "lathe")) { o.ribs = Math.max(0, Math.min(48, Math.round(nums(v, [1])[0]))); return " "; }
    if (k === "fade" && kind === "limb") { o.fade = Math.max(0, Math.min(1, nums(v, [1])[0])); return " "; }
    if (k === "row") { const q = nums(v, [1, 2]).map((t) => Math.max(1, Math.min(40, Math.round(t)))); o.again = { by: [0, 0, 0], up: [0, 0, 0], skip: [], ...o.again, n: [q[0], q[1] ?? 1] }; return " "; }
    if (k === "by" && kind === "mold") { o.by = nums(v, [1])[0]; return " "; }
    if (k === "by" || k === "up" || k === "skip") { const q = v.replace(/[\[\]()]/g, "").split(",").map(Number); if (q.some(Number.isNaN) || (k !== "skip" && q.length !== 3)) throw new ArtError(`line ${l.line}: ${k === "skip" ? "skip=[3,7] leaves out the third and the seventh" : `${k}=(x,y,z) is the way from one to the next`}`); o.again = { n: [1, 1], by: [0, 0, 0], up: [0, 0, 0], skip: [], ...o.again, ...(k === "skip" ? { skip: q } : { [k]: q as V3 }) }; return " "; }
    if (o.arch) { const A = o.arch, one = (lo: number, hi: number) => { const q = nums(v, [1])[0]; if (q < lo || q > hi) throw new ArtError(`line ${l.line}: ${k} is a number from ${lo} to ${hi}`); return q; };
      if (["frame", "glass", "leaf", "knob", "tread"].includes(k)) { if (v.length !== 1) throw new ArtError(`line ${l.line}: ${k}= takes one letter`); o.ink[k] = v; return " "; }
      if (kind === "wall") {
        if (k === "build") { if (!(BUILDS as readonly string[]).includes(v)) throw new ArtError(`line ${l.line}: a wall is built of ${BUILDS.join(", ")}, not "${v}"`); A.build = v as Mason["build"]; return " "; }
        if (k === "size") { const q = nums(v, [1, 2]); A.size = [Math.max(1.5, q[0]), Math.max(1.5, q[1] ?? q[0])]; return " "; }
        if (k === "gap") { A.gap = one(0, 6); return " "; } if (k === "rough") { A.rough = one(0, 6); return " "; } if (k === "ring") { A.ring = one(0, 20); return " "; }
        if (k === "run") { if (v !== "up" && v !== "along") throw new ArtError(`line ${l.line}: run is up or along`); A.up = v === "up"; return " "; } if (k === "turn") { A.turned = one(-360, 360) % 180 !== 0; return " "; }
        if (k === "holes") { const t = [...v.matchAll(/\(([^()]*)\)/g)].map((q) => q[1].split(",").map((w) => w.trim())); if (!t.length) throw new ArtError(`line ${l.line}: holes=[(ALONG,BOTTOM,HALF_WIDTH,HEIGHT,FORM),...]`, { hint: "ALONG from the middle of the wall, BOTTOM above its lower edge (0 = a doorway)" });
          for (const q of t) { const w = q.slice(0, 4).map(Number), form = q[4] ?? "square"; if (w.length < 4 || w.some(Number.isNaN) || w[2] <= 0 || w[3] <= 0 || !(HOLES as readonly string[]).includes(form)) throw new ArtError(`line ${l.line}: the opening (${q.join(",")}) is not (ALONG,BOTTOM,HALF_WIDTH,HEIGHT,FORM)`, { hint: `forms: ${HOLES.join(", ")}` }); A.holes.push({ a: w[0], b: w[1], w: w[2], h: w[3], form: form as Hole["form"] }); } return " "; }
        if (k === "bars") { const q = nums(v, [1, 2]); o.set = undefined; o.size = [Math.max(1, Math.round(q[0])), Math.max(1, Math.round(q[1] ?? 1))]; return " "; }
      }
      if (kind === "stairs") { if (k === "n") { A.n = Math.round(one(1, 40)); return " "; } if (k === "to") { if (!/^-?[xz]$/.test(v)) throw new ArtError(`line ${l.line}: stairs rise to=x, -x, z or -z`); A.to = v.slice(-1) as "x"; A.back = v[0] === "-"; return " "; } }
      if (kind === "column") { if (k === "form") { if (v !== "round" && v !== "square") throw new ArtError(`line ${l.line}: a column is round or square`); o.leaf = v; return " "; } if (k === "flutes") { A.flutes = Math.round(one(0, 24)); return " "; } if (k === "cap") { A.cap = v !== "none"; return " "; } }
      if (kind === "curtain") { if (k === "folds") { A.folds = one(1, 14); return " "; } if (k === "tie") { A.tie = one(0, 1); return " "; } if (k === "side") { A.side = one(-1, 1); return " "; } if (k === "turn") { A.turned = one(-360, 360) % 180 !== 0; return " "; } }
      if (k === "seed") { o.seed = Math.round(nums(v, [1])[0]); return " "; }
      if (!["at", "blend", "tilt", "round", "trim", "w", "thick"].includes(k)) throw new ArtError(`line ${l.line}: ${kind} has no ${k}=`, { hint: ARCH_KEYS[kind] });
    }
    if (o.set) { const T = o.set;
      if (["frame", "glass", "inside", "knob", "hub", "rim", "gap", "hand", "alt"].includes(k)) { if (v.length !== 1) throw new ArtError(`line ${l.line}: ${k}= takes one letter`); o.ink[k] = v; return " "; }
      if (k === "bars" && kind !== "wheel") { const q = nums(v, [1, 2]); T.bars = [Math.max(1, Math.min(12, Math.round(q[0]))), Math.max(1, Math.min(12, Math.round(q[1] ?? 1)))]; return " "; }
      if (k === "time" && kind === "dial") { T.pair = nums(v.replace(":", ","), [2]) as [number, number]; return " "; }
      if (k === "size" && kind === "tiles") { const q = nums(v, [1, 2]).map((t) => Math.max(1, t)); T.pair = [q[0], q[1] ?? q[0]]; return " "; }
      if (k === "turn" && kind === "tiles") { T.turned = nums(v, [1])[0] % 180 !== 0; return " "; }
      if (k === "n" && kind === "dial") { o.n = Math.max(0, Math.min(24, Math.round(nums(v, [1])[0]))); return " "; }
      if (k === "form" && kind === "tiles") { if (!["boards", "square", "checker", "bricks", "cobble"].includes(v)) throw new ArtError(`line ${l.line}: tiles form is boards, square, checker, bricks or cobble, not "${v}"`); T.form = v; return " "; }
      if (k === "form" && kind !== "wheel" && kind !== "dial") { if (!["square", "arch", "round"].includes(v)) throw new ArtError(`line ${l.line}: ${kind} form is square, arch or round, not "${v}"`); T.form = v; return " "; }
      if (k === "teeth" && kind === "wheel") { T.teeth = Math.max(0, Math.min(40, Math.round(nums(v, [1])[0]))); return " "; }
      if (k === "n" && kind === "wheel") { o.n = Math.max(0, Math.min(24, Math.round(nums(v, [1])[0]))); return " "; }
      if (!["at", "w", "dir", "seed", "ring", "arc", "axis", "tilt"].includes(k)) throw new ArtError(`line ${l.line}: ${kind} has no ${k}=`, { hint: FIT_KEYS[kind as keyof typeof FIT_KEYS] }); if (k === "seed") { o.seed = Math.round(nums(v, [1])[0]); return " "; }
    }
    if (k === "dash" && kind === "line") { const q = nums(v, [1, 2]); o.dash = [Math.max(1, q[0]), Math.max(1, q[1] ?? q[0])]; return " "; }
    const B = BODY[kind]?.[k]; if (B === "letter") { if (v.length !== 1) throw new ArtError(`line ${l.line}: ${k}= takes one letter`); o.ink[k] = v; return " "; }
    if (B) { const q = nums(v, [1])[0]; if (q < B[0] || q > B[1]) throw new ArtError(`line ${l.line}: ${k} is a number from ${B[0]} to ${B[1]}`); o.body[k] = q; return " "; }
    if (k === "curl" && kind === "hand") { o.curls = v.replace(/[()]/g, "").split(",").map(Number); if (o.curls.some((q) => !(q >= -0.2 && q <= 1))) throw new ArtError(`line ${l.line}: curl=(FIRST,SECOND,...,THUMB) bends each finger by itself, 0 straight to 1 closed`); return " "; }
    if (k === "blink" && kind === "eye") { o.lidOn = v.toLowerCase(); return " "; }
    if (k === "form" && kind === "eye") { if (!["round", "slit", "bar"].includes(v)) throw new ArtError(`line ${l.line}: an eye has a round, slit or bar pupil, not "${v}"`); o.leaf = v; return " "; }
    if (k === "at") o.at = v.toLowerCase(); else if (k === "on") o.on = v.replace(/,/g, ""); else if (k === "blend") o.blend = nums(v, [1])[0]; else if (k === "tilt") { const q = nums(v, [1, 3]); o.tilt = [q[0], q[1] ?? 0, q[2] ?? 0]; }
    else if (k === "round") o.round = nums(v, [1])[0]; else if (k === "step") o.step = Math.max(1, nums(v, [1])[0]); else if (k === "dir") { o.dir = nums(v, [3]) as V3; o.dirSet = true; } else if (k === "thick" && kind !== "roof") o.thick = nums(v, [1])[0];
    else if (k === "size") { const q = nums(v, [1, 2]); o.size = [q[0], q[1] ?? q[0]]; } else if (k === "w") o.w = nums(v, [1])[0]; else if (k === "r") o.r = nums(v, [1])[0]; else if (k === "to") { o.to = nums(v, [3]) as V3; o.toSet = true; }
    else if (k === "form" && (kind === "wing" || kind === "blade")) { const all = kind === "wing" ? ["feather", "membrane"] : ["leaf", "spade", "arrow", "fin", "sword"]; if (!all.includes(v)) throw new ArtError(`line ${l.line}: ${kind} form is ${all.join(", ")}, not "${v}"`); o.leaf = v; }
    else if (k === "n") o.n = Math.max(1, Math.min(24, Math.round(nums(v, [1])[0]))); else if (k === "len") o.len = nums(v, [1])[0]; else if (k === "spread") { o.spread = nums(v, [1])[0]; o.spreadSet = true; } else if (k === "lift") o.lift = nums(v, [1])[0];
    else if (k === "claw") { if (v.length !== 1) throw new ArtError(`line ${l.line}: claw= takes the letter of the claws`); o.claw = v; }
    else if (k === "pupil" || k === "trim" || k === "cover" || k === "bone" || k === "tip") { if (v.length !== 1) throw new ArtError(`line ${l.line}: ${k}= takes one letter`); o[k] = v; }
    else if (k === "form" && kind === "foot") { if (!["boot", "point", "bare"].includes(v)) throw new ArtError(`line ${l.line}: foot form is boot, point or bare, not "${v}"`); o.leaf = v; } else if (k === "sole" && kind === "foot") { if (v.length !== 1) throw new ArtError(`line ${l.line}: sole= takes one letter`); o.sole = v; }
    else if (k === "form" && kind === "hair") { if (!["head", "beard"].includes(v)) throw new ArtError(`line ${l.line}: hair form is head or beard, not "${v}"`); o.leaf = v; }
    else if (k === "form" && (kind === "foliage" || kind === "cover" || kind === "paw")) { const all: readonly string[] = kind === "foliage" ? LEAF_FORMS : kind === "cover" ? COVER_FORMS : ["pad", "hoof", "toes"]; if (!all.includes(v)) throw new ArtError(`line ${l.line}: ${kind} form is ${all.join(", ")}, not "${v}"`); o.grow = v; }
    else if (kind === "roof" && (k === "form" || k === "ridge" || k === "flare" || k === "rows" || k === "thick" || k === "over" || k === "gable" || k === "cap" || k === "gutter")) {
      const R = (o.roof ??= {}); if (k === "form") { if (!["gable", "hip", "shed"].includes(v)) throw new ArtError(`line ${l.line}: roof form is gable (two slopes), hip (four) or shed (one), not "${v}"`); R.form = v as "hip"; } else if (k === "ridge") { if (v !== "x" && v !== "z") throw new ArtError(`line ${l.line}: ridge=x or ridge=z: the axis the ridge runs along`); R.ridge = v; } else if (k === "flare") R.flare = Math.max(0, Math.min(1, nums(v, [1])[0])); else if (k === "gable" || k === "cap" || k === "gutter") { if (v.length !== 1) throw new ArtError(`line ${l.line}: ${k}= takes one letter`); o.ink[k] = v; } else R[k as "rows"] = Math.max(0, Math.min(20, nums(v, [1])[0]));
    }
    else if (k === "form") { if (v !== "hair" && v !== "plate" && v !== "bump") throw new ArtError(`line ${l.line}: form must be hair, plate or bump, not "${v}"`); o.form = v; }
    else if (k === "folds" && (kind === "cloth" || kind === "limb" || kind === "torso")) o.folds = Math.max(0, Math.min(kind === "limb" ? 24 : 12, nums(v, [1])[0])); else if (k === "deep" && (kind === "cloth" || kind === "limb")) o.deep = nums(v, [1])[0]; else if (k === "deep" && (kind === "groove" || kind === "ridge")) o.deep = Math.max(1, Math.min(3, Math.round(nums(v, [1])[0]))); else if (k === "peak" && kind === "muscle") o.peak = Math.max(0.1, Math.min(0.9, nums(v, [1])[0])); else if (k === "grip" && kind === "hand") o.grip = Math.max(0, Math.min(1, nums(v, [1])[0])); else if (k === "palm" && kind === "hand") o.to = nums(v, [3]) as V3;
    else if (k === "ragged") o.ragged = Math.max(0, Math.min(kind === "disc" ? 8 : 4, nums(v, [1])[0]));
    else if (k === "dense" && (kind === "foliage" || kind === "cover")) o.dense = Math.max(0, Math.min(1, nums(v, [1])[0]));
    else if (k === "cup" && kind === "ear") { if (v.length !== 1) throw new ArtError(`line ${l.line}: cup= takes the letter of its inside`); o.ink.cup = v; }
    else if (k === "bevel" && kind === "box") o.bevel = nums(v, [1])[0]; else if (k === "taper" && kind === "box") { o.taper = nums(v, [1])[0]; if (!(o.taper >= 0 && o.taper <= 1)) throw new ArtError(`line ${l.line}: taper is the width at the top, 0 to 1 of the width below (turn the box with tilt=180 to widen it upward)`); }
    else if (k === "sides" && (kind === "rock" || kind === "crystal" || kind === "rubble")) o.sides = Math.max(4, Math.min(24, Math.round(nums(v, [1])[0]))); else if (k === "seed" && ["rock", "crystal", "rubble", "crack", "hair"].includes(kind)) o.seed = Math.round(nums(v, [1])[0]);
    else if (k === "stagger") o.stagger = nums(v, [1])[0];
    else if (k === "bare") { if (kind !== "coat") throw new ArtError(`line ${l.line}: bare= belongs to a coat`); for (const t of v.replace(/^\[|\]$/g, "").match(/\([^)]*\)|[^,()]+/g) ?? []) { const q = t.replace(/[()]/g, "").split(","); if (t[0] !== "(") o.bare.push(t.length === 1 ? { l: t } : { j: t.toLowerCase() }); else { const n = q.slice(1).map(Number); if (q.length !== 5 || n.some(Number.isNaN)) throw new ArtError(`line ${l.line}: an area in bare= is (JOINT,dx,dy,dz,r), got "${t}"`); o.bare.push({ j: q[0].trim().toLowerCase(), v: n }); } } }
    else if (k === "bands") o.bands = nums(v, [1])[0]; else if (k === "arc") o.arc = nums(v, [1])[0]; else if (k === "ring") o.ring = Math.max(1, Math.min(32, Math.round(nums(v, [1])[0])));
    else if (k === "axis") { if (!/^[xyz]$/.test(v)) throw new ArtError(`line ${l.line}: axis is x, y or z`); o.axis = v; o.axisSet = true; }
    else throw new ArtError(`line ${l.line}: unknown setting ${k}=`, { hint: `at=JOINT blend= tilt=(swing,out,twist) on=LETTERS (paint) · limb: folds= deep= (a skirt or robe that falls in folds) · box: round= bevel= taper= · torso: wide= waist= bust= belly= muscle= hips=LETTER neck=LETTER belt=LETTER collar=LETTER skirt=LENGTH hem=LETTER folds= · arm, leg: muscle= cuff=LETTER glove=LETTER boot=LETTER high=0..1 sleeve=LETTER short=0..1 loose=0..1 · head: jaw= nose= brow= chin= dir= eye=LETTER white=LETTER brows=LETTER lips=LETTER ear=0|1 · hair: len= n= dir= fringe= vary= form=head|beard seed= · rock: sides= seed= · crystal: n= spread= sides= seed= · rubble: n= size=MIN,MAX seed= · crack: n= (branches) seed= w= · disc: axis= · sheet: thick= · spikes: step= dir=(x,y,z) r= · digits: n= len= spread= dir= stagger= claw=LETTER · coat: on=LETTERS len= w= step= dir= lift= form=hair|plate|bump pupil=LETTER bare=[JOINT,LETTER,(JOINT,dx,dy,dz,r)] · wear: arc=FROM,TO (degrees) span=LOW,HIGH rise= on= trim= · lathe: ${MADE_KEYS.lathe} · panel: ${MADE_KEYS.panel} · strap: ${MADE_KEYS.strap} · shell: on=LETTERS thick= trim=LETTER bands= dir= · fan: n= w= dir= to= · branch: n= len= dir= · wing: form=feather|membrane len= n= w= dir= to= cover=LETTER bone=LETTER tip=LETTER · blade: w= form=leaf|spade|arrow|fin|sword dir= · cloth: folds= deep= thick= dir= (across it) trim=LETTER w= (hem) · hand: dir= palm=(x,y,z) grip=0..1 len= · foot: len= (heel to toe) dir= form=boot|point|bare sole=LETTER · any: ring=N axis=x|y|z arc= · dot: size=WxH · line: w=` });
    return " ";
  });
  rest = rest.replace(/\(([^)]*)\)/g, (_, t: string) => {
    const q = t.split(",").map((v) => v.trim()), named = q.length > 0 && !/^[-+.\d]/.test(q[0]), v = (named ? q.slice(1) : q).map(Number);
    if (v.some(Number.isNaN)) throw new ArtError(`line ${l.line}: can't read the point (${t})`, { hint: "(x,y,z,radius), (JOINT,radius) or (JOINT,dx,dy,dz,radius)" });
    o.pts.push({ joint: named ? q[0].toLowerCase() : undefined, v }); return " ";
  });
  if (kind === "coat" && !/\bw=/.test(l.text)) o.w = 1.8;
  for (const f of rest.split(/\s+/).filter(Boolean)) { if (f === "mirror") o.mirror = true; else if (o.set && (f === "lit" || f === "sill") && (kind === "window" || kind === "door")) o.set[f] = true; else if (f === "veil") o.clear = o.veil = true; else if (f === "cut") o.cut = true; else if (f === "paint") o.paint = true; else if (f === "loose") o.loose = true; else if (f === "ghost" && kind !== "dot" && kind !== "line") o.ghost = true; else if (f === "sharp" && o.made) o.made.sharp = true; else if (f === "sharp" && kind === "hull") o.leaf = "sharp"; else if (f === "seam" && kind === "line") { o.crease = 2; o.quiet = true; } else if (f === "clear") o.clear = true; else if (f === "soft" && kind === "shell") o.soft = true; else if (f === "open" && kind === "limb") { if (o.pts.length < 2) throw new ArtError(`line ${l.line}: only a limb with two or more points can be open`); o.open = true; } else throw new ArtError(`line ${l.line}: unknown word "${f}"`, { hint: "flags: mirror, cut, paint, loose, clear; limb: open (a straight edge at its last point)" }); }
  if (o.made && o.made.line.length < (kind === "lathe" ? 2 : 3)) throw new ArtError(`line ${l.line}: ${kind === "lathe" ? "a lathe needs profile=[(RADIUS,HEIGHT),...] with two or more points" : "a panel needs shape=[(ACROSS,UP),...] with three or more points"}`, { hint: MADE_KEYS[kind as "lathe" | "panel"] });
  const need = { dial: [2, 5], tiles: [2, 5], window: [2, 5], door: [2, 5], vent: [2, 5], wheel: [2, 5], foliage: [1, 4], cover: [1, 4], roots: [1, 4], paw: [1, 4], ear: [0, 3], muscle: [0, 3], groove: [0, 3], ridge: [0, 3], wear: [0, 3], lathe: [0, 3], panel: [0, 3], strap: [0, 3], limb: [1, 4], ball: [1, 3, 4, 6], torso: [1, 4], arm: [1, 4], leg: [1, 4], head: [1, 4], hair: [1, 4], rock: [1, 3, 4, 6], crystal: [1, 4], rubble: [1, 4], crack: [0, 3], box: [3, 6], roof: [3, 6], wall: [3, 6], stairs: [3, 6], curtain: [3, 6], cushion: [3, 6], column: [2, 5], disc: [2, 5], sheet: [0, 3], spikes: [1, 4], digits: [1, 4], coat: [1, 4], eye: [1, 4], flesh: [1, 4], body: [1, 4], bone: [1, 4], ribs: [1, 4], mold: [1, 4], hull: [1, 3, 4, 6], shell: [1, 3, 4, 6], fan: [1, 4], branch: [1, 4], wing: [0, 3], blade: [0, 3], cloth: [1, 4], hand: [1, 4], foot: [1, 4], dot: [0, 3], line: [0, 3] }[kind], say = { hull: "one radius, or three numbers: how far the skin lies UP, DOWN and to EACH SIDE of that place (on upright parts the first is the back)", wall: "half sizes along x, y and z (the point is its middle, as with a box)", stairs: "half its width along x, its HEIGHT, half its width along z (the point is the middle of its foot)", column: "its radius and its HEIGHT (the point is the middle of its foot)", curtain: "half its width, its HEIGHT, and how deep its folds are (the point is the middle of its UPPER edge)", cushion: "half sizes along x, y and z", roof: "half its length along x, its HEIGHT, half its width along z (the point is the middle of its lower edge)", dial: "radius and how far it stands off", tiles: "half the width and half the height of the area", window: "half its width and half its height", door: "half its width and half its height", vent: "half its width and half its height", wheel: "radius and half thickness", foliage: "radius of the mass", cover: "radius of the patch", roots: "radius of the trunk", paw: "radius of the ankle", ear: "nothing more", muscle: "nothing more (r= is its thickness)", groove: "nothing more", ridge: "nothing more", wear: "nothing more", lathe: "nothing more", panel: "nothing more", strap: "nothing more", limb: "radius", ball: "radius or rx,ry,rz", torso: "half its depth there", arm: "radius", leg: "radius", head: "radius of the skull", hair: "radius of the skull under it", rock: "radius or rx,ry,rz", crystal: "radius", rubble: "radius of the area", crack: "nothing more", box: "half sizes hx,hy,hz", disc: "radius and half thickness", sheet: "nothing more", spikes: "length", digits: "radius of the foot or hand", coat: "radius of the area", eye: "radius of the eyeball", flesh: "how thick the limb is there (its radius)", body: "half its height there", bone: "radius of the knob at that end", ribs: "half the depth of the cage there", mold: "radius of the area", shell: "radius or rx,ry,rz of the area", fan: "length of the blade there", branch: "radius", wing: "nothing more", blade: "nothing more", cloth: "half its width there", hand: "half the width of the palm", foot: "radius of the ankle", dot: "nothing more", line: "nothing more" }[kind];
  const least = { dial: 1, tiles: 1, window: 1, door: 1, vent: 1, wheel: 1, foliage: 1, cover: 1, roots: 1, paw: 1, ear: 1, muscle: 2, groove: 2, ridge: 2, wear: 2, lathe: 1, panel: 1, strap: 2, limb: 1, ball: 1, torso: 2, arm: 3, leg: 3, head: 1, hair: 1, rock: 1, crystal: 2, rubble: 1, crack: 2, box: 1, roof: 1, wall: 1, stairs: 1, column: 1, curtain: 1, cushion: 1, disc: 1, sheet: 3, spikes: 2, digits: 1, coat: 0, eye: 1, flesh: 2, body: 2, bone: 2, ribs: 2, mold: 1, hull: 2, shell: 1, fan: 1, branch: 2, wing: 2, blade: 2, cloth: 2, hand: 1, foot: 1, dot: 1, line: 2 }[kind];
  if (o.pts.length < least && !o.pts.some((p) => isStar(p.joint))) throw new ArtError(`line ${l.line}: ${kind} needs at least ${least} point${least > 1 ? "s" : ""}`);
  for (const p of o.pts) {
    if (isStar(p.joint)) { if (![...need, ...(need.includes(1) ? [2, 5, ...(need.includes(3) ? [] : [3, 6])] : [])].includes(p.v.length)) throw new ArtError(`line ${l.line}: a chain point is (${p.joint}), (${p.joint},FIRST,LAST) (${p.joint},FIRST,MIDDLE,LAST) or (${p.joint},dx,dy,dz,FIRST,LAST) with ${say}`); continue; }
    const ok = p.joint ? need : ["foliage", "cover", "roots", "paw"].includes(kind) || kind === "limb" || kind === "spikes" || kind === "digits" || kind === "coat" || ["eye", "flesh", "body", "bone", "ribs", "mold"].includes(kind) || kind === "fan" || kind === "branch" || kind === "cloth" || kind === "hand" || kind === "foot" || kind === "crystal" || kind === "rubble" || kind === "torso" || kind === "arm" || kind === "leg" || kind === "head" || kind === "hair" ? [4] : kind === "ball" || kind === "hull" || kind === "rock" || kind === "shell" ? [4, 6] : kind === "box" || kind === "roof" || (ARCH.has(kind) && kind !== "column") ? [6] : kind === "column" ? [5] : kind === "disc" || isFit(kind) ? [5] : [3];
    if (!ok.includes(p.v.length)) throw new ArtError(`line ${l.line}: a ${kind} point is (x,y,z) or (JOINT) or (JOINT,dx,dy,dz), then ${say}`);
  }
  if (o.arch) { if (kind !== "column") { o.kind = "box"; o.round = 0; } else o.kind = "disc"; }
  if (kind === "mold" && !o.by) throw new ArtError(`line ${l.line}: mold needs by=: how far the skin is pushed out there, or in with a minus`);
  if (kind === "roof") { o.kind = "box"; o.facet = "box"; o.roof ??= {}; }
  return o;
}
/** Masses of leaves become clumps; a cover becomes an uneven patch of another color on the skin. */
function grown3(o: Shape3): Shape3[] {
  const pts = o.pts.flatMap((p, k): SPoint[] => { const R = p.v[p.v.length - 1], c = p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0], ball = (d: number[]): SPoint => ({ joint: p.joint, v: [c[0] + d[0], c[1] + d[1], c[2] + d[2], d[3], d[4], d[5]] }); return o.kind === "cover" ? [ball([0, 0, 0, R, R, R])] : clumps(R, o.line * 13 + k * 5 + o.seed, o.grow!).map(ball); });
  return [o.kind === "cover" ? { ...o, kind: "ball", paint: true, pts, ragged: o.ragged ?? Math.min(4, 1.2 + 0.2 * Math.max(...pts.map((p) => p.v[p.v.length - 1]))) } : { ...o, kind: "ball", pts, blend: o.blend ?? 0 }];
}
/** A foot that carries: flat on the ground, wider than the ankle, with toes in front that are not swallowed by it. */
function paw(o: Shape3, s: Sculpt): Shape3[] {
  const out: Shape3[] = [], F = unit(o.dirSet ? [o.dir[0], 0, o.dir[2]] : [1, 0, 0]), side: V3 = cross([0, 1, 0], F);
  for (const p of o.pts) {
    const r = p.v[p.v.length - 1], c = (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3, j = s.joints.find((q) => q.name === p.joint || q.name === `${p.joint}_l`), y = (j?.p[1] ?? 0) + c[1], h = y > r * 0.5 && y < r * 3 ? y : r * 1.1, nail = o.claw || o.letter, big = Math.min(h, r * 1.2);
    const at = (f: number, w: number, up: number, ...q: number[]): SPoint => ({ joint: p.joint, v: [...add(add(c, add(mul(F, f), mul(side, w))), [0, up - h, 0]), ...q] }), base = { ...o, toe: true, grow: undefined, claw: "", tilt: [0, (Math.atan2(-F[2], F[0]) * 180) / Math.PI, 0] as V3 };
    if (o.grow === "hoof") { out.push({ ...base, kind: "limb", pts: [at(0, 0, h, r), at(r * 0.25, 0, Math.max(big * 0.75, r * 1.2), r * 1.05)] }); for (const g of [-1, 1]) out.push({ ...base, letter: nail, kind: "box", facet: "box", bevel: 0.25, taper: 0.72, tilt: [0, 0, 0], pts: [at(r * 0.45, g * r * 0.52, big * 0.36, r * 1.05, big * 0.36, r * 0.46)], blend: 0 }); continue; }
    // one skin: a round heel as wide as the ankle that rises out of it, then the instep falls to the ball. Seen from behind the ball
    // stands above the heel: much wider than it, and the foot looks like a wedge
    const row = ([[-0.5, 0.78, 0.7], [-0.15, 0.95, 0.76], [0.3, 0.8, 0.82], [0.8, 0.5, 0.92], [1.12, 0.34, 0.86]] as const).map(([f, top, w]): SPoint => at(f * r, 0, big * top * 0.5, big * top * 0.5, big * top * 0.5 + 0.3, r * w));
    out.push({ ...base, tilt: [0, 0, 0], kind: "hull", pts: row, loft: { up: row.map(() => [0, 1, 0] as V3), edge: 0.2, cap: [0.75, 0.5] }, clip: undefined, blend: o.blend ?? r * 0.35 });
    if (h > big * 0.7) { const shin = [at(-r * 0.12, 0, big * 0.45, r * 0.72, r * 0.66, r * 0.56), at(0, 0, h, r * 0.9, r * 0.9, r * 0.86)]; out.push({ ...base, tilt: [0, 0, 0], kind: "hull", pts: shin, loft: { up: shin.map(() => F), edge: 0.45, cap: [0.6, 0.8] }, blend: o.blend ?? r * 0.4 }); }
    for (let i = 0; i < o.n; i++) {
      const f = o.n > 1 ? (i / (o.n - 1)) * 2 - 1 : 0, w = f * r * 0.78, q = Math.max(0.9, Math.min(r * 0.46, (r * 1.5) / o.n));
      if (o.grow === "pad") out.push({ ...base, letter: nail, kind: "ball", tilt: [0, 0, 0], pts: [at(r * (1.2 - 0.32 * f * f), w, q * 0.75, q * 0.55, q * 0.75, q * 0.8)], blend: 0 });
      else { const L = r * (0.95 - 0.2 * f * f) + (o.len === 4 ? 0 : o.len), b = r * 0.72 - (f + 1) * 0.5 * (o.n - 1) * o.stagger; out.push({ ...base, kind: "limb", pts: [at(b, w * 0.85, big * 0.62, q), at(b + L * 0.5, w, q * 1.35, q * 1.08), at(b + L, w * 1.08, q * 0.85, q * 0.85)], blend: 0.3 }); if (o.claw) out.push({ ...base, letter: o.claw, kind: "limb", pts: [at(b + L + q * 0.55, w * 1.08, q * 0.95, q * 0.6), at(b + L + q * 1.7, w * 1.1, 0.3, 0.3)], blend: 0 }); }
    }
  }
  return out;
}
/** An ear stands off the head: a leaf with a hollow of another color. */
function ear(o: Shape3): Shape3[] {
  const d = unit(o.dir), out3: V3 = unit(sub([0, 0.15, 1], mul(d, dot([0, 0.15, 1], d))));
  return o.pts.flatMap((p) => { const c = (p.v.length === 3 ? p.v : [0, 0, 0]) as V3, at = (t: number, z: number): SPoint => ({ joint: p.joint, v: add(add(c, mul(d, t * o.len)), mul(out3, z)) }), leaf = { ...o, kind: "blade" as Kind, leaf: "leaf", dir: cross(d, out3), dirSet: true, blend: 0 }; return [{ ...leaf, pts: [at(-0.08, 0), at(0.45, 1.6), at(1, 0.6)] }, ...(o.ink.cup ? [{ ...leaf, letter: o.ink.cup, w: Math.max(0.8, o.w * 0.52), pts: [at(0.14, 1.5), at(0.45, 2.7), at(0.82, 1.9)] }] : [])]; });
}
/** A muscle: thin where it starts and ends, thickest between; it sits on the body and keeps its own edge. */
function muscle(o: Shape3, s: Sculpt): Shape3[] {
  const at = (p: SPoint): { j: string; J: V3; p: V3 } => { const n = p.joint ?? o.at ?? s.joints[0].name, j = s.joints.find((q) => q.name === n) ?? s.joints.find((q) => q.name === `${n}_l`); if (!j) throw new ArtError(`line ${o.line}: there is no joint "${n}"`, { hint: `joints: ${s.joints.map((q) => q.name).join(", ")}` }); return { j: n, J: j.p, p: p.joint ? add(j.p, p.v.length ? (p.v as V3) : [0, 0, 0]) : (p.v as V3) }; };
  if (o.pts.length < 2 || o.pts.length > 3) throw new ArtError(`line ${o.line}: a muscle runs from (where it starts) to (where it ends), with one point between them if it bends`, { hint: "LETTER muscle (JOINT@DIR) (JOINT@DIR) r=THICKNESS [peak=0.4] [blend=]" });
  const q = o.pts.map(at), a = q[0], b = q[q.length - 1], t = o.peak ?? 0.4, mid = q.length === 3 ? q[1] : { j: a.j, J: a.J, p: add(a.p, mul(sub(b.p, a.p), t)) }, end = Math.max(0.4, o.r * 0.4), pt = (g: typeof a, r: number): SPoint => ({ joint: g.j, v: [...sub(g.p, g.J), r] });
  const one: Shape3 = { ...o, kind: "limb", pts: [pt(a, end), pt(mid, o.r), pt(b, end * 0.85)], blend: o.blend ?? 0.3 }; return o.w > 0 ? strands(one, o, s) : [one];
}
/** Toes and fingers: a fan of short limbs with a raised knuckle each, and a claw in its own letter. */
function digits(o: Shape3): Shape3[] {
  const D = unit(o.dirSet ? o.dir : [1, 0, 0]), up = cross([0, 0, 1], D), out: Shape3[] = [];
  for (const p of o.pts) {
    const r = p.v[p.v.length - 1], c: V3 = p.v.length === 4 ? [p.v[0], p.v[1], p.v[2]] : [0, 0, 0], toe = Math.max(0.8, Math.min(r * 0.62, (r * 1.75) / o.n));
    for (let i = 0; i < o.n; i++) {
      const f = o.n > 1 ? (i / (o.n - 1)) * 2 - 1 : 0, a = f * o.spread * 0.5 * RAD, d: V3 = add(mul(D, Math.cos(a)), [0, 0, Math.sin(a)]), b = add(add(c, [0, 0, f * (r - toe * 0.6)]), mul(D, -(f + 1) * 0.5 * (o.n - 1) * o.stagger)), L = o.len * (1 - 0.18 * f * f);
      const at = (t: number, u: number, q: number): SPoint => ({ joint: p.joint, v: [...add(add(b, mul(d, t)), mul(up, u)), q] });
      out.push({ ...o, toe: true, kind: "limb", pts: [at(0, 0, toe), at(L * 0.5, toe * 0.45, toe), at(L, -toe * 0.25, toe * 0.8)], blend: o.blend ?? 0.35 });
      if (o.claw) out.push({ ...o, toe: true, letter: o.claw, kind: "limb", pts: [at(L + toe * 0.3, toe * 0.1, Math.max(0.6, toe * 0.55)), at(L + toe * 1.7, -toe * 0.75, 0.3)], blend: 0 });
    }
  }
  return out;
}
/** Heel, instep, ball and toe in one flowing form with a flat sole. The sole lies on the ground if the ankle is where it should be above it. */
function foot(o: Shape3, s: Sculpt): Shape3[] {
  const out: Shape3[] = [], F = unit(o.dirSet ? [o.dir[0], 0, o.dir[2]] : [1, 0, 0]), legs = s.parts.flatMap((p) => p.lines.map((l) => /^\S\s+leg\s+.*\(([^,()]+),[^()]*\)[^()]*$/.exec(l.text)?.[1].trim())).filter(Boolean);
  for (const p of o.pts) {
    if (legs.includes(p.joint)) { out.push(...shoe(o, p, s, F)); continue; }
    const r = p.v[p.v.length - 1], c = (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3, j = s.joints.find((q) => q.name === p.joint || q.name === `${p.joint}_l`), y = (j?.p[1] ?? 0) + c[1], h = y > r * 0.9 && y < r * 3.2 ? y : r * 1.5, L = o.len === 4 ? r * 4.4 : o.len, form = o.leaf || "boot", lo = c[1] - h;
    const at = (f: number, up: number, q: number): SPoint => { const v: V3 = add(c, mul(F, f * L)); return { joint: p.joint, v: [v[0], lo + up, v[2], q] }; }, k = o.blend ?? r * 0.45, m = Math.min(h, r * 1.9);
    const chains = (g: number): SPoint[][] => [
      [at(0, h, r + g), at(0.2, m * 0.8, r * 0.88 + g), at(0.4, m * 0.5, r * 0.74 + g), ...(form === "point" ? [at(0.58, r * 0.45, r * 0.5 + g), at(0.8, r * 0.22, r * 0.16 + g)] : [at(0.55, r * 0.52, r * 0.66 + g), at(0.68, r * 0.36, r * 0.5 + g)])],
      [at(0, h, r * 0.95 + g), at(-0.09, h * 0.5, r * 0.82 + g), at(-0.12, r * 0.5, r * 0.76 + g)],
      [at(-0.12, r * 0.5, r * 0.76 + g), at(0.18, r * 0.42, r * (form === "bare" ? 0.5 : 0.7) + g), at(0.5, r * 0.45, r * 0.7 + g)]];
    const thin = o.sole ? Math.max(1, r * 0.32) : 0; for (const pts of chains(0)) out.push({ ...o, kind: "limb", pts, blend: k, slab: [lo + thin * 0.8, 1e6] });
    if (o.sole) for (const pts of chains(0.35).slice(form === "bare" ? 2 : 0)) out.push({ ...o, kind: "limb", letter: o.sole, pts, blend: 0, slab: [lo, lo + thin] });
  }
  return out;
}
const restAt = (p: SPoint, s: Sculpt): V3 => { const j = p.joint ? s.joints.find((q) => q.name === p.joint || q.name === `${p.joint}_l`) : undefined, c = (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3; return j ? add(j.p, c) : c; };
const offs = (p: SPoint): V3 => (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3, radius = (p: SPoint) => p.v[p.v.length - 1];
/** Pelvis, belly, rib cage and the line of the shoulders: wider than deep, narrow at the waist, each leaning with its own part of the spine. */
function torso(o: Shape3, s: Sculpt): Shape3[] {
  if (o.pts.length > 4) throw new ArtError(`line ${o.line}: torso (HIP,R) (CHEST,R) [(NECK,R)], or (HIP,R) (WAIST,R) (CHEST,R) (NECK,R)`);
  const b = { wide: 1.3, waist: 0.8, bust: 0, belly: 0, muscle: 0.5, skirt: 0, ...o.body }, P = o.pts, H = P[0], C = P.length === 4 ? P[2] : P[1], N = P.length > 2 ? P[P.length - 1] : undefined, rh = radius(H), rc = radius(C), h = restAt(H, s), c = restAt(C, s), w = P.length === 4 ? restAt(P[1], s) : add(mul(h, 0.55), mul(c, 0.45)), W = P.length === 4 ? P[1] : undefined, k = o.blend ?? Math.max(1.2, rc * 0.45), out: Shape3[] = [];
  const lean = (d: V3) => (Math.atan2(-d[0], d[1]) / Math.PI) * 180, axes = (a: number): [V3, V3] => [[Math.cos(a * RAD), Math.sin(a * RAD), 0], [-Math.sin(a * RAD), Math.cos(a * RAD), 0]], th = lean(sub(w, h)) * 0.6, tc = lean(sub(c, w)), [hx, hy] = axes(th), [cx, cy] = axes(tc);
  const blob = (q: SPoint, X: V3, Y: V3, x: number, y: number, z: number, r: V3, t: number, bl = k, c0 = o.letter) => out.push({ ...o, kind: "ball", letter: c0, pts: [{ joint: q.joint, v: [...add(offs(q), add(add(mul(X, x), mul(Y, y)), [0, 0, z])), ...r] }], tilt: [t, 0, 0], blend: bl });
  blob(H, hx, hy, 0, 0, 0, [rh * 0.92, rh * 0.86, rh * b.wide * 0.94], th, k, o.ink.hips); if (!(b.skirt && tiny(s))) for (const g of [1, -1]) blob(H, hx, hy, -rh * 0.36, -rh * 0.32, g * rh * b.wide * 0.42, [rh * 0.66, rh * 0.7, rh * 0.52], th, k, o.ink.hips);
  const rw = W ? radius(W) : ((rh + rc) / 2) * b.waist, mid: SPoint = W ?? { joint: H.joint, v: [...add(offs(H), sub(w, h)), rw] }; blob(mid, hx, hy, rw * (0.08 + 0.34 * b.belly), -rw * 0.2 * b.belly, 0, [rw * (0.96 + 0.3 * b.belly), Math.max(rw * 0.8, len(sub(c, h)) * 0.4), rw * b.wide * (0.94 + 0.16 * b.belly)], (th + tc) / 2);
  blob(C, cx, cy, rc * 0.04, 0, 0, [rc, rc * 1.18, rc * b.wide], tc); blob(C, cx, cy, -rc * 0.12, rc * 0.72, 0, [rc * 0.66, rc * 0.5, rc * b.wide * 1.02], tc);
  for (const g of [1, -1]) { if (b.bust > 0) blob(C, cx, cy, rc * (0.62 + 0.16 * b.bust), -rc * 0.02, g * rc * b.wide * 0.4, [rc * (0.36 + 0.2 * b.bust), rc * (0.4 + 0.14 * b.bust), rc * 0.48], tc, k * 0.5); else blob(C, cx, cy, rc * 0.52, rc * 0.3, g * rc * b.wide * 0.42, [rc * (0.42 + 0.12 * b.muscle), rc * 0.46, rc * b.wide * 0.42], tc, k * (0.75 - 0.4 * Math.min(1, b.muscle))); }
  const beltAt = 0.62, rim = (y: number, q: number): SPoint => ({ joint: H.joint, v: [...add(offs(H), mul(hy, y)), q] }), girth = (rh * 0.55 + rw * 0.45) * (0.5 + 0.5 * b.wide) * 0.97;
  if (b.skirt) { const L = b.skirt, y0 = rh * beltAt; out.push({ ...o, kind: "limb", pts: [rim(y0 + rh * 0.2, girth * 0.96), rim(y0 - Math.min(L * 0.35, rh), rh * (0.55 + 0.5 * b.wide)), rim(y0 - L, rh * (0.6 + 0.5 * b.wide) + L * 0.16)], blend: 0.8, folds: o.folds === 3 ? 8 : o.folds, open: true });
    // it lies on the thighs and goes with them, so no knee comes through it
    for (const g of s.parts.flatMap((p) => p.lines)) { const t = /^\S\s+leg\s+\((.*?)\)\s*\((.*?)\)/.exec(g.text); if (!t) continue; const pt = (q: string): SPoint => { const v = q.split(","); return { joint: v[0].trim(), v: v.slice(1).map(Number) }; }, A = pt(t[1]), a = restAt(A, s), B = pt(t[2]), u = sub(restAt(B, s), a), l = len(u) || 1, T = Math.min(0.97, Math.max(0.15, (L - y0 + (h[1] - a[1])) / l)), r = (q: number) => radius(A) + (Math.max(radius(B), radius(A) * 0.75) - radius(A)) * q; if (A.v.some(Number.isNaN)) continue; const near = s.joints.find((j) => j.name === A.joint)?.parent; if (near !== H.joint && A.joint !== H.joint) continue;
      const q = (f: number, k: number): SPoint => ({ joint: A.joint, v: [...add(offs(A), mul(u, f)), r(f) * k] }); out.push({ ...o, kind: "limb", pts: [q(0, 1.1), q(T * 0.5, 1.17), q(T, 1.3)], blend: 1.6, folds: 0, open: true }); } }
  if (b.skirt && o.ink.hem) { const L = b.skirt, r = rh * (0.6 + 0.5 * b.wide) + L * 0.16; out.push({ ...o, kind: "ball", letter: o.ink.hem, pts: [{ joint: H.joint, v: [...add(offs(H), mul(hy, rh * beltAt - L + 0.3 / s.scale)), r * 1.05, Math.max(0.75 / s.scale, L * 0.045), r * 1.05] }], tilt: [th, 0, 0], blend: 0, round: 0.7 }); }
  if (o.ink.belt) out.push({ ...o, kind: "ball", letter: o.ink.belt, pts: [{ joint: H.joint, v: [...add(offs(H), mul(hy, rh * beltAt)), (rh * 0.5 + rw * 0.5) * 1.1 * (b.skirt ? 0 : 1) + (b.skirt ? girth * 1.12 : 0), Math.max(1.3, rc * 0.17), Math.max(girth, (rh * 0.5 + rw * 0.5) * b.wide * 1.02) * (b.skirt ? 1.12 : 1)] }], tilt: [th, 0, 0], blend: 0, round: 0.6 });
  if (o.ink.collar && N) { const rn = radius(N), y = rc * 1.12; out.push({ ...o, kind: "ball", letter: o.ink.collar, pts: [{ joint: C.joint, v: [...add(offs(C), add(mul(cx, -rc * 0.02), mul(cy, y))), rn * 1.75, Math.max(1.3, rn * 0.55), rn * 1.9] }], tilt: [tc - 8, 0, 0], blend: 0 }); }
  if (N) { const rn = radius(N), base = add(offs(C), add(mul(cx, -rc * 0.1), mul(cy, rc * 0.95))); out.push({ ...o, kind: "limb", letter: o.ink.neck ?? o.letter, pts: [{ joint: C.joint, v: [...base, rn * (o.ink.neck ? 1.1 : 1.35)] }, { joint: N.joint, v: [...offs(N), rn] }], blend: k * 0.7 }); for (const g of [1, -1]) out.push({ ...o, kind: "limb", pts: [{ joint: C.joint, v: [...add(offs(C), add(mul(cy, rc * 0.82), [0, 0, g * rc * b.wide * 0.86])), rc * 0.24] }, { joint: C.joint, v: [...add(base, mul(cy, rn * (o.ink.neck ? 0.25 : 1))), rn * 0.8] }], blend: k }); }
  return out;
}
/** Arms and legs are not tubes: thigh forward, calf back, narrow over the joints, the bones between them a little bent. */
function bones(o: Shape3, s: Sculpt): Shape3[] {
  if (o.pts.length !== 3) throw new ArtError(`line ${o.line}: ${o.kind} takes three points: ${o.kind === "arm" ? "(SHOULDER,R) (ELBOW,R) (WRIST,R)" : "(HIP,R) (KNEE,R) (ANKLE,R)"}`);
  const [A, B, C] = o.pts, a = restAt(A, s), b = restAt(B, s), c = restAt(C, s), [r0, r1, r2] = o.pts.map(radius), m = o.body.muscle ?? 0.5, leg = o.kind === "leg", k = o.blend ?? Math.max(0.8, r1 * 0.45), u = sub(b, a), v = sub(c, b), out: Shape3[] = [];
  const front = (d: V3): V3 => { const n = unit(d), x: V3 = [1, 0, 0], q = sub(x, mul(n, dot(x, n))); return len(q) > 0.3 ? unit(q) : unit(sub([0, 1, 0], mul(n, n[1]))); }, fu = front(u), fv = front(v);
  const on = (q: SPoint, d: V3, t: number, f: V3, out: number, r: number): SPoint => ({ joint: q.joint, v: [...add(offs(q), add(mul(d, t), mul(f, out))), r] }), L = (pts: SPoint[], bl = k) => out.push({ ...o, kind: "limb", pts, blend: bl });
  // a joint has an outside, where the bone shows, and an inside, where skin and cloth fold
  const nu = unit(u), nv = unit(v), turn = sub(nu, nv), bent = len(turn), F1 = leg ? fu : mul(fu, -1), out1 = bent > 0.35 ? unit(add(mul(unit(turn), Math.min(1, bent)), mul(F1, Math.max(0, 0.6 - bent)))) : F1, S = s.scale;
  const seam = (Q: SPoint, at: V3, dir: V3, r: number, depth = 1) => { if (r * S < 2) return; for (const g of [1, -1]) { const z: V3 = [0, 0, g]; out.push({ ...o, kind: "line", quiet: true, crease: depth, w: 1, pts: [add(at, add(mul(dir, r * 1.02), mul(z, r * 0.2))), add(at, add(mul(dir, r * 0.72), mul(z, r * 0.75))), add(at, add(mul(dir, r * 0.1), mul(z, r * 1.02)))].map((p) => ({ joint: Q.joint, v: add(offs(Q), p) })) }); } };
  const knob = (d: V3, x: number, r: number, long: number, bl: number) => { const t = unit(sub(nv, mul(d, dot(nv, d)))); out.push({ ...o, kind: "limb", pts: [{ joint: B.joint, v: [...add(offs(B), add(mul(d, x), mul(t, -long))), r] }, { joint: B.joint, v: [...add(offs(B), add(mul(d, x), mul(t, long))), r * 0.88] }], blend: bl }); };
  if (leg) {
    const thin = o.ink.boot ? 0.72 : 0.86;
    L([on(A, u, 0, fu, 0, r0 * 0.96), on(A, u, 0.32, fu, r0 * 0.12, r0 * (0.86 + 0.1 * m)), on(A, u, 0.8, fu, r1 * 0.1, r1 * 0.92), on(A, u, 1, fu, 0, r1 * 0.84)]);
    L([on(B, v, 0, fv, 0, r1 * 0.84), on(B, v, 0.13, fv, -r1 * 0.08, r1 * 0.82), on(B, v, 0.3, fv, -r1 * (0.16 + 0.18 * m), r1 * (0.86 + 0.12 * m)), on(B, v, 0.68, fv, -r2 * 0.12, (r1 * 0.24 + r2 * 0.66) * (o.ink.boot ? 0.9 : 1)), on(B, v, 0.9, fv, 0, r2 * thin), on(C, v, 0, fv, 0, r2 * thin)], r1 * 0.22);
    knob(out1, r1 * 0.36, r1 * 0.58, r1 * 0.3, r1 * 0.3);
    if (m > 0.2) { L([on(A, u, 0.18, fu, r0 * 0.3, r0 * 0.5), on(A, u, 0.5, fu, r0 * (0.22 + 0.16 * m), r0 * 0.54), on(A, u, 0.78, fu, r1 * 0.3, r1 * 0.5)], k * 0.8); if (!o.ink.boot) L([on(B, v, 0.12, fv, -r1 * 0.26, r1 * 0.46), on(B, v, 0.29, fv, -r1 * (0.32 + 0.3 * m), r1 * 0.6), on(B, v, 0.52, fv, -r2 * 0.42, r2 * 0.6)], k * 0.7); }
    seam(B, [0, 0, 0], mul(out1, -1), r1 * 0.9, 2); seam(B, mul(nv, r1 * 0.7), out1, r1 * 0.95);
  } else {
    const side = a[2] > 0.5 ? 1 : a[2] < -0.5 ? -1 : 0; out.push({ ...o, kind: "ball", pts: [{ joint: A.joint, v: [...add(offs(A), [0, -r0 * 0.16, side * r0 * 0.1]), r0 * (1.0 + 0.1 * m), r0 * (1.14 + 0.12 * m), r0 * 1.0] }], blend: k * 0.8 });
    L([on(A, u, 0, fu, 0, r0 * 0.84), on(A, u, 0.45, fu, r0 * 0.12 * m, r0 * (0.74 + 0.14 * m)), on(A, u, 0.82, fu, 0, r1 * 0.84), on(A, u, 1, fu, 0, r1 * 0.78)]);
    L([on(B, v, 0, fv, 0, r1 * 0.78), on(B, v, 0.2, fv, r1 * 0.06, r1 * (0.98 + 0.14 * m)), on(B, v, 0.42, fv, r1 * 0.04, r1 * (0.9 + 0.1 * m)), on(B, v, 0.8, fv, 0, r1 * 0.14 + r2 * 0.74), on(C, v, 0, fv, 0, r2 * 0.84)], r1 * 0.2);
    const under = sub([0, -1, 0], mul(nu, -nu[1])); if (len(under) > 0.55 && r0 * S >= 2) for (const g of side ? [side] : [1, -1]) out.push({ ...o, kind: "line", quiet: true, crease: len(under) > 0.8 ? 2 : 1, w: 1, pts: [[0.1, 1.3, 0.3], [0, 0.8, 0.85], [-0.1, 0.1, 1.06]].map(([x, y, z]) => ({ joint: A.joint, v: add(offs(A), add(add(mul(nu, x * r0), mul(unit(under), y * r0)), [0, 0, g * z * r0])) })) }); // a raised arm starts at the armpit
    knob(out1, r1 * 0.42, r1 * 0.46, r1 * 0.12, r1 * 0.3);
    if (m > 0.6) L([on(A, u, 0.3, fu, r0 * 0.3, r0 * 0.5), on(A, u, 0.55, fu, r0 * 0.36 * m, r0 * 0.54), on(A, u, 0.8, fu, r1 * 0.2, r1 * 0.5)], k * 0.6);
    seam(B, [0, 0, 0], mul(out1, -1), r1 * 0.9, 2);
  }
  const back = (t: number) => (leg ? -r1 * (0.2 + 0.26 * m) * Math.max(0, 1 - Math.abs(t - 0.3) / 0.5) : 0);
  if (o.body.loose) { // cloth: a little wider, one fold that sags over boot or cuff, and drawn lines that run from the inside of the bend
    const q = o.body.loose, end = o.ink.boot ?? o.ink.glove ? 1 - (o.body.high ?? (leg ? 0.7 : 0.6)) : 0.92, wide = 1 + 0.16 * q, l = r1 / (len(v) || 1);
    L([on(A, u, 0.7, fu, 0, r1 * 0.9 * wide), on(A, u, 1, fu, 0, r1 * 0.86 * wide)], 0.8); L([on(B, v, leg ? -0.02 : 0, fv, 0, r1 * 0.86 * wide), on(B, v, Math.max(0.1, end - l * 1.2), fv, back(Math.max(0.1, end - l * 1.2)) * 0.7, r1 * (leg ? 0.92 : 0.9) * wide), on(B, v, end + l * 0.1, fv, back(end), r1 * (leg ? 0.94 : 0.86) * (wide + 0.1 * q))], 0.5); out[out.length - 1].open = true;
    const inside = mul(out1, -1); seam(A, mul(nu, len(u) - r1 * 1.1), inside, r1 * wide); seam(B, mul(nv, r1 * 1.05), inside, r1 * wide);
  }
  const over = o.ink.boot ?? o.ink.glove; // a boot or gauntlet over the lower half, with a turned-over top
  const tuck = o.body.loose ? r1 * (leg ? 0.94 : 0.86) * (1 + 0.26 * o.body.loose) + 0.8 : 0;
  if (over) { const t0 = 1 - (o.body.high ?? (leg ? 0.7 : 0.6)), w = (t: number) => (leg ? (t < 0.3 ? r1 * (0.94 + 0.12 * m) : r1 * 0.94 + ((r2 * 0.86 - r1 * 0.94) * (t - 0.3)) / 0.7) : r1 + (r2 - r1) * t), g = Math.max(0.7, r2 * 0.2), low: Shape3 = { ...o, kind: "limb", letter: over, pts: [t0, t0 * 0.6 + 0.4, t0 * 0.25 + 0.75, 0.98].map((t) => on(B, v, t, fv, back(t), w(t) * (t < 0.9 ? 1 : 0.92) + g * (leg && t > 0.7 ? 0.55 : 1))), blend: 0.3, open: leg }; out.push(low); const l = len(v) || 1, b0 = Math.max(1.6, r2 * 0.6) / l; out.push({ ...o, kind: "limb", letter: over, pts: [on(B, v, t0 - b0 * 0.5, fv, back(t0), Math.max(w(t0) + g * 1.7, tuck)), on(B, v, t0 + b0 * 0.6, fv, back(t0), Math.max(w(t0) + g * 1.4, tuck * 0.96))], blend: 0, open: true }); }
  if (o.ink.sleeve) { // a short sleeve: it stands off the arm and its hem is open
    const t = o.body.short ?? 0.55, side = a[2] > 0.5 ? 1 : a[2] < -0.5 ? -1 : 0, c0: Shape3 = { ...o, kind: "limb", letter: o.ink.sleeve, pts: [on(A, u, -0.02, fu, 0, r0 * 1.16), on(A, u, t * 0.5, fu, 0, r0 * (1.16 + 0.05 * m)), on(A, u, t, fu, 0, r0 * 1.2)], blend: 0.8, open: true };
    out.push({ ...o, kind: "ball", letter: o.ink.sleeve, pts: [{ joint: A.joint, v: [...add(offs(A), [0, 0, side * r0 * 0.1]), r0 * (1.24 + 0.1 * m), r0 * (1.26 + 0.12 * m), r0 * 1.2] }], blend: 0.8 }, c0);
  }
  if (o.ink.cuff) { const w = o.w === 1 ? Math.max(1.4, r2 * 0.8) : o.w, l = len(v) || 1; out.push({ ...o, kind: "limb", letter: o.ink.cuff, pts: [on(C, v, -(w + r2 * 0.4) / l, fv, 0, r2 * 1.12), on(C, v, -r2 * 0.4 / l, fv, 0, r2 * 1.2)], blend: 0 }); }
  const tag = `${leg ? "l" : "a"}${o.line}${a[2] < 0 ? "r" : "l"}`; for (const q of out) q.sep = tag;
  return out;
}
/** Skull, brow, cheeks, nose, jaw and ear in one form, and eyes that fit the size it is drawn at. The point is the middle of the skull. */
/** People whose head is under 13 pixels tall: pixels are placed, not sampled (broad light, whole patches of tone, a face on the grid). */
export const TINY = 6.4;
const tinies = new WeakMap<Sculpt, boolean>();
export function tiny(s: Sculpt): boolean {
  let t = tinies.get(s); if (t === undefined) { const r = s.parts.flatMap((p) => p.lines).flatMap((l) => { const m = /^\S\s+head\s+\(([^)]*)\)/.exec(l.text); return m ? [Number(m[1].split(",").pop()) * s.scale] : []; }); tinies.set(s, (t = r.length > 0 && Math.max(...r) < TINY)); }
  return t;
}
function head(o: Shape3): Shape3[] {
  const b = { jaw: 0.5, nose: 1, brow: 0.6, chin: 0.3, ear: 1, long: 1, ...o.body }, out: Shape3[] = []; if (Math.max(...o.pts.map(radius)) * (o.body.scale ?? 1) < TINY) { b.long *= 0.84; b.nose *= 0.7; b.brow *= 0.4; } const F = unit(o.dirSet ? o.dir : [1, 0, 0]), Z = unit(cross(F, Math.abs(F[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), U = cross(Z, F), t: V3 = [(Math.asin(Math.max(-1, Math.min(1, F[1]))) / Math.PI) * 180, 0, (Math.atan2(F[2], F[0]) / Math.PI) * 180];
  for (const p of o.pts) {
    const R = radius(p), c = offs(p), at = (x: number, y: number, z: number): V3 => add(c, add(add(mul(F, x * R), mul(U, (y < 0 ? y * b.long : y) * R)), mul(Z, z * R))), k = R * 0.3;
    const blob = (x: number, y: number, z: number, r: V3, bl = k) => out.push({ ...o, kind: "ball", pts: [{ joint: p.joint, v: [...at(x, y, z), r[0] * R, r[1] * R, r[2] * R] }], tilt: t, blend: bl }), limb = (q: [number, number, number, number][], bl = k) => out.push({ ...o, kind: "limb", pts: q.map(([x, y, z, r]) => ({ joint: p.joint, v: [...at(x, y, z), Math.max(0.4, r * R)] })), blend: bl });
    blob(-0.12, 0.16, 0, [1, 0.94, 0.8]); blob(0.3, -0.22, 0, [0.56, 0.66, 0.6]);
    for (const g of [1, -1]) limb([[-0.12, -0.42, g * 0.46, 0.24], [0.24, -0.76, g * (0.24 + 0.14 * b.jaw), 0.2 + 0.08 * b.jaw], [0.56 + 0.1 * b.chin, -0.94, g * 0.08 * b.jaw, 0.2 + 0.05 * b.jaw]]);
    blob(0.66 + 0.14 * b.chin, -0.94, 0, [0.2 + 0.05 * b.chin, 0.17 + 0.04 * b.jaw, 0.2 + 0.12 * b.jaw], k * 0.6);
    if (b.brow > 0) limb([[0.66, 0.24, -0.4, 0.14 + 0.07 * b.brow], [0.74 + 0.05 * b.brow, 0.26, 0, 0.15 + 0.07 * b.brow], [0.66, 0.24, 0.4, 0.14 + 0.07 * b.brow]], k * 0.5);
    if (b.nose > 0) limb([[0.8, 0.12, 0, 0.1], [0.92 + 0.08 * b.nose, -0.08, 0, 0.11], [0.98 + 0.17 * b.nose, -0.27, 0, 0.12 + 0.035 * b.nose], [0.84, -0.33, 0, 0.12]], k * 0.4);
    limb([[0.72, -0.56, -0.16, 0.13], [0.82, -0.56, 0, 0.15], [0.72, -0.56, 0.16, 0.13]], k * 0.5);
    if (b.ear > 0) for (const g of [1, -1]) blob(-0.1, -0.12, g * 0.76, [0.15, 0.24, 0.11], k * 0.3);
    // features: as many pixels as there is room for
    const px = R * (o.body.scale ?? 1), small = px < TINY, dot = (L: string, x: number, y: number, z: number, size: [number, number]) => out.push({ ...o, kind: "dot", letter: L, pts: [{ joint: p.joint, v: at(x, y, z) }], size: [size[0] / (px / R), size[1] / (px / R)], thick: R * 0.55, quiet: true }), I = o.ink;
    if (small) { // one dark eye of 1x2 on each side of an even gap, a mouth of two pixels
      const h = px < 3 ? 1 : 2, z = (px < 3.2 ? 1 : 1.5) / px; for (const g of [1, -1]) if (I.eye) dot(I.eye, 0.8, 0.02, g * z, [1, h]);
      if (I.lips && px >= 4.4) dot(I.lips, 0.9, -0.6, 0, [2, 1]); continue;
    }
    for (const g of [1, -1]) { const w = px < 5 ? 1 : px < 9 ? 2 : px < 13 ? 3 : 4, h = px < 3 ? 1 : px < 13 ? 2 : 3; if (I.white && w > 1) dot(I.white, 0.7, 0.02, g * 0.38, [w, h]); if (I.eye) dot(I.eye, I.white && w > 1 ? 0.76 : 0.8, 0.02, g * (I.white && w > 1 ? 0.33 : 0.24), [w > 3 ? 2 : 1, h]); if (I.brows && px >= 5) out.push({ ...o, kind: "line", letter: I.brows, quiet: true, w: px > 13 ? 2 : 1, pts: [{ joint: p.joint, v: at(0.82, 0.24, g * 0.2) }, { joint: p.joint, v: at(0.64, 0.33, g * 0.56) }] }); }
    if (I.lips && px >= 5) out.push({ ...o, kind: "line", letter: I.lips, quiet: true, w: 1, pts: [{ joint: p.joint, v: at(0.9, -0.55, 0) }, { joint: p.joint, v: at(0.72, -0.58, 0.28) }] });
  }
  return out;
}
/** Hair in locks: they start at the crown, lie on the skull, leave it at the hairline and end in points of unequal length. */
function hair(o: Shape3): Shape3[] {
  const out: Shape3[] = [], b = { fringe: 0.4, vary: 0.5, hat: 0, ...o.body }, beard = o.leaf === "beard", D = unit(o.dir), up = Math.max(0, D[1]), h0 = (i: number, j: number) => hash(i, j, o.line * 3 + o.seed);
  for (const p of o.pts) {
    const R = radius(p), small = R * (o.body.scale ?? 1) < TINY, h = (i: number, j: number) => (!small ? h0(i, j) : j === 2 || j === 8 ? 0.5 : h0(Math.min(i, (j === 7 ? Math.round(3 + 3 * b.fringe) : o.n) - 1 - i), j)), c = offs(p), Lr = o.len / R, at = (v: V3, r: number): SPoint => ({ joint: p.joint, v: [...add(c, mul(v, R)), Math.max(0.35, r * R)] }), lock = (v: [V3, number][], bl: number) => out.push({ ...o, kind: "limb", pts: v.map(([q, r]) => at(q, r)), blend: bl });
    if (beard) { // from ear to ear along the jaw; the middle hangs lowest
      for (let i = 0; i < o.n; i++) { const t = o.n > 1 ? (i / (o.n - 1)) * 2 - 1 : 0, a = Math.abs(t), x = 0.86 - 1.0 * a ** 1.4, z = t * 0.62, y = -0.72 + 0.34 * a, l = Lr * (1 - 0.72 * a) * (1 - 0.35 * b.vary * h(i, 1)); const s: V3 = [x, y, z], m = add(s, [0.06 * (1 - a), -0.22, 0]); lock([[s, 0.2], [m, 0.22], [add(m, mul(D, l * 0.55)), 0.17], [add(m, add(mul(D, l), [-0.08 * l, 0, -0.18 * z])), 0.04]], 0.3); }
      for (const g of [1, -1]) lock([[[1.0, -0.42, g * 0.06], 0.12], [[0.86, -0.52, g * 0.3], 0.13], [[0.66, -0.78, g * 0.42], 0.05]], 0.3); continue;
    }
    out.push({ ...o, kind: "ball", pts: [{ joint: p.joint, v: [...add(c, mul([-0.2, 0.26, 0] as V3, R)), 1.0 * R, 0.92 * R, 0.86 * R] }], blend: 0 }); const crown: V3 = [-0.1, 1.08, 0];
    for (let i = 0; i < o.n; i++) { const t = ((i + 0.5) / o.n) * 2 - 1, a = t * (R * (o.body.scale ?? 1) < 5 ? 1.62 : 2.05) + 0.3 * (h(i, 2) - 0.5), out1: V3 = [-Math.cos(a), 0, Math.sin(a)], l = Lr * (1 - 0.5 * b.vary * h(i, 3)), r = 0.17 + 0.15 * h(i, 4), s: V3 = [-0.18 + 0.98 * out1[0], 0.42, 0.86 * out1[2]], e: V3 = [-0.18 + 1.06 * out1[0], -0.1, 0.92 * out1[2]];
      if (up > 0.2) { const dir = unit(add(D, mul(out1, 0.75))), q = add([-0.16, 0.42, 0] as V3, add(mul(out1, 0.6), [0, 0.35 * h(i, 5), 0])); lock([[q, 0.34], [add(q, mul(dir, 0.42 + l * 0.45)), r], [add(q, mul(dir, 0.55 + l)), 0.03]], 0.2); }
      else lock([[add(mul(crown, 0.9), mul(out1, 0.25)), 0.22], [s, r + 0.04], [e, r], [add(e, add(mul(D, l * 0.55), mul(out1, 0.1 + 0.1 * h(i, 8)))), r * 0.75], [add(e, add(mul(D, l), mul(out1, 0.28 * (h(i, 6) - 0.4)))), 0.03]], 0.12); }
    if (small) for (const g of [1, -1]) out.push({ ...o, kind: "ball", pts: [{ joint: p.joint, v: [...add(c, mul([-0.02, 0.1, g * 0.66] as V3, R)), 0.46 * R, 0.62 * R, 0.3 * R] }], blend: 0 });
    const f = Math.round(3 + 3 * b.fringe); if (b.fringe > 0) for (let i = 0; i < f; i++) { const z = ((i + 0.5) / f) * 1.5 - 0.75, q = b.fringe * (0.75 + 0.5 * h(i, 7)) * Math.min(1, Math.max(0.35, (R * (o.body.scale ?? 1)) / 8)); lock([[[0.1, 1.06, z * 0.4], 0.2], [[0.62, 0.86, z * 0.8], 0.2], [[0.86 - 0.3 * z * z, 0.66 - 0.2 * q, z], 0.17], [[0.92 - 0.3 * z * z, 0.62 - 0.62 * q, z + 0.12 * (h(i, 8) - 0.5)], 0.04]], 0.2); }
  }
  if (b.hat) for (const q of out) { const p = o.pts.find((p) => p.joint === q.pts[0].joint)!, R = radius(p), y0 = offs(p)[1] + R * (0.75 - 0.45 * b.hat); // what a hat covers lies flat under it
    q.pts = q.pts.map((t) => { const v = [...t.v], up = v[1] - y0; if (q.kind === "ball") { const top = v[1] + v[4] - y0; if (top > 0) { v[4] -= top * 0.42; v[1] -= top * 0.42; v[3] *= 0.92; v[5] *= 0.92; } } else if (up > 0) { v[1] = y0 + up * 0.12; v[3] *= 0.7; } return { ...t, v }; }); }
  return out;
}
const PEOPLE: Partial<Record<Kind, (o: Shape3, s: Sculpt) => Shape3[]>> = { torso, arm: bones, leg: bones, head, hair };
/** The foot at the end of a leg: a narrow ankle, a heel that stands out behind it, an instep like a ramp, the ball of the foot and a toe; under a shoe an arch. */
function shoe(o: Shape3, p: SPoint, s: Sculpt, F: V3): Shape3[] {
  const r = radius(p), c = offs(p), y = restAt(p, s)[1], h = y > r * 0.9 && y < r * 3.2 ? y : r * 1.5, L = o.len === 4 ? r * 4.4 : o.len, form = o.leaf || "boot", bare = form === "bare", lo = c[1] - h, W: V3 = [-F[2], 0, F[0]], out: Shape3[] = [], k = o.blend ?? r * 0.35, S = s.scale;
  const at = (f: number, up: number, q: number, side = 0): SPoint => { const v = add(add(c, mul(F, f * L)), mul(W, side)); return { joint: p.joint, v: [v[0], lo + up, v[2], q] }; }, thin = o.sole ? Math.max(1, r * 0.3) : 0, limb = (pts: SPoint[], over: Partial<Shape3> = {}) => out.push({ ...o, kind: "limb", pts, blend: k, slab: [lo + thin * 0.8, 1e6], ...over });
  const tip = form === "point", soles = (g: number): SPoint[][] => [[at(-0.13, r * 0.42, r * 0.62 + g), at(-0.02, r * 0.46, r * 0.62 + g)], [at(0.42, r * 0.36, r * 0.62 + g), at(tip ? 0.56 : 0.6, r * 0.34, r * (tip ? 0.5 : 0.56) + g), ...(tip ? [at(0.82, r * 0.2, r * 0.14 + g)] : [at(0.7, r * 0.3, r * 0.42 + g)])]];
  limb([at(0, h, r * 0.8), at(0.03, h * 0.66, r * 0.76), at(0.17, r * 0.92, r * 0.66), at(0.36, r * 0.62, r * 0.56), at(0.55, r * 0.42, r * 0.5)]);
  limb([at(0, h, r * 0.78), at(-0.05, h * 0.55, r * 0.66), at(-0.12, r * 0.55, r * 0.62)]);
  limb([at(-0.1, r * 0.7, r * 0.5), at(0.18, r * 0.8, r * 0.46), at(0.45, r * 0.5, r * 0.5)]);
  for (const pts of soles(0)) limb(pts); if (o.sole) for (const pts of soles(0.35)) limb(pts, { letter: o.sole, blend: 0, slab: [lo, lo + thin] });
  if (bare) for (const g of [1, -1]) limb([at(0, h * 0.8, r * 0.34, g * r * 0.62), at(0.01, h * 0.74, r * 0.3, g * r * 0.66)], { blend: 0.4 });
  if (r * S > 2.9 && !bare) for (const g of [1, -1]) out.push({ ...o, kind: "line", quiet: true, crease: 1, w: 1, pts: [at(0.16, r * 1.5, 0, 0), at(0.1, r * 1.32, 0, g * r * 0.6), at(0.0, r * 1.2, 0, g * r * 0.8)].map((q) => ({ joint: q.joint, v: q.v.slice(0, 3) })) }); // where the shoe bends
  for (const q of out) q.sep = `l${o.line}${p.joint}`; return out;
}
/** A palm, four fingers side by side that curl around what they hold, and a thumb that closes over them. */
function hand(o: Shape3, s: Sculpt): Shape3[] {
  if (tiny(s)) return o.pts.map((p) => { const r = radius(p), d = unit(o.dirSet ? o.dir : [0, -1, 0]), v = add(offs(p), mul(d, r * 0.3)); return { ...o, mitt: true, kind: "ball" as Kind, pts: [{ joint: p.joint, v: [...v, r * 0.96, r * (0.9 + 0.2 * Math.abs(d[1])), r * 0.9] }], blend: o.blend ?? 0.6 }; }); // three pixels: a mitt, the same on both sides
  const D = unit(o.dirSet ? o.dir : [0, -1, 0]), out: Shape3[] = [], own = !len(o.to); let N = own ? ([0, 0, -1] as V3) : unit(o.to); N = sub(N, mul(D, dot(N, D))); N = len(N) < 0.1 ? unit(cross(D, [1, 0, 0])) : unit(N); const W = unit(cross(D, N)), up = W[0] < 0 ? mul(W, -1) : W; // the thumb is in front
  for (const p of o.pts) {
    const r = p.v[p.v.length - 1], c = (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3, L = o.len === 4 ? r * 1.9 : o.len, f = Math.max(0.55, r * 0.36), curl = o.grip * 100 * RAD, at = (v: V3, q: number): SPoint => ({ joint: p.joint, v: [...add(c, v), q] });
    out.push({ ...o, kind: "limb", pts: [at([0, 0, 0], r * 0.72), at(mul(D, r * 0.9), r * 0.86)], blend: o.blend ?? 0.6 });
    const rows: SPoint[][] = []; for (let i = 0; i < 4; i++) { let v = add(mul(D, r * 1.35), mul(up, (1.5 - i) * r * 0.5)), a = curl * 0.55; const P = [at(v, f)]; rows.push(P); const l = L * (i === 3 ? 0.78 : i === 1 ? 1.06 : 1); for (let k = 0; k < 3; k++) { v = add(v, mul(add(mul(D, Math.cos(a)), mul(N, Math.sin(a))), l / 3)); P.push(at(v, f * (1 - 0.1 * k))); a += curl; } out.push({ ...o, kind: "limb", pts: P, blend: 0.15, toe: true }); }
    const t = add(add(mul(D, r * 0.35), mul(up, r * 0.75)), mul(N, r * 0.15)), e = unit(add(add(mul(D, 0.75), mul(up, 0.75 * (1 - o.grip))), mul(N, 0.3 + o.grip * 0.8))); out.push({ ...o, kind: "limb", pts: [at(t, f * 1.2), at(add(t, mul(e, L * 0.42)), f * 1.05), at(add(add(t, mul(e, L * 0.42)), mul(unit(add(e, mul(up, -o.grip))), L * 0.3)), f * 0.8)], blend: 0.3, toe: true });
    if (s.parts.some((q) => q.lines.some((l) => /^\S\s+arm\b/.test(l.text))) && r * s.scale >= 2.6) for (let i = 0; i < 3; i++) if (r * s.scale > 3.4 || i === 1) out.push({ ...o, kind: "line", quiet: true, crease: 1, w: 1, pts: rows[i].map((q, k) => ({ joint: q.joint, v: add(mul(add(offs(q), offs(rows[i + 1][k])), 0.5), mul(N, -f * (k < 2 ? 1 : 0.4))) })) });
  }
  return out;
}
/** Antlers, coral, dead wood: a curved beam with tines that leave it on one side and bend its way. */
function branch(o: Shape3): Shape3[] {
  const J = o.pts[0].joint, P = o.pts.map((p) => ({ v: (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3, r: p.v[p.v.length - 1] }));
  if (o.pts.some((p) => p.joint !== J)) throw new ArtError(`line ${o.line}: all points of a branch hang on one joint`, { hint: "(JOINT,dx,dy,dz,r) with the same JOINT, or limbs for the parts that bend" });
  const c = P.length > 2 ? spline(P, 8) : P, L = [0]; for (let i = 1; i < c.length; i++) L.push(L[i - 1] + len(sub(c[i].v, c[i - 1].v)));
  const all = L[L.length - 1], side = unit(o.dirSet ? o.dir : [1, 0.4, 0]), pt = (v: V3, r: number): SPoint => ({ joint: J, v: [...v, r] }), out: Shape3[] = [{ ...o, kind: "limb" }];
  for (let i = 0; i < o.n; i++) {
    const t = o.n > 1 ? 0.2 + (0.68 * i) / (o.n - 1) : 0.5, w = t * all; let k = 1; while (k < c.length - 1 && L[k] < w) k++; const f = (w - L[k - 1]) / (L[k] - L[k - 1] || 1), b = add(c[k - 1].v, mul(sub(c[k].v, c[k - 1].v), f)), r = c[k - 1].r + (c[k].r - c[k - 1].r) * f, along = unit(sub(c[k].v, c[k - 1].v));
    const l = o.len * (1 - 0.4 * t) * (0.85 + 0.3 * hash(i, 5, o.line)), d = unit(add(sub(side, mul(along, dot(side, along))), mul(along, 0.3))), m = add(b, mul(d, l * 0.55)), e = add(m, mul(unit(add(d, mul(along, 0.8))), l * 0.45)); // always across the beam: tines along it would merge with it
    out.push({ ...o, kind: "limb", pts: [pt(b, r * 0.8), pt(m, Math.max(0.6, r * 0.62)), pt(e, 0.35)], blend: 0 });
  }
  return out;
}
/** One crystal, or a cluster that fans out from one place: a tall one, the others lower and leaning away. */
function crystals(o: Shape3): Shape3[] {
  const J = o.pts[0].joint, one: Shape3 = { ...o, kind: "limb", facet: "crystal", blend: o.blend ?? 0, pts: o.pts.slice(0, 2) }; if (o.pts.length > 2) throw new ArtError(`line ${o.line}: a crystal goes from one point to its tip`); if (o.n < 2) return [one];
  if (o.pts.some((p) => p.joint !== J)) throw new ArtError(`line ${o.line}: a cluster of crystals (n=) hangs on one joint`, { hint: "(JOINT,r) (JOINT,dx,dy,dz,r)" });
  const P = o.pts.map((p) => (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3), r = o.pts.map((p) => p.v[p.v.length - 1]), d = sub(P[1], P[0]), L = len(d) || 1, u = mul(d, 1 / L), e1 = unit(Math.abs(u[2]) < 0.9 ? cross(u, [0, 0, 1]) : cross(u, [1, 0, 0])), e2 = cross(u, e1);
  return Array.from({ length: o.n }, (_, i) => { if (!i) return one; const a = i * 2.4 + 6.3 * hash(o.seed, o.line), lean = o.spread * RAD * (0.55 + 0.45 * hash(i, 3, o.seed)), l = L * (0.42 + 0.34 * hash(i, 7, o.seed + 1)), side = add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a))), b = add(P[0], mul(side, r[0] * 0.75)), t = add(b, add(mul(u, Math.cos(lean) * l), mul(side, Math.sin(lean) * l))), k = 0.5 + 0.3 * hash(i, 9, o.seed);
    return { ...one, seed: o.seed + i, pts: [{ joint: J, v: [...b, r[0] * k] }, { joint: J, v: [...t, r[1] * k] }] }; });
}
/** Broken stones around a place: few large ones, many small, in loose groups and never an even ring. */
function rubble(o: Shape3): Shape3[] {
  const [lo, hi] = o.size[1] > 1 || o.size[0] !== 1 ? [Math.min(...o.size), Math.max(...o.size)] : [1.2, 4];
  return o.pts.flatMap((p, k) => { const R = p.v[p.v.length - 1], c = (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3, h = (i: number, j: number) => hash(i + 31 * k, j, o.line * 5 + o.seed), groups = Math.max(2, Math.round(o.n / 4));
    return Array.from({ length: o.n }, (_, i): Shape3 => { const g = i % groups, a = 6.283 * ((g + 0.5 * h(g, 1)) / groups) + 1.1 * (h(i, 2) - 0.5), r = lo + (hi - lo) * (i < groups ? 1 - 0.55 * (i / groups) : 0.4 * h(i, 3)), d = R + r * 0.5 + hi * 0.8 * h(i, 4) * (i < groups ? 0.3 : 1); return { ...o, kind: "ball", facet: "rock", blend: 0, seed: o.seed + i, tilt: [h(i, 5) * 40 - 20, 0, h(i, 6) * 360], pts: [{ joint: p.joint, v: [c[0] + Math.cos(a) * d, c[1] + r * 0.35, c[2] + Math.sin(a) * d, r * (0.9 + 0.5 * h(i, 7)), r * 0.8, r] }] }; }); });
}
/** A break that starts wide, runs in straight pieces with sharp turns and forks on its way; it lies on the skin. */
function crack(o: Shape3, s: Sculpt): Shape3[] {
  const own = (j?: string) => s.joints.find((q) => q.name === j) ?? s.joints.find((q) => q.name === `${j}_l`), J = o.pts.map((p) => p.joint), at = o.pts.map((p) => { const q = p.joint ? own(p.joint) : undefined; return (q ? add(q.p, (p.v.length ? p.v : [0, 0, 0]) as V3) : p.v) as V3; }), out: Shape3[] = [], h = (a: number, b: number) => hash(a, b, o.line * 3 + o.seed) - 0.5;
  const pt = (v: V3, k: number): SPoint => ({ joint: J[k], v: J[k] ? sub(v, own(J[k])!.p) : v }), run = (P: { v: V3; k: number }[], tag: number, w: number): { v: V3; k: number }[] => {
    const path: { v: V3; k: number }[] = [P[0]];
    for (let i = 0; i + 1 < P.length; i++) { const d = sub(P[i + 1].v, P[i].v), L = len(d), n = Math.max(1, Math.round(L / 4.2)); for (let q = 1; q <= n; q++) { const t = q / n, j = q < n ? 2.4 : 0; path.push({ v: add(add(P[i].v, mul(d, t)), [j * h(tag * 40 + i * 9 + q, 1), j * h(tag * 40 + i * 9 + q, 2), j * h(tag * 40 + i * 9 + q, 3)]), k: t < 0.5 ? P[i].k : P[i + 1].k }); } }
    for (let i = 0; i + 1 < path.length; i++) out.push({ ...o, kind: "line", quiet: true, w: i < (path.length - 1) * 0.45 ? w : 1, pts: [pt(path[i].v, path[i].k), pt(path[i + 1].v, path[i].k)] }); return path; };
  const main = run(at.map((v, k) => ({ v, k })), 0, o.w), total = main.reduce((a, p, i) => a + (i ? len(sub(p.v, main[i - 1].v)) : 0), 0);
  for (let b = 0; b < o.n && main.length > 2; b++) { const i = Math.min(main.length - 2, 1 + Math.floor(((b + 0.4 + 0.4 * h(b, 11)) / o.n) * (main.length - 1))), a = main[i], d = unit(sub(main[i + 1].v, main[i - 1].v)), g = unit([h(b, 5), h(b, 6), h(b, 7)]), side = unit(sub(g, mul(d, dot(g, d)))), l = total * (0.22 + 0.2 * (h(b, 8) + 0.5)); run([a, { v: add(a.v, add(mul(d, l * 0.55), mul(side, (b % 2 ? -1 : 1) * l * 0.8))), k: a.k }], b + 1, 1); }
  return out;
}
/** A wing from its arm: feathers in three rows, or fingers with skin between them. Everything hangs on the given joints, so it folds. */
function wing(o: Shape3, s: Sculpt): Shape3[] {
  const bone = o.bone || o.letter, cover = o.cover || o.letter, L = o.len === 4 ? 24 : o.len, thick = o.r === 0.9 ? Math.max(1.6, L * 0.1) : o.r, P = o.pts, arm = (q: number): SPoint[] => P.map((p, i) => ({ joint: p.joint, v: [...(p.v.length ? p.v : p.joint ? [0, 0, 0] : [0, 0, 0]), Math.max(0.8, q * (1 - (0.55 * i) / (P.length - 1)))] }));
  if (o.leaf !== "membrane") {
    const n = o.n === 4 ? 14 : o.n, w = o.w === 1 ? Math.max(1.4, L * 0.105) : o.w, row = (k: number, letter: string, len: number, n: number, wide: number): Shape3 => ({ ...o, kind: "fan", letter, row: k, len, n, w: wide, dir: o.dirSet ? o.dir : [-1, -0.45, 0], tip: k === 1 ? o.tip : "" });
    return [row(1, o.letter, L, n, w), row(2, cover, L * 0.56, n - 1, w * 1.05), row(3, bone, L * 0.27, n + 2, w * 0.9), { ...o, kind: "limb", letter: bone, pts: arm(thick), blend: 0 }];
  }
  // fingers spread from the wrist (the last point); the skin between them ends in a hollow curve
  const W = P[P.length - 1], at = (v: V3): V3 => add((W.v.length ? W.v : [0, 0, 0]) as V3, v), n = Math.max(2, o.n), a = unit(o.dirSet ? o.dir : [-0.55, 1, 0]), b = unit(o.toSet ? o.to : [-0.45, -1, 0]), ang = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) || 1, out: Shape3[] = [{ ...o, kind: "limb", letter: bone, pts: arm(thick), blend: 0.6 }];
  const F = Array.from({ length: n }, (_, i) => { const t = i / (n - 1), d = add(mul(a, Math.sin((1 - t) * ang) / Math.sin(ang)), mul(b, Math.sin(t * ang) / Math.sin(ang))), l = L * (1 - 0.3 * t + 0.12 * Math.sin(Math.PI * t)), bow = mul(cross([0, 0, 1], d), l * -0.09); return { tip: mul(d, l), mid: add(mul(d, l * 0.5), bow) }; });
  const sk = (v: V3): SPoint => ({ joint: W.joint, v: at(v) }), root: SPoint = { joint: P[0].joint, v: P[0].v.length ? P[0].v : [0, 0, 0] };
  F.forEach((f, i) => { out.push({ ...o, kind: "limb", letter: bone, pts: [{ joint: W.joint, v: [...at([0, 0, 0]), thick * 0.5] }, { joint: W.joint, v: [...at(f.mid), thick * 0.4] }, { joint: W.joint, v: [...at(f.tip), 0.4] }], blend: 0 });
    const g = F[i + 1]; if (!g) return; const pts: SPoint[] = [sk([0, 0, 0]), sk(f.mid)]; for (let k = 0; k <= 5; k++) { const t = k / 5, m = add(mul(f.tip, 1 - t), mul(g.tip, t)); pts.push(sk(mul(m, 1 - 0.3 * Math.sin(Math.PI * t)))); } pts.push(sk(g.mid)); out.push({ ...o, kind: "sheet", pts, thick: 0.5, blend: 0 }); });
  // the last panel closes against the body
  const z = F[n - 1], J = (n: string) => s.joints.find((q) => q.name === n || q.name === n + "_l")?.p ?? [0, 0, 0], back = W.joint && root.joint ? sub(add(J(root.joint), root.v as V3), add(J(W.joint), at([0, 0, 0]))) : sub(root.v as V3, at([0, 0, 0]));
  const pts: SPoint[] = [sk([0, 0, 0]), sk(z.mid)]; for (let k = 0; k <= 5; k++) { const t = k / 5; if (k === 5) { pts.push(root); break; } pts.push(sk(mul(add(mul(z.tip, 1 - t), mul(back, t)), 1 - 0.22 * Math.sin(Math.PI * t)))); } out.push({ ...o, kind: "sheet", pts, thick: 0.5, blend: 0 });
  return out;
}
/** (arm*,6,1): every joint of a chain, from the first to the last radius. A ring of chains gives one shape each. */
const isStar = (j?: string) => !!j && /\*(\d+|_[lr])?$/.test(j);
export function chainsOf(joints: { name: string }[], star: string): string[][] {
  const base = star.replace(/\*(\d+|_[lr])?$/, "").replace(/[.*+?^${}()|[\]\\]/g, ""), end = /\*(_[lr])$/.exec(star)?.[1], re = new RegExp(`^${base}(_[a-z])?(\\d+)(_[lr])?$`), by = new Map<string, [number, string][]>();
  for (const j of joints) { const m = re.exec(j.name); if (!m || (end && m[3] !== end)) continue; const n = base + (m[1] ?? "") + m[2] + (end ?? ""), k = m[1] ?? "", l = by.get(k) ?? []; if (!l.some((q) => q[1] === n)) l.push([+m[2], n]); by.set(k, l); }
  const nth = +(/\*(\d+)$/.exec(star)?.[1] ?? 0); // NAME*3 is the third joint of each chain
  return [...by.values()].map((l) => l.sort((a, b) => a[0] - b[0]).map((q) => q[1])).flatMap((l) => (nth ? (l[nth - 1] ? [[l[nth - 1]]] : []) : [l]));
}
function unstar(o: Shape3, s: Sculpt): Shape3[] {
  const stars = o.pts.filter((p) => isStar(p.joint)); if (!stars.length) return [o];
  const found = new Map(stars.map((p) => [p.joint!, chainsOf(s.joints, p.joint!)]));
  for (const [k, c] of found) if (!c.length) throw new ArtError(`line ${o.line}: there is no chain "${k}"`, { hint: "chain NAME (x,y,z) (x,y,z) ... n=6 parent=JOINT makes NAME1 to NAME6" });
  return Array.from({ length: Math.max(...[...found.values()].map((c) => c.length)) }, (_, i) => ({ ...o, pts: o.pts.flatMap((p) => {
    const cs = found.get(p.joint ?? ""); if (!cs) return [p]; const c = cs[i % cs.length];
    return c.map((joint, k) => {
      const v = p.v, t = k / Math.max(1, c.length - 1), m = o.kind === "ball" || o.kind === "rock" || o.kind === "shell" || o.kind === "box" || o.kind === "disc" || ["dot", "line", "sheet", "wing", "blade", "lathe", "panel", "strap", "wear"].includes(o.kind) ? (v.length === 2 || v.length === 5 ? 2 : 1) : v.length > 3 ? v.length - 3 : v.length; if (m < 2) return { joint, v };
      const w = v.slice(-m), a = w[0], b = w[m - 1], r = m === 2 ? a + (b - a) * t : a * (1 - t) * (1 - 2 * t) + w[1] * 4 * t * (1 - t) + b * t * (2 * t - 1); return { joint, v: [...v.slice(0, -m), Math.max(0, r)] }; // three values: a curve through all of them, for bushy tails and bulging trunks
    });
  }) }));
}
function ringed(o: Shape3): Shape3[] {
  if (o.ring < 2) return [o];
  return Array.from({ length: o.ring }, (_, i) => { const a = o.arc >= 360 ? (360 * i) / o.ring : o.arc * (i / (o.ring - 1) - 0.5); return { ...o, rot: about(o.axis, a) }; });
}
/** Hair under a hood stays under it. */
const hooded = (s: Sculpt) => tiny(s) && s.parts.some((p) => p.lines.some((l) => /^\S\s+lathe\s+\(head\b/.test(l.text) && /\bgap=/.test(l.text)));
/** What sits on the head of a small person fits it: a wall of one pixel, a crown on the skull, a brim that stays above the eyes. */
function fitted(o: Shape3, s: Sculpt): Shape3 {
  if (!o.made || o.kind !== "lathe" || !tiny(s) || !o.pts[0]?.joint) return o;
  const J = o.pts[0].joint, m = s.parts.flatMap((p) => p.lines).map((l) => /^\S\s+head\s+\(([^)]*)\)/.exec(l.text)?.[1].split(",")).find((q) => q?.[0].trim() === J); if (!m) return o;
  const R = Number(m[m.length - 1]), px = 1 / s.scale, soft = (r: number) => (r <= R ? r : R * (1 + 0.5 * Math.tanh((r / R - 1) / 0.5))), open = o.made.gaps.length > 0, y0 = o.pts[0].v.length === 3 ? o.pts[0].v[1] : 0, tall = (r: number, h: number) => { const e = h + y0 - 1.05 * R, k = R * (0.45 + 1.1 * Math.max(0, 1 - r / (0.9 * R))); return e <= 0 ? h : 1.05 * R - y0 + k * Math.tanh(e / k); }, line = o.made.line.map(([r, h]) => [soft(r), h] as [number, number]), low = Math.min(...line.map((q) => q[1])), p = o.pts[0], v = p.v.length === 3 ? [...p.v] : [0, 0, 0];
  const peak = Math.max(...line.map((q) => q[1])), above = line.filter((q) => q[1] > peak - 0.25 * (peak - low)), top = Math.max(...above.map((q) => q[0])), shaped = line.map(([r, h]) => [r, tall(top, h)] as [number, number]); // a wide crown stays low, a pointed one may rise
  if (!open && low + v[1] < R * 0.02 + 2.1 * px && Math.max(...line.map((q) => q[1])) + v[1] > R * 0.5) v[1] = R * 0.02 + 2.1 * px - low;
  return { ...o, thick: o.thick ? Math.min(o.thick, px) : 0, trim: open ? o.trim : "", ink: open ? o.ink : { ...o.ink, lining: "" }, pts: [{ ...p, v }, ...o.pts.slice(1)], made: { ...o.made, line: shaped, bands: o.made.bands.map((q) => ({ ...q, y0: tall(R, q.y0), y1: tall(R, q.y1) })), wave: [], lobes: [], curl: o.made.curl.map((q) => Math.max(-px, Math.min(px, q))) } };
}
/** row=N by=(x,y,z): the same thing N times. Where it stands is found once, the others are counted from it. */
function again(o: Shape3): Shape3[] {
  const q = o.again; if (!q) return [o]; const out: Shape3[] = [], own = (v: number[]) => (o.kind === "ball" || o.kind === "rock" || o.kind === "shell" ? v.length === 4 || v.length === 6 : v.length >= 3 && !(o.kind === "box" && v.length === 3));
  for (let j = 0; j < q.n[1]; j++) for (let i = 0; i < q.n[0]; i++) { const k = j * q.n[0] + i; if (q.skip.includes(k + 1)) continue; const d = [0, 1, 2].map((t) => q.by[t] * i + q.up[t] * j); out.push({ ...o, index: k, seed: o.seed + (["rock", "crystal"].includes(o.kind) ? k : 0), pts: o.pts.map((p) => ({ ...p, v: own(p.v) ? p.v.map((v, t) => (t < 3 ? v + d[t] : v)) : [...d, ...p.v] })) }); }
  return out;
}
/** A wheel is a disc with a face; teeth stand around it. */
function wheeled(o: Shape3): Shape3[] {
  const out: Shape3[] = []; for (const p of o.pts) {
    const at = p.v.length === 5 ? p.v.slice(0, 3) : [0, 0, 0], [R, H] = p.v.slice(-2), T = o.set!.teeth, rim = o.ink.rim || o.letter; out.push({ ...o, kind: "disc", set: undefined, letter: rim, pts: [{ joint: p.joint, v: [...at, R, H] }], round: Math.min(0.5, H), axisSet: true, blend: 0 });
    for (let i = 0; i < T; i++) { const g = (2 * Math.PI * i) / T, a = R + R * 0.09, c = Math.cos(g) * a, d = Math.sin(g) * a, z = "xyz".indexOf(o.axis), v = [...at], deg = (g * 180) / Math.PI, W = (Math.PI * R) / T / 1.9; v[(z + 1) % 3] += c; v[(z + 2) % 3] += d; const h = [0, 0, 0]; h[z] = H * 0.9; h[(z + 1) % 3] = R * 0.13; h[(z + 2) % 3] = W; out.push({ ...o, kind: "box", set: undefined, letter: rim, pts: [{ joint: p.joint, v: [...v, ...h] }], tilt: z === 2 ? [deg, 0, 0] : z === 0 ? [0, deg, 0] : [0, 0, deg], round: 0.2, blend: 0 }); }
    out.push({ ...o, pts: [{ joint: p.joint, v: [...at, R, H] }], set: { ...o.set!, face: true } }); } return out;
}
/** Lines as shapes, mirrored ones twice. */
const parsed = new Map<string, Shape3[]>();
function shapes(s: Sculpt): Shape3[] {
  const key = JSON.stringify([s.joints, s.parts, s.scale, s.hidden]), hit = parsed.get(key); if (hit) return hit;
  const names = new Set(s.joints.map((j) => j.name)), out: Shape3[] = [], off = hiddenParts(s);
  s.parts.forEach((p, k) => p.lines.forEach((l) => {
    if (!l.text || off.has(p.name)) return; const line = fitted(pieced(parse(l, k), p.piece), s); if (line.kind === "hair" && line.leaf !== "beard" && hooded(s)) { line.len = Math.min(line.len, 2 / s.scale); line.pts = line.pts.map((q) => ({ ...q, v: [...q.v.slice(0, -1), q.v[q.v.length - 1] * 0.9] })); } if (line.kind === "head" || line.kind === "hair") line.body.scale = s.scale; for (const o of unstar(line, s).flatMap(again).flatMap((q) => (q.arch ? raised(q) : q.roof && !q.roof.done ? roofParts(q) : q.kind === "wheel" ? wheeled(q) : q.kind === "digits" ? digits(q) : q.kind === "hull" ? hull(q, s) : q.kind === "eye" ? eye(q, s) : q.kind === "flesh" ? flesh(q, s) : q.kind === "body" ? trunk(q, s) : q.kind === "bone" ? bone(q, s) : q.kind === "ribs" ? cage(q, s) : q.kind === "foot" ? foot(q, s).map((o) => ({ ...o, tread: true })) : q.kind === "hand" ? (tiny(s) || Math.max(...q.pts.map(radius)) * s.scale < 2.6 ? hand(q, s) : fineHand(q, s)) : q.kind === "muscle" ? muscle(q, s) : q.kind === "foliage" || q.kind === "cover" ? grown3(q) : q.kind === "paw" ? paw(q, s) : q.kind === "ear" ? ear(q) : q.kind === "groove" || q.kind === "ridge" ? [{ ...q, kind: "line" as Kind, quiet: true, crease: (q.kind === "groove" ? 1 : -1) * Math.min(q.deep, q.kind === "groove" ? 3 : 2), lip: q.kind === "groove" ? 1 : -1 }] : PEOPLE[q.kind] ? PEOPLE[q.kind]!({ ...q, of: q.kind }, s) : q.kind === "rock" ? [{ ...q, kind: "ball" as Kind, facet: "rock" as const, blend: q.blend ?? 0 }] : q.kind === "box" && (q.bevel || q.taper !== 1) ? [{ ...q, facet: "box" as const, blend: q.blend ?? 0 }] : q.kind === "crystal" ? crystals(q) : q.kind === "rubble" ? rubble(q) : q.kind === "strap" ? [{ ...q, kind: "shell" as Kind, leaf: "strap", axisSet: true, pts: q.pts.map((p) => ({ joint: p.joint, v: p.joint && !p.v.length ? [0, 0, 0, q.w] : [...p.v, q.w] })) }] : q.kind === "crack" ? crack(q, s) : q.kind === "branch" ? branch(q) : q.kind === "wing" ? wing(q, s) : [q])).flatMap(ringed)) {
    const refs = [...o.pts.map((q) => q.joint), o.at].filter((v): v is string => !!v);
    for (const r of refs) if (!names.has(r) && !names.has(r + "_l")) throw new ArtError(`line ${o.line}: there is no joint "${r}"`, { hint: `joints: ${s.joints.map((j) => j.name).join(", ")}` });
    const two = o.mirror || refs.some((r) => !names.has(r));
    for (const side of two ? ([1, -1] as const) : ([0] as const)) {
      const nm = (r?: string) => (r === undefined ? undefined : names.has(r) ? r : r + (side < 0 ? "_r" : "_l"));
      const flip = (v: number[], named: boolean) => { const c = v.slice(), z = named && (o.row ? c.length === 3 : o.kind === "box" ? c.length === 6 : o.kind === "disc" || isFit(o.kind) ? c.length === 5 : o.kind === "ball" || o.kind === "hull" || o.kind === "shell" ? c.length !== 1 && c.length !== 3 : o.kind === "limb" || o.kind === "roots" || o.kind === "spikes" || o.kind === "coat" || o.kind === "fan" || o.kind === "cloth" ? c.length === 4 : c.length === 3); if (side < 0 && (z || !named)) c[2] = -c[2]; return c; };
      out.push({ ...o, side, at: nm(o.at), pts: o.pts.map((q) => ({ joint: nm(q.joint), v: flip(q.v, !!q.joint) })), tilt: side < 0 ? [o.tilt[0], -o.tilt[1], -o.tilt[2]] : o.tilt, dir: side < 0 ? [o.dir[0], o.dir[1], -o.dir[2]] : o.dir, ...(o.loft && side < 0 ? { loft: { ...o.loft, up: o.loft.up.map((n) => [n[0], n[1], -n[2]] as V3) } } : {}), ...(o.clip ? { clip: side < 0 ? o.clip.map((n) => [n[0], n[1], -n[2]] as V3) : o.clip } : {}), ...(o.sep && (o.sep[0] === "f" || o.sep[0] === "h") ? { sep: `${o.sep}${side}` } : {}) });
      if (l.nudge) nudged(out[out.length - 1], l.nudge, s, side);
    }
    }
  }));
  parsed.set(key, out); if (parsed.size > 60) parsed.delete(parsed.keys().next().value!);
  return out;
}
const SIZES: Record<string, number> = { limb: 1, mold: 1, roots: 1, spikes: 1, digits: 1, coat: 1, cloth: 1, hand: 1, foot: 1, fan: 1, box: 3, hull: 3, disc: 2, window: 2, door: 2, vent: 2, wheel: 2, dial: 2, tiles: 2 };
/** How many of the numbers of a point are sizes, not a place. */
const sizesIn = (o: Shape3, p: SPoint): number => (o.kind === "fan" && o.row ? 0 : o.kind === "ball" || o.kind === "shell" ? (p.v.length > 4 || (p.joint && p.v.length === 3) ? 3 : 1) : SIZES[o.kind] ?? 0);
/** Moves a finished shape, or one end of it, to where it touches what holds it. */
function nudged(o: Shape3, g: Nudge, s: Sculpt, side: number): void {
  const J = (n?: string) => s.joints.find((j) => j.name === n), root = s.joints[0].name, flip = (v: V3): V3 => { const w: V3 = side < 0 ? [v[0], v[1], -v[2]] : v; return o.rot ? [0, 1, 2].map((k) => o.rot![0][k] * w[0] + o.rot![1][k] * w[1] + o.rot![2][k] * w[2]) as V3 : w; };
  const by = (p: SPoint, v: V3): SPoint => { const n = sizesIn(o, p), off = p.v.slice(0, p.v.length - n), named = !!p.joint; if (!off.length && !named) return { joint: o.at ?? root, v: [...v, ...p.v] }; return { ...p, v: [...v.map((c, k) => (off[k] ?? 0) + c), ...p.v.slice(p.v.length - n)] }; };
  if (g.v) { const v = flip(g.v), n = o.pts.length - 1; o.pts = o.pts.map((p, k) => by(p, o.kind === "cloth" && n > 0 && !g.hang ? mul(v, (1 - k / n) ** 2) : v)); } // a cloth is drawn up where it is held; what hangs below stays clear of what is under it
  if (g.end && o.pts.length > 1) { const i = g.end.i < 0 ? o.pts.length - 1 : 0, v = flip(g.end.v); o.pts = o.pts.map((p, k) => (k === i ? by(p, v) : p)); }
  const K = J(g.hang); if (K) { o.pts = o.pts.map((p) => { const h = J(p.joint), q = by(p, h ? sub(h.p, K.p) : p.v.length > sizesIn(o, p) ? sub([0, 0, 0], K.p) : [0, 0, 0]); return { ...q, joint: K.name }; }); if (o.at) o.at = K.name; }
}
/** Lines of a placed piece are measured from where it stands. */
function pieced(o: Shape3, j?: string): Shape3 { return j ? { ...o, at: o.at ?? j, pts: o.pts.map((p) => (p.joint ? p : { ...p, joint: j })) } : o; }
const ARCH = new Set(["wall", "stairs", "column", "curtain", "cushion"]);
export const ARCH_KEYS: Record<string, string> = {
  wall: "(PLACE,hx,hy,hz) build=stone|brick|boards|logs|panels|plain size=LENGTH,HEIGHT of one block (boards: LENGTH,WIDTH) gap= rough= (how unevenly they stand out) round= run=up|along (boards) turn=90 (a floor: they run the other way) holes=[(ALONG,BOTTOM,HALF_WIDTH,HEIGHT,square|arch|pointed|round),...] ring=N frame=LETTER (stones around the holes) glass=LETTER bars=NxM [lit] (panes in every hole above the floor) leaf=LETTER knob=LETTER (a door in those that reach it) seed=",
  stairs: "(PLACE,hx,HEIGHT,hz) n=STEPS to=x|-x|z|-z (the way they rise) tread=LETTER (another material on top)",
  column: "(PLACE,R,HEIGHT) form=round|square flutes=N cap=none",
  curtain: "(PLACE,half width,HEIGHT,depth of the folds) folds=N tie=0..1 (gathered at two thirds) side=-1..1 (toward which side) turn=90 (it hangs along z) trim=LETTER (its hem)",
  cushion: "(PLACE,hx,hy,hz) tilt=(..): cushions, mattresses, sacks",
};
/** Which axes of a wall run along it, up it and through it: the thinnest is the one through. */
function facing(r: V3, turned?: boolean): V3 { const c = r[1] < 0.35 * Math.min(r[0], r[2]) ? 1 : r[0] <= r[2] ? 0 : 2, l: V3 = c === 1 ? (r[0] >= r[2] ? [0, 2, 1] : [2, 0, 1]) : c === 0 ? [2, 1, 0] : [0, 1, 2]; return turned && c === 1 ? [l[1], l[0], l[2]] : l; }
/** Structures: what one line stands for. */
function raised(o: Shape3): Shape3[] {
  const A = o.arch!, out: Shape3[] = [];
  for (const p of o.pts) {
    const k = o.kind === "disc" ? 2 : 3, c = (p.v.length > k ? p.v.slice(0, 3) : [0, 0, 0]) as V3, r = p.v.slice(-k), at = (d: V3, ...q: number[]): SPoint => ({ joint: p.joint, v: [...add(c, d), ...q] }), base: Shape3 = { ...o, arch: undefined, trim: "", ink: {}, pts: [] };
    if (A.kind === "wall") {
      const to = facing(r as V3, A.turned); out.push({ ...o, pts: [p] });
      for (const q of A.holes) { const door = q.b <= r[to[1]] * 0.25, l = door ? o.ink.leaf : o.ink.glass; if (!l) continue; const d: V3 = [0, 0, 0]; d[to[0]] = q.a; d[to[1]] = q.b + q.h / 2 - r[to[1]]; const s: V3 = [0, 0, 0]; s[to[0]] = q.w; s[to[1]] = q.h / 2; s[to[2]] = 0.5;
        out.push({ ...base, letter: l, kind: "box", round: 0, quiet: true, pts: [at(d, ...s)] });
        for (const g of [1, -1]) { const e = d.slice() as V3, dir: V3 = [0, 0, 0]; e[to[2]] = 0.5 * g; dir[to[2]] = g; out.push({ ...base, letter: l, kind: door ? "door" : "window", quiet: true, dir, dirSet: true, w: 1, ink: { frame: o.ink.frame ?? "", knob: o.ink.knob ?? "" }, set: { bars: door ? [q.w > 5 ? 2 : 1, 2] : (o.size as [number, number]), form: q.form === "pointed" ? "arch" : q.form, lit: !!o.set?.lit, sill: false, teeth: 0 }, pts: [at(e, q.w, q.h / 2)] }); } }
    } else if (A.kind === "stairs") {
      const n = A.n || Math.max(2, Math.round(r[1] / 4)), i = A.to === "x" ? 0 : 2, L = r[i], g = A.back ? -1 : 1, h = r[1] / n;
      for (let j = 0; j < n; j++) { const half = (L * (n - j)) / n, d: V3 = [0, h * (j + 0.5), 0], s: V3 = [r[0], h / 2 + (j ? 0.3 : 0), r[2]]; s[i] = half; d[i] = g * (L - half); out.push({ ...base, kind: "box", round: Math.min(0.6, h * 0.2), seed: o.seed + j, pts: [at(d, ...s)] }); if (o.ink.tread) { const e = d.slice() as V3, q = s.slice() as V3; e[1] = h * (j + 1) - 0.4; q[1] = 0.6; q[i] = half + 0.5; e[i] = g * (L - half - 0.5); out.push({ ...base, letter: o.ink.tread, kind: "box", round: 0.4, pts: [at(e, ...q)] }); } }
    } else if (A.kind === "column") {
      const [R, H] = r, f = Math.min(H * 0.14, R * 1.1), top = A.cap ? H - f : H; if (o.leaf === "square") { out.push({ ...base, kind: "box", round: 0.4, pts: [at([0, H / 2, 0], R * 0.8, H / 2, R * 0.8)] }); } else out.push({ ...base, kind: "disc", axis: "y", axisSet: true, round: 0.2, pts: [at([0, H / 2, 0], R * 0.86, H / 2)], leaf: "", ribs: A.flutes });
      const slab = (y: number, w: number, h: number, sq: boolean) => out.push(sq || o.leaf === "square" ? { ...base, kind: "box", leaf: "", round: 0.3, pts: [at([0, y, 0], w, h, w)] } : { ...base, kind: "disc", axis: "y", axisSet: true, leaf: "", round: Math.min(1.2, h * 0.9), pts: [at([0, y, 0], w, h)] });
      slab(f * 0.2, R * 1.22, f * 0.2, true); slab(f * 0.62, R * 1.12, f * 0.24, false); if (A.cap) { slab(H - f * 0.18, R * 1.36, f * 0.18, true); slab(H - f * 0.55, R * 1.14, f * 0.2, false); slab(H - f * 1.15, R * 0.98, f * 0.1, false); }
    } else if (A.kind === "curtain") out.push({ ...o, pts: [at([0, -r[1] / 2, 0], ...(A.turned ? [r[2] * 1.4 + 1, r[1] / 2, r[0]] : [r[0], r[1] / 2, r[2] * 1.4 + 1]))] });
    else out.push({ ...o, pts: [p] });
  }
  return out;
}
/** A roof with thickness: a sheet over a hollow, the wall that closes its gable, a cap along the ridge, gutters. */
function roofParts(o: Shape3): Shape3[] {
  const R = o.roof!, T = R.thick ?? 0, out: Shape3[] = [{ ...o, roof: { ...R, done: true } }]; if (!o.ink.gable && !o.ink.cap && !o.ink.gutter) return out;
  for (const p of o.pts) {
    const r = p.v.slice(-3), c = (p.v.length > 3 ? p.v.slice(0, 3) : [0, 0, 0]) as V3, x = (R.ridge ?? (r[0] >= r[2] ? "x" : "z")) === "x", L = x ? r[0] : r[2], W = x ? r[2] : r[0], V = (a: number, b: number, d: number): V3 => add(c, x ? [a, b, d] : [d, b, a]), base: Shape3 = { ...o, roof: undefined, facet: undefined, ink: {}, pts: [], tilt: [0, 0, 0] }, end = R.form === "hip" ? Math.max(0, L - Math.min(L, W) * (R.flare ? 0.9 : 1)) : L, over = Math.max(1, R.over ?? L * 0.12);
    if (o.ink.gable && R.form !== "hip") out.push({ ...base, letter: o.ink.gable, kind: "box", facet: "box", roof: { form: R.form, flare: R.flare, ridge: x ? "x" : "z", done: true, wall: W - over }, pts: [{ joint: p.joint, v: [...V(0, -T * 0.6, 0), ...(x ? [L - over, r[1], W] : [W, r[1], L - over])] }] });
    if (o.ink.cap && R.form !== "shed") out.push({ ...base, letter: o.ink.cap, kind: "limb", pts: [{ joint: p.joint, v: [...V(-end - 0.4, r[1] - 0.3, 0), 1.3] }, { joint: p.joint, v: [...V(end + 0.4, r[1] - 0.3, 0), 1.3] }] });
    if (o.ink.gutter) for (const g of [1, -1]) out.push({ ...base, letter: o.ink.gutter, kind: "limb", pts: [{ joint: p.joint, v: [...V(-L, -0.2, g * (W + 0.5)), 0.9] }, { joint: p.joint, v: [...V(L, -0.2, g * (W + 0.5)), 0.9] }] });
  }
  return out;
}
/** Letters whose dim parts let the scene behind the figure through. */
export const veilLetters = (s: Sculpt): string => [...new Set(shapes(s).filter((o) => o.veil).map((o) => o.letter))].join("");
/** How many forms (not decals) the author described. */
export const formCount = (s: Sculpt): number => { // repeated forms (chains, rings, tines) count half
  let n = 0; s.parts.forEach((p, k) => p.lines.forEach((l) => { if (!l.text) return; const o = parse(l, k); if (o.kind === "dot" || o.kind === "line") return; if (o.again) n += Math.min(12, (o.again.n[0] * o.again.n[1]) / 2) - 1; const c = o.pts.filter((q) => isStar(q.joint)).reduce((q, v) => q + chainsOf(s.joints, v.joint!).reduce((a, b) => a + b.length, 0), 0); n += Math.max(({ torso: 6, head: 7, arm: 4, leg: 4, hair: 6, hand: 3, foot: 2 } as Record<string, number>)[o.kind] ?? 1, c / 2, (o.kind === "branch" || o.kind === "fan" ? o.n : o.ring) / 2); })); return Math.round(n);
};
/** Joints that only carry cloth: they swing and trail, they don't stand on anything. */
export const clothJoints = (s: Sculpt): Set<string> => new Set(shapes(s).filter((o) => o.kind === "cloth").flatMap((o) => o.pts.flatMap((p) => (p.joint && /\d(_[lr])?$/.test(p.joint) ? [p.joint] : []))));
export const formsOf = (s: Sculpt): Shape3[] => shapes(s);
export function checkSculpt(s: Sculpt): Set<string> { return new Set(shapes(s).flatMap((q) => [q.letter, q.trim, q.pupil, q.tip, ...(q.set ? Object.values(q.ink) : []), ...(q.made || q.leaf === "strap" ? [q.ink.stitch, q.ink.lining, q.ink.vein, ...(q.made?.bands.map((b) => b.c) ?? [])] : [])]).filter((c) => c && c !== ".")); }
/** Letters of things a craftsman made. */
export function madeLetters(s: Sculpt): Set<string> { return new Set(shapes(s).flatMap((q) => (q.made || q.leaf === "strap" ? [q.letter, q.trim, q.ink.stitch, q.ink.lining, q.ink.vein, ...(q.made?.bands.map((b) => b.c) ?? [])] : []))); }
/** Which letters lie inside which clear ones, as far as one can tell from the lines. */
export function clearLetters(s: Sculpt): { clear: string[]; solid: string[] } { const q = shapes(s), c = new Set(q.filter((o) => o.clear).map((o) => o.letter)); return { clear: [...c], solid: [...checkSculpt(s)].filter((l) => !c.has(l)) }; }

// --- geometry in view space: X right, Y up, D toward the viewer ----------------------------------

export interface Prim { /** one stretch of a skin over sections */ loft?: Loft; mason?: Mason; drape?: Drape; puff?: boolean; /** rows of shingles that lie on each other */ saw?: { row: number; seed: number }; /** the hollow under a roof */ inner?: { n: V3; d: number }[][]; /** faces that slope: tiles run along the eaves */ slope?: boolean; /** wanders by a, in a frame of its own */ rag?: { a: number; seed: number }; turn?: Turned; pan?: Panel; /** flat faces in its own axes: outward normal and distance from the middle */ cuts?: { n: V3; d: number }[]; /** cloth: the edges of the whole piece that this bit touches */ hem?: [V3, V3][]; edge?: V3[]; /** a box that is round across its third axis: wheels, gears, plates, barrels */ cyl?: boolean; /** the joint that carries it, and how much it is swollen */ own?: string; gz?: number; t: 0 | 1 | 2 | 3; a: V3; b: V3; ra: number; rb: number; ab: V3; l2: number; L: number; u0: number; ax: M3; r: V3; round: number; c?: V3; n?: V3; /** hair and plates: the skin under them, and a tone of their own */ N?: V3; hue?: number; ref: V3; bc: V3; br: number;
  /** laid out flat by `tuned` for the inner loop: what kind of form it is, middle of its ball, its axes */
  code?: number; bx?: number; by?: number; bz?: number; px?: number; py?: number; pz?: number; F?: Float64Array; /** the faces of `cuts` and of `inner`, four numbers each */ G?: Float64Array; I?: Float64Array[]; /** the frame its wandering edge is measured in: along, and two across */ W?: [V3, V3, V3]; /** in a scene: costly forms are asked only near their box, which they pass by this much at most */ slab?: number }
export interface Solid { /** armor: the body under it; thick = how far it stands off */ hosts?: Solid[]; th?: number; axis?: V3; /** a plate that keeps its form: the joint that carries it, and that one with all above it */ rigid?: string; under?: string[]; s: Shape3; prims: Prim[]; k: number; id: number; thin: boolean; /** nothing of it lies beyond these */ planes?: { p: V3; n: V3 }[]; /** folds that run down a skirt or robe and open toward its hem */ flute?: { a: V3; ax: V3; e1: V3; e2: V3; L: number; n: number; deep: number; seed: number }; rad: number; box: [number, number, number, number]; c: V3; R: number; /** for the inner loop: its letter as a group, does it cut, is it only paint, does it always blend */ low?: string; cuts?: boolean; paint?: boolean; ghost?: boolean; free?: boolean; sep?: string }

const faces = (l: { n: V3; d: number }[]) => Float64Array.from(l.flatMap((k) => [...k.n, k.d]));
/** How far outside the faces a point lies at most. */
function beyond(G: Float64Array, u: number, v: number, w: number): number { let d = -1e9; for (let i = 0; i < G.length; i += 4) { const t = u * G[i] + v * G[i + 1] + w * G[i + 2] - G[i + 3]; if (t > d) d = t; } return d; }
/** The same fields in the same order for every form, and its numbers side by side: the inner loop asks millions of times. */
function tuned(q: Prim): Prim {
  const plain = q.turn ? 4 : q.pan ? 5 : q.mason ? 6 : q.drape ? 7 : q.puff ? 8 : q.saw || q.inner ? 9 : q.cuts ? 10 : q.cyl ? 11 : q.t === 1 ? 1 : 2, code = q.rag ? 12 : q.loft ? 13 : q.t === 0 ? 0 : q.t === 3 ? 3 : plain;
  return { loft: q.loft, mason: q.mason, drape: q.drape, puff: q.puff, saw: q.saw, inner: q.inner, slope: q.slope, rag: q.rag, turn: q.turn, pan: q.pan, cuts: q.cuts, hem: q.hem, edge: undefined, cyl: q.cyl, own: q.own, gz: q.gz, slab: undefined, t: q.t, a: q.a, b: q.b, ra: q.ra, rb: q.rb, ab: q.ab, l2: q.l2, L: q.L, u0: q.u0, ax: q.ax, r: q.r, round: q.round, c: q.c, n: q.n, N: q.N, hue: q.hue, ref: q.ref, bc: q.bc, br: q.br,
    code, bx: q.bc[0], by: q.bc[1], bz: q.bc[2], px: q.a[0], py: q.a[1], pz: q.a[2], F: q.t === 0 ? Float64Array.of(q.ab[0], q.ab[1], q.ab[2], q.l2, q.ra, q.rb - q.ra) : Float64Array.of(q.ax[0][0], q.ax[0][1], q.ax[0][2], q.ax[1][0], q.ax[1][1], q.ax[1][2], q.ax[2][0], q.ax[2][1], q.ax[2][2], q.r[0], q.r[1], q.r[2], q.round),
    G: q.cuts ? faces(q.cuts) : undefined, I: q.inner?.map(faces), W: q.rag && q.t === 0 ? (() => { const ax = unit(q.ab), e1 = unit(sub(q.ref, mul(ax, dot(q.ref, ax)))); return [ax, e1, cross(ax, e1)] as [V3, V3, V3]; })() : undefined };
}
const settle = (o: Solid): Solid => { o.low = o.s.letter.toLowerCase(); o.cuts = !!o.s.cut; o.paint = !!o.s.paint; o.ghost = !!o.s.ghost; o.free = o.s.blend !== undefined; o.sep = o.s.sep; return o; };
/** A solid with only some of its pieces. */
const some = (o: Solid, prims: Prim[], c: V3, R: number): Solid => ({ hosts: o.hosts, th: o.th, axis: o.axis, rigid: o.rigid, under: o.under, s: o.s, prims, k: o.k, id: o.id, thin: o.thin, planes: o.planes, flute: o.flute, rad: o.rad, box: o.box, c, R, low: o.low, cuts: o.cuts, paint: o.paint, ghost: o.ghost, free: o.free, sep: o.sep });

function spline(p: { v: V3; r: number }[], per: number): { v: V3; r: number }[] {
  if (p.length < 3) return p; const out: { v: V3; r: number }[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let q = 0; q < per; q++) { const t = q / per, t2 = t * t, t3 = t2 * t;
      const h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2, v = [0, 1, 2].map((k) => h1 * b.v[k] + h2 * 0.4 * (c.v[k] - a.v[k]) + h3 * c.v[k] + h4 * 0.4 * (d.v[k] - b.v[k])) as V3;
      out.push({ v, r: b.r + (c.r - b.r) * t }); }
  }
  out.push(p[p.length - 1]); return out;
}

export interface CellInfo { /** steps above the base color at most */ shine?: number; n: number; base: number; finish: Finish; fixed: boolean; surface?: Surface; relief?: Relief; group: string }
export interface Rendered3 { rows: string[]; tones: string; shadow: number[]; levels: Record<string, number[]>; missed: Solved["missed"]; cut: string[]; box: [number, number, number, number]; feet: number[]; /** which way each cell faces (right, up; -1..1) and how near it is */ nx: Float32Array; ny: Float32Array; depth: Float32Array; hidden: string[]; /** the form each cell belongs to, in the order of formsIn; -1 = none */ who: Int16Array; joints: { name: string; x: number; y: number }[] }

function camera(s: Sculpt, pose: SPose) {
  const y = ((pose.yaw ?? 0) + s.yaw) * RAD, p = (s.pitch + (pose.pitch ?? 0)) * RAD, f = s.right ? 1 : -1, cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p);
  return (v: V3): V3 => { const l = v[0] * cy - v[2] * sy, t = v[0] * sy + v[2] * cy; return [f * l, v[1] * cp - t * sp, t * cp + v[1] * sp]; };
}

const moves = (p: SPose) => [p.rot, p.move, p.to, p.dir ?? {}, p.size ?? {}].some((m) => Object.values(m).some((v) => (Array.isArray(v) ? v.some((q) => q) : true)));
/** The picture moves in whole pixels: a joint that shifts by a fraction would redraw every edge on it a little differently, and things that only move would seem to change their size. */
function steady(s: Sculpt, sk: Solved, cam: (v: V3) => V3): Solved {
  if (s.round) return sk; // a model has no pixels to hold on to
  const E = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(cam);
  for (const j of s.joints) { const a = sk.at.get(j.name)!, d = mul(cam(sub(a.p, j.p)), s.scale), f: V3 = [(Math.round(d[0]) - d[0]) / s.scale, (Math.round(d[1]) - d[1]) / s.scale, 0]; a.p = add(a.p, [dot(E[0], f), dot(E[1], f), dot(E[2], f)]); }
  return sk;
}
/** Metal, stone and other stiff things keep their size when the body under them breathes. */
const stiff = (o: Shape3, C: CellInfo) => !!o.facet || o.kind === "shell" || o.kind === "box" || o.kind === "disc" || ["metal", "gem", "glass"].includes(C.finish) || C.relief === "planes" || C.relief === "slab";
/** Flat faces around an ellipsoid, no two alike: few and large, so that each one is a tone of its own. */
function hewn(r: V3, sides: number, seed: number, S: number): { n: V3; d: number }[] {
  const n = sides || Math.max(8, Math.min(16, Math.round(7 + Math.cbrt(r[0] * r[1] * r[2]) / S * 0.55))), out: { n: V3; d: number }[] = [0, 1, 2].flatMap((k) => [1, -1].map((g) => ({ n: [0, 1, 2].map((i) => (i === k ? g : 0)) as V3, d: r[k] })));
  for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + 6.283 * hash(seed, 1) + 0.9 * (hash(i, seed, 2) - 0.5), q = Math.sqrt(Math.max(0, 1 - y * y)), v = unit([q * Math.cos(a) + 0.35 * (hash(i, seed, 3) - 0.5), y + 0.35 * (hash(i, seed, 4) - 0.5), q * Math.sin(a) + 0.35 * (hash(i, seed, 5) - 0.5)]), m = unit([v[0] / r[0], v[1] / r[1], v[2] / r[2]]); out.push({ n: m, d: Math.hypot(m[0] * r[0], m[1] * r[1], m[2] * r[2]) * (0.76 + 0.17 * hash(i, seed, 6)) }); }
  return out;
}
/** A box whose edges are cut off and whose top may be narrower than its foot. */
function beveled(r: V3, b0: number, taper: number): { n: V3; d: number }[] {
  const b = Math.min(b0, ...r), tx = (r[0] * (1 - taper)) / (2 * r[1]), tz = (r[2] * (1 - taper)) / (2 * r[1]), mx = (r[0] * (1 + taper)) / 2, mz = (r[2] * (1 + taper)) / 2, F = (n: V3, d: number) => { const l = len(n); return { n: mul(n, 1 / l), d: d / l }; };
  const main = [F([1, tx, 0], mx), F([-1, tx, 0], mx), F([0, tz, 1], mz), F([0, tz, -1], mz), F([0, 1, 0], r[1]), F([0, -1, 0], r[1])], out = main.slice();
  if (b > 0) for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) if ((i >> 1) !== (j >> 1)) { const n = add(main[i].n, main[j].n), c = dot(main[i].n, main[j].n), l = len(n); out.push({ n: mul(n, 1 / l), d: (main[i].d + main[j].d) / l - (b * Math.sqrt(Math.max(0, 1 - c * c))) / l }); }
  return out;
}
/** A roof over half sizes r[0], r[2], as high as r[1], its middle at half that height. With flare its eaves run out flatter. */
function roofed(r: V3, q: NonNullable<Shape3["roof"]>): { r: V3; cuts: { n: V3; d: number }[] }[] {
  const H = r[1], along = (q.ridge ?? (r[0] >= r[2] ? "x" : "z")) === "x", form = q.form ?? "gable", F = (n: V3, on: V3) => { const u = unit(n); return { n: u, d: dot(u, on) }; }, N = (a: number, b: number, c: number): V3 => (along ? [a, b, c] : [c, b, a]);
  const L = along ? r[0] : r[2], W = along ? r[2] : r[0], one = (l0: number, w0: number, y0: number, l1: number, w1: number, y1: number) => { const h = y1 - y0, out = [F(N(0, 1, 0), N(0, y1, 0)), F(N(0, -1, 0), N(0, y0, 0))]; for (const g of [1, -1]) { out.push(F(N(0, w0 - w1, g * h), N(0, y0, g * w0)), F(N(g * h, l0 - l1, 0), N(g * l0, y0, 0))); } return out; };
  if (form === "shed") { const cuts = [F(N(0, 2 * W, H), N(0, -H / 2, W)), F(N(0, 0, -1), N(0, 0, -W)), F(N(0, -1, 0), N(0, -H / 2, 0)), F(N(1, 0, 0), N(L, 0, 0)), F(N(-1, 0, 0), N(-L, 0, 0))]; return [{ r: [r[0], H / 2, r[2]], cuts }]; }
  const inset = form === "hip" ? Math.min(L, W) * (q.flare ? 0.9 : 1) : 0, f = q.flare ?? 0, box: V3 = [r[0], H / 2, r[2]]; if (!f) return [{ r: box, cuts: one(L, W, -H / 2, L - inset, 0, H / 2) }];
  // the lower third reaches out, the upper part is steeper than a straight roof
  const k = 1 - 0.36 * f, y = -H / 2 + 0.24 * H, l = form === "hip" ? L - W * (1 - k) : L; return [{ r: box, cuts: one(L, W, -H / 2, l, W * k, y) }, { r: box, cuts: one(l, W * k, y - 0.01, form === "hip" ? Math.max(0, l - W * k) : L, 0, H / 2) }];
}
/** A prism that widens a little and ends in slanted faces that meet off its middle. */
function grown(r0: number, r1: number, L: number, sides: number, seed: number): { r: V3; cuts: { n: V3; d: number }[] } {
  const cuts: { n: V3; d: number }[] = [{ n: [0, 0, -1], d: L / 2 }], R = Math.max(r0, r1), point = Math.min(0.62, Math.max(0.16, (1.5 * R) / L)), lean = (r1 - r0) / L;
  for (let i = 0; i < sides; i++) { const a = (6.283 * (i + 0.5 * (hash(i, seed, 1) - 0.5))) / sides + 6.283 * hash(seed, 2), n: V3 = [Math.cos(a), Math.sin(a), 0], k = 0.82 + 0.24 * hash(i, seed, 3), s = unit([n[0], n[1], -lean]); cuts.push({ n: s, d: (((r0 + r1) / 2) * k) * Math.hypot(s[0], s[1]) });
    const h = point * L * (0.7 + 0.6 * hash(i, seed, 4)), t = unit([n[0], n[1], Math.max(0.3, r1) / h]); cuts.push({ n: t, d: t[2] * (L / 2) }); }
  return { r: [R * 1.35, R * 1.35, L / 2], cuts };
}
/** 1 on the edge between two flat faces that turn toward the light, 0 in the middle of a face. */
function ridge(q: Prim, p: V3, L: V3, wide: number): number {
  const w = sub(p, q.a), l: V3 = [dot(w, q.ax[0]), dot(w, q.ax[1]), dot(w, q.ax[2])]; let a = -1e9, b = -1e9, A: V3 = l, B: V3 = l;
  for (const k of q.cuts!) { const t = dot(l, k.n) - k.d; if (t > a) { b = a; B = A; a = t; A = k.n; } else if (t > b) { b = t; B = k.n; } }
  const c = dot(A, B); if (c > 0.97 || a - b > wide * Math.sqrt(1 - c * c)) return 0; const W = (n: V3) => dot(add(add(mul(q.ax[0], n[0]), mul(q.ax[1], n[1])), mul(q.ax[2], n[2])), L); return Math.max(W(A), W(B)) > 0.25 && W(A) >= W(B) ? 1 : 0;
}
export interface Wear { s: Shape3; a: V3; ax: V3; f: V3; z: V3; L: number }
export interface Fitted { s: Shape3; c: V3; u: V3; v: V3; n: V3 }
/** How tall a figure is, by its joints. */
const tallOf = (s: Sculpt): number => { let lo = 1e9, hi = -1e9; for (const j of s.joints) { lo = Math.min(lo, j.p[1]); hi = Math.max(hi, j.p[1]); } return Math.max(10, hi - lo); };
export interface Built { fits: Fitted[]; wears: Wear[]; sk: Solved; cam: (v: V3) => V3; solids: Solid[]; decals: { s: Shape3; pts: V3[]; /** already on the skin */ set?: boolean }[]; go: (joint: string) => { p: (v: V3) => V3; d: (v: V3) => V3; bend: number }; /** cloth: its net of points, and whether it lies on a body */ sheets: Map<number, { rows: V3[][]; worn: boolean }> }
/** `rest`: the same body standing still, seen from the same side; rigid things take their form from it. */
function build(s: Sculpt, pose: SPose, info: (l: string) => CellInfo, rest?: Built, bare = false): Built {
  const cam = camera(s, pose), sk = steady(s, solveJoints(s, pose), cam), S = s.scale, root = s.joints[0], fits: Fitted[] = [], wears: Wear[] = [], solids: Solid[] = [], decals: { s: Shape3; pts: V3[]; /** already on the skin */ set?: boolean }[] = [], sheets: Built["sheets"] = new Map(), hung: { id: number; row: V3[][]; lay: (row: V3[][]) => Prim[] }[] = [], figure = !s.place && s.joints.length > 3 && !s.parts.some((p) => p.piece);
  const frame = (j?: string) => { const n = j ?? root.name, J = s.joints.find((q) => q.name === n)!, a = sk.at.get(n)!; return { r: a.r, w: (v: V3): V3 => add(a.p, ap(a.r, sub(v, J.p))), o: J.p }; };
  const who = (o: Shape3, p: SPoint) => p.joint ?? o.at ?? root.name, clad = new Set<string>(), sizeOf = (j: string) => (clad.has(j) ? undefined : pose.size?.[j]), swell = (o: Shape3, p: SPoint) => { const z = sizeOf(who(o, p)); return z ? Math.cbrt(z[0] * z[1] * z[2]) : 1; };
  const place = (o: Shape3, p0: SPoint): { v: V3; rest: number[]; r: M3 } => { const z = sizeOf(who(o, p0)); let p = p0; const f = frame(p.joint ?? o.at), n = sizesIn(o, p), off0 = p.v.slice(0, p.v.length - n), off = z && p.joint ? off0.map((v, k) => v * z[k]) : off0, at: V3 = p.joint ? add(f.o, off.length ? (off as V3) : [0, 0, 0]) : (off as V3); const c0 = p.joint ? f.o : s.joints.find((q) => q.name === (o.at ?? root.name))!.p, put = o.rot ? add(c0, ap(o.rot, sub(at, c0))) : at; if (z && n && !stiff(o, info(o.letter))) { const m = Math.cbrt(z[0] * z[1] * z[2]); p = { joint: p.joint, v: p.v.map((v, i) => (i < p.v.length - n ? v : v * (n === 3 ? z[i - p.v.length + 3] : m))) }; } return { v: f.w(put), rest: p.v.slice(p.v.length - n), r: o.rot ? mm(f.r, o.rot) : f.r }; };
  const V = (v: V3) => mul(cam(v), S), D = (v: V3) => cam(v);
  const front: V3 = s.round && s.seen ? unit(D([Math.sin(s.seen[0] * RAD) * Math.cos(s.seen[1] * RAD), Math.sin(s.seen[1] * RAD), Math.cos(s.seen[0] * RAD) * Math.cos(s.seen[1] * RAD)])) : [0, 0, 1]; // who looks at the picture
  const seg = (a: V3, b: V3, ra: number, rb: number, u0: number, ref: V3): Prim => { const ab = sub(b, a), l2 = dot(ab, ab), L = Math.sqrt(l2); return { t: 0, a, b, ra, rb, ab, l2: l2 || 1e-6, L, u0, ax: I3, r: [0, 0, 0], round: 0, ref, bc: mul(add(a, b), 0.5), br: L / 2 + Math.max(ra, rb) }; };
  // how a joint carries what is fixed to it, in the space of the picture
  const settled = (j: string, r: M3): M3 => { let q = s.joints.find((t) => t.name === j), t = 0; while (q) { t += q.turned ?? 0; q = q.parent ? s.joints.find((k) => k.name === q!.parent) : undefined; } return t ? mm(r, about("y", -t)) : r; };
  const go = (j: string) => { const J = s.joints.find((q) => q.name === j)!, a = sk.at.get(j)!, E = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(cam), from = V(J.p), to = V(a.p), A3 = settled(j, a.r), d = (v: V3): V3 => cam(ap(A3, [dot(E[0], v), dot(E[1], v), dot(E[2], v)])), c = (A3[0][0] + A3[1][1] + A3[2][2] - 1) / 2; return { d, p: (v: V3) => add(to, d(sub(v, from))), bend: Math.acos(Math.max(-1, Math.min(1, c))) / RAD }; };
  const carried = (q: Prim, g: ReturnType<typeof go>): Prim => tuned({ ...q, ...(q.loft ? { loft: carriedLoft(q.loft, g.p, g.d) } : {}), a: g.p(q.a), b: g.p(q.b), ...(q.c ? { c: g.p(q.c) } : {}), ...(q.n ? { n: g.d(q.n) } : {}), ab: g.d(q.ab), ax: [g.d(q.ax[0]), g.d(q.ax[1]), g.d(q.ax[2])], ref: g.d(q.ref), bc: g.p(q.bc), edge: undefined });
  for (const o of shapes(s)) if (o.kind === "shell" && !o.soft && new Set(o.pts.map((p) => who(o, p))).size === 1) clad.add(who(o, o.pts[0])); // breath stays under a stiff plate
  const all = shapes(s).filter((o) => !bare || (o.kind !== "coat" && o.kind !== "roots" && !(o.grow && o.paint))), rots = new Map<Solid, M3>(); let core: Solid[] = [];
  [...all.filter((o) => o.kind !== "coat" && o.kind !== "shell"), ...all.filter((o) => o.kind === "shell"), ...all.filter((o) => o.kind === "coat")].forEach((o) => {
    if (o.kind === "dot" || o.kind === "line") { decals.push({ s: o, pts: o.pts.map((p) => V(place(o, p).v)) }); return; }
    if (o.wrap) { const [A, B] = o.pts.map((p) => V(place(o, p).v)), q = sub(B, A), L = Math.max(1, len(q)), ax = mul(q, 1 / L), f0 = D(ap(place(o, o.pts[1]).r, [1, 0, 0])), f = unit(sub(f0, mul(ax, dot(f0, ax)))), z0 = D(ap(place(o, o.pts[1]).r, [0, 0, 1])), c = cross(ax, f); wears.push({ s: o, a: A, ax, f, z: dot(c, z0) < 0 ? mul(c, -1) : c, L }); return; }
    if (isFit(o.kind)) { for (const p of o.pts) {
      const q = place(o, p), m = mm(q.r, turn(o.tilt)), c = V(q.v); let u: V3, v: V3, n: V3;
      if (o.kind === "wheel") { const i = "xyz".indexOf(o.axis); n = D(m[i]); u = D(m[(i + 1) % 3]); v = D(m[(i + 2) % 3]); const f = n[2] < 0 ? -1 : 1; n = mul(n, f); fits.push({ s: o, c: add(c, mul(n, q.rest[1] * S)), u, v, n }); continue; }
      let d: V3 = o.dir; const E = m.map(D) as M3; if (!o.dirSet) { const body = solids.filter((t) => !t.s.paint), g = grad(body, c), l = [dot(g, E[0]), 0, dot(g, E[2])] as V3; if (Math.abs(dot(g, E[1])) > 0.75) d = [0, Math.sign(dot(g, E[1])), 0]; else if (body.length && len(l) > 0.2) { d = unit(l); const b = Math.max(Math.abs(d[0]), Math.abs(d[2])); if (b > 0.9) d = Math.abs(d[0]) === b ? [Math.sign(d[0]), 0, 0] : [0, 0, Math.sign(d[2])]; } }
      const flat = Math.abs(d[1]) > 0.95, a: V3 = flat ? [1, 0, 0] : unit(cross([0, 1, 0], d)), b = unit(cross(d, a)), W = (t: V3) => add(add(mul(E[0], t[0]), mul(E[1], t[1])), mul(E[2], t[2])); fits.push({ s: o, c: o.kind === "dial" ? add(c, mul(W(unit(d)), q.rest[1] * S)) : c, u: W(a), v: W(b), n: W(unit(d)) });
    } return; }
    const prims: Prim[] = [];
    if (o.kind === "mold") { // pushed out or in along the skin that is there, with soft edges
      const body = solids.filter((q) => !q.s.paint && !q.s.ghost && !q.s.cut), by = o.by! * S; for (const p of o.pts) { const q = place(o, p), R = Math.max(0.6, q.rest[0] * S), c = snapTo(body, V(q.v), Math.max(S, R)), n = unit(grad(body, c)), e = Math.abs(n[1]) < 0.9 ? unit(cross([0, 1, 0], n)) : unit(cross(n, [1, 0, 0])), h = R * 0.55, thick = Math.abs(by) + h, m = add(c, mul(n, by > 0 ? by - thick : by + thick)); prims.push({ own: who(o, p), gz: 1, t: 1, a: m, b: m, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax: [n, e, cross(n, e)], r: [thick, R, R], round: 0, ref: e, bc: m, br: Math.max(thick, R) }); }
      o = { ...o, kind: "ball", cut: o.by! < 0, blend: o.blend ?? o.pts.reduce((a, p) => Math.max(a, p.v[p.v.length - 1]), 0) * 0.5 };
    } else if (o.kind === "hull") {
      const G = o.loft!, P = o.pts.map((p, i) => { const q = place(o, p); return { c: V(q.v), up: D(ap(q.r, G.up[i])), r: q.rest.map((v) => Math.max(0.3, v * S)) as V3 }; }), per = G.sharp ? 1 : 3, R = curved(P, per); let u = 0;
      lofted(R, G.edge, G.cap).forEach((l, i) => { const m = (r: V3) => Math.sqrt(((r[0] + r[1]) / 2) * r[2]), q = seg(l.A.c, l.B.c, m(l.A.r), m(l.B.r), u, l.A.up), k = P.length > 2 ? (i + 0.5) / per : i + 0.5; q.loft = l; q.own = who(o, o.pts[Math.min(P.length - 1, Math.floor(k))]); q.gz = swell(o, o.pts[Math.floor(k)]); q.br = q.L / 2 + l.far * 1.42 * (1 + Math.max(...G.cap)); u += q.L; prims.push(q); });
    } else if (o.kind === "limb") {
      const P = o.pts.map((p) => { const q = place(o, p); return { v: V(q.v), r: Math.max(0.3, q.rest[0] * S), m: q.r }; }), ref = D(P[0].m[2]), c = P.length > 2 ? spline(P, 4) : P; let u = 0;
      if (o.facet === "crystal") { const A = P[0].v, B = P[1].v, ab = sub(B, A), L = Math.max(1, len(ab)), w = mul(ab, 1 / L), e = unit(sub(ref, mul(w, dot(ref, w)))), e1 = len(sub(ref, mul(w, dot(ref, w)))) > 0.05 ? e : unit(cross(w, Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), c = mul(add(A, B), 0.5), q = grown(P[0].r, P[1].r, L, o.sides || 5, o.line * 7 + o.seed); prims.push({ own: who(o, o.pts[0]), gz: 1, t: 2, cuts: q.cuts, a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax: [e1, cross(w, e1), w], r: q.r, round: 0, ref: e1, bc: c, br: Math.hypot(...q.r) }); }
      else if (c.length === 1) prims.push(seg(c[0].v, c[0].v, c[0].r, c[0].r, 0, ref));
      if (!o.facet) for (let i = 0; i + 1 < c.length; i++) { const q = seg(c[i].v, c[i + 1].v, c[i].r, c[i + 1].r, u, ref), k = P.length > 2 ? Math.floor(i / 4) : i; q.own = who(o, o.pts[k]); q.gz = swell(o, o.pts[k]); u += q.L; prims.push(q); }
    } else if (o.kind === "ball" || o.kind === "box" || (o.kind === "shell" && o.leaf !== "strap")) {
      for (const p of o.pts) {
        const q = place(o, p), m = mm(q.r, turn(o.tilt)), r = (q.rest.length === 3 ? q.rest : [q.rest[0], q.rest[0], q.rest[0]]).map((v) => Math.max(0.3, v * S)) as V3, c = V(q.v), ax: M3 = [D(m[0]), D(m[1]), D(m[2])];
        if (o.arch) { const A = o.arch, base = { own: who(o, p), gz: swell(o, p), t: 2 as const, a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0] as V3, l2: 1, L: 0, u0: 0, ax, r, round: 0, ref: ax[2], bc: c };
          if (A.kind === "wall") { const to = facing(r, A.turned), build = A.build ?? "plain", z = A.size ?? (build === "stone" ? [13, 8] : build === "brick" ? [9, 4] : build === "logs" ? [40, 7] : build === "panels" ? [16, 16] : [44, 7]), R = [r[to[0]], r[to[1]], r[to[2]]] as V3, hard = build === "stone" || build === "brick"; prims.push({ ...base, mason: mason(build, R, to, [z[0] * S, z[1] * S], { gap: Math.max(build === "boards" ? 0.7 : 1, (A.gap ?? (build === "stone" ? 1.2 : 1)) * S), rough: (A.rough ?? (build === "stone" ? 1.1 : build === "brick" ? 0.4 : 0.5)) * S, round: Math.min(3, (hard ? (build === "stone" ? 1.1 : 0.4) : 0.3) * Math.max(1, S)), holes: A.holes.map((h) => ({ ...h, a: h.a * S, b: h.b * S, w: h.w * S, h: h.h * S })), ring: A.ring * S, seed: o.seed + o.line, up: A.up ?? to[1] === 1, panes: o.ink.glass ? (o.size as [number, number]) : undefined }), br: Math.hypot(...r) + 3 * S }); }
          else if (A.kind === "curtain") { const side = A.turned; prims.push({ ...base, ax: side ? [ax[2], ax[1], mul(ax[0], -1)] : ax, r: side ? [r[2], r[1], r[0]] : r, drape: { r: side ? [r[2], r[1], (r[0] - S) / 1.4] : [r[0], r[1], (r[2] - S) / 1.4], folds: A.folds, tie: A.tie, side: A.side, seed: (o.seed + o.line) % 7, thick: Math.max(0.55, 0.5 * S) }, br: Math.hypot(...r) + 2 }); }
          else prims.push({ ...base, puff: true, br: Math.hypot(...r) + 1 }); continue; }
        if (o.roof) { const up = mul(ax[1], r[1] / 2), c1 = add(c, up); for (const t of roofed(r, o.roof)) prims.push({ own: who(o, p), gz: swell(o, p), slope: true, ...(o.roof.rows ? { saw: { row: Math.max(2.2, o.roof.rows * S), seed: o.line } } : {}), ...(o.roof.thick ? { inner: roofed([r[0] * (o.roof.ridge === "z" ? 1 : 1.2), r[1], r[2] * (o.roof.ridge === "z" ? 1.2 : 1)], { ...o.roof, form: o.roof.form === "hip" ? "hip" : o.roof.form }).map((q) => q.cuts.map((k) => ({ n: k.n, d: k.n[1] < -0.99 ? 1e4 : k.d - Math.max(0, k.n[1]) * o.roof!.thick! * S }))) } : {}), t: 2, cuts: o.roof.wall ? [...t.cuts, ...[1, -1].map((g) => ({ n: (o.roof!.ridge === "z" ? [g, 0, 0] : [0, 0, g]) as V3, d: o.roof!.wall! * S }))] : t.cuts, a: c1, b: c1, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r: t.r, round: 0, ref: ax[2], bc: c1, br: Math.hypot(...t.r) }); continue; }
        if (o.facet) { prims.push({ own: who(o, p), gz: swell(o, p), t: 2, cuts: o.facet === "box" ? beveled(r, o.bevel * S, o.taper) : hewn(r, o.sides, o.line * 7 + o.seed * 13 + prims.length, S), a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r, round: 0, ref: ax[2], bc: c, br: Math.hypot(...r) }); continue; }
        prims.push({ own: who(o, p), gz: swell(o, p), t: o.kind !== "box" ? 1 : 2, a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r, round: Math.min(o.round * S, ...r), ref: ax[2], bc: c, br: o.kind !== "box" ? Math.max(...r) : Math.hypot(...r) });
      }
    } else if (o.made) {
      const M = o.made, F = M.face === "front" ? [2, 1, 0] : M.face === "top" ? [0, 2, 1] : [0, 1, 2];
      for (const p of o.pts) { const q = place(o, p), m = mm(q.r, turn(o.tilt)), z = swell(o, p), k = S * (z || 1), c = V(q.v), side = p.joint?.endsWith("_r") && M.face !== "side" ? true : o.side < 0 && M.face !== "side"; let g: { turn?: Turned; pan?: Panel }, r: V3, ax: M3;
        if (o.kind === "lathe") { const t = turned(M.line, { ...M, thick: o.thick, S: k }), up = D(m[1]); g = { turn: t.q }; r = t.r; ax = [D(m[0]), up, D(m[2])]; const c1 = add(c, mul(up, t.q.mid)); prims.push({ ...g, own: who(o, p), gz: z, t: 2, a: c1, b: c1, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r, round: 0, ref: ax[2], bc: c1, br: Math.hypot(Math.max(r[0], r[2]), r[1]) }); }
        else { const t = panel(M.line, { ...M, thick: o.thick, round: o.round, flip: side, S: k }); g = { pan: t.q }; r = t.r; ax = [D(m[F[0]]), D(m[F[1]]), D(m[F[2]])]; prims.push({ ...g, own: who(o, p), gz: z, t: 2, a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r, round: 0, ref: ax[2], bc: c, br: Math.hypot(...r) }); }
      }
    } else if (o.kind === "roots") { // they leave the foot of a trunk and creep over what is under it
      const under = solids.filter((q) => !q.s.paint && !q.hosts && !q.s.cut && (!o.on || o.on.includes(q.s.letter)));
      for (const p of o.pts) { const q = place(o, p), R = q.rest[0] * S, c = V(q.v), high = add(c, mul(D(q.r[1]), R * 2.2)), skin = under.filter((k) => sdPrims(k, ...high, 1e9) > R), /* the trunk itself is no ground */ g = 0.5, f = (k: number) => { const a = [...c] as V3, b = [...c] as V3; a[k] += g; b[k] -= g; return skin.length ? field(skin, ...a) - field(skin, ...b) : D([0, 1, 0])[k]; }, up = unit([f(0), f(1), f(2)]), e1 = unit(sub(D(q.r[0]), mul(up, dot(D(q.r[0]), up)))), e2 = cross(up, e1);
        for (let i = 0; i < o.n; i++) { const h = (k: number) => hash3(i, k, o.line + o.seed); let a = ((i + 0.6 * (h(1) - 0.5)) / o.n) * 6.283 + 0.5, at = add(c, mul(add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a))), R * 0.35)); const L = o.len * S * (0.65 + 0.6 * h(2)), n = 6, way: { v: V3; r: number }[] = [{ v: add(at, mul(up, R * 1.9)), r: R * 0.42 }];
          for (let k = 1; k <= n; k++) { a += (h(k + 5) - 0.5) * 0.9; at = add(at, mul(add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a))), L / n)); if (skin.length) at = snapTo(skin, at, S * 3); const r = Math.max(0.7, R * 0.5 * (1 - (0.7 * k) / n)); way.push({ v: add(at, mul(up, r * 0.45)), r }); }
          let u = 0; for (let k = 0; k + 1 < way.length; k++) { const z = seg(way[k].v, way[k + 1].v, way[k].r, way[k + 1].r, u, D([0, 0, 1])); z.own = who(o, p); u += z.L; prims.push(z); } } }
    } else if (o.leaf === "strap") { // it lies on what is under it: the way between the points runs along the skin
      const skin = solids.filter((q) => !q.s.paint && !q.hosts && !q.s.cut && (!o.on || o.on.includes(q.s.letter))), W = o.w * S, P = o.pts.map((p) => V(place(o, { joint: p.joint, v: p.v }).v)), c0 = P.length > 2 ? spline(P.map((v) => ({ v, r: 0 })), 6).map((q) => q.v) : Array.from({ length: 9 }, (_, k) => add(mul(P[0], 1 - k / 8), mul(P[1], k / 8))), c = c0.map((v) => (skin.length ? snapTo(skin, v, S * 3) : v)); let u = 0;
      for (let i = 0; i + 1 < c.length; i++) { const q = seg(c[i], c[i + 1], W, W, u, D([0, 0, 1])); q.own = who(o, o.pts[Math.min(o.pts.length - 1, Math.round((i / c.length) * (o.pts.length - 1)))]); u += q.L; prims.push(q); }
    } else if (o.kind === "disc") {
      for (const p of o.pts) {
        const q = place(o, p), m = mm(q.r, turn(o.tilt)), i = "xyz".indexOf(o.axisSet ? o.axis : "z"), r: V3 = [q.rest[0] * S, q.rest[0] * S, Math.max(0.4, q.rest[1] * S)], c = V(q.v), ax: M3 = [D(m[(i + 1) % 3]), D(m[(i + 2) % 3]), D(m[i])];
        prims.push({ own: who(o, p), gz: swell(o, p), cyl: true, t: 2, a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r, round: Math.min(o.round * S, r[2]), ref: ax[2], bc: c, br: Math.hypot(r[0], r[2]) });
      }
    } else if (o.kind === "sheet") {
      const P = o.pts.map((p) => V(place(o, p).v));
      for (let i = 1; i + 1 < P.length; i++) { const a = P[0], b = P[i], c = P[i + 1], n = unit(cross(sub(b, a), sub(c, a))), bc = mul(add(add(a, b), c), 1 / 3); prims.push({ t: 3, a, b, c, n, ra: Math.max(0.3, o.thick * S), rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax: I3, r: [0, 0, 0], round: 0, ref: n, bc, br: Math.max(len(sub(a, bc)), len(sub(b, bc)), len(sub(c, bc))) + 1 }); }
    } else if (o.kind === "coat") {
      if (!core.length) core = solids.filter((q) => !q.s.paint);
      const area = o.pts.map((p) => { const q = place(o, p); return { c: V(q.v), r: q.rest[0] * S }; }), W = Math.max(0.55, o.w * S), H = o.len * S, step = o.step * S, plate = o.form === "plate";
      // feet, muzzles, faces: no root on them and no tuft across them. Toes and claws are bare unless bare=none
      const all = core.filter((q) => !q.s.cut), some = (q: Solid, f: (p: Prim) => boolean): Solid[] => { const l = q.prims.filter(f); return l.length ? [{ ...q, prims: l, hosts: undefined, ...ball(l) }] : []; }, isJoint = (n: string, own?: string) => own === n || own === `${n}_l` || own === `${n}_r` || (n.endsWith("*") && !!own?.startsWith(n.slice(0, -1)));
      const free = [...(o.bare.some((b) => b.j === "none") ? [] : all.filter((q) => q.s.toe)), ...o.bare.flatMap((b) => (b.v || b.j === "none" ? [] : all.flatMap((q) => (b.l ? (q.s.letter === b.l ? [q] : []) : some(q, (p) => isJoint(b.j!, p.own))))))];
      const holes = o.bare.flatMap((b) => (b.v ? s.joints.filter((j) => isJoint(b.j!, j.name)).map((j) => { const v = b.v!, w = sk.at.get(j.name)!; return { c: V(add(w.p, ap(w.r, [v[0], v[1], j.name.endsWith("_r") ? -v[2] : v[2]]))), r: v[3] * S }; }) : []));
      const taken = (p: V3, gap: number) => holes.some((h) => len(sub(p, h.c)) < h.r) || free.some((q) => len(sub(p, q.c)) < q.R + gap && sdPrims(q, ...p, 1e9) < gap);
      const near = (q: Solid) => core.filter((k) => len(sub(k.c, q.c)) < k.R + q.R + 3);
      const plant = (p: V3, N: V3, about: Solid[], m: M3, k: number) => {
        if (N[2] < -0.45 && !s.round) return; // the far side never shows
        if (area.length && !area.some((q) => len(sub(p, q.c)) < q.r)) return;
        const f = field(about, ...add(p, mul(N, 0.4))) - 0.4; const over = about.find((q) => q.id === hitId)?.s; if (f < -Math.max(1.2, H * 0.45) || (f < -0.35 && over && over.letter !== o.letter && !(o.on ?? "").includes(over.letter))) return; // under another form, or covered by another material
        const h1 = hash(k, 3, o.line), h2 = hash(k, 7, o.line), h3 = hash(k, 11, o.line), root = add(p, mul(N, Math.max(0, -f) - W * 0.35));
        let d = D(ap(m, o.dirSet ? o.dir : [-0.8, -0.8, 0])); d = add(d, mul(cross(N, d), plate ? 0 : (h1 - 0.5) * 0.55)); d = sub(d, mul(N, dot(d, N))); if (len(d) < 0.15) return; d = unit(add(unit(d), mul(N, o.lift)));
        let l = H * (plate ? 0.94 + 0.12 * h2 : 0.75 + 0.5 * h2);
        if (free.length || holes.length) { if (taken(p, 0.35)) return; while (taken(add(root, mul(d, l)), W * 0.5) || taken(add(root, mul(d, l * 0.55)), W * 0.5)) { l *= 0.7; if (l < Math.max(1.2, H * 0.3)) return; } }
        if (o.form === "bump") { const b = W * (0.65 + 0.7 * h2 * h2); prims.push({ ...seg(add(p, mul(N, Math.max(0, -f) + b * (o.lift - 0.35))), add(p, mul(N, Math.max(0, -f) + b * (o.lift - 0.35))), b, b, 0, N), N, hue: h3 - 0.5 }); return; }
        if (o.form === "hair") prims.push({ ...seg(root, add(root, mul(d, l)), W, 0.25, 0, N), N, hue: h3 - 0.5 });
        else { const sd = unit(cross(N, d)), up = unit(cross(d, sd)), r: V3 = [l * 0.62, W, Math.max(0.5, W * 0.38)], c = add(root, mul(d, l * 0.35)); prims.push({ ...seg(c, c, 0, 0, 0, N), t: 1, ax: [d, sd, up], r, br: Math.max(...r), bc: c, N, hue: h3 - 0.5 }); }
      };
      for (const q of core.filter((q) => q.s.part === o.part && !q.s.cut && (!o.on || o.on.includes(q.s.letter)) && q.s.kind !== "sheet" && q.s.kind !== "spikes" && q.s.kind !== "shell" && q.s.kind !== "fan")) {
        const about = near(q), m = rots.get(q)!; let k = q.id * 1000;
        for (const [i, a] of q.prims.entries()) {
          const from = prims.length, z = a.gz ?? 1; // as many tufts on a chest breathing in as on one breathing out
          if (a.turn || a.pan) { const own: Solid = { ...q, prims: [a], hosts: undefined, planes: undefined }, G = (p: V3): V3 => { const e = 0.4, f = (k: number) => { const u = [...p] as V3, v = [...p] as V3; u[k] += e; v[k] -= e; return sdPrims(own, ...u, 1e9) - sdPrims(own, ...v, 1e9); }; return unit([f(0), f(1), f(2)]); };
            (a.turn ? overTurned(a.turn, step) : overPanel(a.pan!, a.r, step)).forEach((l, j) => { let p = add(a.a, add(add(mul(a.ax[0], l[0]), mul(a.ax[1], l[1])), mul(a.ax[2], l[2]))); for (let t = 0; t < 5; t++) p = sub(p, mul(G(p), sdPrims(own, ...p, 1e9))); if (Math.abs(sdPrims(own, ...p, 1e9)) < 0.5 && !(a.turn && spotOn(a, p).inner)) plant(p, G(p), about, m, k + j); });
          } else if (a.t === 0) {
            const ax = a.L > 0.01 ? unit(a.ab) : ([0, 1, 0] as V3), e1 = unit(sub(a.ref, mul(ax, dot(a.ref, ax)))), e2 = cross(ax, e1), first = Math.ceil(a.u0 / step - 1e-6);
            if (q.s.tip && a.u0 + a.L > 0.74 * q.prims.reduce((m, b) => Math.max(m, b.u0 + b.L), 0)) continue; // the tip has its own color
            for (let g = first; g * step < a.u0 + a.L || (a.L < 0.01 && g === first); g++) { const t = a.L > 0.01 ? (g * step - a.u0) / a.L : 0, r = a.ra + (a.rb - a.ra) * t, n = Math.max(4, Math.round((2 * Math.PI * r) / (step * 0.95 * z))); for (let j = 0; j < n; j++) { const an = ((j + (g & 1) * 0.5 + (plate ? 0 : (hash(g, j, k) - 0.5) * 0.4)) / n) * 2 * Math.PI, N = add(mul(e1, Math.cos(an)), mul(e2, Math.sin(an))); plant(onto(a, add(add(a.a, mul(a.ab, t)), mul(N, r)), N), N, about, m, k + g * 61 + j); } }
            for (const [end, dir, r] of [[a.a, -1, a.ra], [a.b, 1, a.rb]] as const) if ((dir < 0 && i === 0) || (dir > 0 && i === q.prims.length - 1)) { const n = Math.round((2 * Math.PI * r * r) / (step * step * z * z)); for (let j = 0; j < n; j++) { const y = (j + 0.5) / n, w = Math.sqrt(1 - y * y), an = j * 2.39996, N = add(mul(ax, dir * y), add(mul(e1, w * Math.cos(an)), mul(e2, w * Math.sin(an)))); plant(onto(a, add(end, mul(N, r)), N), N, about, m, k + 700 + j * 3 + dir); } }
          } else {
            const [A, B, C] = a.r, n = Math.round((4 * Math.PI * ((((A * B) ** 1.6 + (A * C) ** 1.6 + (B * C) ** 1.6) / 3) ** (1 / 1.6))) / (step * step * z * z));
            // hair is scattered; plates stand in staggered rows across the way they point
            const us: V3[] = [], dir = D(ap(m, o.dirSet ? o.dir : [-0.8, -0.8, 0])), al = a.ax.map((v) => Math.abs(dot(v, dir))), I = al.indexOf(Math.max(...al)), J = (I + 1) % 3, K = (I + 2) % 3;
            if (plate) { const R = Math.max(2, Math.round((Math.PI * (a.r[I] + (a.r[J] + a.r[K]) / 2)) / 2 / step / z)); for (let g = 0; g < R; g++) { const th = ((g + 0.5) / R) * Math.PI, w = Math.sin(th), m = Math.max(1, Math.round((Math.PI * w * (a.r[J] + a.r[K])) / (step * 0.95 * z))); for (let j = 0; j < m; j++) { const an = ((j + (g & 1) * 0.5) / m) * 2 * Math.PI, u: V3 = [0, 0, 0]; u[I] = Math.cos(th); u[J] = w * Math.cos(an); u[K] = w * Math.sin(an); us.push(u); } } }
            else for (let j = 0; j < n; j++) { const y = 1 - (2 * (j + 0.5)) / n, w = Math.sqrt(1 - y * y), an = j * 2.39996; us.push([w * Math.cos(an), y, w * Math.sin(an)]); }
            for (let j = 0; j < us.length; j++) { let u = us[j]; if (a.t === 2) u = mul(u, 1 / Math.max(...u.map(Math.abs))); const at = (v: V3) => add(add(mul(a.ax[0], v[0]), mul(a.ax[1], v[1])), mul(a.ax[2], v[2])), N = unit(at([u[0] / A, u[1] / B, u[2] / C])); plant(add(a.a, at([u[0] * A, u[1] * B, u[2] * C])), N, about, m, k + j); }
          }
          k += 97; for (let i = from; i < prims.length; i++) prims[i].own = a.own;
        }
      }
      if (!prims.length) return;
    } else if (o.kind === "fan") {
      // blades that overlap like feathers: each one a flat leaf, laid a little under the one before
      const P = o.pts.map((p) => { const q = place(o, p); return { v: V(q.v), r: (o.row ? o.len : q.rest[0]) * S, m: q.r }; }), c = P.length > 2 ? spline(P, 8) : P, L = [0]; for (let i = 1; i < c.length; i++) L.push(L[i - 1] + len(sub(c[i].v, c[i - 1].v)));
      const a = unit(o.dir), b = len(o.to) ? unit(o.to) : a, all = L[L.length - 1]; let N = cross(a, b); if (len(N) < 0.1) N = cross(a, P.length > 1 ? unit(sub(o.pts[o.pts.length - 1].v.slice(0, 3) as V3, o.pts[0].v.slice(0, 3) as V3)) : [0, 0, 1]); if (len(N) < 0.1) N = [0, 0, 1];
      if (o.row) { // a wing: along the arm feathers trail, over the hand they swing round to its tip
        const h = P.length - 1, hand = unit(sub(P[h].v, P[h - 1].v)), split = P.length > 2 ? L[8 * (h - 1)] / all : 0.35, trail = unit(D(ap(P[0].m, unit(o.dir)))); let n = cross(hand, trail); if (len(n) < 0.05) n = [0, 0, 1]; n = unit(n); if (dot(n, front) < 0) n = mul(n, -1);
        const W0 = Math.max(0.8, o.w * S), feather = (t: number) => {
          const w = Math.min(0.999, t) * all; let k = 1; while (k < c.length - 1 && L[k] < w) k++; const f = (w - L[k - 1]) / (L[k] - L[k - 1] || 1), q = add(c[k - 1].v, mul(sub(c[k].v, c[k - 1].v), f)), u = t <= split ? 0 : (t - split) / (1 - split), e = u * u * (3 - 2 * u) * 0.94;
          const d = unit(add(mul(trail, 1 - e), mul(hand, e))), l = o.len * S * (0.62 + 0.24 * Math.min(1, t / Math.max(0.1, split)) + 0.34 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.62)); return { q, d, l, tip: add(q, mul(d, l * 0.8)) };
        };
        // even steps along the OUTER edge, and as many feathers as it takes to close it: gaps show there, not at the arm
        const M = 160, A = [0]; for (let i = 1, a = feather(0).tip; i <= M; i++) { const b = feather(i / M).tip; A.push(A[i - 1] + len(sub(b, a))); a = b; }
        const count = Math.max(o.n, Math.min(36, Math.ceil(A[M] / Math.max(3, W0 * 2.6)) + 1)), W = Math.max(W0, (A[M] / (count - 1)) * 0.68); // few and wide: each one stays visible
        for (let i = 0, g = 0; i < count; i++) {
          const want = (A[M] * i) / Math.max(1, count - 1); while (g < M && A[g] < want) g++; const t = g / M, { q, d, l } = feather(t), sd = unit(cross(n, d)), r: V3 = [l / 2, W, Math.max(0.5, W * 0.26)]; for (const n1 of s.round && o.row > 1 ? [n, mul(n, -1)] : [n]) { const at = add(add(q, mul(d, l * 0.45)), mul(n1, (o.row - 1) * 1.1 * Math.max(0.8, S) + (o.row === 1 ? 0.5 - t : 0) * W * 0.8 + (i & 1) * 0.25));
          prims.push({ ...seg(at, at, 0, 0, 0, n), own: who(o, o.pts[Math.min(o.pts.length - 1, t <= split ? 0 : P.length - 2)]), t: 1, ax: [d, sd, n1], r, br: Math.max(...r), bc: at, N: n1, hue: (hash(i, o.row, o.line) - 0.5) * 0.5 }); } // coverts lie on both sides of a wing
        }
      } else {
      let n = D(ap(P[0].m, unit(N))); if (dot(n, front) < 0) n = mul(n, -1);
      for (let i = 0; i < o.n; i++) {
        const t = o.n > 1 ? i / (o.n - 1) : 0, w = t * all; let k = 1; while (k < c.length - 1 && L[k] < w) k++; const f = c.length > 1 ? (w - L[k - 1]) / (L[k] - L[k - 1] || 1) : 0, q = c.length > 1 ? add(c[k - 1].v, mul(sub(c[k].v, c[k - 1].v), f)) : c[0].v, l = c.length > 1 ? c[k - 1].r + (c[k].r - c[k - 1].r) * f : c[0].r;
        const m = P[Math.min(P.length - 1, Math.floor(t * P.length))].m, d = D(ap(m, unit(add(mul(a, 1 - t), mul(b, t))))), sd = unit(cross(n, d)), up = unit(cross(d, sd)), W = Math.max(0.7, o.w * S), r: V3 = [l / 2, W, Math.max(0.55, W * 0.3)], at = add(add(q, mul(d, l * 0.46)), mul(up, -t * W * 0.5 * Math.sign(dot(up, n)) - (i & 1) * 0.35));
        prims.push({ ...seg(at, at, 0, 0, 0, n), t: 1, ax: [d, sd, up], r, br: Math.max(...r), bc: at, N: dot(up, front) < 0 ? mul(up, -1) : up, hue: (hash(i, 3, o.line) - 0.5) * 0.6 });
      } }
    } else if (o.kind === "cloth") {
      // cloth that hangs along its points: each one gives half the width there; folds start at the top edge and open downward
      const cloak = figure && !over(o.pts.map((p) => { const v = p.v.slice(0, p.v.length - sizesIn(o, p)), at: V3 = v.length ? (v as V3) : [0, 0, 0]; return p.joint ? add(s.joints.find((q) => q.name === p.joint)!.p, at) : at; }));
      const P = o.pts.map((p) => { const q = place(o, p); return { v: V(q.v), r: q.rest[0] * S, m: q.r }; }), c = spline(P.length > 2 ? P : [P[0], { v: mul(add(P[0].v, P[1].v), 0.5), r: (P[0].r + P[1].r) / 2, m: P[0].m }, P[1]], P.length > 5 ? 2 : cloak ? 5 : 3), N = c.length - 1, K = Math.max(cloak ? 10 : 4, Math.min(20, Math.round(o.folds * 4.5))), side = o.dirSet ? unit(o.dir) : ([0, 0, 1] as V3), wide = Math.max(...c.map((q) => q.r));
      const row = c.map((q, i) => { const t = i / N, m = P[Math.min(P.length - 1, Math.floor(t * P.length))].m, d = unit(sub(c[Math.min(N, i + 1)].v, c[Math.max(0, i - 1)].v)); let a = D(ap(m, side)); a = unit(sub(a, mul(d, dot(a, d)))); const n = unit(cross(a, d)); return Array.from({ length: K + 1 }, (_, k) => { const u = (k / K) * 2 - 1, g = Math.PI * o.folds * ((u + 1) / 2 + 0.09 * Math.sin(2.3 * u + o.line) + 0.05 * Math.sin(4.7 * u + 2.1 * o.line + t)), px = (2 * (s.round ? 1 : Math.hypot(a[0], a[1])) * q.r) / Math.max(1, o.folds), w = (1.9 * Math.sin(g) ** 2 - 0.95) * (0.7 + 0.3 * Math.sin(3.1 * u + 1.7 * o.line)) * o.deep * (0.12 + 0.88 * t) * Math.min(3 * S, (q.r / Math.max(1, o.folds)) * 0.5) * Math.max(0.12, Math.min(1, (px - 1.5) / 6)); return add(add(q.v, mul(a, u * q.r)), add(mul(n, o.folds ? w - 0.12 * q.r * u * u : 0), i === N && o.folds ? mul(d, w * 0.45) : [0, 0, 0])); }); });
      const lay = (row: V3[][]): Prim[] => { const prims: Prim[] = [], own = (i: number) => who(o, o.pts[Math.min(o.pts.length - 1, Math.floor((i / N) * (o.pts.length - 1)))]), tri = (a: V3, b: V3, q: V3, j: string, hem: [V3, V3][], N: V3) => { const n0 = cross(sub(b, a), sub(q, a)); if (len(n0) < 0.02) return; const n = unit(n0), bc = mul(add(add(a, b), q), 1 / 3); prims.push({ own: j, N, ...(hem.length ? { hem } : {}), t: 3, a, b, c: q, n, ra: Math.max(0.5, o.thick * S), rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax: I3, r: [0, 0, 0], round: 0, ref: n, bc, br: Math.max(len(sub(a, bc)), len(sub(b, bc)), len(sub(q, bc))) + 1 }); };
      for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) { const flat = unit(cross(sub(row[i][K], row[i][0]), sub(row[i + 1][K >> 1], row[i][K >> 1]))) /* as if it had no folds */, hem: [V3, V3][] = o.trim ? [...(i === N - 1 ? [[row[N][k], row[N][k + 1]] as [V3, V3]] : []), ...(k < 2 ? [[row[i][0], row[i + 1][0]] as [V3, V3]] : []), ...(k > K - 3 ? [[row[i][K], row[i + 1][K]] as [V3, V3]] : [])] : []; tri(row[i][k], row[i + 1][k], row[i][k + 1], own(i), hem, flat); tri(row[i + 1][k], row[i + 1][k + 1], row[i][k + 1], own(i), hem, flat); } return prims; }; prims.push(...lay(row)); if (cloak && !s.parts[o.part]?.float) hung.push({ id: solids.length, row, lay });
    } else if (o.kind === "blade") {
      // a flat form with a ridge along its middle: tail tips, fins, leaves, spear heads
      const P = o.pts.map((p) => { const q = place(o, p); return { v: V(q.v), r: 1, m: q.r }; }), c = spline(P.length > 2 ? P : [P[0], { v: mul(add(P[0].v, P[1].v), 0.5), r: 1 }, P[1]], o.leaf === "sword" ? 7 : 5), W = (o.w === 1 ? 5 : o.w) * S, N = c.length - 1, form = o.leaf || "leaf", up = D(ap(P[0].m, unit(o.dirSet ? o.dir : [0, 1, 0])));
      const tip = 1 - Math.min(0.4, (5 * W) / Math.max(1, len(sub(P[P.length - 1].v, P[0].v))));
      const wide = (t: number, s: number) => form === "sword" ? (t < tip ? 1 : Math.max(0, 1 - (t - tip) / (1 - tip)) ** 0.9) : form === "leaf" ? Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)) ** 0.8 : form === "spade" ? (t < 0.32 ? 0.12 + 0.88 * Math.sin((t / 0.32) * Math.PI / 2) : 1.02 * (1 - ((t - 0.32) / 0.68) ** 1.25)) : form === "arrow" ? 1 - t : s > 0 ? Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.1)) : 0.12;
      let last: V3 | undefined; const thick = s.round ? 0.6 * Math.max(0.8, S) : 0; for (const back of s.round ? [1, -1] : [1]) { last = undefined;
      const row = c.map((q, i) => { const t = i / N, d = unit(sub(c[Math.min(N, i + 1)].v, c[Math.max(0, i - 1)].v)); let s = sub(up, mul(d, dot(up, d))); if (len(s) < 0.1) s = cross(d, front); if (len(s) < 0.1) s = cross(d, [1, 0, 0]); s = unit(s); let n = unit(cross(d, s)); if (dot(n, last ?? front) < 0) n = mul(n, -1); last = n; n = mul(n, back); const barb = form === "arrow" && i === 0 ? mul(d, -W * 0.55) : ([0, 0, 0] as V3), rim = form !== "sword" ? thick : 0 /* a picture draws the thickness of the skin around it */, a = Math.max(0.05, wide(t, 1)) * W + rim, b = Math.max(0.05, wide(t, -1)) * W + rim; return { n, m: add(q.v, mul(n, Math.min(a, W) * 0.42)), a: add(add(q.v, mul(s, a)), barb), b: add(sub(q.v, mul(s, b)), barb) }; });
      const tri = (a: V3, b: V3, c: V3, face: V3) => { const n0 = cross(sub(b, a), sub(c, a)); if (len(n0) < 0.02) return; const n1 = unit(n0), n = s.round && dot(n1, face) < 0 ? mul(n1, -1) : n1 /* a model shows the outside of a face only */, bc = mul(add(add(a, b), c), 1 / 3); prims.push({ t: 3, a, b, c, n, ra: 0.55 * Math.max(0.8, S), rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax: I3, r: [0, 0, 0], round: 0, ref: n, bc, br: Math.max(len(sub(a, bc)), len(sub(b, bc)), len(sub(c, bc))) + 1 }); };
      if (form === "sword") { // ground edges and two flat faces that meet in a ridge
        const cut = W > 1.8 ? [-1, -0.55, 0, 0.55, 1] : [-1, 0, 1], high = W > 1.8 ? [0, 0.32, 0.42, 0.32, 0] : [0, 0.4, 0], at = (i: number, k: number) => { const q = row[i], mid = mul(add(q.a, q.b), 0.5), h = len(sub(q.a, q.b)) / 2, n = unit(sub(q.m, mid)); return add(add(mid, mul(sub(q.a, mid), cut[k])), mul(n, high[k] * h)); };
        for (let i = 0; i < N; i++) for (let k = 0; k + 1 < cut.length; k++) { tri(at(i, k), at(i + 1, k), at(i, k + 1), row[i].n); tri(at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), row[i].n); }
      } else for (let i = 0; i < N; i++) for (const e of ["a", "b"] as const) { tri(row[i].m, row[i + 1].m, row[i][e], row[i].n); tri(row[i + 1].m, row[i + 1][e], row[i][e], row[i].n); } }
    } else { // spikes: cones along a path
      const P = o.pts.map((p) => { const q = place(o, p); return { v: q.v, r: q.rest[0], m: q.r }; }), c = P.length > 2 ? spline(P, 8) : P; let run = 0, next = 0, k = 0; const total = c.reduce((q, p, i) => q + (i ? len(sub(p.v, c[i - 1].v)) : 0), 0);
      for (let i = 0; i + 1 < c.length; i++) { const L = len(sub(c[i + 1].v, c[i].v)); while (next <= run + L + 1e-6 && next <= total) { const t = L ? (next - run) / L : 0, b = add(c[i].v, mul(sub(c[i + 1].v, c[i].v), t)), h = (c[i].r + (c[i + 1].r - c[i].r) * t) * (k++ % 2 ? 0.75 : 1), m = P[Math.min(P.length - 1, Math.floor((next / (total || 1)) * P.length))].m, d = unit(ap(m, o.dir)); const z = seg(V(b), V(add(b, mul(d, h))), Math.max(0.5, o.r * S), 0.25, 0, D(m[2])); z.own = who(o, o.pts[Math.min(P.length - 1, P.length > 2 ? Math.round((i + t) / 8) : Math.round(t))]); /* each spike stands on the joint next to it */ prims.push(z); next += o.step; } run += L; }
    }
    for (const q of prims) q.own ??= who(o, o.pts[0]); if (o.ragged) for (const q of prims) { q.rag = { a: o.ragged * Math.max(0.6, S), seed: o.line * 7 + 1 }; q.br += o.ragged * S; }
    const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
    for (const q of prims) for (const [c, rx, ry] of q.loft ? [[q.a, 1.3 * q.loft.far, 1.3 * q.loft.far], [q.b, 1.3 * q.loft.far, 1.3 * q.loft.far]] as [V3, number, number][] : q.t === 0 ? [[q.a, q.ra, q.ra], [q.b, q.rb, q.rb]] as [V3, number, number][] : q.t === 1 ? [[q.a, Math.hypot(q.ax[0][0] * q.r[0], q.ax[1][0] * q.r[1], q.ax[2][0] * q.r[2]), Math.hypot(q.ax[0][1] * q.r[0], q.ax[1][1] * q.r[1], q.ax[2][1] * q.r[2])]] as [V3, number, number][] : q.t === 2 ? [[q.a, Math.abs(q.ax[0][0] * q.r[0]) + Math.abs(q.ax[1][0] * q.r[1]) + Math.abs(q.ax[2][0] * q.r[2]), Math.abs(q.ax[0][1] * q.r[0]) + Math.abs(q.ax[1][1] * q.r[1]) + Math.abs(q.ax[2][1] * q.r[2])]] as [V3, number, number][] : [q.a, q.b, q.c!].map((v) => [v, 0.6, 0.6]) as [V3, number, number][]) { box[0] = Math.min(box[0], c[0] - rx); box[1] = Math.min(box[1], c[1] - ry); box[2] = Math.max(box[2], c[0] + rx); box[3] = Math.max(box[3], c[1] + ry); }
    const r = Math.max(...prims.map((q) => (q.turn ? (q.turn.th ? q.turn.th * 2 : 4) : q.pan ? q.pan.th * 2 + q.pan.puff : q.t === 0 ? Math.max(q.ra, q.rb) : q.t === 3 ? 0.5 : Math.min(...q.r))));
    solids.push(settle({ s: o, prims: prims.map(tuned), k: o.kind === "coat" || o.kind === "fan" || o.kind === "blade" || o.kind === "cloth" ? 0 : o.blend !== undefined ? o.blend * S : Math.min(1.8 * Math.max(1, S), r * 0.7), id: solids.length, thin: r < (o.made ? 2.6 : 1.15) && o.kind !== "coat" && o.kind !== "fan", rad: o.made ? Math.max(...prims[0].r) / 2 : r, box, ...(o.kind === "limb" && o.folds ? (() => { const a = prims[0].a, b = prims[prims.length - 1].b, ax = unit(sub(b, a)), e1 = unit(Math.abs(ax[2]) < 0.9 ? cross(ax, [0, 0, 1]) : cross(ax, [1, 0, 0])); return { flute: { a, ax, e1, e2: cross(ax, e1), L: Math.max(1, len(sub(b, a))), n: 2 * Math.max(1, Math.round(o.folds / 2)), deep: o.deep * Math.min(3.4 * S, 0.24 * r), seed: o.line } }; })() : {}), ...(o.clip ? { planes: o.clip.map((n) => { const q = place(o, o.pts[0]); return { p: V(q.v), n: D(ap(q.r, n)) }; }) } : {}), ...(o.slab ? { planes: o.slab.flatMap((t, i) => { if (Math.abs(t) > 1e5) return []; const v = o.pts[0].v, q = place(o, { joint: o.pts[0].joint, v: [v[0], t, v[2], 1] }); return [{ p: V(q.v), n: mul(D(ap(q.r, [0, 1, 0])), i ? 1 : -1) }]; }) } : {}), ...ball(prims) }));
    if (o.grow && (o.kind === "ball")) { const g = o.paint ? (o.grow === "grass" ? (o.len === 4 ? 5 : o.len * S) : 1) : 2, me = solids[solids.length - 1]; me.box = [me.box[0] - 2, me.box[1] - 2, me.box[2] + 2, me.box[3] + g]; if (o.grow === "drop") me.box[1] -= (o.len === 4 ? 5 : o.len * S); }
    if (o.open && prims.length) { const q = prims[prims.length - 1], me = solids[solids.length - 1], e = frame(o.pts[o.pts.length - 1].joint ?? o.at), a = unit(q.ab), J = o.pts[o.pts.length - 1].joint ?? o.at ?? root.name, down = D(unit(ap(e.r, [0, -1, 0]))), n = unit(J !== (o.pts[0].joint ?? o.at ?? root.name) && dot(a, down) > 0.6 ? down : a); me.planes = [...(me.planes ?? []), { p: q.b, n }]; } // a hem with a joint of its own lies level with that joint
    if (o.kind === "shell") {
      const me = solids[solids.length - 1], q = place(o, o.pts[0]); me.k = 0; me.thin = false; me.th = (o.thick === 0.45 ? 1.2 : o.thick) * S; me.axis = D(unit(ap(q.r, o.dirSet ? o.dir : [0, -1, 0])));
      me.hosts = solids.filter((h) => h !== me && !h.hosts && !h.s.paint && (h.s.cut || !o.on || o.on.includes(h.s.letter)) && h.s.kind !== "spikes" && h.s.kind !== "sheet" && h.s.kind !== "fan" && len(sub(h.c, me.c)) < h.R + me.R).map((h) => (h.s.cut ? h : settle({ ...h, k: Math.max(h.k, 4 * S), s: { ...h.s, blend: 1 } }))); // metal spans the small bumps instead of copying them
      const J = who(o, o.pts[0]), was = rest?.solids[me.id];
      if (!o.soft && o.pts.every((p) => who(o, p) === J)) { // a plate: beaten into its form once, then carried by its joint
        me.rigid = J; const up = [J]; for (let k = J; (k = s.joints.find((q) => q.name === k)?.parent ?? ""); ) up.push(k); me.under = up;
        if (was?.hosts) { const g = go(J); me.prims = was.prims.map((p) => carried(p, g)); Object.assign(me, ball(me.prims)); me.hosts = was.hosts.map((h) => ({ ...h, prims: h.prims.map((p) => carried(p, g)), c: g.p(h.c), ...(h.planes ? { planes: h.planes.map((q) => ({ p: g.p(q.p), n: g.d(q.n) })) } : {}) })); }
      }
      if (!me.hosts.some((h) => !h.s.cut)) throw new ArtError(`line ${o.line}: this shell touches no shape${o.on ? ` of ${o.on}` : ""}`, { hint: "its points are the middle and size of the AREA it covers; the plate takes its form from the body inside that area" });
    }
    if (o.kind === "shell" && !(rest && solids[solids.length - 1].rigid)) { const me = solids[solids.length - 1], hs = me.hosts!.filter((h) => !h.s.cut), t = me.th!; me.box = [Math.max(me.box[0], Math.min(...hs.map((h) => h.box[0])) - t), Math.max(me.box[1], Math.min(...hs.map((h) => h.box[1])) - t), Math.min(me.box[2], Math.max(...hs.map((h) => h.box[2])) + t), Math.min(me.box[3], Math.max(...hs.map((h) => h.box[3])) + t)]; }
    if (o.kind !== "coat") rots.set(solids[solids.length - 1], frame(o.pts[0].joint ?? o.at).r);
  });
  for (const h of hung) { // a cloak lies on whoever wears it
    const me = solids[h.id]; if (!me) continue; const under = (j?: string) => { for (let k = j; k; k = s.joints.find((q) => q.name === k)?.parent) if (/^(hand|palm|grip)/.test(k)) return true; return false; }, was = rest?.sheets.get(h.id), reach = 0.11 * tallOf(s) * S; if ((was && !was.worn) || under(who(me.s, me.s.pts[0]))) continue;
    const body = solids.filter((q) => q !== me && !q.paint && !q.cuts && !q.ghost && !["cloth", "hair", "coat", "fan", "sheet", "spikes", "digits"].includes(q.s.kind) && (!under(who(q.s, q.s.pts[0])) || ["limb", "arm"].includes(q.s.kind)) && len(sub(q.c, me.c)) < q.R + me.R + 2 * reach); if (!body.length) continue;
    const rows = seat(h.row, (p) => field(body, ...p), { touch: 0.5 * Math.max(0.8, S), clear: Math.max(0.9, 0.028 * tallOf(s) * 0.5 * S), reach, worn: was?.worn }); sheets.set(h.id, { rows: rows ?? h.row, worn: !!rows }); if (!rows) continue;
    const prims = h.lay(rows).map(tuned); if (!prims.length) continue; const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9]; for (const r of rows) for (const v of r) { box[0] = Math.min(box[0], v[0] - 0.6); box[1] = Math.min(box[1], v[1] - 0.6); box[2] = Math.max(box[2], v[0] + 0.6); box[3] = Math.max(box[3], v[1] + 0.6); } Object.assign(me, { prims, box, ...ball(prims) }); }
  if (s.sunk) { const n = D([0, -1, 0]), y = V([0, 0, 0])[1]; for (const o of solids) { o.planes = [...(o.planes ?? []), { p: [0, 0, 0], n }]; const p = (s.pitch + (pose.pitch ?? 0)) * RAD; o.box[1] = Math.max(o.box[1], Math.min(o.box[3], y - Math.max(0, o.c[2] / Math.max(0.2, Math.cos(p)) + o.R) * Math.sin(p))); } }
  for (const o of solids) { o.hosts = o.hosts?.map((h) => some(h, h.prims, h.c, h.R)); }
  if (s.place) for (const o of solids) for (const q of o.prims) if (q.code === 6 || q.code === 7 || q.code === 9 || q.code === 10) q.slab = q.code === 7 ? 0.9 * q.r[2] + 1 : 2.5;
  return { fits, sk, cam, solids, decals, go, wears, sheets };
}

/** Along a hair to the skin of a hull, which is no tube. */
function onto(q: Prim, p: V3, N: V3): V3 { if (q.loft) for (let i = 0; i < 4; i++) p = sub(p, mul(N, loftDist(q.loft, ...p))); return p; }
/** The nearest point of the skin. */
function grad(body: Solid[], p: V3): V3 { const e = 0.6; return [0, 1, 2].map((k) => { const a = [...p] as V3, b = [...p] as V3; a[k] += e; b[k] -= e; return (field(body, ...a) - field(body, ...b)) / (2 * e); }) as V3; }
function snapTo(body: Solid[], p: V3, scale: number): V3 { for (let k = 0; k < 4; k++) { const f = field(body, ...p), e = 0.3; if (Math.abs(f) < 0.15 || Math.abs(f) > 7 * Math.max(1, scale)) break; const g = unit([field(body, p[0] + e, p[1], p[2]) - f, field(body, p[0], p[1] + e, p[2]) - f, field(body, p[0], p[1], p[2] + e) - f]); p = sub(p, mul(g, f)); } return p; }
/** A sphere around all of a solid: most of them are too far away to matter at any one point. */
function ball(P: Prim[]): { c: V3; R: number } {
  const c = mul(P.reduce((a, q) => add(a, q.bc), [0, 0, 0] as V3), 1 / P.length); return { c, R: Math.max(...P.map((q) => len(sub(q.bc, c)) + q.br)) };
}

function dist(q: Prim, x: number, y: number, z: number): number {
  // a disc keeps its flat top: only its rim wanders, in long uneven bays
  if (q.cyl && q.rag) { const w: V3 = [x - q.a[0], y - q.a[1], z - q.a[2]], i = dot(w, q.ax[0]), j = dot(w, q.ax[1]), l = Math.hypot(i, j) || 1, R = q.r[0], n = (q.rag.a * (rag3((i / l) * R, (j / l) * R, 7, 5 + 2.4 * q.rag.a, q.rag.seed) + 0.45 * rag3((i / l) * R, (j / l) * R, 3, 3.2 + q.rag.a, q.rag.seed + 3))) / l, m = add(mul(q.ax[0], i * n), mul(q.ax[1], j * n)); return 0.75 * plain(q, x + m[0], y + m[1], z + m[2]); }
  const d = plain(q, x, y, z); if (!q.rag) return d; const far = q.rag.a * 1.2; if (d > far + 0.6) return d - far; if (d < -far - 0.6) return d + far;
  const X = x - q.px!, Y = y - q.py!, Z = z - q.pz!; let a = X, b = Y, c = Z;
  if (q.W) { const [ax, e1, e2] = q.W, ab = q.ab, h = Math.max(0, Math.min(1, (X * ab[0] + Y * ab[1] + Z * ab[2]) / q.l2)), i = X - ab[0] * h, j = Y - ab[1] * h, k = Z - ab[2] * h; a = q.u0 + (q.L > 0.01 ? X * ax[0] + Y * ax[1] + Z * ax[2] : 0); b = i * e1[0] + j * e1[1] + k * e1[2]; c = i * e2[0] + j * e2[1] + k * e2[2]; }
  else if (q.t !== 3) { const F = q.F!; a = X * F[0] + Y * F[1] + Z * F[2]; b = X * F[3] + Y * F[4] + Z * F[5]; c = X * F[6] + Y * F[7] + Z * F[8]; }
  return 0.8 * (d + q.rag.a * rag3(a, b, c, 3.8 + 0.7 * q.rag.a, q.rag.seed));
}
function plain(q: Prim, x: number, y: number, z: number): number {
  const px = x - q.px!, py = y - q.py!, pz = z - q.pz!, F = q.F!;
  if (q.loft) return loftDist(q.loft, x, y, z);
  if (q.t === 0) { const e = F[0], f = F[1], g = F[2]; let h = (px * e + py * f + pz * g) / F[3]; h = h < 0 ? 0 : h > 1 ? 1 : h; const a = px - e * h, b = py - f * h, c = pz - g * h; return Math.sqrt(a * a + b * b + c * c) - (F[4] + F[5] * h); }
  if (q.t === 3) {
    const n = q.n!, h = px * n[0] + py * n[1] + pz * n[2], X = x - h * n[0], Y = y - h * n[1], Z = z - h * n[2], E = (q.edge ??= [q.a, q.b, q.b, q.c!, q.c!, q.a]); let inside = true, e = 1e18;
    for (let i = 0; i < 6; i += 2) {
      const A = E[i], B = E[i + 1], ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], wx = X - A[0], wy = Y - A[1], wz = Z - A[2];
      if ((ey * wz - ez * wy) * n[0] + (ez * wx - ex * wz) * n[1] + (ex * wy - ey * wx) * n[2] < 0) inside = false;
      const t = Math.max(0, Math.min(1, (wx * ex + wy * ey + wz * ez) / (ex * ex + ey * ey + ez * ez || 1))), a = wx - t * ex, b = wy - t * ey, c = wz - t * ez; e = Math.min(e, a * a + b * b + c * c);
    }
    return (inside ? Math.abs(h) : Math.sqrt(h * h + e)) - q.ra;
  }
  const u = px * F[0] + py * F[1] + pz * F[2], v = px * F[3] + py * F[4] + pz * F[5], w = px * F[6] + py * F[7] + pz * F[8], ra = F[9], rb = F[10], rc = F[11];
  if (q.code === 2) { const o = q.round, a = Math.abs(u) - ra + o, b = Math.abs(v) - rb + o, c = Math.abs(w) - rc + o, A = a > 0 ? a : 0, B = b > 0 ? b : 0, C = c > 0 ? c : 0, m = a > b ? (a > c ? a : c) : b > c ? b : c; return Math.sqrt(A * A + B * B + C * C) + (m < 0 ? m : 0) - o; }
  if (q.code === 1) { const a = u / ra, b = v / rb, c = w / rc, k0 = Math.sqrt(a * a + b * b + c * c), d = u / (ra * ra), e = v / (rb * rb), f = w / (rc * rc), k1 = Math.sqrt(d * d + e * e + f * f); return k1 < 1e-9 ? -Math.min(ra, rb, rc) : (k0 * (k0 - 1)) / k1; }
  if (q.turn) return turnedDist(q.turn, u, v, w); if (q.pan) return panelDist(q.pan, u, v, w);
  if (q.mason) return 0.9 * masonDist(q.mason, u, v, w); if (q.drape) return drapeDist(q.drape, u, v, w); if (q.puff) return cushionDist(q.r, u, v, w);
  if (q.saw || q.inner) {
    const G = q.G!; let d = -1e9, i = 0; for (let k = 0; k < G.length; k += 4) { const t = u * G[k] + v * G[k + 1] + w * G[k + 2] - G[k + 3]; if (t > d) { d = t; i = k; } }
    if (q.saw && G[i + 1] > 0.05 && G[i + 1] < 0.99) { const n0 = G[i], n2 = G[i + 2], row = q.saw.row, t = -v / Math.max(0.2, Math.hypot(n0, n2)) / row, f = t - Math.floor(t), side = Math.abs(n0) > Math.abs(n2) ? w : u; d = (d - Math.min(1.5, row * 0.3) * f - 0.2 * hash3(Math.floor(side / (row * 1.2) + (Math.floor(t) & 1) / 2), Math.floor(t), q.saw.seed)) * 0.8; }
    if (q.I) { let e = 1e9; for (let k = 0; k < q.I.length; k++) { const m = beyond(q.I[k], u, v, w); if (m < e) e = m; } if (-e > d) d = -e; } return d;
  }
  if (q.G) return beyond(q.G, u, v, w);
  if (q.cyl) { const a = Math.hypot(u, v) - ra + q.round, c = Math.abs(w) - rc + q.round; return Math.hypot(Math.max(a, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, c)) - q.round; }
  if (q.t === 1) { const k0 = Math.sqrt((u / ra) ** 2 + (v / rb) ** 2 + (w / rc) ** 2), k1 = Math.sqrt((u / (ra * ra)) ** 2 + (v / (rb * rb)) ** 2 + (w / (rc * rc)) ** 2); return k1 < 1e-9 ? -Math.min(ra, rb, rc) : (k0 * (k0 - 1)) / k1; }
  const a = Math.abs(u) - ra + q.round, b = Math.abs(v) - rb + q.round, c = Math.abs(w) - rc + q.round; const A = a > 0 ? a : 0, B = b > 0 ? b : 0, C = c > 0 ? c : 0; return Math.sqrt(A * A + B * B + C * C) + Math.min(0, Math.max(a, b, c)) - q.round;
}
/** How far a form is from the line of sight at least, seen from the front. */
function aside(q: Prim, X: number, Y: number): number {
  if (q.t !== 0) { const a = X - q.bc[0], b = Y - q.bc[1]; return Math.sqrt(a * a + b * b) - q.br; }
  const a = X - q.a[0], b = Y - q.a[1], l = q.ab[0] * q.ab[0] + q.ab[1] * q.ab[1], h = l > 1e-9 ? Math.max(0, Math.min(1, (a * q.ab[0] + b * q.ab[1]) / l)) : 0; const c = a - q.ab[0] * h, d = b - q.ab[1] * h; return Math.sqrt(c * c + d * d) - (q.loft ? 1.45 * q.loft.far : Math.max(q.ra, q.rb));
}
const sdSolid = (o: Solid, x: number, y: number, z: number, cap: number): number => {
  const a = sdPrims(o, x, y, z, cap); if (!o.hosts || a > 6) return a;
  return Math.max(a, field(o.hosts, x, y, z) - o.th!);
};
/** How far a point is from the box around a form, at least: a wall is long and thin, its ball says nothing about it. */
function apart(q: Prim, x: number, y: number, z: number): number {
  const F = q.F!, X = x - q.px!, Y = y - q.py!, Z = z - q.pz!, a = Math.abs(X * F[0] + Y * F[1] + Z * F[2]) - F[9], b = Math.abs(X * F[3] + Y * F[4] + Z * F[5]) - F[10], c = Math.abs(X * F[6] + Y * F[7] + Z * F[8]) - F[11]; return (a > b ? (a > c ? a : c) : b > c ? b : c) - q.slab!;
}
const few = (l: Prim[], d: number, x: number, y: number, z: number, cap: number): number => {
  for (let i = 0; i < l.length; i++) { const q = l[i], bx = x - q.bx!, by = y - q.by!, bz = z - q.bz!, m = (d < cap ? d : cap) + q.br, e = bx * bx + by * by + bz * bz; if (m > 0 && e > m * m) { if (cap < d) d = Math.min(d, Math.max(cap, Math.sqrt(e) - q.br)); continue; } if (q.slab && apart(q, x, y, z) > (d < cap ? d : cap)) { if (cap < d) d = cap; continue; } const f = q.code === 12 ? dist(q, x, y, z) : plain(q, x, y, z); if (f < d) d = f; }
  return d;
};
/** Cloth and coats have hundreds of pieces: neighbors are asked together first. */
const bunched = new WeakMap<Prim[], { prims: Prim[]; c: V3; R: number; near: number }[]>();
function bunches(l: Prim[]) { let g = bunched.get(l); if (!g) { g = []; for (let i = 0; i < l.length; i += 12) { const prims = l.slice(i, i + 12); g.push({ prims, ...ball(prims), near: 0 }); } bunched.set(l, g); } return g; }
/** Broad rounded folds, no two alike, that start at nothing under the belt. */
function flute(f: NonNullable<Solid["flute"]>, x: number, y: number, z: number): number {
  const w: V3 = [x - f.a[0], y - f.a[1], z - f.a[2]], t = Math.max(0, Math.min(1, dot(w, f.ax) / f.L)), a = Math.atan2(dot(w, f.e2), dot(w, f.e1)), q = Math.sin((f.n * a) / 2 + 0.7 * Math.sin(a + f.seed) + 0.45 * Math.sin(2 * a + 2 * f.seed + 1.5 * t));
  return f.deep * t * (0.75 + 0.25 * Math.sin(3 * a + f.seed)) * (0.5 - q * q);
}
const sdPrims = (o: Solid, x: number, y: number, z: number, cap: number): number => { let d = 1e9; if (o.planes) for (const q of o.planes) { const t = (x - q.p[0]) * q.n[0] + (y - q.p[1]) * q.n[1] + (z - q.p[2]) * q.n[2]; if (t > cap + 1) return t; } const G = o.prims.length > 48 ? bunches(o.prims) : null; if (G) { const first = G[G.length - 1].near; let best = first; d = few(G[first].prims, d, x, y, z, cap); // where the last question was answered is a good place to ask first
    for (let i = 0; i < G.length; i++) { if (i === first) continue; const g = G[i], bx = x - g.c[0], by = y - g.c[1], bz = z - g.c[2], m = Math.min(d, cap) + g.R; if (m <= 0) continue; const q = bx * bx + by * by + bz * bz; if (q > m * m) { if (cap < d) d = Math.min(d, Math.max(cap, Math.sqrt(q) - g.R)); continue; } const e = few(g.prims, d, x, y, z, cap); if (e < d) { d = e; best = i; } } G[G.length - 1].near = best; } else d = few(o.prims, d, x, y, z, cap); if (o.planes) for (const q of o.planes) d = Math.max(d, (x - q.p[0]) * q.n[0] + (y - q.p[1]) * q.n[1] + (z - q.p[2]) * q.n[2]); if (o.flute && d < o.flute.deep * 2 + 2) d += flute(o.flute, x, y, z); return d; };

let hitId = -1; // which solid the last field() call was nearest to
function field(list: Solid[], x: number, y: number, z: number): number {
  let d = 1e9, id = -1, best = 1e9, grp = "", sep: string | undefined, ghosts = false;
  for (let i = 0; i < list.length; i++) {
    const o = list[i]; if (o.paint) continue;
    const m = (o.cuts ? (o.s.by ? o.k - d : -d) : d + o.k) + o.R, c = o.c, X = x - c[0], Y = y - c[1], Z = z - c[2]; if (m < 0 || X * X + Y * Y + Z * Z > m * m) { if (o.cuts || d < 1e8) continue; }
    if (o.cuts) { const c = -sdSolid(o, x, y, z, 1e9); if (o.s.by) { const e = Math.abs(c - d); if (e < o.k) { const h = (o.k - e) / o.k; d = Math.max(c, d) + (h * h * o.k) / 4; continue; } } if (c > d) { d = c; if (o.s.letter !== ".") id = o.id; } continue; }
    const q = sdSolid(o, x, y, z, d + o.k), k = grp && grp !== o.low && !o.free || (id >= 0 && sep !== o.sep && ((sep && o.sep) || (sep ?? o.sep)![0] === "a")) || (id >= 0 && ghosts !== o.ghost) ? 0 : o.k;
    if (q < best) { best = q; id = o.id; sep = o.sep; ghosts = o.ghost!; }
    const e = Math.abs(d - q); if (k > 0 && e < k) { const h = (k - e) / k; d = Math.min(d, q) - (h * h * k) / 4; } else if (q < d) d = q;
    if (q <= best) grp = o.low!;
  }
  hitId = id; return d;
}

const hash = (a: number, b: number, c = 0) => { let h = Math.imul(a * 374761393 + b * 668265263 + c * 2147483647, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const fr = (v: number) => v - Math.floor(v);

const spotOn = (q: Prim, p: V3): Spot => { const w = sub(p, q.a), u = dot(w, q.ax[0]), v = dot(w, q.ax[1]), n = dot(w, q.ax[2]); return q.turn ? turnedSpot(q.turn, u, v, n) : panelSpot(q.pan!, u, v, n); };
/** The letter of what is worn at this point of the body, if anything is. A strip is never thinner than a pixel. */
function worn(q: Wear, p: V3, scale: number): string | undefined {
  const w = sub(p, q.a), x = dot(w, q.f), y = dot(w, q.z), r = Math.max(0.5, Math.hypot(x, y)), a = (Math.atan2(y, x) * 180) / Math.PI, { arc, span, rise } = q.s.wrap!, h = dot(w, q.ax) - rise * scale * Math.sin(a * RAD), thin = Math.max(0, 1.1 - (span[1] - span[0]) * q.L) / 2, lo = span[0] * q.L - thin, hi = span[1] * q.L + thin; if (h < lo || h > hi) return;
  let side = 1e9; if (arc[1] - arc[0] < 359.9) { const mid = (arc[0] + arc[1]) / 2, d = Math.abs(((((a - mid) % 360) + 540) % 360) - 180), e = Math.max((arc[1] - arc[0]) / 2, 32 / r); if (d > e) return; side = (e - d) * RAD * r; }
  return q.s.trim && Math.min(side, h - lo, hi - h) < Math.max(0.9, 0.8 * scale) ? q.s.trim : q.s.letter;
}
const nearest = (o: Solid, p: V3): Prim => { let q = o.prims[0], bd = 1e9; if (o.prims.length > 1) for (const k of o.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } return q; };
/** What the surface adds to the light, from coordinates that stick to the body. */
/** Where a point lies ON its form: along it and around it, in pixels. */
function skinUV(o: Solid, p: V3): [number, number] {
  let u = 0, v = 0, bd = 1e9;
  for (const q of o.prims) {
    const d = dist(q, ...p); if (d >= bd) continue; bd = d;
    if (q.t === 0) { const w = sub(p, q.a), h = Math.max(0, Math.min(1, dot(w, q.ab) / q.l2)), n = sub(w, mul(q.ab, h)), ax = unit(q.ab), e1 = unit(sub(q.ref, mul(ax, dot(q.ref, ax)))), e2 = cross(ax, e1); u = q.u0 + (q.L > 0.01 ? dot(w, ax) : dot(w, q.ref)); v = Math.atan2(dot(n, e2), dot(n, e1)) * Math.max(1.2, (q.ra + q.rb) / 2); }
    else if (q.turn || q.pan) { const k = spotOn(q, p); u = k.u; v = k.v; }
    else if (q.t < 3) { const w = sub(p, q.a), a = dot(w, q.ax[0]), b = dot(w, q.ax[1]), c = dot(w, q.ax[2]);
      if (q.slope) { let k = 0, m = -1e9; q.cuts!.forEach((t, i) => { const e = t.n[0] * a + t.n[1] * b + t.n[2] * c - t.d; if (e > m) { m = e; k = i; } }); const n = q.cuts![k].n; u = Math.abs(n[0]) > Math.abs(n[2]) ? c : a; v = -b / Math.max(0.2, Math.hypot(n[0], n[2])); }
      else if (q.t === 2 && !q.cyl) { const f = [a, b, c].map((t, k) => Math.abs(t) / q.r[k]), k = f.indexOf(Math.max(...f)); [u, v] = k === 0 ? [c, -b] : k === 1 ? [-a, c] : [-a, -b]; }
      else if (q.r[1] > q.r[0]) { u = -b; v = Math.atan2(a, c) * Math.min(q.r[0], q.r[2]); } else { u = -a; v = Math.atan2(b, c) * Math.min(q.r[1], q.r[2]); } }
    else { u = p[0]; v = p[1]; }
  }
  return [u, v];
}
function grain(surf: Surface, o: Solid, p: V3, seed: number): number {
  let u = 0, v = 0, bd = 1e9;
  for (const q of o.prims) {
    const d = dist(q, ...p); if (d >= bd) continue; bd = d;
    if (q.t === 0) { const w = sub(p, q.a), h = Math.max(0, Math.min(1, dot(w, q.ab) / q.l2)), n = sub(w, mul(q.ab, h)), ax = unit(q.ab), e1 = unit(sub(q.ref, mul(ax, dot(q.ref, ax)))), e2 = cross(ax, e1); u = q.u0 + h * q.L; v = Math.atan2(dot(n, e2), dot(n, e1)) * Math.max(1.2, (q.ra + q.rb) / 2); }
    else if (q.turn || q.pan) { const k = spotOn(q, p); u = k.u; v = k.v; }
    else if (q.t < 3) { const w = sub(p, q.a), a = dot(w, q.ax[0]), b = dot(w, q.ax[1]), c = dot(w, q.ax[2]); if (q.r[1] > q.r[0]) { u = -b; v = Math.atan2(a, c) * Math.min(q.r[0], q.r[2]); } else { u = -a; v = Math.atan2(b, c) * Math.min(q.r[1], q.r[2]); } }
    else { u = p[0]; v = p[1]; }
  }
  const cell = (l: number, w: number, dn: number, up: number) => { const i = Math.floor(v / w), f = fr(u / l + hash(i, seed)); return f < 0.3 ? dn : f > 0.72 ? up : 0; };
  switch (surf) {
    case "fur": { // tufts that overlap like shingles: a dark notch under each tip, uneven rows, calm in between
      const j = Math.floor(v / 3.4), q = u / 6.5 + hash(j, seed) * 0.8, a = fr(q), b = Math.abs(fr(v / 3.4) - 0.5) * 2, on = hash(Math.floor(q), j, seed);
      return on < 0.3 ? 0 : a > 0.86 - 0.36 * b * b && a < 0.98 ? -0.15 : a > 0.5 && a < 0.7 && b < 0.45 && on > 0.75 ? 0.07 : 0; }
    case "wood": return cell(11, 1.6, -0.16, 0.07);
    case "scales": case "feathers": { const l = surf === "scales" ? 2.7 : 4, r = Math.floor(u / l), a = fr(u / l), b = Math.abs(fr(v / l + (r & 1) / 2) - 0.5) * 2; return a > 0.78 - 0.3 * b ? -0.15 : a < 0.35 && b < 0.6 ? 0.08 : 0; }
    case "knit": { const x = fr(v / 3.4) - 0.5, y = fr(u / 2.7 + Math.abs(x) * 1.1); return Math.abs(x) > 0.36 ? -0.13 : y < 0.34 ? -0.12 : y > 0.6 ? 0.05 : 0; }
    case "weave": { const i = Math.floor(u / 2.4), j = Math.floor(v / 2.4); return ((i + j) & 1 ? 0.035 : -0.055); }
    case "straw": { const y = u / 2.7, i = Math.floor(y), f = fr(v / 5.4 + (i & 1 ? 0.5 : 0) + 0.35 * fr(y)); return fr(y) < 0.32 ? -0.15 : f < 0.2 ? -0.09 : f > 0.5 && f < 0.8 ? 0.06 : 0; }
    case "leather": { const i = Math.floor(u / 5), h = hash(i, Math.floor(v / 8), seed), y = fr(u / 5) + 0.3 * Math.sin(v / 3 + 9 * h); return h < 0.2 && Math.abs(y - 0.5) < 0.12 ? -0.13 : h > 0.86 && Math.abs(y - 0.5) < 0.2 ? 0.07 : 0; }
    case "quilt": { const a = Math.abs(fr((u + v) / 11) - 0.5) * 2, b = Math.abs(fr((u - v) / 11) - 0.5) * 2, e = 1 - Math.max(a, b); return e < 0.14 ? -0.2 : 0.09 * Math.min(1, e * 1.4) - 0.02; }
    case "rib": { const f = fr(v / 3); return f < 0.36 ? -0.13 : f > 0.6 ? 0.05 : 0; }
    case "folds": return 0.17 * Math.sin((v * 2 * Math.PI) / 4.6 + 0.12 * u + seed) * Math.min(1, u / 5);
    case "cracks": return hash(Math.floor(u / 4 + v / 7), Math.floor(v / 4), seed) < 0.16 ? -0.28 : 0;
    default: return (hash(Math.floor(u / 2), Math.floor(v / 2), seed) - 0.5) * 0.24;
  }
}
/** Rock and armor: every facet has ONE normal, that of the form under its middle, tipped a little. */
function faceted(o: Solid, p: V3): V3 {
  let q = o.prims[0], bd = 1e9; for (const k of o.prims) { const d = dist(k, ...p); if (d < bd) { bd = d; q = k; } }
  const w = sub(p, q.a), l = q.t === 0 ? w : [dot(w, q.ax[0]), dot(w, q.ax[1]), dot(w, q.ax[2])] as V3, g = Math.max(4.4, Math.min(8, o.rad * 1.15)), c = l.map((v) => Math.floor(v / g)); let b = 1e9, at: V3 = p, id: V3 = [0, 0, 0];
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const a = [c[0] + i, c[1] + j, c[2] + k], h: V3 = [hash(a[0], a[1], a[2] + o.id), hash(a[1], a[2], a[0] + 7), hash(a[2], a[0], a[1] + 13)], s: V3 = [(a[0] + h[0]) * g, (a[1] + h[1]) * g, (a[2] + h[2]) * g], d = (l[0] - s[0]) ** 2 + (l[1] - s[1]) ** 2 + (l[2] - s[2]) ** 2; if (d < b) { b = d; id = h.map((v) => v - 0.5) as V3; at = s; } }
  const W = (v: V3): V3 => (q.t === 0 ? v : add(add(mul(q.ax[0], v[0]), mul(q.ax[1], v[1])), mul(q.ax[2], v[2]))), m = add(q.a, W(at)), e = 0.8;
  // the middle may lie inside: walk half the way to the point that is lit, which is on the surface
  const u = add(mul(m, 0.4), mul(p, 0.6)), n = unit([dist(q, u[0] + e, u[1], u[2]) - dist(q, u[0] - e, u[1], u[2]), dist(q, u[0], u[1] + e, u[2]) - dist(q, u[0], u[1] - e, u[2]), dist(q, u[0], u[1], u[2] + e) - dist(q, u[0], u[1], u[2] - e)]);
  return unit(add(n, mul(W(id), 0.8)));
}

/** Where the model lies on the picture before it is placed: x0, y0 (up), x1, y1. */
export function extent(s: Sculpt, pose: SPose): [number, number, number, number] {
  const b = build(s, pose, () => ({}) as CellInfo), e: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
  for (const o of b.solids) if (!o.s.cut && !o.s.paint && !o.s.ghost) { e[0] = Math.min(e[0], o.box[0]); e[1] = Math.min(e[1], o.box[1]); e[2] = Math.max(e[2], o.box[2]); e[3] = Math.max(e[3], o.box[3]); }
  for (const d of b.decals) if (d.s.loose) for (const p of d.pts) { e[0] = Math.min(e[0], p[0]); e[1] = Math.min(e[1], p[1]); e[2] = Math.max(e[2], p[0]); e[3] = Math.max(e[3], p[1]); }
  return e;
}

const rests = new WeakMap<Sculpt, Map<string, Built>>();
function atRest(s: Sculpt, pose: SPose, info: (l: string) => CellInfo) {
  const k = `${pose.yaw ?? 0},${pose.pitch ?? 0}`; let m = rests.get(s); if (!m) rests.set(s, (m = new Map())); let r = m.get(k);
  if (!r) m.set(k, (r = build(s, { ...stillPose(), yaw: pose.yaw, pitch: pose.pitch }, info, undefined, true))); return r;
}
/** `only`: what one joint carries, alone and complete, also where the rest of the body covers it. */
const bodies = new WeakMap<Sculpt, { b: Built; body: Solid[] } | null>();
/** The body at rest, seen from the side, without hair: built once for all questions about one model. */
function bodyAt(s: Sculpt) {
  let q = bodies.get(s); if (q !== undefined) return q; q = null;
  if (s.parts.some((p) => p.lines.length)) { const b = build({ ...s, yaw: 0, pitch: 0 }, stillPose(), () => ({ finish: "matte" }) as unknown as CellInfo, undefined, true), body = b.solids.filter((o) => !o.s.paint && !o.s.ghost); if (body.length) q = { b, body }; }
  bodies.set(s, q); return q;
}
/** How far a place is from the nearest solid thing, in units; negative inside. */
export function solidField(s: Sculpt): ((p: V3) => number) | null { const q = bodyAt(s); if (!q) return null; const S = s.scale; return (p) => field(q.body, ...mul(q.b.cam(p), S)) / S; }
/** From a place inside a body at rest: how far it is to the skin in a direction. null = no body there. */
export function skinRay(s: Sculpt, from: V3, d: V3): number | null {
  const q = bodyAt(s); if (!q) return null; const { b, body } = q;
  const S = s.scale, a = mul(b.cam(from), S), D = b.cam(d), f = (t: number) => { const p = add(a, mul(D, t * S)); return field(body, ...p) / S; }; let t = 0, v = f(0);
  while (v >= 0 && t < 8) { t += Math.max(0.1, v); v = f(t); } if (v >= 0) return f(0) < 1.5 ? 0 : null; // a joint may lie on the skin already, or just outside
  while (v < 0 && t < 400) { t += Math.max(0.05, -v * 0.7); v = f(t); } let lo = t - 1, hi = t; if (f(lo) >= 0) lo = t - 0.1; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; } return (lo + hi) / 2;
}
/** The way out of a body at rest near a place, and the place on the skin itself. null = nothing near. */
export function skinNear(s: Sculpt, from: V3): { p: V3; n: V3 } | null {
  const q = bodyAt(s); if (!q) return null; const { b, body } = q;
  const E = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(b.cam), back = (v: V3): V3 => [dot(E[0], v), dot(E[1], v), dot(E[2], v)], S = s.scale; let p = mul(b.cam(from), S), n: V3 = [0, 1, 0];
  for (let k = 0; k < 30; k++) { const e = 0.4, f = field(body, ...p); n = unit([field(body, p[0] + e, p[1], p[2]) - field(body, p[0] - e, p[1], p[2]), field(body, p[0], p[1] + e, p[2]) - field(body, p[0], p[1] - e, p[2]), field(body, p[0], p[1], p[2] + e) - field(body, p[0], p[1], p[2] - e)]); if (Math.abs(f) < 0.1) break; if (f > 60) return null; p = sub(p, mul(n, f * 0.8)); }
  return { p: mul(back(p), 1 / S), n: unit(back(n)) };
}
export function renderSculpt(s: Sculpt, pose: SPose, light: string, info: (l: string) => CellInfo, only?: string): Rendered3 {
  return cast(s, pose, light, info, false, only) as Rendered3;
}
export type Ask = (x: number, y: number, z: number) => number;
/** Long looks through a scene of many pieces: every cell of space knows which of them are near. Beyond 23 px the answer is only "far". */
function roomy(l: Solid[]): Ask {
  const C = 14, far = 23, cells = new Map<number, Solid[]>(), wide = new Map<number, Solid[]>();
  // which of them, and which of their pieces, can be nearer than `far` anywhere in a cell of size S around c
  const near = (l: Solid[], c: V3, S: number) => { const half = S * 0.87 + far; return l.flatMap((o) => { if (!(len(sub(c, o.c)) < o.R + half && !o.s.paint && (o.R < 20 || sdPrims(o, ...c, half + 3) < half + 2))) return []; if (o.cuts || o.hosts || o.prims.length < 2) return [o]; const P = o.prims.filter((q) => { const x = c[0] - q.bx!, y = c[1] - q.by!, z = c[2] - q.bz!, r = half + 2 + o.k + q.br; return x * x + y * y + z * z < r * r; }); return !P.length ? [] : P.length < o.prims.length ? [some(o, P, o.c, o.R)] : [o]; }); };
  let last = -1, held: Solid[] = [];
  return (x, y, z) => { const i = Math.floor(x / C), j = Math.floor(y / C), k = Math.floor(z / C), key = ((i + 512) * 1024 + j + 512) * 1024 + k + 512;
    if (key !== last) { let g = cells.get(key); if (!g) { const I = i >> 2, J = j >> 2, K = k >> 2, W = C * 4, wk = ((I + 512) * 1024 + J + 512) * 1024 + K + 512; let a = wide.get(wk); if (!a) wide.set(wk, (a = near(l, [(I + 0.5) * W, (J + 0.5) * W, (K + 0.5) * W], W))); cells.set(key, (g = near(a, [(i + 0.5) * C, (j + 0.5) * C, (k + 0.5) * C], C))); } last = key; held = g; }
    return held.length ? Math.min(far, field(held, x, y, z)) : far; };
}
/** The way of one look into the picture until it meets something. The depth, or NaN. */
function look(l: Solid[], X: number, Y: number, z: number, far: number, steps: number): number { for (let i = 0; i < steps && z > far; i++) { const d = field(l, X, Y, z); if (d < 0.07) return z; z -= Math.max(0.06, d * 0.95); } return NaN; }
/** The same in a scene: walls and floors are long and lie aslant, so the slope of the last step tells how far the next one may go. */
function glance(l: Solid[], X: number, Y: number, z: number, far: number): number {
  let was = 0, step = 0, brave = false;
  for (let i = 0; i < 200 && (z > far || brave); i++) { const d = z > far ? field(l, X, Y, z) : -1;
    if (brave && (d < -0.12 || d > 0.4 * was)) { z += step; step = Math.max(0.06, was * 0.95); z -= step; brave = false; continue; } // too far, or past a thin thing: back, and carefully
    if (d < 0.07) return z;
    const s = step ? (was - d) / step : 0; was = d; brave = s > 0.3 && d < 4; step = Math.max(0.06, brave ? Math.min((d - 0.03) / s, d * 2.2) : d * 0.95); z -= step; }
  return NaN;
}
/** Where a line of sight enters and leaves the box of a form, with `m` to spare: [near, far], or null when it passes by. */
const span: [number, number] = [0, 0];
function crossed(q: Prim, X: number, Y: number, m: number): boolean {
  const F = q.F!, x = X - q.px!, y = Y - q.py!; let lo = -1e9, hi = 1e9;
  for (let k = 0; k < 3; k++) { const c = F[k * 3], e = F[k * 3 + 1], g = F[k * 3 + 2], a = x * c + y * e, r = F[9 + k] * (q.drape && k === 2 ? 1.8 : 1) + m; if (Math.abs(g) < 1e-6) { if (Math.abs(a) > r) return false; continue; } let p = (-r - a) / g, n = (r - a) / g; if (p > n) { const t = p; p = n; n = t; } if (p > lo) lo = p; if (n < hi) hi = n; if (lo > hi) return false; }
  span[0] = hi + q.pz!; span[1] = lo + q.pz!; return true;
}
const BOXED = new Set([1, 2, 6, 7, 8, 11]);
/** How open the way toward a light is: 1 = nothing near it, 0 = shut. */
function way(ask: Ask, x: number, y: number, z: number, a: number, b: number, c: number, from: number, to: number, soft: number, least: number, shut: number, open: number): number { for (let t = from; t < to;) { const f = ask(x + a * t, y + b * t, z + c * t); open = Math.min(open, Math.max(0, (soft * f) / t)); if (open < shut) break; t += Math.max(least, f); } return open; }
interface Raw { letter: string[]; val: Float32Array; depth: Float32Array; who: Int16Array }
/** `inside`: the same picture without its clear bodies, for what shines through them. */
export const casts = { n: 0 };
/** One picture cast by several threads: memory they all see, and which rows are taken (1) and finished (2). */
export interface Share { rows: Int32Array; letter: Uint32Array; val: Float32Array; depth: Float32Array; who: Int16Array; extra: Float32Array; hue: Int8Array; grained: Uint8Array; seams: Uint8Array; face: Float32Array; nx: Float32Array; ny: Float32Array; warm: Float32Array; su: Float32Array; sv: Float32Array; sz: Float32Array }
export interface BandJob { s: Sculpt; pose: SPose; light: string; info: [string, CellInfo][]; inside: boolean; only?: string; part?: number; share: Share }
/** Set by the pool: asks other threads to take rows of this picture. False = nobody there. */
export const helpers: { call?: (job: BandJob) => boolean } = {};
/** Asks about letters, and knows all there are. */
export type Known = ((l: string) => CellInfo) & { letters?: string[] };
const BAND = 4;
function shared(w: number, h: number): Share { const N = w * h, B = (n: number) => new SharedArrayBuffer(n), f = () => new Float32Array(B(N * 4)); return { rows: new Int32Array(B(Math.ceil(h / BAND) * 4)), letter: new Uint32Array(B(N * 4)), val: f(), depth: f().fill(-1e9), who: new Int16Array(B(N * 2)).fill(-1), extra: f(), hue: new Int8Array(B(N)).fill(-1), grained: new Uint8Array(B(N)), seams: new Uint8Array(B(N)), face: f(), nx: f(), ny: f(), warm: f(), su: f(), sv: f(), sz: f() }; }
export function castBands(j: BandJob): void { if (!j.share.rows.includes(0)) return; const info = new Map(j.info); cast(j.s, j.pose, j.light, (c) => info.get(c)!, j.inside, j.only, j.part, j.share); }
function cast(s: Sculpt, pose: SPose, light: string, info: (l: string) => CellInfo, inside = false, only?: string, part?: number, share?: Share): Rendered3 | Raw {
  if (!share) casts.n++; const SS = s.draft ? 1 : s.place ? 2 : 3, mini = tiny(s), { w, h } = s, N = w * h, rest = moves(pose) ? atRest(s, pose, info) : undefined, { sk, cam, solids, decals, go, wears, fits } = build(s, pose, info, rest), L0 = lightDir(light), key = pose.light ?? s.lights?.find((q) => q.kind === "key" && q.dir)?.dir, power = pose.light ? len(pose.light) : 1, L = key ? unit(key) : mini ? unit([L0[0] * 0.5, -L0[1] * 0.75, 0.75]) : unit([L0[0] * 0.72, -L0[1] * 0.72, 0.55]), [lx, ly] = key ? [L[0], -L[1]] : L0, tintOf = (c?: string) => (c ? (s.colors ?? []).indexOf(c) : -1);
  const fixed = (s.lights ?? []).filter((q) => q.kind === "lamp").map((q) => { const a = q.at!.joint ? sk.at.get(q.at!.joint)! : null; return { at: a ? add(a.p, ap(a.r, q.at!.v)) : q.at!.v, power: q.power, reach: q.reach, color: tintOf(q.color) }; });
  const lamps = [...fixed, ...(pose.lamps ?? [])].map((q) => ({ ...q, color: q.color ?? -1, at: mul(cam(q.at), s.scale), reach: q.reach * s.scale, shade: undefined as Ask | undefined })), rims = (s.lights ?? []).filter((q) => q.kind === "rim").map((q) => ({ d: unit(q.dir!), power: q.power, color: tintOf(q.color) }));
  const bounce = 0.55 * (s.bounce ?? 1), suns = (s.lights ?? []).filter((q) => q.kind === "sun").map((q) => ({ d: unit(cam(q.dir!)), power: q.power, beam: q.beam ?? 0, color: tintOf(q.color) }));
  const M = share ?? shared(w, h), { extra, hue } = M;
  const paints = solids.filter((o) => o.s.paint), hollow = !inside && part === undefined && solids.some((o) => o.s.clear), body = solids.filter((o) => (part === undefined || o.s.part === part || o.s.cut) && !o.s.paint && !(inside && o.s.clear)).flatMap((o) => { if (!only || o.s.cut) return [o]; const prims = o.prims.filter((q) => q.own === only); return prims.length ? [some(o, prims, o.c, o.R)] : []; }), core = body.filter((o) => o.s.kind !== "coat"), T = 4, tiles = new Map<number, { close: Solid[]; wide: Solid[]; near: number; far: number }>();
  // in a side view the far limbs step back into shadow, or four legs read as two thick ones
  const rear = new Set(s.joints.filter((j) => j.back).map((j) => j.name)), mid = mul(cam(sk.at.get(s.joints[0].name)!.p), s.scale)[2], dimmed = new Set(Math.abs(Math.sin((s.yaw + (pose.yaw ?? 0)) * RAD)) < 0.5 ? solids.filter((o) => (o.s.side || o.s.pts.some((p) => rear.has(p.joint ?? ""))) && o.c[2] < mid - 2.5 * s.scale).map((o) => o.id) : []);
  const tile = (cx: number, cy: number) => {
    const k = Math.floor(cy / T) * 1000 + Math.floor(cx / T); let t = tiles.get(k); if (t) return t;
    const x0 = Math.floor(cx / T) * T - s.ox, x1 = x0 + T, y1 = s.oy - Math.floor(cy / T) * T, y0 = y1 - T, pick = (m: number) => body.flatMap((o) => {
      if (o.box[0] - m > x1 || o.box[2] + m < x0 || o.box[1] - m > y1 || o.box[3] + m < y0) return [];
      const prims = o.prims.filter((q) => q.bc[0] - q.br - m <= x1 && q.bc[0] + q.br + m >= x0 && q.bc[1] - q.br - m <= y1 && q.bc[1] + q.br + m >= y0); return prims.length ? [prims.length < o.prims.length ? some(o, prims, o.c, o.R) : o] : [];
    });
    const close = pick(3); t = { close, wide: pick(7), near: Math.max(-1e9, ...close.flatMap((o) => o.prims.map((q) => q.bc[2] + q.br))) + 0.5, far: Math.min(1e9, ...close.flatMap((o) => o.prims.map((q) => q.bc[2] - q.br))) - 0.5 }; tiles.set(k, t);
    // one look for the whole tile, as wide as the tile: all its rays start where that one comes near something
    if (s.place && close.length) { let z = t.near; for (let i = 0; i < 60 && z > t.far; i++) { const d = field(close, x0 + T / 2, y0 + T / 2, z) - 3; if (d < 0.4) break; z -= d * 0.95; } t.near = z; if (z <= t.far) t.close = []; }
    return t;
  };
  const around = (l: Solid[], X: number, Y: number) => {
    let near = -1e9, far = 1e9; const close: Solid[] = [];
    for (const o of l) { let prims: Prim[] | null = null; const P = o.prims; for (let i = 0; i < P.length; i++) { const q = P[i], boxed = s.place && BOXED.has(q.code!), ok = aside(q, X, Y) < 3.8 && (!boxed || crossed(q, X, Y, q.mason ? 5.5 : 4)); if (ok) { near = Math.max(near, boxed ? Math.min(span[0], q.bc[2] + q.br) : q.bc[2] + q.br); far = Math.min(far, boxed ? Math.max(span[1], q.bc[2] - q.br) : q.bc[2] - q.br); if (prims) prims.push(q); } else if (!prims) prims = P.slice(0, i); } if (!prims) close.push(o); else if (prims.length) { const b = ball(prims); close.push(some(o, prims, b.c, b.R)); } }
    return { close, near: near + 0.5, far: far - 0.5 };
  };
  // what stands between a lamp and a place: not the lamp itself, nor anything that shines
  const casters = (at: V3) => roomy(core.filter((o) => { if (o.s.cut) return true; const C = info(o.s.letter); return (!C.fixed && C.finish !== "glow" && !o.s.clear && !(o.s.quiet && !o.s.arch) && sdPrims(o, ...at, 1e9) > 0.4); }));
  // sunlight: in a room it comes in by the openings of the walls and by nothing else, also where the picture leaves a wall or the ceiling away
  const gates = suns.length ? core.flatMap((o) => o.prims.filter((q) => q.mason?.holes.length)) : [], hall = gates.length > 0, lets = roomy(suns.length ? core.filter((o) => { if (o.s.cut) return true; const C = info(o.s.letter); return (C.finish !== "glow" && !o.s.clear && !o.s.quiet); }) : []), far3 = roomy(core), reach: Ask = s.place ? far3 : (x, y, z) => field(core, x, y, z);
  const sunlit = (d: V3, x: number, y: number, z: number, air = false): number => { let open = hall ? 0 : 1, far = 34 + w * 1.4;
    for (const q of gates) { const m = q.mason!, P: V3 = [x - q.a[0], y - q.a[1], z - q.a[2]], [A, B, C] = m.to.map((k) => q.ax[k]), dc = dot(d, C); if (Math.abs(dc) < 0.05) continue; const pc = dot(P, C), t = -pc / dc; if (t <= 0) continue; const a = dot(P, A), b = dot(P, B) + m.r[1], da = dot(d, A), db = dot(d, B), half = m.r[2] / Math.abs(dc);
      for (const h of m.holes) { const e = Math.max(...[t - half, t + half].map((T) => (T > 0 ? holeDist(h, a + da * T, b + db * T) : -9))), g = Math.max(0, Math.min(1, 0.5 - e / 2)); if (g > open) { const pane = m.panes && !air ? Math.min(...[0, 1].map((k) => { const N = m.panes![k], size = k ? h.h : 2 * h.w, v = (k ? b + db * t - h.b : a + da * t - h.a + h.w) / size; let e = 9; for (let i = 1; i < N; i++) e = Math.min(e, Math.abs(v - i / N) * size); return Math.max(0.15, Math.min(1, (e - 0.55 * s.scale) / 0.8)); })) : 1; open = g * pane; far = Math.max(0, t - half - 1); } } }
    if (open < 0.05) return 0; open = way(lets, x, y, z, d[0], d[1], d[2], 1.2, far, 9, 0.8, 0.05, open); return open < 0.05 ? 0 : open; };
  const plates = rest ? solids.filter((o) => o.rigid) : [];
  const { val, depth, who, grained, seams, face, nx, ny, warm, su, sv, /** how thick the textured form is, 0 = no texture */ sz } = M;
  const row = (cy: number) => { for (let cx = 0; cx < w; cx++) {
    const T4 = tile(cx, cy); if (!T4.close.length) continue; const { close, near, far } = around(T4.close, cx + 0.5 - s.ox, s.oy - cy - 0.5), top = s.place ? Math.min(near, T4.near) : near, wide = T4.wide, seen = new Map<number, number[]>(); if (!close.length) continue;
    const I0 = cy * w + cx, got = new Map<string, { n: number; m: number; v: number; d: number; id: number; w: number; g: boolean; f: number; x: number; y: number; l: number; add: number; hue: number[] }>(); let cover = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = cx + (sx + 0.5) / SS - s.ox, Y = s.oy - cy - (sy + 0.5) / SS; const z = s.place ? glance(close, X, Y, top, far) : look(close, X, Y, near, far, 70);
      if (z !== z || hitId < 0) continue;
      let o = solids[hitId]; const p: V3 = [X, Y, z]; let e = 0.22; cover++;
      // flesh that moves under a stiff plate presses against it: it never comes through
      for (const m of plates) if (m !== o && !o.hosts && !o.s.cut && o.s.kind !== "coat" && m.hosts!.some((q) => q.id === o.id) && sdPrims(m, ...p, 1e9) < -0.2) { let q = o.prims[0], bd = 1e9; for (const k of o.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } if (m.under!.includes(q.own!) && field(m.hosts!, ...p) - m.th! < 3 * Math.max(1, s.scale)) { o = m; break; } }
if (o.s.kind === "cloth") e = 0.9 * Math.max(1, s.scale); // light flows over the weave, not over its facets
const f1 = field(close, X + e, Y - e, z - e), f2 = field(close, X - e, Y - e, z + e), f3 = field(close, X - e, Y + e, z - e), f4 = field(close, X + e, Y + e, z + e);
      let n: V3 = unit([f1 - f2 - f3 + f4, -f1 - f2 + f3 + f4, -f1 + f2 - f3 + f4]);
      const full = s.place ? sx === sy : ((sx + sy) & 1) === 0 || o.thin; // light is smoother than form: five of nine samples carry it
      let c = o.s.letter; for (const q of paints) if (q.s.grow !== "hang" && (!q.s.on || q.s.on.includes(c)) && (X - q.c[0]) ** 2 + (Y - q.c[1]) ** 2 + (z - q.c[2]) ** 2 < q.R * q.R && sdSolid(q, X, Y, z, 0) < 0) c = q.s.letter;
      for (const q of wears) if (o.s.kind !== "coat" && (q.s.on ? q.s.on.includes(o.s.letter) : o.s.pts.some((t) => q.s.pts.some((v) => v.joint === t.joint)))) { const m = worn(q, p, s.scale); if (m) c = m; }
      if (o.hosts && o.s.trim) { // as wide on the skin where the area's edge cuts it at a slant
        const a = sdPrims(o, X, Y, z, 1e9), g = unit([sdPrims(o, X + e, Y, z, 1e9) - a, sdPrims(o, X, Y + e, z, 1e9) - a, sdPrims(o, X, Y, z + e, 1e9) - a]), t = dot(g, n); if (t < 0.965 && -a < (o.s.w === 1 ? 1.5 : o.s.w) * Math.max(1, s.scale * 0.8) * Math.sqrt(Math.max(0.02, 1 - t * t))) c = o.s.trim; }
      if (o.s.trim && o.s.kind === "cloth") { const wide = (o.s.w === 1 ? 1.6 : o.s.w) * Math.max(1, s.scale * 0.8); if (close.find((k) => k.id === o.id)!.prims.some((q) => q.hem && len(sub(p, q.bc)) < q.br + wide && q.hem.some(([a, b]) => { const u = sub(b, a), w = sub(p, a), t = Math.max(0, Math.min(1, dot(w, u) / (dot(u, u) || 1))); return len(sub(w, mul(u, t))) < wide; }))) c = o.s.trim; }
      if (o.s.pupil) { let q = o.prims[0], bd = 1e9; for (const k of close.find((k) => k.id === o.id)!.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } const u = unit(sub(p, q.a)); if (q.ra > 1.25 && dot(u, unit([L[0] * -0.25, -0.1, 1])) > 0.8) c = o.s.pupil; }
      if (o.s.tip) { let q = o.prims[0], bd = 1e9; for (const k of close.find((k) => k.id === o.id)!.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } if (q.t === 0 ? q.u0 + Math.max(0, Math.min(1, dot(sub(p, q.a), q.ab) / q.l2)) * q.L > 0.76 * o.prims.reduce((a, b) => Math.max(a, b.u0 + b.L), 0) : dot(sub(p, q.a), q.ax[0]) / q.r[0] > 0.42) c = o.s.tip; }
      let spot: Spot | undefined, sewn = 0, block = 0;
      if (o.s.arch || o.s.roof?.rows) { const q = nearest(o, p), w = sub(p, q.a), u3 = dot(w, q.ax[0]), v3 = dot(w, q.ax[1]), w3 = dot(w, q.ax[2]);
        if (q.mason) { const b = brickAt(q.mason, u3, v3, w3, 1 / Math.max(0.3, Math.abs(q.ax[q.mason.to[1]][1]))), k = hash3(b.id, 21, q.mason.seed), up = q.mason.flat ? 0.07 : q.mason.build === "boards" ? 0.09 : 0.15; if (b.ring && o.s.ink.frame) c = o.s.ink.frame; if (b.joint) { sewn = q.mason.flat ? -0.36 * Math.max(0.35, Math.abs(q.ax[1][2])) : -0.12; seams[I0]++; } else if (q.mason.build !== "plain") block = up * (k < 0.22 ? -1 : k > 0.86 ? 0.8 : (k - 0.5) * 0.5); }
        else if (q.saw && dot(n, q.ax[1]) > 0.15) { const n3 = Math.abs(dot(n, q.ax[0])) > Math.abs(dot(n, q.ax[2])) ? w3 : u3, t = Math.floor(-v3 / Math.max(0.2, Math.sqrt(Math.max(0.04, 1 - dot(n, q.ax[1]) ** 2))) / q.saw.row), k = hash3(Math.floor(n3 / (q.saw.row * 1.2) + (t & 1) / 2), t, q.saw.seed); block = k < 0.14 ? -0.1 : k > 0.88 ? 0.1 : 0; }
        else if (q.drape) { block = 0.2 * drapeFold(q.drape, u3, v3) * (w3 < 0 ? -1 : 1); if (o.s.trim && v3 < -q.drape.r[1] + Math.max(1.4, 2 * s.scale)) c = o.s.trim; } }
      if (o.s.made) { // lining, bands, edges, seams and stitches of a made thing
        const q = nearest(o, p), k = (spot = spotOn(q, p)), fine = s.scale < 0.62, wide = fine ? Math.max(0.95, o.s.w * s.scale) : (o.s.w === 1 ? 1.5 : o.s.w) * (o.s.w === 1 ? Math.max(1, s.scale * 0.8) : s.scale), I: Record<string, string> = fine ? { ...o.s.ink, stitch: "" } : o.s.ink; // an icon has no room for thread
        if (q.turn) { for (const b of q.turn.bands) if (k.y < b.y0 && k.y > b.y1 && !k.inner) { c = b.c; sewn = Math.min(b.y0 - k.y, k.y - b.y1) < 0.7 ? -0.1 : 0; }
          if (o.s.made.seams && c === o.s.letter && !k.inner && k.u > 1.5) { const e = seamGap(k.a, o.s.made.seams, Math.max(1, Math.hypot(dot(sub(p, q.a), q.ax[0]), dot(sub(p, q.a), q.ax[2])))); if (e < 0.62) sewn = -0.3; else if (I.stitch && stitched(k.u, e - 2)) c = I.stitch; else if (e < 1.5) sewn = 0.06; } }
        if (I.vein) { const wing = Math.abs(k.v); if (wing < 0.75 && k.edge > 0.5) c = I.vein; else if (wing >= 0.75) { const f = fr((k.u * 1.0 + wing * 1.5) / 4.2); sewn = f < 0.27 ? -0.17 : f > 0.7 ? 0.05 : 0; if (k.v < 0) sewn -= 0.07; } }
        if (k.inner && q.turn && I.lining) c = I.lining; if (o.s.trim && k.edge < wide) c = o.s.trim; else if (I.stitch && !k.inner && stitched(k.along, k.edge - (o.s.trim ? wide + 1.4 : 2))) c = I.stitch; else if (o.s.trim && k.edge < wide + 0.9 && !k.inner) sewn = -0.16;
      } else if (o.s.leaf === "strap" && o.s.ink.stitch && s.scale >= 0.62) { const q = nearest(o, p); if (c === o.s.letter && stitched(q.u0 + dot(sub(p, q.a), q.ab) / (Math.sqrt(q.l2) || 1), -dist(q, ...p) - 1.4)) c = o.s.ink.stitch; }
      const C = info(c); let v = 0.5, more = 0; const near_lamp: number[] = [];
      // a tuft or plate is lit partly like the skin it grows on: the body keeps its form
      let own = 0;
      if (o.s.kind === "coat" || o.s.kind === "fan") { let q = o.prims[0], bd = 1e9; for (const k of close.find((k) => k.id === o.id)!.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } const w = sub(p, q.a);
        if (o.s.form === "bump") { own = 0.2 * q.hue!; } else if (q.t === 0) { own = 0.26 * (Math.max(0, Math.min(1, dot(w, q.ab) / q.l2)) - 0.5) + 0.16 * q.hue!; n = unit(add(mul(n, 0.5), mul(q.N!, 0.6))); }
        else { const a = dot(w, q.ax[0]) / q.r[0], b = dot(w, q.ax[1]) / q.r[1]; own = (a * a * (a > 0 ? 1 : 0.2) + b * b * (o.s.row ? 0.95 : 0.7) > 0.55 ? (o.s.kind === "fan" ? -0.26 : -0.14) : 0.03 + 0.05 * a) + 0.05 * q.hue!; n = unit(add(mul(n, 0.2), mul(q.N!, 0.8))); } // a dark edge, light just before it
      }
      // skin stretched between fingers billows: its light turns across the sheet instead of standing still
      if (o.s.kind === "sheet") { const w = sub(p, o.c); n = unit(add(n, mul(sub(w, mul(n, dot(w, n))), 1.05 / Math.max(1, o.R)))); }
      // plates of a shell overlap: a dark line under each edge, light on the next one
      if (o.hosts && o.s.bands && c === o.s.letter) { const t = dot(sub(p, o.prims[0].a), o.axis!) / (o.s.bands * Math.max(0.5, s.scale)), a = t - Math.floor(t); own = a > 0.76 ? -0.22 : a < 0.26 ? 0.09 : 0; }
      if (o.s.kind === "coat" && o.s.form === "bump") own *= 0.3;
      const skin = o.hosts ? o.hosts.reduce((a, b) => (!b.s.cut && sdPrims(b, ...p, 1e9) < sdPrims(a, ...p, 1e9) ? b : a)) : o;
      if (!C.fixed && full) {
        const smooth = n; if (C.relief === "planes") n = faceted(skin, p);
        // covering and cast shadow change slowly: once per form and pixel is enough
        const nl = dot(n, L); let known = seen.get(o.id);
        if (!known) {
          let ao = 0, lit = 1; for (const [q, k] of [[1.2, 0.45], [2.6, 0.3], [4.6, 0.2]]) ao += (k * Math.max(0, q - field(wide, X + smooth[0] * q, Y + smooth[1] * q, z + smooth[2] * q))) / q;
          if (s.place) { let deep = 0; for (const [q, k] of [[8, 0.2], [14, 0.18], [22, 0.14]]) deep += (k * Math.max(0, q - far3(X + smooth[0] * q, Y + smooth[1] * q, z + smooth[2] * q))) / q; ao = ao * 0.8 + deep; }
          if (nl > 0 && !s.draft) lit = way(reach, X + smooth[0] * 0.9, Y + smooth[1] * 0.9, z + smooth[2] * 0.9, L[0], L[1], L[2], 1.4, s.place ? 34 + w : 34, 6, 0.8, 0.05, lit);
          known = [Math.max(0, 1 - 1.25 * ao), lit]; if (nl > 0 || s.place) seen.set(o.id, known);
        }
        const ao = known[0], lit = mini ? 0.5 + 0.5 * known[1] : known[1];
        const key = Math.max(0, nl, o.prims[0].t === 3 ? 0.35 - 0.45 * nl : 0), wrap = Math.max(0, (nl + 0.45) / 1.45), back = Math.max(0, -n[0] * L[0] * 0.8 - n[1] * L[1] * 0.3) * (1 - n[2]) * 0.12 + (mini || o.s.kind === "coat" || o.s.kind === "cloth" || o.s.kind === "fan" ? 0 : bounce * Math.max(0, -nl - 0.1) * Math.max(0, 0.75 - n[2]) * Math.min(1, o.rad / 6)); // light thrown back by the ground lifts the far edge: the darkest band lies before it
        v = 0.05 + ao * (0.2 * wrap + 0.1 * Math.max(0, n[1]) + back) + (0.35 + 0.65 * ao) * (0.3 + 0.7 * lit) * 0.62 * key;
        const H = unit(add(L, [0, 0, 1])), sp = Math.max(0, dot(n, H));
        if (C.finish === "metal" && o.s.leaf === "sword") v = 0.12 + 0.3 * (0.5 + 0.5 * n[1]) * ao + 0.6 * lit * Math.max(0, nl) + 0.25 * lit * sp ** 24; // polished faces: one tone each, no horizon in them
        else if (C.finish === "metal") { const up = 2 * n[2] * n[1]; v = 0.45 * v + ao * (up > 0.12 ? 0.42 : up > -0.12 ? 0.02 : 0.2) + 0.6 * lit * sp ** 18; }
        else if (C.finish === "glass" && !o.s.clear && !mini) v = 0.26 + 0.2 * v + 0.62 * Math.max(0, -nl) ** 1.4 * (1 - 0.35 * n[2]) + 0.8 * lit * sp ** 26; // light passes through: dark on the side of the lamp, bright across from it
        else if (C.finish === "wet" || C.finish === "glass" || C.finish === "gem") v += 0.55 * lit * sp ** 24;
        else if (C.finish === "glow") v = 0.55 + 0.45 * n[2];
        else if (C.finish === "skin") v = 0.18 + 0.82 * v;
        else if (C.finish === "flat") v = 0.5;
        if (o.s.made || o.s.leaf === "strap") { if (spot?.inner && o.prims[0].turn) v = Math.min(0.5, 0.1 + 0.45 * v); else if (C.finish !== "metal" && v < 0.44) v = 0.44 - (0.44 - v) * 0.62; } v += sewn; // light comes back from all around a small thing
        if (o.s.veil) { const e = 1 - Math.max(0, n[2]); v = 0.24 + 0.1 * Math.max(0, nl) + 0.62 * e ** 2.2 * (0.72 + 0.28 * Math.max(-1, Math.min(1, nl * 1.6))) + (nl > 0 ? 0.6 * sp ** 34 : 0) + (o.rad < 3 ? 0.16 : 0); }
        else if (o.s.clear) v = 0.16 + 0.72 * v + 0.3 * Math.max(0, -nl) * (1 - 0.5 * n[2]); // light goes through and gathers on the far side
        // the far limb of a pair lies in shade; a far wing or cloak is a large area and has to step back further
        if (dimmed.has(o.id)) v *= o.s.kind === "fan" || o.s.kind === "sheet" ? 0.44 : 0.58;
        if (power !== 1) v = 0.03 + (v - 0.03) * (0.35 + 0.65 * power);
        let nth = 1; for (const q of lamps) { nth++; const w = sub(q.at, p), d = len(w); let fall = Math.max(0, 1 - d / q.reach); if (!fall) continue; if (s.place && (q.shade ??= casters(q.at))) { const dir = mul(w, 1 / (d || 1)); if (dot(n, dir) <= 0) { if (ao < 0.2) continue; } else { const open = (known[nth] ??= way(q.shade, X + n[0] * 0.9, Y + n[1] * 0.9, z + n[2] * 0.9, dir[0], dir[1], dir[2], 1.6, d - 1, 7, 0.9, 0.04, 1)); if (open < 0.04) { more += 0.03 * q.power * fall; continue; } fall *= 0.25 + 0.75 * open; } } const g = q.power * fall * (2 - fall) * (0.12 + 0.88 * (o.s.veil ? Math.abs(dot(n, w)) / (d || 1) * 0.8 : Math.max(0, dot(n, w) / (d || 1)))) * (0.4 + 0.6 * ao); more += 0.44 * (1 - Math.exp(-1.7 * g)); if (q.color >= 0) near_lamp[q.color] = (near_lamp[q.color] ?? 0) + g; }
        // light from behind catches the edges that turn away, unless something stands there
        for (const q of rims) { let g = q.power * Math.max(0, dot(n, q.d)) * Math.max(0, Math.min(1, 1.25 - n[2] * 1.35)); if (g > 0.05 && (o.prims[0].t === 3 || o.prims[0].ref === undefined)) { const w = 2.4 * Math.max(1, s.scale), l = Math.hypot(q.d[0], q.d[1]) || 1; if ([0, 3, 6, 10].some((k) => field(core, X + (q.d[0] / l) * w, Y + (q.d[1] / l) * w, z - k * Math.max(1, s.scale)) < 0.9)) g *= 0.25; } // on cloth only its edge catches it
          if (g < 0.05 || field(core, X + q.d[0] * 3 + n[0], Y + q.d[1] * 3 + n[1], z + q.d[2] * 3 + n[2]) < 0.8) continue; more += 0.8 * g; if (q.color >= 0) near_lamp[q.color] = (near_lamp[q.color] ?? 0) + g; }
        for (const q of suns) { nth++; const a = dot(n, q.d); if (a < 0.04) continue; const g = q.power * (0.45 + 0.55 * a) * (s.place ? (known[nth] ??= sunlit(q.d, X + n[0], Y + n[1], z + n[2])) : sunlit(q.d, X + n[0], Y + n[1], z + n[2])); if (g < 0.03) continue; more += 0.62 * g; if (q.color >= 0) near_lamp[q.color] = (near_lamp[q.color] ?? 0) + g; }
        if (hall && C.finish !== "glow") v *= 0.88; // where the sun comes in by a window, the rest of the room is dim
        v += more + block;
        if (o.s.ribs) { const q = nearest(o, p); if (q.t === 1 || q.turn || q.cyl) { const w = sub(p, q.a), x = dot(w, q.ax[0]), y = dot(w, q.ax[q.cyl ? 1 : 2]), rr = Math.hypot(x, y), a = (Math.atan2(y, x) / (2 * Math.PI)) * o.s.ribs, f = Math.abs(a - Math.round(a)), arc = ((f * 2 * Math.PI) / o.s.ribs) * rr, near = Math.min(1, rr / Math.max(1, 0.3 * o.rad)); v += near < 0.5 ? 0 : arc < 0.75 * Math.max(1, s.scale) ? (o.s.veil ? 0.17 : -0.2) : o.s.veil ? 0 : 0.07 * (f - 0.25) * 4 * near; } }
        if (o.s.fade) { const q = nearest(o, p); if (q.t === 0) { const t = (q.u0 + Math.max(0, Math.min(1, dot(sub(p, q.a), q.ab) / q.l2)) * q.L) / Math.max(1, o.prims.reduce((a, b) => Math.max(a, b.u0 + b.L), 0)); v -= 0.42 * o.s.fade * t ** 1.4; } }
        v += own;
        if (o.s.facet) { let q = o.prims[0], bd = 1e9; for (const k of o.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } v += 0.16 * lit * ridge(q, p, L, 1.1 * Math.max(1, s.scale)); }
        if (C.surface && !mini && C.surface !== "folds" && o.s.kind !== "coat" && sx === 1 && sy === 1) { const [a, b] = skinUV(skin, p); su[cy * w + cx] = a; sv[cy * w + cx] = b; sz[cy * w + cx] = Math.min(12, o.rad); }
        else if (C.surface && (mini || C.surface === "folds") && o.s.kind !== "coat" && !(o.s.kind === "cloth" && C.surface === "folds")) v += grain(C.surface, skin, p, o.id * 7 + 3) * (0.45 + 0.55 * ao) * Math.max(0.35, Math.min(1, o.rad / 4.4)); // little texture on thin limbs: it would read as noise
      }
      const g = got.get(c) ?? { n: 0, m: 0, v: 0, d: 0, id: hitId, w: 0, g: false, f: 0, x: 0, y: 0, l: 0, add: 0, hue: [] }; g.n++; g.x += n[0]; g.y += n[1]; g.add += more; near_lamp.forEach((t, k) => { g.l += t; g.hue[k] = (g.hue[k] ?? 0) + t; }); if (full || C.fixed) { g.v += v; g.m++; } g.d += z; g.f += n[2]; g.w += o.thin || C.fixed ? 2.2 : 1; g.g ||= !!C.surface || sewn < 0; g.id = o.id; got.set(c, g);
    }
    if (cover < SS * SS * 0.4) { if (![...got.values()].some((g) => solids[g.id].thin && g.n >= 3)) continue; }
    let b = "", bw = 0; for (const [c, g] of got) if (g.w > bw) { bw = g.w; b = c; }
    if (!b) continue; const i = cy * w + cx, g = got.get(b)!; M.letter[i] = b.codePointAt(0)!; val[i] = g.m ? g.v / g.m : 0.45; depth[i] = g.d / g.n; face[i] = g.f / g.n; nx[i] = g.x / g.n; ny[i] = g.y / g.n; warm[i] = g.m ? g.l / g.m : 0; extra[i] = g.m ? g.add / g.m : 0; hue[i] = g.hue.reduce((b, t, k) => (t > (g.hue[b] ?? 0) ? k : b), g.hue.findIndex((t) => t > 0)); who[i] = g.id; grained[i] = g.g ? 1 : 0;
  } };
  // rows are taken in bands by whoever is free; a picture that turns out to be slow gets help from other threads
  const R = M.rows, bands = R.length, band = (b: number) => { for (let y = b * BAND; y < Math.min(h, (b + 1) * BAND); y++) row(y); Atomics.store(R, b, 2); Atomics.notify(R, b); }, t0 = performance.now(); let asked = !!share || !helpers.call || !(info as Known).letters;
  for (let b = 0; b < bands; b++) { if (Atomics.compareExchange(R, b, 0, 1) !== 0) continue; band(b); if (!asked) { const t = performance.now() - t0; if (t > 25) { asked = true; helpers.call!({ s, pose, light, info: (info as Known).letters!.map((c) => [c, info(c)]), inside, only, part, share: M }); } } }
  if (share) return { letter: [], val, depth, who };
  for (let b = 0; b < bands; b++) for (let k = 0; Atomics.load(R, b) !== 2; k++) { if (k > 3) { band(b); break; } Atomics.wait(R, b, 1, 3000); }
  const letter = Array.from(M.letter, (c) => (c ? String.fromCodePoint(c) : "."));
  if (inside || part !== undefined) return { letter, val, depth, who };
  if (hollow) { // jelly, glass, ghosts: what is inside shows where one looks straight in; the rim and the glints stay
    const q = cast(s, pose, light, info, true) as Raw;
    for (let i = 0; i < N; i++) if (who[i] >= 0 && solids[who[i]].s.clear && q.letter[i] !== "." && face[i] > 0.36) { const t = s.tint?.[q.letter[i] + letter[i]], deep = depth[i] - q.depth[i]; letter[i] = t ? t[deep > 7 * Math.max(0.6, s.scale) ? 1 : 0] : q.letter[i]; val[i] = info(q.letter[i]).fixed ? 0.5 : q.val[i] * 0.8 + 0.12 * val[i] + 0.04; who[i] = q.who[i]; depth[i] = q.depth[i]; }
  }
  // a lone cell of another material is a leak between two forms, not a detail (details are decals)
  for (let i = 0; i < N; i++) {
    if (letter[i] === ".") continue; const x = i % w, cnt = new Map<string, number>(); let alone = true;
    for (let dy = -1; dy < 2 && alone; dy++) for (let dx = -1; dx < 2; dx++) { const j = i + dy * w + dx; if ((!dx && !dy) || j < 0 || j >= N || x + dx < 0 || x + dx >= w) continue; if (letter[j] === letter[i]) { alone = false; break; } if (letter[j] !== "." && (!dx || !dy)) cnt.set(letter[j], (cnt.get(letter[j]) ?? 0) + 1); }
    if (!alone) continue; let b = "", m = 2; for (const [c, q] of cnt) if (q > m) { m = q; b = c; }
    if (b) for (const j of [i - 1, i + 1, i - w, i + w]) if (letter[j] === b) { letter[i] = b; val[i] = val[j]; who[i] = who[j]; depth[i] = depth[j]; break; }
  }
  if (mini) {
    const has = (i: number, k: string) => who[i] >= 0 && solids[who[i]].s.of === k, take = (i: number, j: number) => { letter[i] = letter[j]; val[i] = val[j]; who[i] = who[j]; depth[i] = depth[j]; face[i] = face[j]; nx[i] = nx[j]; ny[i] = ny[j]; };
    // a belt or hem one pixel high has no holes
    for (let i = 1; i < N - 1; i++) if (letter[i] !== "." && letter[i - 1] === letter[i + 1] && letter[i - 1] !== letter[i] && letter[i - 1] !== "." && i % w && (i + 1) % w && has(i, "torso") && has(i - 1, "torso") && has(i + 1, "torso")) take(i, i - 1);
    // soles are flat: a last row that only half exists is filled
    const shoe = (i: number) => i >= 0 && who[i] >= 0 && solids[who[i]].s.tread; for (let i = 0; i < N - w; i++) if (shoe(i) && !(i % w && shoe(i - 1))) { let b = i; while ((b + 1) % w && shoe(b + 1)) b++; let n = 0, free = true; for (let k = i; k <= b; k++) { if (shoe(k + w)) n++; else if (letter[k + w] !== ".") free = false; if (k + 2 * w < N && letter[k + 2 * w] !== ".") free = false; } if (free && n) for (let k = i; k <= b; k++) if (!shoe(k + w)) take(k + w, k); }
  }
  if (mini) { const shoe = (i: number) => i >= 0 && i < N && who[i] >= 0 && letter[i] !== "." && (solids[who[i]].s.tread || (solids[who[i]].s.of === "leg" && letter[i] === solids[who[i]].s.ink.boot)), copy = (i: number, j: number) => { letter[i] = letter[j]; val[i] = val[j]; who[i] = who[j]; depth[i] = depth[j]; }; // seen from the front a sole is as wide as the shoe
    for (let i = N - w - 1; i >= w; i--) if (shoe(i) && !shoe(i + w)) for (const d of [-1, 1]) { let k = i; while (shoe(k + d)) k += d; if (shoe(k + d - w) && letter[k + d] === "." && letter[k + 2 * d] === ".") copy(k + d, k); } }
  if (mini && Math.abs(Math.sin((s.yaw + (pose.yaw ?? 0)) * RAD)) > 0.95) { // from the front a foot is at least three pixels wide, outward
    const rows = new Map<string, Map<number, [number, number]>>(); for (let i = 0; i < N; i++) if (letter[i] !== "." && who[i] >= 0 && solids[who[i]].s.tread) { const k = solids[who[i]].s.pts[0].joint!, y = (i / w) | 0, x = i % w, m = rows.get(k) ?? new Map<number, [number, number]>(), r = m.get(y); rows.set(k, m); m.set(y, r ? [Math.min(r[0], x), Math.max(r[1], x)] : [x, x]); }
    const mids = [...rows.values()].map((m) => { const v = [...m.values()].flat(); return v.reduce((a, b) => a + b, 0) / v.length; }), center = mids.reduce((a, b) => a + b, 0) / (mids.length || 1);
    if (rows.size === 2) [...rows.values()].forEach((m, k) => { const d = mids[k] < center ? -1 : 1, low = Math.max(...m.keys()); for (const y of [low - 1, low]) { const r = m.get(y); if (!r || r[1] - r[0] !== 1) continue; const j = y * w + (d < 0 ? r[0] : r[1]), i = j + d; if (letter[i] !== ".") continue; letter[i] = letter[j]; val[i] = val[j]; who[i] = who[j]; depth[i] = depth[j]; } }); }
  if (mini && !rest && Math.abs(Math.sin((s.yaw + (pose.yaw ?? 0)) * RAD)) > 0.95) { // standing, seen from the front: both feet end on the same row
    const feet = new Map<string, number[]>(); for (let i = 0; i < N; i++) if (letter[i] !== "." && who[i] >= 0 && solids[who[i]].s.tread) { const k = solids[who[i]].s.pts[0].joint!, y = (i / w) | 0, l = feet.get(k); if (!l || y > ((l[0] / w) | 0)) feet.set(k, [i]); else if (y === ((l[0] / w) | 0)) l.push(i); }
    const [a, b] = [...feet.values()]; if (feet.size === 2 && a && b) { const d = ((a[0] / w) | 0) - ((b[0] / w) | 0), low = d < 0 ? a : b; if (Math.abs(d) === 1) for (const i of low) { const j = i + w; if (j < N && letter[j] === ".") { letter[j] = letter[i]; val[j] = val[i]; who[j] = who[i]; depth[j] = depth[i]; } } } }
  const floor = (c: string) => (mini ? Math.max(0, Math.min(info(c).base - 1, Math.max(1, info(c).base - 2))) : 0), kin = (i: number, j: number) => letter[j] !== "." && info(letter[i]).group === info(letter[j]).group && solids[who[i]]?.s.sep === solids[who[j]]?.s.sep;
  const round8 = (i: number) => { const x = i % w, o: number[] = []; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) if ((dx || dy) && x + dx >= 0 && x + dx < w && i + dy * w >= 0 && i + dy * w < N) o.push(i + dy * w + dx); return o; };
  if (mini) { const was = val.slice(); for (let i = 0; i < N; i++) if (letter[i] !== "." && !info(letter[i]).fixed) { let a = was[i] * 2, n = 2; for (const j of round8(i)) if (kin(i, j)) { const q = Math.abs(j - i) === 1 || Math.abs(j - i) === w ? 1 : 0.5; a += was[j] * q; n += q; } val[i] = a / n; } }
  /** patches of tone smaller than `least` join the tone around them */
  const whole = (step: Int8Array, least: number) => { const seen = new Uint8Array(N); for (let i = 0; i < N; i++) { if (seen[i] || letter[i] === "." || info(letter[i]).fixed) continue; const set = [i], rim = new Map<number, number>(); seen[i] = 1; for (let k = 0; k < set.length; k++) { const a = set[k], x = a % w; for (const j of [x ? a - 1 : -1, x < w - 1 ? a + 1 : -1, a - w, a + w]) { if (j < 0 || j >= N || !kin(a, j)) continue; if (step[j] !== step[i]) rim.set(step[j], (rim.get(step[j]) ?? 0) + 1); else if (!seen[j]) { seen[j] = 1; set.push(j); } } } if (set.length >= least) continue; let b = -1, m = 0; for (const [t, n] of rim) if (n > m) { m = n; b = t; } if (b >= 0) for (const a of set) step[a] = b; } };
  // levels: every ramp gets used from its dark to its light end (one setting for all poses of a model)
  const levels: Record<string, number[]> = { ...(s.levels ?? {}) }, by = new Map<string, number[]>();
  for (let i = 0; i < N; i++) if (letter[i] !== "." && !info(letter[i]).fixed) { const k = info(letter[i]).group; if (!by.has(k)) by.set(k, []); by.get(k)!.push(val[i] - extra[i]); }
  // anchors: how bright the darkest creases, the shade, the middle, the lit side and the glints are.
  // The author's color covers the middle; both ends of the ramp are rare, as in drawn sprites
  const Q = [0.05, 0.2, 0.5, 0.84, 0.97];
  // the way of the sun through the air of a room
  for (const q of suns) if (q.beam && !inside) { const K = 16, air = new Float32Array(((w >> 1) + 1) * ((h >> 1) + 1)), W2 = (w >> 1) + 1; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = y * w + x; if (letter[i] === ".") continue; const X = x + 1 - s.ox, Y = s.oy - y - 1, z0 = depth[i], long = Math.min(110 * s.scale, w * 0.6); let n = 0; for (let k = 0; k < K; k++) if (sunlit(q.d, X, Y, z0 + 2 + (long * (k + 0.5)) / K, true) > 0.5) n++; air[(y >> 1) * W2 + (x >> 1)] = n / K; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (letter[i] === "." || info(letter[i]).fixed) continue; const g = Math.min(1, air[(y >> 1) * W2 + (x >> 1)] * 5) * q.beam * q.power; if (g < 0.04) continue; val[i] += 0.17 * g; extra[i] += 0.17 * g; } }
  for (const [k, l] of by) { if (levels[k]) continue; l.sort((a, b) => a - b); const wide = l[Math.floor(l.length * 0.97)] - l[Math.floor(l.length * 0.05)], t = Math.min(1, l.length / 70) * (s.place ? 0.3 : 0.8) * Math.min(1, wide / 0.45), plain = [0.08, 0.26, 0.46, 0.7, 0.92]; levels[k] = Q.map((q, i) => +(l[Math.min(l.length - 1, Math.floor(l.length * q))] * t + plain[i] * (1 - t)).toFixed(4)); for (let i = 1; i < 5; i++) levels[k][i] = Math.max(levels[k][i], levels[k][i - 1] + 0.02); }
  // hair, feathers, wing skin and cloth scatter light: they get no glints, only a lit side
  const used = new Set(letter), soft = new Set<string>(), hair = (c: string) => { const C = info(c); if (C.finish === "matte" || C.finish === "skin") soft.add(c); };
  for (const o of solids) { const q = o.s; if (q.cut) continue; if (["fur", "feathers", "folds", "leaves"].includes(info(q.letter).surface ?? "")) hair(q.letter); if (q.kind === "fan" || q.kind === "sheet" || q.kind === "cloth") { hair(q.letter); if (q.tip) hair(q.tip); } if (q.kind === "coat" && q.form === "hair") { hair(q.letter); for (const c of q.on ?? "") if (used.has(c)) hair(c); } }
  if (solids.some((o) => o.s.of)) for (const c of used) if (c !== "." && info(c).finish === "skin") soft.add(c); // people do not shine
  for (const o of solids) if (o.s.tip && soft.has(o.s.letter)) hair(o.s.tip);
  // light that falls off over a wide flat face ends in a narrow checkered seam instead of a drawn circle
  const soften = (f: number, i: number) => { const e = f - Math.round(f); if (Math.abs(e) > 0.075 || Math.round(f) < 1) return f; grained[i] = 1; return Math.round(f) + ((i % w) + ((i / w) | 0)) % 2 * 0.2 - 0.1; };
  const step = new Int8Array(N), growing = new Set(solids.filter((o) => o.s.grow).map((o) => o.s.letter));
  for (let i = 0; i < N; i++) if (letter[i] !== ".") { const C = info(letter[i]); if (C.fixed) continue; const A = levels[C.group] ?? [0.08, 0.26, 0.46, 0.7, 0.92], top = C.n - 1, out = [0.5, Math.max(0.6, C.base * 0.55 + 0.2), C.base + 0.35, Math.max(C.base + 0.6, (C.base + top) / 2 + 0.55), top + 0.1], v = val[i];
    const most = warm[i] > 0.3 ? (C.finish === "metal" || C.finish === "wet" ? top : Math.max(C.base + 1, top - 1)) : soft.has(letter[i]) ? Math.min(top, C.base + 1) : C.finish === "matte" && !C.relief ? Math.max(C.base + 1, top - 1) : top, lit = Math.max(0, Math.min(most, C.shine === undefined ? top : C.base + C.shine)); if (lit < top) { out[4] = lit + 0.6; out[3] = Math.min(out[3], soft.has(letter[i]) && lit > C.base ? C.base + 0.95 : lit + 0.1); }
    let k = 0; while (k < 3 && v > A[k + 1]) k++; const f = out[k] + ((v - A[k]) / (A[k + 1] - A[k])) * (out[k + 1] - out[k]), t = sz[i] && C.surface && !growing.has(letter[i]) ? textured(C.surface, f, C.base, su[i], sv[i], who[i] * 7 + 3, face[i], sz[i]) : { f: lamps.length && !s.place && !mini && !C.surface && who[i] >= 0 && FLAT.has(solids[who[i]].s.kind) && !solids[who[i]].s.facet && solids[who[i]].R > 14 && extra[i] > 0.02 && !(solids[who[i]].s.arch?.build && solids[who[i]].s.arch!.build !== "plain") ? soften(f, i) : f, m: 0 }; step[i] = Math.min(lit, Math.max(0, Math.min(top, Math.floor(t.f) + t.m))); }
  // by lamp light a wide wall in the dark is dim, not black: the last step stays for creases and what lies behind
  if (lamps.length && !mini) for (let i = 0; i < N; i++) if (!step[i] && letter[i] !== "." && who[i] >= 0 && !info(letter[i]).fixed && info(letter[i]).base > 1 && FLAT.has(solids[who[i]].s.kind) && solids[who[i]].R > 14) step[i] = 1;
  // blocks keep their own tone in the deepest shade: only the joints between them go down to it
  if (s.place) for (let i = 0; i < N; i++) { const o = who[i] >= 0 ? solids[who[i]] : null; if (!o?.s.arch?.build || o.s.arch.build === "plain" || info(letter[i]).fixed) continue; const b = info(letter[i]).base; step[i] = Math.max(step[i], seams[i] > 1 ? 1 : Math.min(2, b - 1)); }
  if (s.place) for (let i = 0; i < N; i++) if (!step[i] && who[i] >= 0 && !grained[i] && !info(letter[i]).fixed && info(letter[i]).base > 1) step[i] = 1;
  // the shaded side of a small box is a color: only the outline around it is that dark
  if (!mini && s.joints.length === 1 && Math.max(w, h) <= 48) for (let i = 0; i < N; i++) if (!step[i] && letter[i] !== "." && who[i] >= 0 && !info(letter[i]).fixed && info(letter[i]).base > 1 && FLAT.has(solids[who[i]].s.kind)) step[i] = 1;
  // single stray steps join the tone around them, except where a surface put them
  for (let pass = 0; pass < 2; pass++) { const was = step.slice(); for (let i = 0; i < N; i++) { if (letter[i] === "." || grained[i]) continue; const cnt = new Map<number, number>(); let same = 0; for (const j of [i - 1, i + 1, i - w, i + w]) { if (j < 0 || j >= N || (Math.abs(j - i) === 1 && ((j / w) | 0) !== ((i / w) | 0)) || info(letter[j] === "." ? letter[i] : letter[j]).group !== info(letter[i]).group || letter[j] === ".") continue; if (was[j] === was[i]) same++; else cnt.set(was[j], (cnt.get(was[j]) ?? 0) + 1); } if (!same) { let b = 1; for (const [t, n] of cnt) if (n > b) { b = n; step[i] = t; } } } }
  // where something passes in front of something else, what lies behind goes dark
  if (mini) { for (let i = 0; i < N; i++) if (letter[i] !== "." && !info(letter[i]).fixed) { const C = info(letter[i]); step[i] = dimmed.has(who[i]) && solids[who[i]].s.sep?.startsWith("l") ? floor(letter[i]) : C.finish === "skin" && solids[who[i]]?.s.of === "torso" ? Math.max(0, C.base - 1) : C.finish === "skin" && solids[who[i]]?.s.of === "head" ? Math.max(0, C.base - 1, Math.min(C.base, step[i])) : Math.max(0, C.base - 1, Math.min(C.finish === "metal" ? C.n - 1 : C.base + 1, step[i])); } whole(step, 4); whole(step, 3); }
  const base = step.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (letter[i] === "." || info(letter[i]).fixed) continue;
    if (mini && !solids[who[i]]?.s.sep?.startsWith("a")) { const j = [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1].find((j) => j >= 0 && letter[j] !== "." && solids[who[j]]?.s.sep?.startsWith("a") && info(letter[i]).group === info(letter[j]).group && depth[j] > depth[i] - 1.5); if (j !== undefined) { step[i] = floor(letter[i]); continue; } } // the arm at the side of the trunk
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy, j = yy * w + xx, bx = x - dx, by2 = y - dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h || letter[j] === ".") continue;
      const jump = depth[j] - depth[i]; const own = who[i] === who[j], drape = own && solids[who[i]].s.kind === "cloth", limbs = !own && who[i] >= 0 && who[j] >= 0 && (solids[who[i]].s.sep ?? solids[who[j]].s.sep) !== undefined && solids[who[i]].s.sep !== solids[who[j]].s.sep; if (limbs && jump > 0.7 && info(letter[i]).group === info(letter[j]).group) { step[i] = Math.max(floor(letter[i]), Math.min(base[i], base[j]) - (jump > 1.6 && !mini ? 2 : 1)); break; } if (jump < (drape ? 7 : own ? 4 : 2.2)) continue; if (s.place && own && bx >= 0 && by2 >= 0 && bx < w && by2 < h && who[by2 * w + bx] === who[i] && jump - (depth[i] - depth[by2 * w + bx]) < 4) continue; // a floor seen flat runs away fast: that is no edge
      if (drape) { step[i] = Math.max(0, Math.min(base[i], base[j]) - 1); break; } // a fold is soft, not a cut
      if (bx < 0 || by2 < 0 || bx >= w || by2 >= h || letter[by2 * w + bx] === ".") continue; // too thin to lose a pixel
      const shade = -dx * lx - dy * ly < -0.2; step[i] = Math.min(step[i], mini ? Math.max(floor(letter[i]), base[i] - (shade || jump > 6 ? 2 : 1)) : shade || jump > 6 ? 0 : Math.max(0, Math.min(base[i], base[j]) - 2)); break;
    }
  }
  if (mini) {
    const roles = solids.map((o): { role: Role; limb?: string } => { const q = o.s, of = q.of; return q.mitt ? { role: "hand", limb: q.sep } : q.tread ? { role: "shoe", limb: q.pts[0].joint } : of === "hair" ? { role: "hair" } : of === "head" ? { role: "face" } : of === "torso" ? { role: "trunk" } : of === "arm" ? { role: "arm", limb: q.sep } : of === "leg" ? { role: q.letter === q.ink.boot ? "shoe" : "leg", limb: q.pts[0].joint?.slice(-2) } : (q.kind === "limb" || q.kind === "lathe") && q.pts[0].joint && q.pts.every((t) => t.joint === q.pts[0].joint) && solids.some((t) => t.s.of === "torso" && t.s.pts[0].joint === q.pts[0].joint && o.rad >= t.rad * 0.8 && o.R > 5) ? { role: "trunk" } : { role: "thing", limb: `${q.part}` }; });
    for (const q of roles) if (q.role === "shoe" && q.limb) q.limb = q.limb.slice(-2);
    toneSmall({ w, h, letter, who, depth, step, side: lx < 0 ? -1 : 1, role: (k) => roles[k], far: (k) => dimmed.has(k) && !!solids[k].s.sep?.startsWith("l"), ramp: (l) => { const C = info(l); return C.fixed ? null : { group: C.group, base: C.base, n: C.n, metal: C.finish === "metal", skin: C.finish === "skin", lit: C.finish === "glow" }; } });
    for (let i = 0; i < N; i++) if (letter[i] !== "." && extra[i] > 0.18 && !info(letter[i]).fixed) step[i] = Math.min(info(letter[i]).n - 1, step[i] + (extra[i] > 0.45 ? 2 : 1));
  }
  if (growing.size) { for (const o of paints) if (o.s.grow) { const C = info(o.s.letter); if (!C.fixed) for (let i = 0; i < N; i++) if (letter[i] === o.s.letter) step[i] = Math.min(step[i], C.base + 1); } grow(); }
  /** Leaves, moss, grass: bundles tied to points of the form, dark ones first, the lit ones over them. */
  function grow() {
    const bodies = core.filter((q) => !q.s.grow && q.s.kind !== "coat"), all = [...paints.filter((q) => q.s.grow).flatMap((q) => { const prims = only ? q.prims.filter((p) => p.own === only) : q.prims; return prims.length ? [{ ...q, prims }] : []; }), ...core.filter((q) => q.s.grow)], slope = (l: Solid[], p: V3): V3 => { const e = 0.5; return unit([field(l, p[0] + e, p[1], p[2]) - field(l, p[0] - e, p[1], p[2]), field(l, p[0], p[1] + e, p[2]) - field(l, p[0], p[1] - e, p[2]), field(l, p[0], p[1], p[2] + e) - field(l, p[0], p[1], p[2] - e)]); };
    const was = letter.slice(), lay = (o: Solid, b: Bundle, dabs: Dab[], c: string, C: CellInfo) => { for (const [x, y, t] of dabs) { const X = b.x + x, Y = b.y + y; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const i = Y * w + X; if (letter[i] !== "." && !(growing.has(letter[i]) && who[i] === o.id) && depth[i] > b.z + 1.4) continue; if (letter[i] === ".") { nx[i] = b.dx; ny[i] = -b.dy; } if (letter[i] === "." || depth[i] < b.z) { depth[i] = b.z; who[i] = o.id; } letter[i] = c; grained[i] = 1; step[i] = Math.max(0, Math.min(C.n - 1, b.tone + t)); } };
    for (const o of all) {
      const C = info(o.s.letter); if (C.fixed) continue; const cover = o.s.paint, form = o.s.grow!, S = Math.max(0.7, s.scale), dense = o.s.dense ?? (form === "grass" ? 0.55 : form === "hang" ? 0.4 : 0.8), gap = cover ? (form === "grass" ? 3.1 : 2.8) : 2.5, L3 = o.s.len === 4 ? (form === "grass" ? 4.5 : form === "hang" ? 6 : 5) : o.s.len * S, list: Bundle[] = [], tips = o.s.tip ? info(o.s.tip) : undefined; let key = 0;
      const top = Math.min(C.n - 1, C.base + (cover ? 1 : 2));
      for (const q of o.prims) {
        const [A, B, D3] = q.r, area = cover ? Math.PI * A * A * 1.6 : 4 * Math.PI * ((A * B + A * D3 + B * D3) / 3), n = Math.max(6, Math.round(area / (gap * gap)));
        for (const u of evenly(n)) {
          key++; const h = (k: number) => hash3(key, k, o.s.line); let p: V3, N: V3; const dir = (v: V3) => add(add(mul(q.ax[0], v[0]), mul(q.ax[1], v[1])), mul(q.ax[2], v[2]));
          if (cover) { p = add(q.a, dir(mul(u, A * Math.sqrt(h(9)) * 1.02))); for (let k = 0; k < 3; k++) p = snapTo(bodies, p, S * 2); if (Math.abs(field(bodies, ...p)) > 0.6 || sdSolid(o, ...p, 1e9) > 0.2) continue; N = slope(bodies, p); }
          else { p = add(q.a, dir([u[0] * A, u[1] * B, u[2] * D3])); if (sdPrims(o, ...p, 1e9) < -0.9 || field(bodies, ...p) < -0.6) continue; N = unit(dir([u[0] / A, u[1] / B, u[2] / D3])); }
          if (N[2] < (cover ? -0.05 : -0.22)) continue; const rim = N[2] < 0.34; if (form === "grass" && N[1] < 0.05) continue; if (form === "hang" && N[1] > 0.55) continue; if (h(1) > (rim && !cover ? dense * 0.82 : dense)) continue;
          const out = cover ? 0 : 0.7, x = Math.floor(p[0] + N[0] * out + s.ox), y = Math.floor(s.oy - p[1] - N[1] * out), i = y * w + x; if (x < 0 || y < 0 || x >= w || y >= s.h) continue;
          const here = (was[i] === o.s.letter || (form === "hang" && was[i] !== ".")) && Math.abs(depth[i] - p[2]) < 4, nl = dot(N, L); if (cover && !here && !rim) continue; if (!cover && was[i] !== "." && !here && depth[i] > p[2] + 1.4) continue;
          const raw = here && was[i] === o.s.letter ? step[i] : Math.round(C.base + (nl > 0.55 ? 1 : nl > 0.05 ? 0 : nl > -0.35 ? -1 : -2)), k = h(3), tone = Math.max(0, Math.min(top, raw + (k > 0.8 && nl > 0 ? 1 : k < (cover ? 0.34 : 0.2) ? -1 : 0)));
          list.push({ ...(cover && sdSolid(o, ...p, 1e9) > -2.2 ? { edge: true } : {}), x, y, dx: N[0], dy: -N[1], z: p[2], tone, rim, key, seed: o.s.line });
        }
      }
      list.sort((a, b) => a.tone - b.tone || b.y - a.y || a.key - b.key);
      for (const b of list) lay(o, b, cover ? coverDabs(b, form, L3) : leafDabs(b, form, L3), o.s.letter, C);
      if (tips) for (const b of list) if (hash3(b.key, 77, b.seed) < 0.12 && !b.rim) lay(o, { ...b, tone: tips.base }, [[0, 0, 1], [1, 0, 0], [0, 1, 0], [1, 1, -1]], o.s.tip, tips);
      // what grows lies ON something: a thin shadow under its lower edge
      if (cover) for (let i = 0; i + w < N; i++) { const j = i + w; if (letter[i] === o.s.letter && letter[j] !== "." && !growing.has(letter[j]) && !info(letter[j]).fixed && Math.abs(depth[i] - depth[j]) < 3) step[j] = Math.max(0, step[j] - 1); }
    }
  }
  if (s.lit) { // a few lit pixels alone are specks, not light
    const on = (i: number) => hue[i] >= 0 && warm[i] > 0.22 && letter[i] !== ".", seen = new Uint8Array(N); for (let i = 0; i < N; i++) if (!seen[i] && on(i)) { const set = [i]; seen[i] = 1; for (let k = 0; k < set.length; k++) { const a = set[k], x = a % w; for (const j of [x ? a - 1 : -1, x < w - 1 ? a + 1 : -1, a - w, a + w]) if (j >= 0 && j < N && !seen[j] && on(j)) { seen[j] = 1; set.push(j); } } if (set.length < 5) for (const a of set) warm[a] = 0; }
  }
  for (let i = 0; i < N; i++) if (hue[i] >= 0 && warm[i] > 0.22) letter[i] = s.lit?.[hue[i]]?.[letter[i]] ?? letter[i]; // colored light
  const tone = Array.from({ length: N }, (_, i) => (letter[i] === "." || info(letter[i]).fixed ? "." : String(Math.min(9, step[i])))), hidden: string[] = [];
  // decals sit ON the skin: a point a little under or over it moves to the nearest surface first
  const firm = hollow ? core.filter((o) => !o.s.clear) : core;
  const snap = (p: V3): V3 => snapTo(hollow && firm.length && Math.abs(field(firm, ...p)) < 3 ? firm : core, p, s.scale);
  // the skin of a bent neck or cheek may rise over a point that was found at rest
  const buried = (p: V3) => (rest ? Math.max(0, Math.min(3 * Math.max(1, s.scale), -field(core, ...p) * 1.4)) : 0);
  // Eyes, scars, rivets: their place on the skin is found once, at rest; then the joint carries them. Dots that
  // belong together (socket, white, pupil) keep the arrangement they were given, pixel by pixel.
  const mine = (q: (typeof decals)[number], i: number) => q.s.pts[i]?.joint ?? q.s.at ?? s.joints[0].name, spots: { r: V3; p: V3; j: string; w: number; h: number; x: number; y: number; set?: number }[] = [], spotOf = new Map<V3, (typeof spots)[number]>();
  {
    const was = rest ?? { solids, decals }, skin = was.solids.filter((o) => !o.s.paint && o.s.kind !== "coat"), solid = skin.filter((o) => !o.s.clear);
    const onSkin = (p: V3): V3 => snapTo(hollow && solid.length && Math.abs(field(solid, ...p)) < 3 ? solid : skin, p, s.scale);
    decals.forEach((q, n) => {
      if (rest) { const at0 = was.decals[n].pts.map((p) => (q.s.loose ? p : onSkin(p))), J = q.pts.map((_, i) => mine(q, i)); if (!J.some((j) => pose.size?.[j])) { q.pts = at0.map((p, i) => go(J[i]).p(p)); q.set = true; } if (q.s.kind === "dot") at0.forEach((r, i) => note(q, i, r)); }
      else if (q.s.kind === "dot") { q.pts = q.pts.map((p) => (q.s.loose ? p : onSkin(p))); q.set = true; q.pts.forEach((r, i) => note(q, i, r)); }
    });
    function note(q: (typeof decals)[number], i: number, r: V3) { const [a, b] = q.s.size.map((v) => Math.max(1, Math.round(v * s.scale))); if (!q.set) q.pts[i] = snap(q.pts[i]); const d = { r, p: q.pts[i], j: mine(q, i), w: a, h: b, x: Math.round(r[0] + s.ox - a / 2), y: Math.round(s.oy - r[1] - b / 2) }; spots.push(d); spotOf.set(q.pts[i], d); }
    if (rest) spots.forEach((a, k) => {
      if (a.set !== undefined) return; const group = [a]; a.set = k;
      for (let i = 0; i < group.length; i++) for (const b of spots) if (b.set === undefined && b.j === a.j && len(sub(b.r, group[i].r)) < 2.5 * Math.max(1, s.scale) + Math.max(b.w, b.h, group[i].w, group[i].h) / 2) { b.set = k; group.push(b); }
      const lead = group.reduce((m, b) => (b.w * b.h > m.w * m.h ? b : m)), X = lead.p[0] + s.ox - lead.w / 2, Y = s.oy - lead.p[1] - lead.h / 2, x = Math.round(X), y = Math.round(Y), wide = Math.max(1, ...group.map((b) => Math.hypot(b.x + b.w / 2 - lead.x - lead.w / 2, b.y + b.h / 2 - lead.y - lead.h / 2))), held = go(a.j).bend < Math.min(40, 92 / wide), x0 = lead.x, y0 = lead.y;
      for (const b of group) if (b !== lead) { if (held) { b.x = x + b.x - x0; b.y = y + b.y - y0; } else { b.x = x + Math.round(b.p[0] - b.w / 2 - lead.p[0] + lead.w / 2); b.y = y + Math.round(lead.p[1] + lead.h / 2 - b.p[1] - b.h / 2); } }
      lead.x = x; lead.y = y;
    });
  }
  const warmed = (i: number, l: string) => (hue[i] >= 0 && warm[i] > 0.22 ? s.lit?.[hue[i]]?.[l] ?? l : l);
  for (const q of fits) {
    const o = q.s, at = o.pts[0].joint ?? o.at ?? s.joints[0].name; if ((only && at !== only) || (part !== undefined && o.part !== part) || q.n[2] < 0.12) continue; const [a, b] = o.pts[0].v.slice(-2).map((t) => t * s.scale), tol = Math.max(2.2 * Math.max(1, s.scale), o.kind === "wheel" ? 1.5 : o.kind === "tiles" ? 1.5 : o.kind === "dial" ? b + 1.5 : Math.min(a, b) * 0.35); let shown = 0;
    const T = o.set!.turned; fit({ kind: o.kind, a: T ? b : a, b: T ? a : b, bars: o.set!.bars, frame: o.w * s.scale, form: o.set!.form, lit: o.set!.lit, sill: o.set!.sill, pair: o.kind === "tiles" ? ((o.set!.pair ?? (o.set!.form === "boards" ? [6, 40] : o.set!.form === "bricks" ? [8, 4] : [6, 6])).map((t) => t * s.scale) as [number, number]) : o.set!.pair, n: o.n, index: o.index ?? 0, seed: o.seed + o.line, ink: o.ink, letter: o.letter }, [q.c[0] + s.ox, s.oy - q.c[1], q.c[2]], (T ? [q.v[0], -q.v[1], q.v[2]] : [q.u[0], -q.u[1], q.u[2]]) as V3, (T ? [-q.u[0], q.u[1], -q.u[2]] : [q.v[0], -q.v[1], q.v[2]]) as V3, lx < 0 ? -1 : 1, (x, y, d, l, t) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return; const i = y * w + x; if (letter[i] === "." || depth[i] - d > tol) return; if (o.kind === "tiles") { if ((letter[i] !== o.letter && letter[i] !== warmed(i, o.letter)) || tone[i] === ".") return; l = l && warmed(i, l); const b = l && info(l), was = +tone[i]; if (b) letter[i] = l; tone[i] = b ? (b.fixed ? "." : String(Math.max(0, Math.min(b.n - 1, b.base + was - info(o.letter).base + t)))) : String(Math.max(0, Math.min(info(o.letter).n - 1, was + t))); shown++; return; } if (!l) { if (tone[i] !== ".") tone[i] = String(Math.max(0, +tone[i] + t)); return; }
      if (o.kind !== "window" || l !== o.letter) l = warmed(i, l); const C = info(l), dusk = o.kind === "dial" && lamps.length && extra[i] < 0.06 ? 1 : 0; letter[i] = l; tone[i] = C.fixed ? "." : String(Math.max(0, Math.min(C.n - 1, 9, C.base + t - dusk))); shown++;
    }); if (!shown && !o.side && !o.quiet && o.pts.length === 1 && !o.again) hidden.push(`line ${o.line} (${o.letter} ${o.kind})`);
  }
  const creased = new Set<number>();
  for (const q of decals) {
    if (only && (q.s.pts[0].joint ?? q.s.at ?? s.joints[0].name) !== only) continue;
    if (!q.s.loose && q.s.kind !== "dot") q.pts = (q.s.kind === "line" ? (q.pts.length > 2 ? spline(q.pts.map((v) => ({ v, r: 0 })), 6) : [0, 1, 2, 3, 4, 5, 6].map((k) => ({ v: add(mul(q.pts[0], 1 - k / 6), mul(q.pts[1], k / 6)), r: 0 }))).map((c) => c.v) : q.pts).map((p) => (q.set ? p : snap(p)));
    const C = info(q.s.letter), at = (p: V3): [number, number, number] => [p[0] + s.ox, s.oy - p[1], p[2]]; let shown = 0;
    let run = 0; const cutIn: [number, number][] = [], inlay = !!q.s.crease && !!q.s.lip && q.s.lip > 0 && !q.pts.some((p) => { const [x, y] = at(p).map(Math.floor), l = letter[y * w + x]; return x >= 0 && y >= 0 && x < w && y < h && l !== undefined && l !== "." && info(l).group === C.group; }); const lips = new Map<number, number>(); const put = (x: number, y: number, d: number, side = 0, end = false) => { if (q.s.dash && run++ % (q.s.dash[0] + q.s.dash[1]) >= q.s.dash[0]) return; if (x < 0 || y < 0 || x >= w || y >= h) return; const i = y * w + x; if (letter[i] === "." && !q.s.loose) return; if (q.s.crease) { if (inlay) { if (d > depth[i] - 1.6 && tone[i] !== "." && !creased.has(i)) { creased.add(i); cutIn.push([i, d]); shown++; } return; } if (d > depth[i] - 1.6 && tone[i] !== "." && info(letter[i]).group === C.group && !creased.has(i)) { creased.add(i); tone[i] = String(Math.max(0, Math.min(info(letter[i]).n - 1, 9, +tone[i] - (end ? Math.sign(q.s.crease) : q.s.crease)))); if (q.s.lip && side && !end) { const j = i + side; if (j >= 0 && j < N && (Math.abs(side) > 1 || ((j / w) | 0) === y)) lips.set(j, d); } } return; } if (d < depth[i] - (q.s.loose ? 1 : q.s.of ? Math.max(1.8, q.s.thick * s.scale) : 1.8 + 0.3 * Math.max(...q.s.size))) return; letter[i] = q.s.letter; tone[i] = C.fixed ? "." : String(Math.min(9, C.base)); shown++; };
    if (q.s.kind === "dot") for (const p of q.pts) { if (q.s.of) { const e = 0.6, n = (k: number) => { const a = [...p] as V3, b = [...p] as V3; a[k] += e; b[k] -= e; return field(core, ...a) - field(core, ...b); }, g: V3 = [n(0), n(1), n(2)]; if (g[2] / (len(g) || 1) < 0.12) continue; } // the eye on the far side of the nose
      const { w: a, h: b, x: x0, y: y0 } = spotOf.get(p)!, d = p[2] + buried(p); for (let v = 0; v < b; v++) for (let u = 0; u < a; u++) put(x0 + u, y0 + v, d); }
    else { let lastX = NaN, lastY = NaN; const c = q.s.loose && q.pts.length > 2 ? spline(q.pts.map((v) => ({ v, r: 0 })), 8) : q.pts.map((v) => ({ v, r: 0 }));
      for (let k = 0; k + 1 < c.length; k++) { const a = at(c[k].v), b = at(c[k + 1].v), n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])))); for (let t = 0; t <= n; t++) { const f = t / n, x = Math.floor(a[0] + (b[0] - a[0]) * f), y = Math.floor(a[1] + (b[1] - a[1]) * f); if (x === lastX && y === lastY) continue; lastX = x; lastY = y; for (let e = 0; e < q.s.w; e++) put(x, y + e, a[2] + (b[2] - a[2]) * f, q.s.lip ? (Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? (ly < 0 ? 1 : -1) * w * (e + 1 === q.s.w ? 1 : 0) : lx < 0 ? 1 : -1) : 0, !!q.s.lip && c.length > 3 && (k + f < 0.12 * (c.length - 1) || k + f > 0.88 * (c.length - 1))); } }
      // a cut in another color (the crumb inside a crust): it shows that color, with a dark edge on the side of the light
      for (const [i] of cutIn) { letter[i] = q.s.letter; tone[i] = C.fixed ? "." : String(C.base); }
      for (const [i, d] of cutIn) { const steep = letter[i - w] === q.s.letter || letter[i + w] === q.s.letter, j = steep ? i + (lx < 0 ? -1 : 1) : i - w; if (j >= 0 && j < N && letter[j] !== q.s.letter && letter[j] !== "." && tone[j] !== "." && Math.abs(d - depth[j]) < 3) tone[j] = String(Math.max(0, +tone[j] - 1)); }
      for (const [j, d] of lips) if (!creased.has(j) && letter[j] !== "." && tone[j] !== "." && info(letter[j]).group === C.group && Math.abs(d - depth[j]) < 3) { creased.add(j); tone[j] = String(Math.max(0, Math.min(info(letter[j]).n - 1, 9, q.s.lip! > 0 ? Math.max(+tone[j], Math.min(+tone[j] + 1, info(letter[j]).base + 1)) : +tone[j] - 1))); } }
    if (!shown && !q.s.side && !q.s.quiet) hidden.push(`line ${q.s.line} (${q.s.letter} ${q.s.kind})`);
  }
  // dark hair that touches a dark eye swallows it: one pixel of skin stays beside it
  if (mini) for (const q of decals) if (q.s.kind === "dot" && q.s.of === "head" && q.s.letter === q.s.ink.eye) for (const p of q.pts) { const e = spotOf.get(p); if (!e) continue; for (let y = e.y; y < e.y + e.h; y++) for (const d of [-1, 1]) { const x: number = d < 0 ? e.x - 1 : e.x + e.w, i: number = y * w + x; if (y < 0 || y >= h || x < 1 || x >= w - 1 || letter[i - d] !== q.s.letter || who[i] < 0 || solids[who[i]].s.of !== "hair" || letter[i] === "." || letter[i + d] !== letter[i]) continue; const C = info(solids.find((o) => o.s.of === "head")!.s.letter); letter[i] = solids.find((o) => o.s.of === "head")!.s.letter; tone[i] = C.fixed ? "." : String(C.base); } }
  if (s.graded) for (let i = 0; i < N; i++) letter[i] = s.graded[letter[i]] ?? letter[i];
  // shadow on the ground, from a light that stands higher than the one on the body
  const shadow: number[] = [], tilt = (s.pitch + (pose.pitch ?? 0)) * RAD;
  if (s.shadow && tilt > 0.1 && !only) { const Ls = unit(add(mul(cam([0, 1, 0]), 1.3), L)); for (let i = 0; i < N; i++) { if (letter[i] !== ".") continue; const X = (i % w) + 0.5 - s.ox, Y = s.oy - ((i / w) | 0) - 0.5, z = (-Y / Math.sin(tilt)) * Math.cos(tilt); for (let q = 0.4; q < 70;) { const f = field(core, X + Ls[0] * q, Y + Ls[1] * q, z + Ls[2] * q); if (f < 0.35) { shadow.push(i); break; } if (f > 60) break; q += Math.max(0.5, f); } } }
  const e = extent(s, pose), cut: string[] = []; if (e[0] + s.ox < -0.4) cut.push("left"); if (e[2] + s.ox > w + 0.4) cut.push("right"); if (s.oy - e[3] < -0.4) cut.push("top"); if (s.oy - e[1] > h + 0.4) cut.push("bottom");
  if (solids.some((o) => o.s.ghost)) for (let i = 0; i < N; i++) if (who[i] >= 0 && solids[who[i]].s.ghost) { letter[i] = "."; tone[i] = "."; }
  const rows = Array.from({ length: h }, (_, y) => letter.slice(y * w, (y + 1) * w).join(""));
  const joints = s.joints.map((j) => { const q = mul(cam(sk.at.get(j.name)!.p), s.scale); return { name: j.name, x: q[0] + s.ox, y: s.oy - q[1] }; });
  return { rows, tones: tone.join(""), shadow, levels, missed: sk.missed, cut, box: e, feet: [], nx, ny, depth, hidden, joints, who };
}

/** One form for questions about space: its extent in the creature's own coordinates, and how far a point is from it. */
export interface FormIn { part: number; line: number; text: string; kind: string; letter: string; cut: boolean; /** flat faces, boxes, turned forms, plates */ hard: boolean; joint: string; lo: V3; hi: V3; c: V3; R: number; c3: V3; mass: number; /** points inside it with their depth, in picture space */ skin: { p: V3; r: number }[]; dist: (p: V3) => number; /** the joint that carries this place of it */ on: (p: V3) => string; /** a limb: its two ends in picture space and which way they point */ ends?: { p: V3; d: V3; r: number }[]; /** hangs on several joints */ side: number }
export function formsIn(s: Sculpt, pose: SPose, info: (l: string) => CellInfo): FormIn[] {
  const { solids, cam } = build(s, pose, info, moves(pose) ? atRest(s, pose, info) : undefined), E = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(cam), back = (v: V3): V3 => [dot(E[0], v) / s.scale, dot(E[1], v) / s.scale, dot(E[2], v) / s.scale];
  return solids.map((o) => {
    const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9], take = (p: V3, r: V3) => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k] - r[k]); hi[k] = Math.max(hi[k], p[k] + r[k]); } }, skin: FormIn["skin"] = []; let mass = 0; const c3: V3 = [0, 0, 0], shell = o.hosts ? o.th! : 0;
    for (const q of o.prims) {
      if (q.t === 0) { if (q.loft) for (const g of [q.loft.A, q.loft.B]) for (const h of [g.up, unit(cross(q.ab, g.up))].flatMap((d, i) => (i ? [mul(d, g.r[2]), mul(d, -g.r[2])] : [mul(d, g.r[0]), mul(d, -g.r[1])]))) take(back(add(g.c, h)), [0, 0, 0]); else { take(back(q.a), [q.ra, q.ra, q.ra].map((v) => v / s.scale) as V3); take(back(q.b), [q.rb, q.rb, q.rb].map((v) => v / s.scale) as V3); } const K = Math.max(2, Math.min(16, Math.ceil(q.L / Math.max(1.5, Math.min(q.ra, q.rb) * 1.5)))); for (let j = 0; j <= K; j++) { const t = j / K; skin.push({ p: add(q.a, mul(q.ab, t)), r: q.ra + (q.rb - q.ra) * t }); } }
      else if (q.t === 3) for (const p of [q.a, q.b, q.c!]) { take(back(p), [0.5, 0.5, 0.5]); skin.push({ p, r: 0.5 }); }
      else { const ax = q.ax.map((v) => back(v)), e = [0, 1, 2].map((k) => (q.t === 1 ? Math.hypot(...ax.map((v, i) => v[k] * q.r[i])) : ax.reduce((t, v, i) => t + Math.abs(v[k]) * q.r[i], 0))) as V3; take(back(q.a), e); if (!shell) skin.push({ p: q.a, r: Math.min(...q.r) }); for (let i = 0; i < 3 && !shell; i++) for (const g of [-0.8, 0.8]) skin.push({ p: add(q.a, mul(q.ax[i], g * q.r[i])), r: 0 }); }
      const m = o.hosts || o.s.kind === "coat" ? 0 : q.t === 0 ? ((q.ra + q.rb) / 2) ** 2 * (q.L + q.ra) : q.t === 3 ? q.br : q.r[0] * q.r[1] * q.r[2], w = back(q.bc); mass += m; for (let k = 0; k < 3; k++) c3[k] += m * w[k];
    }
    return { part: o.s.part, line: o.s.line, text: s.parts[o.s.part].lines.find((l) => l.line === o.s.line)?.text ?? "", kind: o.s.kind, letter: o.s.letter, cut: o.s.cut || o.s.paint, hard: !!o.s.facet || o.s.kind === "box" || o.s.kind === "disc" || o.s.kind === "blade", joint: o.prims[0].own ?? "", lo, hi, c: o.c, R: o.R, c3: mass ? mul(c3, 1 / mass) : back(o.c), mass, skin: skin.length > 60 ? skin.filter((_, i) => i % Math.ceil(skin.length / 60) === 0) : skin, dist: (p: V3) => sdPrims(o, ...p, 1e9), side: o.s.side,
      on: (p: V3) => { let best = 1e9, n = o.prims[0].own ?? ""; if (o.prims.some((q) => q.own !== n)) for (const q of o.prims) { const d = dist(q, ...p); if (d < best) { best = d; n = q.own ?? n; } } return n; },
      ...(o.s.kind === "limb" && o.prims.every((q) => q.t === 0) ? { ends: [o.prims[0], o.prims[o.prims.length - 1]].map((q, i) => ({ p: i ? q.b : q.a, d: unit(i ? q.ab : mul(q.ab, -1)), r: i ? q.rb : q.ra })) } : {}) };
  });
}
/** Which cells one part would cover if nothing stood before it. */
export function partAlone(s: Sculpt, pose: SPose, light: string, info: (l: string) => CellInfo, part: number): Uint8Array { return Uint8Array.from((cast(s, pose, light, info, false, undefined, part) as Raw).letter, (c) => (c === "." ? 0 : 1)); }
/** A place in space → its pixel (x, y) and how near it is; and back. */
export function project(s: Sculpt, pose: SPose, v: V3): V3 { const q = mul(camera(s, pose)(v), s.scale); return [q[0] + s.ox, s.oy - q[1], q[2]]; }
export function unproject(s: Sculpt, pose: SPose, p: V3): V3 { const E = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(camera(s, pose)), v: V3 = [(p[0] - s.ox) / s.scale, (s.oy - p[1]) / s.scale, p[2] / s.scale]; return [dot(E[0], v), dot(E[1], v), dot(E[2], v)]; }

// --- motion ------------------------------------------------------------------------------------

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Between two smooth keys: at rest where a movement turns back, but in full flow through a key that only lies on its way. */
function flow(s: Sculpt, K: { f: number; pose: SPose; ease?: string }[], f: number): SPose {
  const [P, A, B, N] = K, h = B.f - A.f, t = (f - A.f) / h, out = stillPose(), at = (p: SPose, j: string): V3 => p.to[j] ?? solveJoints(s, p).at.get(j)!.p, smooth = (k: { ease?: string }) => !k.ease || k.ease === "smooth";
  const go = (a: number, b: number, p: number | null, n: number | null): number => {
    const d = (b - a) / h, m = (q: number | null) => { if (q === null || q * d <= 0) return 0; const r = Math.min(Math.abs(2 / (1 / q + 1 / d)) , 3 * Math.min(Math.abs(q), Math.abs(d))); return Math.sign(d) * r; }, m0 = m(p), m1 = m(n), t2 = t * t, t3 = t2 * t;
    return a * (2 * t3 - 3 * t2 + 1) + m0 * h * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + m1 * h * (t3 - t2);
  };
  const pre = P && P.f < A.f && smooth(P) ? P : null, post = N && N.f > B.f && smooth(B) ? N : null, val = (get: (p: SPose) => number) => { const a = get(A.pose), b = get(B.pose); return go(a, b, pre ? (a - get(pre.pose)) / (A.f - pre.f) : null, post ? (get(post.pose) - b) / (post.f - B.f) : null); };
  const v3 = (get: (p: SPose) => V3 | undefined): V3 => [0, 1, 2].map((k) => val((p) => get(p)?.[k] ?? 0)) as V3, names = (k: "rot" | "move" | "to") => new Set([...Object.keys(A.pose[k]), ...Object.keys(B.pose[k])]);
  for (const j of names("rot")) out.rot[j] = v3((p) => p.rot[j]); for (const j of names("move")) out.move[j] = v3((p) => p.move[j]); for (const j of names("to")) { const memo = new Map<SPose, V3>(); out.to[j] = v3((p) => { let q = memo.get(p); if (!q) memo.set(p, (q = at(p, j))); return q; }); }
  out.yaw = val((p) => p.yaw ?? 0); out.pitch = val((p) => p.pitch ?? 0); if (A.pose.size || B.pose.size) out.size = Object.fromEntries([...new Set([...Object.keys(A.pose.size ?? {}), ...Object.keys(B.pose.size ?? {})])].map((j) => [j, [0, 1, 2].map((k) => val((p) => p.size?.[j]?.[k] ?? 1)) as V3])); return out;
}
function mix(s: Sculpt, a: SPose, b: SPose, t: number): SPose {
  const out = stillPose(), v = (x: V3 | undefined, y: V3 | undefined): V3 => [0, 1, 2].map((k) => lerp(x?.[k] ?? 0, y?.[k] ?? 0, t)) as V3;
  for (const j of new Set([...Object.keys(a.rot), ...Object.keys(b.rot)])) out.rot[j] = v(a.rot[j], b.rot[j]);
  for (const j of new Set([...Object.keys(a.move), ...Object.keys(b.move)])) out.move[j] = v(a.move[j], b.move[j]);
  const at = (p: SPose, j: string): V3 => p.to[j] ?? solveJoints(s, p).at.get(j)!.p;
  for (const j of new Set([...Object.keys(a.to), ...Object.keys(b.to)])) out.to[j] = v(at(a, j), at(b, j));
  if (a.size || b.size) out.size = Object.fromEntries([...new Set([...Object.keys(a.size ?? {}), ...Object.keys(b.size ?? {})])].map((j) => [j, [0, 1, 2].map((k) => lerp(a.size?.[j]?.[k] ?? 1, b.size?.[j]?.[k] ?? 1, t)) as V3]));
  out.yaw = lerp(a.yaw ?? 0, b.yaw ?? 0, t); out.pitch = lerp(a.pitch ?? 0, b.pitch ?? 0, t); return out;
}
/** Joints a pose pushes under the ground the rest pose stands on. */
export function sunk(s: Sculpt, pose: SPose): { joint: string; by: number; rest: V3 }[] {
  const low = Math.min(...s.joints.map((j) => j.p[1])); if (low < 0) return [];
  const at = solveJoints(s, pose).at, drape = clothJoints(s); return s.joints.filter((j) => !drape.has(j.name)).map((j) => ({ joint: j.name, by: Math.round(low - at.get(j.name)!.p[1]), rest: j.p })).filter((q) => q.by >= 3);
}
export function sculptAt(s: Sculpt, a: SAnim, f: number): SPose { return a.drives?.length ? applyDrives(s, a, f, (g) => keyed(s, a, g)) : keyed(s, a, f); }
function keyed(s: Sculpt, a: SAnim, f: number, late = true): SPose {
  const K = a.keys, loop = a.mode === "loop"; let p = stillPose();
  if (K.length) {
    let i = K.length - 1; while (i > 0 && K[i].f > f) i--;
    const A = K[i].f <= f ? K[i] : loop ? K[K.length - 1] : K[0], after = K.find((k) => k.f > f), B = after ?? (loop ? K[0] : A), fa = A.f <= f ? A.f : A.f - a.frames, fb = after ? B.f : loop ? B.f + a.frames : fa;
    const t = fb > fa ? (f - fa) / (fb - fa) : 0; if (A === B) p = structuredClone(A.pose);
    else if (A.ease && A.ease !== "smooth") p = mix(s, A.pose, B.pose, A.ease === "snap" ? 0 : easeOf(A.ease)(t));
    else { const turn = (i: number) => ({ ...K[((i % K.length) + K.length) % K.length], f: K[((i % K.length) + K.length) % K.length].f + Math.floor(i / K.length) * a.frames }), ia = K.indexOf(A), base = fa - A.f, get = (i: number) => (loop ? { ...turn(i), f: turn(i).f + base } : K[i]); p = flow(s, [get(ia - 1), get(ia), get(ia + 1), get(ia + 2)], f); }
  }
  if (late) for (const d of a.drives ?? []) if (d.k === "delay") d.joints.forEach((j, i) => { // each one does what the body does, a little later
    const by = (i + 1) * d.by, end = a.keys[a.keys.length - 1].f, back = f - (loop ? by : by * Math.max(0, Math.min(1, (end - f) / (2 * by)))), q = keyed(s, a, loop ? ((back % a.frames) + a.frames) % a.frames : Math.max(0, back), false); for (const m of ["rot", "move"] as const) if (q[m][j]) p[m][j] = q[m][j]; else delete p[m][j]; });
  if (late) for (const w of a.waves) w.joints.forEach((j, k) => { const q = Math.sin(2 * Math.PI * ((w.cycles * f) / a.frames - k * w.lag + w.phase)), r = p.rot[j] ?? [0, 0, 0]; p.rot[j] = add(r, mul(w.amp, q)); if (w.move) p.move[j] = add(p.move[j] ?? [0, 0, 0], mul(w.move, q)); });
  if (late && a.spin) p.yaw = (p.yaw ?? 0) + (a.spin * f) / a.frames;
  return p;
}
/** Rows in the letters of the author: without the ones that colored light brought in. */
export function plainRows(s: Sculpt, rows: string): string { const back = new Map<string, string>(); for (const t of [s.graded ?? {}, ...(s.lit ?? [])]) for (const [k, v] of Object.entries(t)) if (!back.has(v)) back.set(v, k); for (const [k, v] of Object.entries(s.tint ?? {})) for (const c of v) back.set(c, k[0]); return back.size ? [...rows].map((c) => back.get(c) ?? c).join("") : rows; }
export const readSculpt = (props: Record<string, string>): Sculpt | null => (props.sculpt ? (JSON.parse(props.sculpt) as Sculpt) : null);
/** What the mesher needs of the inside: the forms themselves and the questions one can ask them. */
export const inner3 = { build, field, hit: () => hitId, dist, sdSolid, sdPrims, snapTo, spline, spotOn, skinUV, nearest, worn, faceted, ridge, roomy, way, grain, ball, settle, some, beveled, moves, shapes };
