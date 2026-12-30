// What the engine needs to know of a .glb without any graphics: how large it is, what of it is solid, its clips and
// joints, and where its joints are at a moment of a clip.

const KINDS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
export const mul4 = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]; return o; };
export const at3 = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
export function compose([x, y, z], [a, b, c, d], [u, v, w]) { return [(1 - 2 * (b * b + c * c)) * u, 2 * (a * b + c * d) * u, 2 * (a * c - b * d) * u, 0, 2 * (a * b - c * d) * v, (1 - 2 * (a * a + c * c)) * v, 2 * (b * c + a * d) * v, 0, 2 * (a * c + b * d) * w, 2 * (b * c - a * d) * w, (1 - 2 * (a * a + b * b)) * w, 0, x, y, z, 1]; }

/** The parts of a .glb file: { json, data(accessor) → array, image(index) → bytes }. */
export function open(bytes) {
  const u = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) /* never a Buffer: its slice() is no copy */ : new Uint8Array(bytes), v = new DataView(u.buffer, u.byteOffset, u.byteLength); if (u.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error("not a .glb file");
  const n = v.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(u.subarray(20, 20 + n))), bin = u.subarray(28 + n);
  const data = (i) => { const a = json.accessors[i], w = KINDS[a.type], T = ARRAYS[a.componentType], out = new T(a.count * w); if (a.bufferView === undefined) return out; const b = json.bufferViews[a.bufferView], from = (b.byteOffset ?? 0) + (a.byteOffset ?? 0), step = b.byteStride ?? w * T.BYTES_PER_ELEMENT;
    if (step === w * T.BYTES_PER_ELEMENT) return new T(bin.slice(from, from + out.byteLength).buffer); for (let k = 0; k < a.count; k++) out.set(new T(bin.slice(from + k * step, from + k * step + w * T.BYTES_PER_ELEMENT).buffer), k * w); return out; };
  return { json, data, image: (i) => { const b = json.bufferViews[json.images[json.textures[i].source].bufferView]; return bin.subarray(b.byteOffset ?? 0, (b.byteOffset ?? 0) + b.byteLength); } };
}

const near = (v) => Math.round(v * 1e4) / 1e4;
/** The sheet of facts about a model that the game runs on. tracks: how each joint goes in each clip, for what is solid on it, held by it or stuck to it. */
export function digest(bytes) {
  const g = open(bytes), J = g.json, N = J.nodes ?? [], up = new Array(N.length).fill(-1); N.forEach((q, i) => { for (const c of q.children ?? []) up[c] = i; });
  const nodes = N.map((q, i) => ({ name: q.name ?? `node${i}`, up: up[i], t: q.translation ?? [0, 0, 0], r: q.rotation ?? [0, 0, 0, 1], s: q.scale ?? [1, 1, 1] })), rest = world(nodes), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  let tris = 0, calls = 0; N.forEach((q, i) => { if (q.mesh === undefined) return; for (const p of J.meshes[q.mesh].primitives) { const a = J.accessors[p.attributes.POSITION]; tris += (p.indices !== undefined ? J.accessors[p.indices].count : a.count) / 3; calls++; for (let k = 0; k < 8; k++) { const v = [0, 1, 2].map((c) => ((k >> c) & 1 ? a.max[c] : a.min[c])), w = q.skin !== undefined ? v : at3(rest[i], ...v); for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], w[c]); hi[c] = Math.max(hi[c], w[c]); } } } });
  const solid = J.scenes?.[J.scene ?? 0]?.extras?.solid ?? null, parts = new Set((solid?.parts ?? []).map((p) => p.node)); for (const [i, q] of nodes.entries()) if (parts.has(q.name)) for (let k = up[i]; k >= 0; k = up[k]) parts.add(nodes[k].name);
  const clips = (J.animations ?? []).map((a) => { const secs = Math.max(0, ...a.samplers.map((s) => J.accessors[s.input].max?.[0] ?? 0)); return { name: a.name, secs: near(secs), loop: !!a.extras?.loop, ...(a.extras?.groundSpeed ? { speed: a.extras.groundSpeed } : {}), tracks: tracks(g, a).map((t) => ({ ...t, times: t.times.map(near), values: t.values.map(near) })) }; });
  const lights = J.extensions?.KHR_lights_punctual?.lights ?? [], lamps = N.flatMap((q, i) => { const l = q.extensions?.KHR_lights_punctual; return l ? [{ at: [12, 13, 14].map((k) => near(rest[i][k])), color: lights[l.light].color ?? [1, 1, 1], power: lights[l.light].intensity ?? 1, reach: lights[l.light].range ?? 8 }] : []; });
  return { lo: lo.map(near), hi: hi.map(near), tris, calls, clips, solid, lamps, fx: N.filter((q) => q.extras?.fx).map((q) => ({ name: q.name, kind: q.extras.fx.kind })), ink: (J.materials ?? []).some((m) => m.extras?.ink !== undefined), nodes: nodes.map((q) => ({ name: q.name, up: q.up, t: q.t, r: q.r, s: q.s })) };
}
/** Keys of a clip: [{ node, what: "t"|"r"|"s", times, values, step }]. */
export function tracks(g, clip, want = () => true) { return clip.channels.filter((c) => want(c.target.node) && c.target.path !== "weights").map((c) => { const s = clip.samplers[c.sampler]; return { node: c.target.node, what: c.target.path[0], times: [...g.data(s.input)], values: [...g.data(s.output)], step: s.interpolation === "STEP" }; }); }
/** The joints of a model at a second of a clip, in the space of the model: a matrix each. */
export function posed(nodes, list, at) { return world(locals(nodes, list, at)); }
/** The same, each joint seen from the one it hangs on: [{ up, t, r, s }]. */
export function locals(nodes, list, at) { const now = nodes.map((q) => ({ ...q })); for (const k of list ?? []) now[k.node][k.what] = sample(k, at); return now; }
/** One track at a second. */
export function sample(k, at) {
  const w = k.what === "r" ? 4 : 3, n = k.times.length; let i = 0; while (i < n - 1 && k.times[i + 1] <= at) i++; const a = k.values.slice(i * w, i * w + w); if (i < n - 1 && !k.step && at > k.times[i]) { const b = k.values.slice(i * w + w, i * w + 2 * w), f = (at - k.times[i]) / (k.times[i + 1] - k.times[i]), sign = w === 4 && a.reduce((s, v, c) => s + v * b[c], 0) < 0 ? -1 : 1; for (let c = 0; c < w; c++) a[c] += (sign * b[c] - a[c]) * f; if (w === 4) { const l = Math.hypot(...a); for (let c = 0; c < 4; c++) a[c] /= l; } } return a;
}
export function world(nodes) { const out = new Array(nodes.length), get = (i) => (out[i] ??= nodes[i].up < 0 ? compose(nodes[i].t, nodes[i].r, nodes[i].s) : mul4(get(nodes[i].up), compose(nodes[i].t, nodes[i].r, nodes[i].s))); nodes.forEach((_, i) => get(i)); return out; }
