// What a figure wears and carries has to touch it, at rest and in every clip. A sword that leans on an arm looks
// joined in the still picture and hangs in the air at the first step; a cape a finger's breadth behind the back shows
// daylight as soon as someone walks round. So the finished skin is looked at, frame by frame: what holds on to the
// figure in all of them is joined. The rest is drawn up to it, or named if it is too far off for that.

import { V3 } from "../core/sculpt.js";
import { add, len, mul, Piece, sub } from "./forms.js";

type M3 = [V3, V3, V3];
const turn = (m: M3, v: V3): V3 => [m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
const unturn = (m: M3, v: V3): V3 => [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
export interface Joining {
  all: Piece[]; /** per piece and corner: the bones it hangs on */ weights: [number, number][][][]; bones: { parent: number; r: M3; p: V3 }[];
  /** the frames to look at: where each bone is then */ frames: { name: string; at: (bone: number) => { r: M3; p: V3 } }[];
  /** do they move with each other? */ mates: (a: number, b: number) => boolean; /** hovers on purpose */ free: (q: Piece) => boolean; nameOf: (q: Piece) => string; /** texels per unit */ S: number; /** metres per unit */ unit: number }

/** Joins what stands off a little (the corners in `all` are moved) and says what it did and what it could not do. */
export function joined(j: Joining): string[] {
  const { all, weights, bones, S } = j, look = all.map((q) => q.pos.length > 0 && !q.leafy && !(q.dark && q.dark > 0) && q.solids[0].s.kind !== "coat" && !q.solids[0].s.grow && q.look !== "thin"); let lo = 1e9, hi = -1e9; all.forEach((q, i) => { if (look[i]) for (const p of q.pos) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); } }); if (hi < lo) return [];
  // thin cloth counts too: a cape is what comes off first
  all.forEach((q, i) => { if (q.look === "thin" && !q.leafy && ["cloth", "sheet"].includes(q.solids[0].s.kind)) look[i] = true; });
  let far = 0; all.forEach((q, i) => { if (look[i]) for (const p of q.pos) far = Math.max(far, len(sub(p, all[i].pos[0]))); }); const size = Math.max(hi - lo, far * 0.7), h = size / 105, tol = 1.35 * h, said: string[] = [], deep = (k: number): number => (bones[k].parent < 0 ? 0 : 1 + deep(bones[k].parent));

  // --- pieces that hang together by their skin, and points all over them ---
  interface Isle { piece: number; v: number[]; pts: number }
  const isles: Isle[] = [], P: { q: number; t: [number, number, number]; w: V3; isle: number; bone: number }[] = [];
  const been = new Map<number, Set<number>>(); all.forEach((q, i) => { if (!look[i]) return; const key = new Map<string, number>(), same = q.pos.map((p, v) => { const k = p.map((c) => Math.round(c * 50)).join(); const w = key.get(k); if (w !== undefined) return w; key.set(k, v); return v; }), top = q.pos.map((_, v) => v), find = (v: number): number => { while (top[v] !== v) v = top[v] = top[top[v]]; return v; };
    for (const [a, b, c] of q.tris) { top[find(same[a])] = find(same[b]); top[find(same[b])] = find(same[c]); } const id = new Map<number, number>(), of = (v: number) => { const r = find(same[v]); let k = id.get(r); if (k === undefined) { k = isles.length; id.set(r, k); isles.push({ piece: i, v: [], pts: 0 }); } return k; }; q.pos.forEach((_, v) => { isles[of(v)].v.push(v); });
    for (const t of q.tris) { const [A, B, C] = t.map((v) => q.pos[v]), n = Math.max(1, Math.min(60, Math.ceil(Math.max(len(sub(A, B)), len(sub(B, C)), len(sub(C, A))) / h))), k = of(t[0]), T = t as [number, number, number]; for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) { const w: V3 = [a / n, b / n, 1 - a / n - b / n], m = w[0] >= w[1] && w[0] >= w[2] ? 0 : w[1] >= w[2] ? 1 : 2, bone = weights[i][t[m]][0][0], X = (z: number) => Math.round((A[z] * w[0] + B[z] * w[1] + C[z] * w[2]) / h / 0.9) + 1024, id = ((X(0) * 2048 + X(1)) * 2048 + X(2)) * 256 + bone; let was = been.get(k); if (!was) been.set(k, (was = new Set())); if (was.has(id)) continue; was.add(id); P.push({ q: i, t: T, w, isle: k, bone }); isles[k].pts++; } } });
  if (isles.length < 2) return [];
  const placed = (f?: Joining["frames"][number]): V3[] => { const at = f && bones.map((_, k) => f.at(k)), pos = all.map((q, i) => (!look[i] ? [] : !at ? q.pos : q.pos.map((p, v) => { let s: V3 = [0, 0, 0]; for (const [k, w] of weights[i][v]) { const B = bones[k], l = unturn(B.r, sub(mul(p, 1 / S), B.p)); s = add(s, mul(add(turn(at[k].r, l), at[k].p), w * S)); } return s; }))); return P.map(({ q, t, w }) => { const l = pos[q], A = l[t[0]], B = l[t[1]], C = l[t[2]]; return [A[0] * w[0] + B[0] * w[1] + C[0] * w[2], A[1] * w[0] + B[1] * w[1] + C[1] * w[2], A[2] * w[0] + B[2] * w[1] + C[2] * w[2]]; }); };
  /** The pairs that touch in all frames, by places that move with each other. */
  const held = (): number[] => { let pairs: Set<number> | null = null; const N = isles.length, B = bones.length, mate = new Uint8Array(B * B); for (let a = 0; a < B; a++) for (let b = 0; b < B; b++) mate[a * B + b] = j.mates(a, b) ? 1 : 0;
    // only a point that has another piece near it matters: cells that hold one piece alone are passed over
    for (const f of [undefined, ...j.frames]) { const at = placed(f), cell = new Map<number, number[]>(), now = new Set<number>(), G = new Int32Array(P.length * 3); at.forEach((p, i) => { for (let z = 0; z < 3; z++) G[i * 3 + z] = Math.floor(p[z] / tol) + 1024; const k = (G[i * 3] * 2048 + G[i * 3 + 1]) * 2048 + G[i * 3 + 2], l = cell.get(k); if (l) l.push(i); else cell.set(k, [i]); });
      for (const [c, mine] of cell) for (let x = 0; x < 2; x++) for (let y = x ? -1 : 0; y < 2; y++) for (let z = x || y ? -1 : 0; z < 2; z++) { const l = x || y || z ? cell.get(c + (x * 2048 + y) * 2048 + z) : mine; if (!l) continue;
        for (const i of mine) { const a = P[i], p = at[i]; for (const k of l) { const b = P[k]; if (b.isle === a.isle) continue; const id = a.isle < b.isle ? a.isle * N + b.isle : b.isle * N + a.isle; if (now.has(id) || (pairs && !pairs.has(id)) || !mate[a.bone * B + b.bone]) continue; const q = at[k]; if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < tol * tol) now.add(id); } } }
      pairs = now; }
    const top = isles.map((_, i) => i), find = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; }; for (const id of pairs!) top[find(Math.floor(id / N))] = find(id % N); return isles.map((_, i) => find(i)); };
  const cm = (d: number) => { const u = d / S, m = u * j.unit * 100; return `${+u.toFixed(1)} units (${m < 10 ? m.toFixed(1) : Math.round(m)} cm)`; }, drawn = new Map<number, number>();

  for (let round = 0; round < 3; round++) {
    const set = held(), mass = new Map<number, number>(); isles.forEach((q, i) => mass.set(set[i], (mass.get(set[i]) ?? 0) + q.pts)); const order = [...mass].sort((a, b) => b[1] - a[1]), main = order[0][0]; if (order.length < 2) break;
    const rest = placed(), body = P.map((_, i) => i).filter((i) => set[P[i].isle] === main), step = Math.max(1, Math.floor(body.length / 6000)), some = body.filter((_, i) => i % step === 0), over = new Map<string, number>(); for (const i of body) { const k = `${Math.round(rest[i][0] / h / 3)},${Math.round(rest[i][2] / h / 3)}`; over.set(k, Math.max(over.get(k) ?? -1e9, rest[i][1])); }
    let moved = 0; const left: string[] = [];
    for (const [c, m] of order.slice(1)) { if (m < 6) continue; const mine = P.map((_, i) => i).filter((i) => set[P[i].isle] === c), of = [...new Set(mine.map((i) => P[i].q))]; if (of.every((q) => j.free(all[q]))) continue;
      // feet under a robe: the hem covers what holds them
      let low = 1e9, high = -1e9; for (const i of mine) { low = Math.min(low, rest[i][1]); high = Math.max(high, rest[i][1]); } if (low < lo + 2 * h && high - low < 0.2 * (hi - lo) && mine.filter((i) => (over.get(`${Math.round(rest[i][0] / h / 3)},${Math.round(rest[i][2] / h / 3)}`) ?? -1e9) > rest[i][1]).length > 0.55 * mine.length) continue;
      // it hangs from its first joint: the collar of a cape, not its hem
      const first = Math.min(...mine.map((i) => deep(P[i].bone))), hang = mine.filter((i) => deep(P[i].bone) === first), thin = hang.filter((_, i) => i % Math.max(1, Math.floor(hang.length / 500)) === 0); let g = 1e9, by: V3 = [0, 0, 0];
      for (const only of [true, false]) { for (const i of thin) for (const k of some) { if (only && !j.mates(P[i].bone, P[k].bone)) continue; const d = sub(rest[k], rest[i]), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; if (l < g) { g = l; by = d; } } if (g < 1e9) break; } if (g >= 1e9) continue; g = Math.sqrt(g);
      const who = [...new Set(of.map((q) => j.nameOf(all[q])))], name = `${who.slice(0, 2).join(", ")}${who.length > 2 ? ` and ${who.length - 2} more` : ""}`;
      if (g > 0.09 * size || (drawn.get(c) ?? 0) > 1) { left.push(`${name} is not joined to the figure: ${cm(g)} of air${g < 2 * h ? " open up as it moves" : ""}. Give it what holds it (a strap, a clasp, a loop, or a joint of its own under the one it hangs from), move it by (${by.map((v) => +(v / S).toFixed(1) + 0).join(",")}), or name its part as hovering: part NAME float`); continue; }
      const go = mul(by, g > 1e-6 ? (g + 0.7 * h) / g : 0); for (const i of new Set(mine.map((k) => P[k].isle))) for (const v of isles[i].v) { const q = all[isles[i].piece]; q.pos[v] = add(q.pos[v], go); } moved++; drawn.set(c, (drawn.get(c) ?? 0) + 1); if (g > 1.5 * h) said.push(`${name} stood ${cm(g)} off and was drawn up to the figure by (${go.map((v) => +(v / S).toFixed(1) + 0).join(",")}): put it there in the sculpt, too`); }
    if (!moved || round === 2) { said.push(...left); break; }
  }
  // a cape lies on the shoulders with its whole collar, not with one corner
  const rest = placed(); isles.forEach((q, i) => { const f = all[q.piece].solids[0].s; if (f.kind !== "cloth" || j.free(all[q.piece])) return; const mine = P.map((_, k) => k).filter((k) => P[k].isle === i); if (mine.length < 20) return; const high = Math.max(...mine.map((k) => rest[k][1])), low = Math.min(...mine.map((k) => rest[k][1])), first = Math.min(...mine.map((k) => deep(P[k].bone))), collar = mine.filter((k) => rest[k][1] > high - 0.1 * (high - low) && deep(P[k].bone) === first), mid = mul(collar.reduce((a, k) => add(a, rest[k]), [0, 0, 0] as V3), 1 / Math.max(1, collar.length)), wide = Math.max(...collar.map((k) => Math.hypot(rest[k][0] - mid[0], rest[k][2] - mid[2]))); if (collar.length < 6) return;
    const heart = collar.filter((k) => Math.hypot(rest[k][0] - mid[0], rest[k][2] - mid[2]) < 0.6 * wide), body = P.map((_, k) => k).filter((k) => { const o = all[isles[P[k].isle].piece].solids[0].s; return P[k].isle !== i && o.kind !== "cloth" && o.kind !== "hair" && j.mates(P[k].bone, P[collar[0]].bone) && rest[k][1] > low && rest[k][1] < high + 3 * h; }); if (!heart.length || !body.length) return;
    const near = heart.map((k) => { let g = 1e9, by: V3 = [0, 0, 0]; for (const b of body) { const d = sub(rest[b], rest[k]), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; if (l < g) { g = l; by = d; } } return { g: Math.sqrt(g), by }; }).sort((a, b) => a.g - b.g), g = near[near.length >> 1].g; if (g < 1.6 * h) return; if (g > 0.12 * size) { said.push(`${j.nameOf(all[q.piece])}: the upper edge of this cloth hangs ${cm(g)} off the figure. Bring its first point to what carries it`); return; }
    let go = mul(near.reduce((a, n) => add(a, n.by), [0, 0, 0] as V3), 1 / near.length); const l = len(go); if (l < 1e-6) return; go = mul(go, (g + 0.4 * h) / l); for (const v of q.v) all[q.piece].pos[v] = add(all[q.piece].pos[v], go);
    // and over what is under it: where the back or a plate would come through, the cloth gives way, both its sides alike
    const flat = Math.hypot(go[0], go[2]) || 1, out: V3 = [-go[0] / flat, 0, -go[2] / flat], pos = all[q.piece].pos, side = (p: V3): [number, number] => [p[1], p[0] * -out[2] + p[2] * out[0]], depth = (p: V3) => p[0] * out[0] + p[2] * out[2], B = body.map((k) => ({ s: side(rest[k]), d: depth(rest[k]) })), C = q.v.map((v) => ({ v, s: side(pos[v]), d: depth(pos[v]), need: 0 }));
    for (const c of C) for (const b of B) { const e = b.d - c.d; if (e > -0.9 * h && e < 0.09 * size && Math.abs(b.s[0] - c.s[0]) < 4 * h && Math.abs(b.s[1] - c.s[1]) < 4 * h) c.need = Math.max(c.need, e + 0.9 * h); }
    for (const c of C) { let push = 0; for (const o of C) { const l = Math.hypot(o.s[0] - c.s[0], o.s[1] - c.s[1]); push = Math.max(push, o.need * Math.min(1, Math.max(0, 1.6 - l / (6 * h)))); } if (push > 0) pos[c.v] = add(pos[c.v], mul(out, push)); }
    said.push(`${j.nameOf(all[q.piece])}: the upper edge of this cloth hung ${cm(g)} off the figure and was laid on it, by (${go.map((v) => +(v / S).toFixed(1) + 0).join(",")}): put it there in the sculpt, too`); });
  return said;
}
