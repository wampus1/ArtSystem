// Where things are, in words and numbers. A model sees a picture but can't measure it; it knows the
// numbers it wrote but not what became of them once posed, turned and covered. These reports connect
// the two: every pixel leads back to a place on a joint, every joint to its pixel.

import { openEnds, Tween } from "../core/tween.js";
import { ArtDocument, ArtNode } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { render } from "../core/render.js";
import { clothJoints, formsIn, FormIn, partAlone, project, readSculpt, SAnim, Sculpt, sculptAt, solveJoints, SPose, stillPose, unproject, V3 } from "../core/sculpt.js";
import { cellInfo, posedAs, sculptProps } from "../core/sculptnode.js";

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a: V3) => Math.hypot(...a), r1 = (v: number) => (Math.abs(v) < 0.05 ? "0" : String(+v.toFixed(1))), pt = (v: V3) => `(${v.map(r1).join(",")})`;
const theSculpt = (doc: ArtDocument, a?: string): { n: ArtNode; m: Sculpt } => {
  const all = [...doc.nodes.values()].filter((q) => q.props.sculpt); const n = a ? doc.get(doc.find(a)) : all.length === 1 ? all[0] : undefined;
  if (!n) throw new ArtError(all.length ? "which sculpt? a=NAME" : "there is no sculpt here", { suggestions: all.map((q) => q.name) }); const m = readSculpt(n.props); if (!m) throw new ArtError(`${n.name} is not a sculpt`, { hint: "this report is for models built with sculpt" }); return { n, m };
};
/** From one point to another in the words of the creature: x forward, y up, z its left. */
function way(d: V3): string {
  const w: string[] = [], big = Math.max(...d.map(Math.abs)); if (big < 0.5) return "at the same place";
  for (const [k, plus, minus] of [[0, "in front", "behind"], [1, "above", "below"], [2, "to its left", "to its right"]] as const) if (Math.abs(d[k]) > 0.28 * big && Math.abs(d[k]) >= 0.5) w.push(`${r1(Math.abs(d[k]))} ${d[k] > 0 ? plus : minus}`); return w.join(", ");
}
function box(f: FormIn[]): { lo: V3; hi: V3 } { return { lo: [0, 1, 2].map((k) => Math.min(...f.map((q) => q.lo[k]))) as V3, hi: [0, 1, 2].map((k) => Math.max(...f.map((q) => q.hi[k]))) as V3 }; }

export function spaceReport(doc: ArtDocument, a: string | undefined, b: string | undefined, x?: number, y?: number): string {
  const { n, m } = theSculpt(doc, a), S = m.scale; let pose = posedAs(n.props), which = "as shown";
  const poses = JSON.parse(n.props.poses ?? "{}") as Record<string, SPose>, J = (q: string) => m.joints.find((j) => j.name === q.trim().toLowerCase()), two = b?.split(/[:,]/) ?? [];
  if (b && two.length === 1) { const k = b.toLowerCase(); if (k !== "rest" && !poses[k]) throw new ArtError(`"${b}" is no pose of ${n.name}`, { suggestions: ["rest", ...Object.keys(poses)], hint: "b=POSE, or b=JOINT:JOINT for the way from one to the other" }); pose = k === "rest" ? stillPose() : poses[k]; which = `pose ${k}`; }
  const at = solveJoints(m, pose).at, r = sculptProps(doc, n.props, pose, m).r, bx = render(doc).layout.boxes.get(n.id), ox = bx?.x ?? 0, oy = bx?.y ?? 0, info = cellInfo(doc, n.props), forms = formsIn(m, pose, info);
  const pix = (p: V3) => { const q = project(m, pose, p); return `(${Math.round(q[0]) + ox},${Math.round(q[1]) + oy})`; };
  /** A place, said as an offset in the frame of the nearest joint: ready to paste into a point. */
  const onJoint = (p: V3) => { const j = m.joints.map((q) => ({ q, d: len(sub(at.get(q.name)!.p, p)) })).sort((u, v) => u.d - v.d)[0].q, w = at.get(j.name)!, d = sub(p, w.p); return `(${j.name},${[0, 1, 2].map((k) => r1(d[0] * w.r[k][0] + d[1] * w.r[k][1] + d[2] * w.r[k][2])).join(",")})`; };
  if (two.length === 2) {
    const A = J(two[0]), B = J(two[1]); if (!A || !B) throw new ArtError(`there is no joint "${A ? two[1] : two[0]}"`, { suggestions: m.joints.map((j) => j.name) }); const p = at.get(A.name)!.p, q = at.get(B.name)!.p, d = sub(q, p), u = project(m, pose, p), v = project(m, pose, q);
    return `${B.name} seen from ${A.name}: ${r1(len(d))} units away, ${way(d)}. In the picture ${r1(Math.hypot(v[0] - u[0], v[1] - u[1]))} px apart, from ${pix(p)} to ${pix(q)}; ${Math.abs(v[2] - u[2]) < 1 ? "equally near" : `${v[2] > u[2] ? B.name : A.name} is nearer to the viewer by ${r1(Math.abs(v[2] - u[2]) / S)}`}.`;
  }
  if (x !== undefined && y !== undefined) {
    const X = x - ox, Y = y - oy, i = Y * m.w + X; if (X < 0 || Y < 0 || X >= m.w || Y >= m.h) throw new ArtError(`(${x},${y}) lies outside the map of ${n.name}, which starts at (${ox},${oy}) and is ${m.w}x${m.h}`);
    const f = r.who[i] >= 0 ? forms[r.who[i]] : undefined; if (!f || r.rows[Y][X] === ".") { const near = m.joints.map((j) => ({ j, p: project(m, pose, at.get(j.name)!.p) })).sort((u, v) => Math.hypot(u.p[0] - X, u.p[1] - Y) - Math.hypot(v.p[0] - X, v.p[1] - Y))[0]; return `(${x},${y}) is empty. The nearest joint is ${near.j.name} at ${pix(at.get(near.j.name)!.p)}.`; }
    const p = unproject(m, pose, [X + 0.5, Y + 0.5, r.depth[i]]); return `(${x},${y}): part ${m.parts[f.part].name}, line "${f.text}". The skin there is at ${pt(p)} in space, or ${onJoint(p)} as a point on its joint. It faces ${r.nx[i] > 0.35 ? "right" : r.nx[i] < -0.35 ? "left" : ""}${r.ny[i] > 0.35 ? " up" : r.ny[i] < -0.35 ? " down" : ""}${Math.abs(r.nx[i]) <= 0.35 && Math.abs(r.ny[i]) <= 0.35 ? "the viewer" : ""}.`.replace("faces  ", "faces ");
  }
  const P = m.parts.map((p, k) => ({ name: p.name, k, f: forms.filter((q) => q.part === k && !q.cut) })).filter((p) => p.f.length), out: string[] = [], note: string[] = [], all = box(P.flatMap((p) => p.f));
  out.push(`${n.name}, ${which}, yaw ${m.yaw} pitch ${m.pitch}. Units: x forward, y up from the ground, z its left; one unit = ${S} px. Pixels are those of the canvas.`, `whole: ${pt(all.lo)} to ${pt(all.hi)}, ${r1(all.hi[1] - all.lo[1])} high, ${r1(all.hi[0] - all.lo[0])} long, ${r1(all.hi[2] - all.lo[2])} wide`);
  // --- parts
  out.push("parts: from (x,y,z) to (x,y,z) · in the picture · how much of it is seen");
  const gap = (A: FormIn[], B: FormIn[]) => { let g = 1e9; for (const u of A) for (const v of B) if (len(sub(u.c, v.c)) - u.R - v.R < g) { for (const s of u.skin) g = Math.min(g, v.dist(s.p) - s.r); for (const s of v.skin) g = Math.min(g, u.dist(s.p) - s.r); } return g / S; };
  for (const p of P) {
    const q = box(p.f), mine = new Uint8Array(m.w * m.h); let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, seen = 0; r.who.forEach((w, i) => { if (w >= 0 && forms[w]?.part === p.k) { mine[i] = 1; seen++; const X = i % m.w, Y = (i / m.w) | 0; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } });
    const alone = partAlone(m, pose, n.props.light ?? "top_left", info, p.k); let whole = 0; const by = new Map<number, number>(); alone.forEach((on, i) => { if (!on) return; whole++; if (!mine[i] && r.who[i] >= 0) { const o = forms[r.who[i]]?.part; if (o !== undefined && o !== p.k) by.set(o, (by.get(o) ?? 0) + 1); } });
    const share = whole ? Math.min(100, Math.round((100 * seen) / whole)) : 100, over = [...by].sort((u, v) => v[1] - u[1])[0], close = P.filter((o) => o !== p).map((o) => ({ o, g: gap(p.f, o.f) })).sort((u, v) => u.g - v.g)[0];
    out.push(`  ${p.name.padEnd(10)} ${pt(q.lo)} to ${pt(q.hi)} · ${seen ? `x ${x0 + ox}-${x1 + ox}, y ${y0 + oy}-${y1 + oy}` : "nowhere"} · ${share}%${over && share < 85 ? `, behind ${m.parts[over[0]].name}` : ""}${close ? ` · ${close.g > 1 ? `${r1(close.g)} away from ${close.o.name}, its nearest neighbor` : `joined to ${close.o.name}`}` : ""}`);
    if (close && close.g > 1.2) note.push(`${p.name} floats: ${r1(close.g)} units of air to ${close.o.name}, the nearest part`); if (share < 12 && whole > 12) note.push(`${p.name} is nearly invisible (${share}% seen${over ? `, behind ${m.parts[over[0]].name}` : ""}): move it, or save the work`);
  }
  // --- joints
  out.push(`joints: place in space → pixel (nearest to the viewer first):`); const js = m.joints.map((j) => ({ j, p: at.get(j.name)!.p, d: project(m, pose, at.get(j.name)!.p)[2] })).sort((u, v) => v.d - u.d);
  for (let i = 0; i < js.length; i += 3) out.push(`  ${js.slice(i, i + 3).map((q) => `${q.j.name} ${pt(q.p)} → ${pix(q.p)}`).join(" · ")}`);
  // --- bones, compared left to right
  const bone = (q: string) => { const j = J(q)!, u = j.parent && J(j.parent); return u ? len(sub(j.p, u.p)) : 0; }; for (const j of m.joints) if (j.name.endsWith("_l")) { const o = J(j.name.slice(0, -2) + "_r"); if (!o || o.parent?.replace(/_[lr]$/, "") !== j.parent?.replace(/_[lr]$/, "")) continue; const u = bone(j.name), v = bone(o.name); if (Math.abs(u - v) > Math.max(1, 0.14 * Math.max(u, v))) note.push(`the bone ${j.parent!.replace(/_[lr]$/, "")}-${j.name.slice(0, -2)} is ${r1(u)} long on the left and ${r1(v)} on the right: one arm or leg is longer than the other`); }
  const head = m.joints.find((j) => /^head$/.test(j.name)), skull = head && forms.filter((f) => f.joint === "head" && f.kind === "ball" && !f.cut).sort((u, v) => v.R - u.R)[0];
  if (skull) { const h = skull.hi[1] - skull.lo[1], T = box(P.filter((p) => /./.test(p.name)).flatMap((p) => p.f).filter((f) => m.joints.some((j) => j.name === f.joint && !/sword|weapon|staff|cape|wing|tail|horn/.test(j.name)))); out.push(`proportion: about ${r1((T.hi[1] - T.lo[1]) / Math.max(1, h))} heads tall (the largest ball on the head joint is ${r1(h)} high)`); }
  // --- standing
  const low = all.lo[1], feet = P.flatMap((p) => p.f).filter((f) => f.lo[1] < low + 2), sx0 = Math.min(...feet.map((f) => f.lo[0])), sx1 = Math.max(...feet.map((f) => f.hi[0])); let M = 0, cx = 0, cy = 0; for (const f of forms) if (!f.cut && f.kind !== "coat") { M += f.mass; cx += f.mass * f.c3[0]; cy += f.mass * f.c3[1]; } cx /= M || 1; cy /= M || 1;
  out.push(`standing: lowest point y=${r1(low)}; it touches the ground from x=${r1(sx0)} to ${r1(sx1)}; its weight is centered at x=${r1(cx)}, y=${r1(cy)}${cx < sx0 - 1 || cx > sx1 + 1 ? ": OUTSIDE its feet" : ""}`); if (cx < sx0 - 1 || cx > sx1 + 1) note.push(`it would fall ${cx > sx1 ? "forward" : "backward"}: the weight is ${r1(cx > sx1 ? cx - sx1 : sx0 - cx)} units beyond the feet. Right for a leap or a lunge, wrong for standing`);
  if (r.cut.length) note.push(`cut off by its map at the ${r.cut.join(", ")}`); for (const h of r.hidden) note.push(`${h} can't be seen from here`); for (const q of r.missed) note.push(`${q.joint} is ${q.by} short of the point it should reach`);
  out.push(note.length ? `look at:\n${note.map((t) => `  - ${t}`).join("\n")}` : "nothing floats, hides or falls over."); out.push(`more: x= y= says what is at a pixel and where that is on its joint; b=JOINT:JOINT the way between two joints; b=POSE another pose.`); return out.join("\n");
}

// --- motion ------------------------------------------------------------------------------------------
interface Track { j: string; p: [number, number][]; v: number[]; all: number }
/** Where every joint is in the picture, frame by frame. */
function tracks(m: Sculpt, a: SAnim): Track[] {
  const F = Array.from({ length: a.frames }, (_, f) => { const pose = sculptAt(m, a, f), at = solveJoints(m, pose).at; return new Map(m.joints.map((j) => { const q = project(m, pose, at.get(j.name)!.p); return [j.name, [q[0], q[1]] as [number, number]]; })); });
  return m.joints.map((j) => { const p = F.map((f) => f.get(j.name)!), n = a.mode === "loop" ? p.length : p.length - 1, v = Array.from({ length: n }, (_, f) => Math.hypot(p[(f + 1) % p.length][0] - p[f][0], p[(f + 1) % p.length][1] - p[f][1])); return { j: j.name, p, v, all: v.reduce((x, y) => x + y, 0) }; });
}
/** What an animator would say at first sight. */
export function reviewMotion(m: Sculpt, a: SAnim): string[] { return [...openEnds(a.mode === "loop" ? (a.drives ?? []).filter((d): d is Tween => d.k === "tween") : [], a.frames), ...review(m, a)]; }
function review(m: Sculpt, a: SAnim): string[] {
  const T = tracks(m, a), out: string[] = [], xs = m.joints.map((j) => project(m, stillPose(), j.p)), size = Math.max(Math.max(...xs.map((p) => p[0])) - Math.min(...xs.map((p) => p[0])), Math.max(...xs.map((p) => p[1])) - Math.min(...xs.map((p) => p[1])), 12);
  const D = a.drives ?? [], ruled = new Set(D.flatMap((d) => (["turn", "drive", "slide", "noise", "step"].includes(d.k) ? d.joints : []))), below = (n: string): boolean => { for (let j = m.joints.find((q) => q.name === n); j; j = m.joints.find((q) => q.name === j!.parent)) if (ruled.has(j.name)) return true; return false; };
  const swung = new Set(D.flatMap((d) => (d.k === "spring" ? d.joints.flatMap((j) => [j, ...m.joints.filter((q) => q.parent === j).map((q) => q.name)]) : []))), fast = T.filter((t) => !swung.has(t.j)).sort((x, y) => Math.max(...y.v) - Math.max(...x.v))[0], peak = fast ? Math.max(...fast.v) : 0; if (!fast || !(peak > 0)) return ["nothing moves"]; if (Math.max(...T.map((t) => t.all)) < 3 && !D.some((d) => d.k === "pulse" || d.k === "light" || d.k === "lamp")) return [`hardly anything moves (${fast.j} travels ${r1(fast.all)} px in all): the eye needs 2 px or more`];
  const act = a.mode === "once" || peak > 0.1 * size, free = T.filter((t) => !below(t.j) && !swung.has(t.j));
  if (a.mode === "once" && !below(fast.j)) {
    const at = fast.v.indexOf(peak), dir = [fast.p[at + 1][0] - fast.p[at][0], fast.p[at + 1][1] - fast.p[at][1]]; let back = 0; for (let f = 0; f < at; f++) back = Math.max(back, -((fast.p[f + 1][0] - fast.p[0][0]) * dir[0] + (fast.p[f + 1][1] - fast.p[0][1]) * dir[1]) / (peak || 1));
    const drawn = fast.v.some((v, f) => f < at && v < 0.25 * peak && Math.hypot(fast.p[f][0] - fast.p[0][0], fast.p[f][1] - fast.p[0][1]) > 0.5 * peak); // on an arc the way back is not the way forward
    if (peak > 0.06 * size && back < 0.25 * peak && !drawn) out.push(`no anticipation: ${fast.j} shoots off in frame ${at} (${r1(peak)} px) without drawing back first. Move it, and the hip and chest, the OTHER way before; hold that pose (hold=N), so that a player can read what comes`);
    const calm = fast.v.slice(at + 1).filter((v) => v < 0.25 * peak).length; if (peak > 0.06 * size && calm < 2) out.push(`no settling: the picture ends while ${fast.j} still moves fast. Let the blow go past its goal, hold it 2 or 3 frames, then recover slowly`);
  }
  const jump = T.filter((t) => Math.max(...t.v) > 0.42 * size); if (jump.length) { const t = jump.sort((x, y) => Math.max(...y.v) - Math.max(...x.v))[0], f = t.v.indexOf(Math.max(...t.v)); out.push(`${t.j} jumps ${r1(Math.max(...t.v))} px between frames ${f} and ${(f + 1) % a.frames}: too far for the eye. One in-between on its arc, or a smear (a wide blade or fx on that frame)`); }
  const flat = free.filter((t) => { const v = t.v.filter((q) => q > 0.15); if (t.all < 0.2 * size || v.length < 5 || v.length < 0.7 * t.v.length) return false; const q = v.reduce((x, y) => x + y, 0) / v.length; return Math.sqrt(v.reduce((x, y) => x + (y - q) ** 2, 0) / v.length) / q < 0.16; }); if (flat.length && a.keys.length > 1 && !a.spin) out.push(`${flat.slice(0, 3).map((t) => t.j).join(", ")} move${flat.length === 1 ? "s" : ""} at an even speed, like a machine: slow at the ends, fast between (no ease=linear; ease=in before a hit, ease=out after it)`);
  const late = D.some((d) => d.k === "spring" || d.k === "delay") || a.waves.some((w) => w.joints.length > 1 && w.lag); const busy = free.filter((t) => Math.max(...t.v) > 0.8); if (act && !late && a.keys.length > 1 && busy.length > 4) { const at = busy.map((t) => t.v.indexOf(Math.max(...t.v))), top = Math.max(...at.map((f) => at.filter((q) => q === f).length)); if (top > 0.75 * busy.length) out.push(`everything starts and stops on the same frame. The body leads: hip, then chest, then shoulder, elbow, hand. delay [CHEST,SHOULDER,ELBOW,HAND] by=0.5 does it; spring for what only hangs`); }
  const loose = [...new Set(m.joints.filter((j) => /\d+(_[lr])?$/.test(j.name)).map((j) => j.name.replace(/(_[a-z])?\d+(_[lr])?$/, "")))].filter((c) => { const l = m.joints.filter((j) => j.name.replace(/(_[a-z])?\d+(_[lr])?$/, "") === c).map((j) => j.name); return l.length > 1 && !D.some((d) => d.joints.some((j) => l.includes(j))) && !a.waves.some((w) => w.joints.some((j) => l.includes(j))) && !a.keys.some((k) => l.some((j) => k.pose.rot[j])); }); if (loose.length) out.push(`${loose.join(", ")} hang${loose.length === 1 ? "s" : ""} on the body like a board: spring [${loose[0]}*] makes it arrive late and swing out`);
  const low = Math.min(...m.joints.map((j) => j.p[1])), poses = Array.from({ length: a.frames }, (_, f) => solveJoints(m, sculptAt(m, a, f)).at), drape = clothJoints(m), slip = m.joints.filter((j) => !swung.has(j.name) && !drape.has(j.name) && j.p[1] < low + 4 && !below(j.name) && !m.joints.some((k) => k.parent === j.name && k.p[1] < low + 4)).flatMap((j) => { let s = 0; for (let f = 0; f + 1 < a.frames; f++) { const p = poses[f].get(j.name)!.p, q = poses[f + 1].get(j.name)!.p; if (p[1] < j.p[1] + 0.8 && q[1] < j.p[1] + 0.8) s += Math.hypot(q[0] - p[0], q[2] - p[2]); } return s > 2.5 ? [{ j: j.name, s }] : []; });
  if (slip.length) out.push(`${slip.map((q) => `${q.j} slides ${r1(q.s)} units over the ground`).join(", ")}: plant it with ${slip[0].j}.to=(x,y,z) in every key, or lift it to take a step`);
  const steps = D.find((d) => d.k === "step"); if (steps) { const root = T[0].p.map((p) => p[1]); if (Math.max(...root) - Math.min(...root) < 0.9) out.push(`the ${T[0].j} stays level through the walk, so it has no weight: lowest just after a foot lands, highest as the legs pass (wave [${T[0].j}] move=(0,1,0) amp=0 cycles=2, or as many cycles as feet that land one after the other)`); }
  return out;
}
export function motionReport(doc: ArtDocument, a: string | undefined, b: string | undefined): string {
  const { n, m } = theSculpt(doc, a), all = JSON.parse(n.props.anims ?? "{}") as Record<string, SAnim>, names = Object.keys(all), k = b?.toLowerCase() ?? (names.length === 1 ? names[0] : undefined); if (!k || !all[k]) throw new ArtError(names.length ? `which animation? b=${names.join(" or b=")}` : `${n.name} has no animation yet`, { suggestions: names }); const q = all[k], T = tracks(m, q);
  const show = T.filter((t) => t.all > 1).sort((x, y) => y.all - x.all).slice(0, 10), key = new Set(q.keys.map((t) => t.f)), cell = (s: string) => s.padStart(4), W = Math.max(8, ...show.map((t) => t.j.length)), hit = Math.max(1e-6, ...show.flatMap((t) => t.v));
  const rows = show.map((t) => `  ${t.j.padEnd(W)}${t.v.map((v) => cell(v < 0.05 ? "." : v.toFixed(v < 10 ? 1 : 0))).join("")}   ${r1(t.all)} px in all, fastest ${"▁▂▃▄▅▆▇█"[Math.min(7, Math.floor((Math.max(...t.v) / hit) * 7.99))]} in frame ${t.v.indexOf(Math.max(...t.v))}`), root = T[0], up = root.p.map((p) => root.p[0][1] - p[1]);
  const rev = reviewMotion(m, q); return [`${n.name} ${k}: ${q.frames} frames at ${q.fps} fps = ${(q.frames / q.fps).toFixed(2)} s, ${q.mode}. Pixels each joint travels from one frame to the next (* = key):`, `  ${"frame".padEnd(W)}${T[0].v.map((_, f) => cell(`${key.has(f) ? "*" : ""}${f}`)).join("")}`, ...rows, `  ${`${root.j} up`.padEnd(W)}${up.slice(0, T[0].v.length).map((v) => cell(Math.abs(v) < 0.05 ? "." : v.toFixed(Math.abs(v) < 10 ? 1 : 0))).join("")}   height of the root over frame 0`, "Read along a row: small, large, small is a move with weight; equal numbers are a machine. Read down: peaks that step from the hip to the hand are a whip, all in one column are a doll.", rev.length ? `look at:\n${rev.map((t) => `  - ${t}`).join("\n")}` : "timing, order and contacts look sound."].join("\n");
}
