// What a player bumps into, for models of AI Game Toolkit in any engine that keeps glTF extras (written for three.js, which it
// does not import). The shapes come out of the model's own form at export, so nobody types boxes in by hand: they turn with
// the thing, open with its door and walk with its owner.
//
//   import { Solids } from "./artsystem-solid.js";
//   const world = new Solids();
//   world.add(gltf.scene);                       // something that stands still; also a clone of it
//   world.add(gltf.scene, { at: matrix });       // the same, for one place of an InstancedMesh
//   const who = world.add(npc, { moves: true }); // people, beasts, doors, lids: followed every frame
//   world.update();                              // once a frame, after the animations
//   const to = world.move(player, step, { r: 0.3, tall: 1.7, step: 0.35 });   // where a walk ends: slides along what is in the way
//   world.ground(x, z, y)                        // the top of what one stands on; world.ray(from, way, far) for a hand, a shot, a camera
//   who.on = false; world.remove(who);
//   console.table(world.check(scene))            // things a player can see at body height and walk through. Do this in a test
//
// Everything is an upright shape: a box turned about the vertical or a post with round ends. Feet follow the real slope of ramps and
// roofs, which lie beside the boxes as planes. That keeps a place of thousands
// of them at a few microseconds a step.

const at3 = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const times = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]; return o; };
/** A box after any turn → the upright box around it that lies along its longest edge. */
function upright(m, b) {
  let u = [1, 0], l = -1; for (let k = 0; k < 3; k++) { const s = b[k + 3] - b[k], x = m[k * 4] * s, z = m[k * 4 + 2] * s, h = Math.hypot(x, z), flat = h / (Math.hypot(x, m[k * 4 + 1] * s, z) || 1); if (flat > 0.7 && h > l) { l = h; u = [x / h, z / h]; } }
  let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < 8; i++) { const [x, y, z] = at3(m, b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]), a = x * u[0] + z * u[1], c = z * u[0] - x * u[1]; if (a < a0) a0 = a; if (a > a1) a1 = a; if (c < c0) c0 = c; if (c > c1) c1 = c; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const a = (a0 + a1) / 2, c = (c0 + c1) / 2; return { x: a * u[0] - c * u[1], z: a * u[1] + c * u[0], ux: u[0], uz: u[1], hx: (a1 - a0) / 2, hz: (c1 - c0) / 2, r: 0, y0, y1 };
}
function post(m, b) { if (Math.abs(m[4]) + Math.abs(m[6]) > 1e-3 * Math.abs(m[5]) || m[5] <= 0) { /* it lies, or rolls: a ball is as wide as ever, anything else gets a box around it */ const s = Math.hypot(m[0], m[1], m[2]), r = b.r * s, w = b.r + Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) / 2, x = (b.a[0] + b.b[0]) / 2, z = (b.a[1] + b.b[1]) / 2; if (Math.abs(b.y1 - b.y0 - 2 * b.r) < 1e-3 && w - b.r < 1e-3) { const c = at3(m, x, (b.y0 + b.y1) / 2, z); return { x: c[0], z: c[2], ux: 1, uz: 0, hx: 0, hz: 0, r, y0: c[1] - r, y1: c[1] + r }; } return upright(m, [x - w, b.y0, z - b.r, x + w, b.y1, z + b.r]); } const p = at3(m, b.a[0], b.y0, b.a[1]), q = at3(m, b.b[0], b.y0, b.b[1]), t = at3(m, b.a[0], b.y1, b.a[1]), s = Math.hypot(m[0], m[1], m[2]), l = Math.hypot(q[0] - p[0], q[2] - p[2]); return { x: (p[0] + q[0]) / 2, z: (p[2] + q[2]) / 2, ux: l ? (q[0] - p[0]) / l : 1, uz: l ? (q[2] - p[2]) / l : 0, hx: l / 2, hz: 0, r: b.r * s, y0: Math.min(p[1], q[1]), y1: Math.max(t[1], p[1]) }; }
/** How far a place on the ground is from a shape, below 0 inside, and which way out is shortest. */
export function away(q, x, z, out) {
  const dx = x - q.x, dz = z - q.z, a = dx * q.ux + dz * q.uz, c = dz * q.ux - dx * q.uz, ea = Math.abs(a) - q.hx, ec = Math.abs(c) - q.hz; let na, nc, d;
  if (ea > 0 || ec > 0) { const u = Math.max(ea, 0), v = Math.max(ec, 0); d = Math.hypot(u, v); na = (u / d) * Math.sign(a); nc = (v / d) * Math.sign(c); } else if (ea > ec) { d = ea; na = Math.sign(a) || 1; nc = 0; } else { d = ec; na = 0; nc = Math.sign(c) || 1; }
  if (out) { out[0] = na * q.ux - nc * q.uz; out[1] = na * q.uz + nc * q.ux; } return d - q.r;
}
/** A plane one walks up: where it is and how high it lies over the ground. Only for things that stand upright. */
function plane(m, s) {
  if (!(m[5] > 0) || Math.abs(m[1]) + Math.abs(m[9]) + Math.abs(m[4]) + Math.abs(m[6]) > 1e-3 * m[5]) return null; const d = m[0] * m[10] - m[8] * m[2], gx = (m[5] * (s[5] * m[10] - s[6] * m[2])) / d, gz = (m[5] * (s[6] * m[0] - s[5] * m[8])) / d;
  return { ...upright(m, [s[0], 0, s[1], s[2], 0, s[3]]), gx, gz, h: m[5] * s[4] + m[13] - gx * m[12] - gz * m[14] };
}
/** A square of the grid as one number. */
const square = (i, j) => (i + 32768) * 65536 + j + 32768;
const dataOf = (o) => { let d = o?.userData?.solid ?? o?.scene?.userData?.solid; if (!d) o?.traverse?.((q) => { d ??= q.userData?.solid; }); return d; };

export class Solids {
  /** cell: size of the squares things are kept in, in metres. */
  constructor({ cell = 3 } = {}) { this.cell = cell; this.still = new Map(); this.live = new Map(); this.moving = []; this.all = new Set(); this.turn = 0; /** goes up whenever something that stands still comes, goes or is moved */ this.changes = 0; /** the places of the last changes; gone: how many older ones were dropped */ this.news = []; this.gone = 0; }
  /** thing: gltf.scene, gltf, or a clone. at: a matrix, if it stands elsewhere than the thing itself. moves: it is followed. name: for messages.
   *  Without shapes in the file (an older export, or another program's) it can't be solid: returns null. */
  add(thing, { at = null, moves = false, name = thing.name } = {}) {
    const d = dataOf(thing); if (!d) return null; const root = thing.scene ?? thing; root.updateWorldMatrix?.(true, true); const h = { thing: root, name, at: at?.elements ?? at, moves, on: true, data: d, shapes: [], was: null, nodes: (d.parts ?? []).map((p) => { let n = null; root.traverse?.((q) => { if (!n && (q.name === p.node || q.userData?.name === p.node || q.name === p.node.replace(/\s/g, "_").replace(/[\[\].:/]/g, ""))) n = q; }); return n; }) };
    this.place(h); this.all.add(h); if (moves) this.moving.push(h); else this.file(h, true); return h;
  }
  remove(h) { if (!h || !this.all.delete(h)) return; if (h.moves) { const i = this.moving.indexOf(h); if (i >= 0) this.moving.splice(i, 1); this.roam(h, false); } else this.file(h, false); }
  /** Something that stands still was put elsewhere. */
  moved(h) { if (h.moves) return; this.file(h, false); h.thing.updateWorldMatrix?.(true, true); this.place(h); this.file(h, true); }
  /** After the animations, before anyone walks: doors, lids and people where they are now. */
  update() { for (const h of this.moving) this.follow(h); }
  /** One thing that moves, where it is now. For games that know what moved: instead of update(). */
  follow(h) { h.thing.updateWorldMatrix?.(true, false); this.place(h); }
  /** Something that stood still moves from now on, or came to rest for good. */
  let(h, moves) { if (h.moves === moves) return; if (moves) { this.file(h, false); h.moves = true; this.moving.push(h); this.roam(h, true); } else { this.moving.splice(this.moving.indexOf(h), 1); this.roam(h, false); h.moves = false; this.file(h, true); } }
  place(h) {
    const M = h.at ?? h.thing.matrixWorld.elements, d = h.data; if (!h.nodes.length && h.was) { const w = h.was[0]; let same = true; for (let k = 0; k < 16; k++) if (Math.abs(M[k] - w[k]) >= 1e-5) { same = false; break; } if (same) return; if (d.body && !d.boxes?.length && !d.slopes) { for (let k = 0; k < 16; k++) w[k] = M[k]; const q = post(M, d.body); q.of = h; h.shapes[0] = q; const e = q.hx + q.r; h.x0 = q.x - e; h.x1 = q.x + e; h.z0 = q.z - e; h.z1 = q.z + e; if (h.moves) this.roam(h, true); return; } }
    const key = [M, ...h.nodes.filter(Boolean).map((n) => (h.at ? n.matrix.elements : (n.updateWorldMatrix(true, false), n.matrixWorld.elements)))]; if (h.was && key.every((m, i) => m.every((v, k) => Math.abs(v - h.was[i][k]) < 1e-5))) return; h.was = key.map((m) => [...m]);
    const l = (d.boxes ?? []).map((b) => upright(M, b)); for (const s of d.slopes ?? []) { const q = plane(M, s); if (q) l.push(q); } (d.parts ?? []).forEach((p, i) => { const n = h.nodes[i], m = n && !h.at ? times(n.matrixWorld.elements, p.from) : M; for (const b of p.boxes) l.push(upright(m, b)); }); if (d.body) l.push(post(M, d.body)); for (const q of l) q.of = h; h.shapes = l;
    h.x0 = Math.min(...l.map((q) => q.x - q.hx - q.hz - q.r)); h.x1 = Math.max(...l.map((q) => q.x + q.hx + q.hz + q.r)); h.z0 = Math.min(...l.map((q) => q.z - q.hx - q.hz - q.r)); h.z1 = Math.max(...l.map((q) => q.z + q.hx + q.hz + q.r)); if (h.moves) this.roam(h, true);
  }
  /** Keeps what moves in the squares it is over, so that nobody has to ask everyone. */
  roam(h, into) { const C = this.cell, c = into && h.shapes.length ? [Math.floor(h.x0 / C), Math.floor(h.x1 / C), Math.floor(h.z0 / C), Math.floor(h.z1 / C)] : null, o = h.over; if (o && c && o[0] === c[0] && o[1] === c[1] && o[2] === c[2] && o[3] === c[3]) return;
    if (o) for (let i = o[0]; i <= o[1]; i++) for (let j = o[2]; j <= o[3]; j++) { const l = this.live.get(square(i, j)); if (l) { const k = l.indexOf(h); if (k >= 0) l.splice(k, 1); if (!l.length) this.live.delete(square(i, j)); } }
    if (c) for (let i = c[0]; i <= c[1]; i++) for (let j = c[2]; j <= c[3]; j++) { const k = square(i, j), l = this.live.get(k); if (l) l.push(h); else this.live.set(k, [h]); } h.over = c; }
  file(h, into) { this.changes++; this.news.push([h.x0, h.z0, h.x1, h.z1]); if (this.news.length > 256) { this.news.splice(0, 128); this.gone += 128; } for (const q of h.shapes) { const w = Math.abs(q.ux) * q.hx + Math.abs(q.uz) * q.hz + q.r, e = Math.abs(q.uz) * q.hx + Math.abs(q.ux) * q.hz + q.r, C = this.cell; for (let i = Math.floor((q.x - w) / C); i <= Math.floor((q.x + w) / C); i++) for (let j = Math.floor((q.z - e) / C); j <= Math.floor((q.z + e) / C); j++) { const k = square(i, j); if (into) { if (!this.still.has(k)) this.still.set(k, []); this.still.get(k).push(q); } else { const l = this.still.get(k); if (l) this.still.set(k, l.filter((v) => v !== q)); } } } }
  /** Every shape near a place, each once. but: a thing to leave out, such as the one who walks. still: only what stands. */
  near(x, z, r, but = null, /* null: both */ slopes = false, still = false) {
    const out = [], C = this.cell, t = ++this.turn, i1 = Math.floor((x + r) / C), j0 = Math.floor((z - r) / C), j1 = Math.floor((z + r) / C), some = !still && this.live.size > 0;
    for (let i = Math.floor((x - r) / C); i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = square(i, j), l = this.still.get(k); if (l) for (let n = 0; n < l.length; n++) { const q = l[n]; if (q.t !== t) { q.t = t; if (q.of.on && q.of !== but && (slopes === null || !q.h === !slopes)) out.push(q); } }
      const m = some ? this.live.get(k) : undefined; if (m) for (let n = 0; n < m.length; n++) { const h = m[n]; if (h.t !== t) { h.t = t; if (h.on && h !== but && x + r > h.x0 && x - r < h.x1 && z + r > h.z0 && z - r < h.z1) for (const q of h.shapes) if (slopes === null || !q.h === !slopes) out.push(q); } } }
    return out; }
  /** Is there room for someone? */
  free(x, y, z, { r = 0.3, tall = 1.7, step = 0.35, but = null, still = false } = {}) { for (const q of this.near(x, z, r, but, false, still)) if (q.y1 > y + step && q.y0 < y + tall && away(q, x, z) < r) return false; return true; }
  /** The highest top a foot can reach from height y. floor: how high the ground itself lies there. */
  ground(x, z, y, { r = 0.2, step = 0.35, floor = -Infinity, but = null, still = false } = {}) {
    let S = -Infinity; const by = [], way = [0, 0]; for (const q of this.near(x, z, r, but, true, still)) { const d = away(q, x, z, way); if (d >= r) continue; const on = d < 0.01, k = on ? 0 : d, t = q.h + q.gx * (x - way[0] * k) + q.gz * (z - way[1] * k); if (t > y + step) continue; if (on && t > S) S = t; by.push([q.of, t + 0.1 + (r + 0.12) * Math.hypot(q.gx, q.gz), on]); }
    let h = Math.max(floor, S); for (const q of this.near(x, z, r, but, false, still)) { if (q.y1 <= h || q.y1 > y + step) continue; const d = away(q, x, z); if (d < r && !by.some(([of, high, on]) => of === q.of && q.y1 < high && (on || d > 0.01))) h = q.y1; } return h; // the boxes under a slope are its stairs: the plane counts
  }
  /** One step of someone: from { x, y, z } by { x, z }. Slides along walls, never ends inside of one, and is pushed out by whoever walks into it. */
  move(from, by, { r = 0.3, tall = 1.7, step = 0.35, but = null } = {}) {
    let x = from.x, z = from.z, hit = null; const l = Math.hypot(by.x, by.z), n = Math.max(1, Math.ceil(l / (r * 0.5))), way = [0, 0], list = this.near(x + by.x / 2, z + by.z / 2, r + l / 2 + 0.05, but).filter((q) => q.y1 > from.y + step && q.y0 < from.y + tall);
    for (let i = 0; i < n; i++) { x += by.x / n; z += by.z / n; for (let k = 0; k < 6; k++) { let most = 1e-5, q0 = null; for (const q of list) { const d = r - away(q, x, z); if (d > most) { most = d; q0 = q; } } if (!q0) break; away(q0, x, z, way); x += way[0] * most; z += way[1] * most; hit = q0.of; } }
    return { x, y: from.y, z, hit };
  }
  /** How far a straight look goes before it meets something. way has length 1. */
  ray(from, way, far = 100, but = null) { let best = far, hit = null; const n = Math.ceil(far / this.cell), seen = new Set(); for (let i = 0; i <= n && i * this.cell - this.cell < best; i++) { const s = Math.min(far, i * this.cell); for (const q of this.near(from.x + way.x * s, from.z + way.z * s, this.cell * 0.6, but)) { if (seen.has(q)) continue; seen.add(q); const d = through(q, from, way, best); if (d < best) { best = d; hit = q.of; } } } return { far: best, hit }; }
  /** Lines around everything solid, to look at: scene.add(world.show(THREE)). */
  show(THREE, color = 0xff40c0) { const p = []; for (const h of this.all) if (h.on) for (const q of h.shapes) { const c = [], a = q.hx + q.r, b = q.hz + q.r; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.push([q.x + i * a * q.ux - j * b * q.uz, q.z + i * a * q.uz + j * b * q.ux]); for (let i = 0; i < 4; i++) { const [x, z] = c[i], [u, v] = c[(i + 1) % 4]; p.push(x, q.y0, z, u, q.y0, v, x, q.y1, z, u, q.y1, v, x, q.y0, z, x, q.y1, z); } } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color })); }
  /** What a player sees between knee and head and could walk through. floor(x, z): how high the ground lies. Leaves, cloth and glass are left out.
   *  Returns { name, solid: share of what is there that is, x, z }, the worst first. An empty list is what a test wants. */
  check(scene, { floor = () => 0, low = 0.35, high = 1.7, less = 0.75, slack = 0.12, skip = null } = {}) {
    const out = []; scene.updateMatrixWorld(true);
    scene.traverseVisible((q) => {
      if (!q.isMesh || !q.geometry?.attributes?.position || skip?.(q)) return; const m = [q.material].flat()[0]; if (!m || m.alphaTest > 0 || m.defines?.INK_CUT || m.transparent || m.side === 1) return; const P = q.geometry.attributes.position, I = q.geometry.index, n = (I ? I.count : P.count) / 3, V = q.position.clone(), size = []; let sum = 0; const get = (i) => { q.getVertexPosition ? q.getVertexPosition(i, V) : V.fromBufferAttribute(P, i); return [V.x, V.y, V.z]; }, tri = (t) => [0, 1, 2].map((k) => get(I ? I.getX(t * 3 + k) : t * 3 + k));
      const some = Math.max(1, Math.floor(n / 1500)), list = []; for (let t = 0; t < n; t += some) { const [a, b, c] = tri(t), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); if (area > 0) { list.push([a, u, w]); sum += area; size.push(sum); } } if (!list.length) return;
      const pts = []; for (let i = 0, k = 0; i < 260; i++) { const s = ((i + 0.5) / 260) * sum; while (size[k] < s) k++; let e = (i * 0.754877) % 1, f = (i * 0.569841) % 1; if (e + f > 1) { e = 1 - e; f = 1 - f; } const [a, u, w] = list[k]; pts.push([a[0] + u[0] * e + w[0] * f, a[1] + u[1] * e + w[1] * f, a[2] + u[2] * e + w[2] * f]); }
      const W = q.matrixWorld.elements, each = q.isInstancedMesh ? Array.from({ length: q.count }, (_, i) => times(W, q.instanceMatrix.array.subarray(i * 16, i * 16 + 16))) : [W]; let top = q; while (top.parent && top.parent !== scene) top = top.parent;
      for (const M of each) { let seen = 0, ok = 0, X = 0, Z = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { const [x, y, z] = at3(M, ...p), h = y - floor(x, z); if (h < low || h > high) continue; seen++; X += x; Z += z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); if (this.near(x, z, slack).some((s) => y > s.y0 - slack && y < s.y1 + slack && away(s, x, z) < slack)) ok++; } if (seen < 8 || Math.max(x1 - x0, z1 - z0) < 0.12) continue; if (ok / seen < less) out.push({ name: top.name || q.name || m.name, part: q.name || m.name, solid: +(ok / seen).toFixed(2), x: +(X / seen).toFixed(2), z: +(Z / seen).toFixed(2) }); }
    }); return out.sort((a, b) => a.solid - b.solid);
  }
}
function through(q, o, w, far) { const dx = o.x - q.x, dz = o.z - q.z, p = [dx * q.ux + dz * q.uz, o.y - (q.y0 + q.y1) / 2, dz * q.ux - dx * q.uz], v = [w.x * q.ux + w.z * q.uz, w.y ?? 0, w.z * q.ux - w.x * q.uz], h = [q.hx + q.r, (q.y1 - q.y0) / 2, q.hz + q.r]; let a = 0, b = far; for (let k = 0; k < 3; k++) { if (Math.abs(v[k]) < 1e-9) { if (Math.abs(p[k]) > h[k]) return far; continue; } let s = (-h[k] - p[k]) / v[k], t = (h[k] - p[k]) / v[k]; if (s > t) [s, t] = [t, s]; a = Math.max(a, s); b = Math.min(b, t); if (a > b) return far; } return a; }
