// The shapes that parts of the engine make by themselves: a strip along a line, a piece of something broken. As lists,
// the way the plain models are; view.js makes meshes of them.

const flat = (n) => (Math.abs(n[1]) > 0.7 ? [0, 2] : Math.abs(n[0]) > 0.7 ? [2, 1] : [0, 1]);
/** Faces with any number of corners, each in its paint. of(paint) → { layer, span }. */
export function hullForm(faces, of) {
  const f = { pos: [], nor: [], uv: [], ix: [], layer: [] }; for (const q of faces) { const P = q.p, { layer, span } = of(q.paint); let n = [0, 0, 0]; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; } const l = Math.hypot(...n); if (l < 1e-9) continue; n = n.map((v) => v / l); const at = f.pos.length / 3, A = flat(n); for (const p of P) { f.pos.push(p[0], p[1], p[2]); f.nor.push(...n); f.uv.push(p[A[0]] / span, (A[1] === 1 ? -p[1] : p[2]) / span); f.layer.push(layer); } for (let k = 1; k + 1 < P.length; k++) f.ix.push(at, at + k, at + k + 1); } return f;
}
/** A band: rows of [right x, z, left x, z, top, metres along], thick downwards. */
export function stripForm({ v, thick: h, ends }, span, layer) {
  const f = { pos: [], nor: [], uv: [], ix: [], layer: [] }, n = v.length / 6, R = (i) => v.slice(i * 6, i * 6 + 6), put = (p, m, u, w) => { f.pos.push(...p); f.nor.push(...m); f.uv.push(u / span, w / span); f.layer.push(layer); return f.pos.length / 3 - 1; }, quad = (a, b, c, d) => f.ix.push(a, c, b, a, d, c), wide = Math.hypot(v[0] - v[2], v[1] - v[3]);
  const ups = Array.from({ length: n }, (_, i) => { const a = R(Math.max(0, i - 1)), b = R(Math.min(n - 1, i + 1)), l = Math.hypot((a[0] + a[2] - b[0] - b[2]) / 2, (a[1] + a[3] - b[1] - b[3]) / 2) || 1, s = (b[4] - a[4]) / l, dx = (b[0] + b[2] - a[0] - a[2]) / 2 / l, dz = (b[1] + b[3] - a[1] - a[3]) / 2 / l, k = 1 / Math.hypot(1, s); return [-dx * s * k, k, -dz * s * k]; });
  for (let i = 0; i < n; i++) { const [ax, az, bx, bz, y, m] = R(i), N = ups[i], l = Math.hypot(ax - bx, az - bz) || 1, o = [(ax - bx) / l, 0, (az - bz) / l], p = [-o[0], 0, -o[2]]; put([ax, y, az], N, 0, m); put([bx, y, bz], N, wide, m); put([ax, y - h, az], N.map((q) => -q), 0, m); put([bx, y - h, bz], N.map((q) => -q), wide, m); put([ax, y, az], o, m, 0); put([ax, y - h, az], o, m, h); put([bx, y, bz], p, m, 0); put([bx, y - h, bz], p, m, h); if (!i) continue; const a = (i - 1) * 8, b = i * 8; quad(a, b, b + 1, a + 1); quad(a + 3, b + 3, b + 2, a + 2); quad(a + 5, b + 5, b + 4, a + 4); quad(a + 6, b + 6, b + 7, a + 7); }
  for (const [i, on, s] of [[0, ends[0], -1], [n - 1, ends[1], 1]]) { if (!on) continue; const [ax, az, bx, bz, y] = R(i), l = Math.hypot(ax - bx, az - bz) || 1, N = [(-(az - bz) / l) * -s * -1, 0, ((ax - bx) / l) * -s * -1], q = [put([ax, y, az], N, 0, 0), put([bx, y, bz], N, wide, 0), put([bx, y - h, bz], N, wide, h), put([ax, y - h, az], N, 0, h)]; if (s > 0) quad(q[0], q[3], q[2], q[1]); else quad(q[0], q[1], q[2], q[3]); }
  return f;
}
