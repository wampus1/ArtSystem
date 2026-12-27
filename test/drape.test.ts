import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { inner3, readSculpt, sculptAt, Sculpt, SPose, stillPose, V3 } from "../src/core/sculpt.js";
import { mesh, Model } from "../src/mesh/model.js";

const FIG = (cape: string, clip = "") => { const s = new Session(), r = s.apply(`canvas 128x128\nsculpt it size=128x128 yaw=40 pitch=10 outline=none shadow=none a=#8a6248 c=#a04030 t=#d0b050
  joint hip (0,44,0)
  joint chest (0,66,0) parent=hip
  joint head (0,84,0) parent=chest
  joint sho_l (0,72,13) parent=chest
  joint sho_r (0,72,-13) parent=chest
  joint knee_l (0,24,6) parent=hip
  joint knee_r (0,24,-6) parent=hip
  joint foot_l (0,3,6) parent=knee_l
  joint foot_r (0,3,-6) parent=knee_r
${cape}
  part body
    a flesh (hip,9) (chest,11) (head,7)
    a ball (sho_l,7)
    a ball (sho_r,7)
    a flesh (hip,0,0,6,7) (knee_l,5) (foot_l,4)
    a flesh (hip,0,0,-6,7) (knee_r,5) (foot_r,4)
end\n${clip}`); assert.ok(!r.failed, r.text); const n = s.doc.get(s.doc.find("it")); return { s, n, m: readSculpt(n.props)!, text: r.text }; };
const CAPE = "  joint c1 (-15,76,0) parent=chest\n  joint c2 (-19,52,0) parent=c1\n  joint c3 (-22,26,0) parent=c2\n  part cape\n    c cloth (c1,11) (c2,13) (c3,15) folds=4 deep=2 trim=t\n";
const flat = (m: Sculpt): Sculpt => ({ ...m, yaw: 0, pitch: 0, right: true, round: true, ox: 0, oy: 0 } as Sculpt), info = () => ({ finish: "matte" }) as never;
const body = (b: ReturnType<typeof inner3.build>) => b.solids.filter((q) => q.s.kind !== "cloth");
const look = (m: Sculpt, pose: SPose) => { const s = flat(m), rest = inner3.build(s, stillPose(), info), b = inner3.build(s, pose, info, rest), sheet = [...b.sheets.values()][0], B = body(b); return { sheet, off: !sheet ? [] : sheet.rows.map((r) => r.map((p) => inner3.field(B, ...p) / s.scale)) }; };
const bent = (rot: Record<string, V3>): SPose => ({ ...stillPose(), rot });

test("the whole seam of a cape lies on the back it hangs from, and bends with it", () => {
  const q = FIG(CAPE), { sheet, off } = look(q.m, stillPose()); assert.ok(sheet.worn); for (const d of off[0]) assert.ok(d > 0.1 && d < 1.2, `seam ${d}`);
  const x = sheet.rows[0].map((p) => p[0]), z = sheet.rows[0].map((p) => p[2]); assert.ok(Math.max(...x) - Math.min(...x) > 1.5, `it is a curve: ${x.map((v) => v.toFixed(1))}`); assert.ok(z.length > 8); assert.ok(sheet.rows[sheet.rows.length - 1][5][0] < -18, "the hem hangs where it was put");
});
test("in every pose it stays on the shoulders and lets no leg or back through", () => {
  const q = FIG(CAPE); for (const [n, rot] of Object.entries({ lean: { chest: [0, 0, 0], hip: [0, 0, 0], c1: [25, 0, 0] }, turn: { chest: [0, 0, 30], hip: [0, 0, 0] }, stoop: { chest: [-35, 0, 0] }, back: { chest: [20, 0, 0], c1: [20, 0, 0] }, kick: { hip: [0, 0, 0], knee_l: [-60, 0, 0], knee_r: [40, 0, 0] } } as Record<string, Record<string, V3>>)) { const { off } = look(q.m, bent(rot)); for (const d of off[0]) assert.ok(d > 0 && d < 1.5, `${n}: seam ${d}`); const low = Math.min(...off.flat()); assert.ok(low > -0.05, `${n}: ${low}`); }
});
test("the model carries it through its clips: on the seam, outside the body, between the frames too", () => {
  const q = FIG(CAPE, "pose it p1 knee_l=-50 knee_r=30 chest=12\npose it p2 knee_l=30 knee_r=-50 chest=-12\nanim it go frames=8 fps=8\n  0 p1\n  4 p2\n  spring [c1,c2,c3] stiff=0.4 damp=0.6 gravity=0.5\nend"), m: Model = mesh(q.s.doc, q.n), s = flat(q.m), S = s.scale, clip = m.clips.find((c) => c.name === "go")!, a = JSON.parse(q.n.props.anims as string).go, rest = inner3.build(s, stillPose(), info);
  const nets = m.bones.map((b, i) => [b, i] as const).filter(([b]) => /_net/.test(b.name)); assert.equal(nets.length, 25); for (const p of m.parts) for (let i = 0; i < p.pos.length; i++) assert.ok(Math.abs(p.weights.slice(i * 4, i * 4 + 4).reduce((x, y) => x + y, 0) - 255) < 1);
  const mv = (r: V3[], v: V3): V3 => [0, 1, 2].map((k) => r[0][k] * v[0] + r[1][k] * v[1] + r[2][k] * v[2]) as V3; let low = 1e9, seam = 0, swing = 0, n = 0; const top = Math.max(...nets.map(([b]) => b.p[1])); const first: V3[] = [];
  for (let f = 0; f < a.frames; f++) { const b = inner3.build(s, sculptAt(s, a, f), info, rest), B = body(b), W: { r: V3[]; p: V3 }[] = []; m.bones.forEach((o, k) => { const t = clip.tracks.find((v) => v.bone === k)!, P = o.parent >= 0 ? W[o.parent] : undefined, r = t.r[f] as V3[], p = t.p[f]; W.push(P ? { r: r.map((c) => mv(P.r, c)), p: mv(P.r, p).map((v, z) => v + P.p[z]) as V3 } : { r, p }); });
    for (const p of m.parts) for (let i = 0; i < p.pos.length; i++) { const j = [...p.joints.slice(i * 4, i * 4 + 4)], w = [...p.weights.slice(i * 4, i * 4 + 4)]; if (!nets.some(([, k]) => k === j[0])) continue; let x: V3 = [0, 0, 0]; j.forEach((k, z) => { if (!w[z]) return; const o = m.bones[k], v = mv(W[k].r, mv([0, 1, 2].map((c) => (o.r as V3[]).map((q2) => q2[c])) as V3[], p.pos[i].map((q2, c) => q2 - o.p[c]) as V3)); x = x.map((q2, c) => q2 + ((v[c] + W[k].p[c]) * w[z]) / 255) as V3; }); const d = inner3.field(B, ...(x.map((v) => v * S) as V3)) / S; n++; low = Math.min(low, d); if (p.pos[i][1] > top - 0.5) seam = Math.max(seam, d); if (!f) first.push(x); }
    if (f === 4) swing = Math.abs(W[nets[22][1]].p[0] - m.bones[nets[22][1]].p[0]); }
  assert.ok(n > 200); assert.ok(low > -0.3, `inside by ${-low}`); assert.ok(seam < 1.6, `seam ${seam}`); assert.ok(swing > 0.5, `the hem moves: ${swing}`);
});
test("a flag on a pole and a cloth that is meant to float are left alone", () => {
  const q = FIG(CAPE.replace("part cape", "part cape float")); assert.equal(look(q.m, stillPose()).sheet, undefined as never);
  const far = FIG(CAPE.replace("(-15,76,0)", "(-60,76,0)").replace("part cape", "part cape").replace("(-19,", "(-62,").replace("(-22,", "(-64,")); assert.ok(!look(far.m, stillPose()).sheet?.worn);
});
test("a towel over a shoulder has no seam: it stays as it was put", () => {
  const q = FIG("  part rag\n    c cloth (sho_l,-9,-7,0,3) (sho_l,0,8,0,3) (sho_l,9,-7,0,3) folds=2\n"); assert.equal(look(q.m, stillPose()).sheet, undefined as never);
});
test("a flag in the hand does not lie on the body", () => {
  const q = FIG("  joint hand_l (-14,60,10) parent=sho_l\n  part flag\n    c cloth (hand_l,0,6,0,5) (hand_l,0,-10,0,5) folds=2\n"); assert.equal(look(q.m, stillPose()).sheet, undefined as never);
});
