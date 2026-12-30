// The second version of a screenshot: the same picture with everything in it named. The scene is drawn once more, every thing
// in a number of its own instead of its colors, together with where in the world each pixel lies. From that comes which
// pixels belong to what: outlines, names, distances on the ground, and a list in words that fits the numbers in the picture.

import * as THREE from "three";

const RAD = Math.PI / 180, r1 = (v) => (Math.abs(v) < 0.05 ? "0" : String(Math.round(v * 10) / 10)), RINGS = [2, 5, 10, 20, 40, 80];
const VERT = `varying vec3 vAt; varying float vId; uniform float base; uniform bool bones;
#ifdef LAYERS
attribute float layer;
#endif
#include <common>
#include <skinning_pars_vertex>
void main() {
  #include <begin_vertex>
  #include <skinbase_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vec4 at = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  at = instanceMatrix * at;
  #endif
  vAt = (modelMatrix * at).xyz; vId = base;
  #ifdef USE_INSTANCING
  vId += float(gl_InstanceID);
  #endif
  #ifdef LAYERS
  vId += layer * 3.0 + (normal.y > .7 ? 1.0 : normal.y < -.7 ? 2.0 : 0.0);
  #endif
  #ifdef USE_SKINNING
  if (bones) { float w = -1.0; for (int i = 0; i < 4; i++) if (skinWeight[i] > w) { w = skinWeight[i]; vId = base + skinIndex[i]; } }
  #endif
}`;
const FRAG = `varying vec3 vAt; varying float vId; void main() { gl_FragColor = vec4(floor(vId + .5), vAt); }`;

/** Which thing each pixel shows, and where that is: { w, h, id: Int32Array, at: Float32Array (x y z a pixel), who: [null, { e } | { name, sort }, ...] }, first row on top. */
export function scan(view, w, h, focus = null) {
  const R = view.renderer, S = view.scene, C = view.camera, g = view.game, who = [null], was = [], hidden = [], mats = [];
  const wear = (m, base, { layers = false, bones = false } = {}) => { const q = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { base: { value: base }, bones: { value: bones } }, defines: layers ? { LAYERS: "" } : {}, side: [m.material].flat()[0].side }); mats.push(q); was.push([m, m.material]); m.material = q; };
  const num = (o) => who.push(o) - 1, parts = (m, e) => { // one thing by itself: its pieces get numbers instead
    if (m.isSkinnedMesh) { const b = who.length; for (const q of m.skeleton.bones) num({ e, part: q.name }); wear(m, b, { bones: true }); } else { let o = m; while (o && !o.name) o = o.parent; wear(m, num({ e, part: m.name || m.material?.name || o?.name || "body" })); } };
  const known = new Set();
  for (const s of view.squares.values()) for (const m of s.meshes) { known.add(m); const b = who.length; for (const e of m.userData.kinds) num({ e, ...(e === focus ? { part: m.material?.name || "body" } : {}) }); wear(m, b); }
  for (const d of view.dyn.values()) d.obj?.traverse((m) => { if (!m.isMesh) return; known.add(m); if (d.e === focus) parts(m, d.e); else wear(m, num({ e: d.e })); });
  if (view.ground?.length) { const n = num({ ground: true }); for (const p of view.ground) { known.add(p.obj); wear(p.obj, n); } }
  if (view.water) { known.add(view.water); wear(view.water, num({ name: "water", sort: "surface" })); }
  if (view.walls.length) { const b = who.length; for (const p of view.spans) for (const t of ["wall", "floor", "ceiling"]) num({ name: p.name === t ? t : t === "floor" && p.name === "wall" ? "top of a wall" : t === "ceiling" && p.name === "floor" ? t : `${t}: ${p.name}`, sort: "surface" }); for (const m of view.walls) { known.add(m); wear(m, b, { layers: true }); } }
  S.traverse((o) => { if (o !== S && (o.isMesh || o.isPoints || o.isLine || o.isSprite) && !known.has(o) && o.visible) { hidden.push(o); o.visible = false; } });
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), px = new Float32Array(w * h * 4), keep = { bg: S.background, layers: C.layers.mask, auto: R.autoClear, color: R.getClearColor(new THREE.Color()), alpha: R.getClearAlpha(), sh: R.shadowMap.autoUpdate, target: R.getRenderTarget() };
  try {
    S.background = null; C.layers.enableAll(); R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false; R.setRenderTarget(rt); R.setClearColor(0, 0); R.autoClear = true; R.clear(); R.render(S, C);
    if (view.held && view.px.hand && view.px.handEye) { const n = num({ e: view.held.e, hand: true }); view.held.o.traverse((m) => { if (m.isMesh) wear(m, n); }); R.autoClear = false; R.clearDepth(); R.render(view.px.hand, view.px.handEye); }
    R.readRenderTargetPixels(rt, 0, 0, w, h, px);
  } finally { for (const [m, q] of was) m.material = q; for (const o of hidden) o.visible = true; for (const q of mats) q.dispose(); rt.dispose(); S.background = keep.bg; C.layers.mask = keep.layers; R.autoClear = keep.auto; R.shadowMap.autoUpdate = keep.sh; R.setRenderTarget(keep.target); R.setClearColor(keep.color, keep.alpha); }
  const id = new Int32Array(w * h), at = new Float32Array(w * h * 3), kinds = new Map(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, j = ((h - 1 - y) * w + x) * 4; let n = Math.round(px[j]); at[i * 3] = px[j + 1]; at[i * 3 + 1] = px[j + 2]; at[i * 3 + 2] = px[j + 3]; if (who[n]?.ground) { const k = g.land.kind(px[j + 1], px[j + 3]); if (!kinds.has(k)) kinds.set(k, num({ name: `ground${k ? `: ${k}` : ""}`, sort: "surface" })); n = kinds.get(k); } id[i] = n; }
  return { w, h, id, at, who };
}

/** Pixels → regions: one per thing, per part of the thing in focus, per surface; many equal things without a name share one. */
export function regions(S, { eye, least = 0, player = null, taken = [] } = {}) {
  const { w, h, id, at, who } = S, by = new Map(), of = new Array(who.length).fill(null), out = [];
  const own = (e) => e.name !== `${e.kind}${e.id}` || e.def.use || e.def.opens || e.def.walk || e.def.enter || e.def.states || e === player;
  who.forEach((q, n) => { if (!n) return; const key = q.e ? `${q.e.name}|${q.part ?? ""}|${q.hand ? 1 : 0}` : q.name; let r = by.get(key); if (!r) by.set(key, (r = { ...q, key, n: 0, x0: w, y0: h, x1: -1, y1: -1, near: Infinity, top: 0, spot: null, own: q.e ? !!own(q.e) || !!q.part : false })); of[n] = r; });
  // a room one stands in is a surface, not a thing in it
  for (const q of by.values()) if (q.e && !q.part && !q.hand && q.e !== player && q.e.def.info) { const e = q.e, m = e.def.info, a = -(e.turn ?? 0) * RAD, x = eye.x - e.pos.x, z = eye.z - e.pos.z, u = (x * Math.cos(a) + z * Math.sin(a)) / e.scale, v = (z * Math.cos(a) - x * Math.sin(a)) / e.scale, y = (eye.y - e.pos.y) / e.scale; if (u > m.lo[0] && u < m.hi[0] && v > m.lo[2] && v < m.hi[2] && y > m.lo[1] && y < m.hi[1]) { q.sort = "surface"; q.around = true; } }
  const shut = new Uint8Array(w * h); for (const b of taken) for (let y = Math.max(0, Math.floor(b.y)); y < Math.min(h, b.y + b.h); y++) for (let x = Math.max(0, Math.floor(b.x)); x < Math.min(w, b.x + b.w); x++) shut[y * w + x] = 1;
  // how deep inside its region each pixel lies: the deepest is where a number stands
  const deep = new Float32Array(w * h), same = (a, b) => of[id[a]] === of[id[b]]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; deep[i] = x && y && same(i, i - 1) && same(i, i - w) ? Math.min(deep[i - 1], deep[i - w], same(i, i - w - 1) ? deep[i - w - 1] : 0) + 1 : 1; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x, v = x < w - 1 && y < h - 1 && same(i, i + 1) && same(i, i + w) ? Math.min(deep[i + 1], deep[i + w], same(i, i + w + 1) ? deep[i + w + 1] : 0) + 1 : 1; if (v < deep[i]) deep[i] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, r = of[id[i]]; if (!r) continue; r.n++; if (x < r.x0) r.x0 = x; if (x > r.x1) r.x1 = x; if (y < r.y0) r.y0 = y; if (y > r.y1) r.y1 = y; if ((deep[i] > r.top && !shut[i]) || !r.spot) { r.top = deep[i]; r.spot = [x, y]; } const d = r.hand ? 0 : Math.hypot(at[i * 3] - eye.x, at[i * 3 + 1] - eye.y, at[i * 3 + 2] - eye.z); if (d < r.near) r.near = d; }
  const all = [...by.values()].filter((r) => r.n >= Math.max(1, r.own ? least * 0.25 : least)), herd = new Map(); for (const r of all) { if (!r.e || r.own || r.sort) { out.push(r); continue; } if (!herd.has(r.e.kind)) herd.set(r.e.kind, []); herd.get(r.e.kind).push(r); }
  for (const [k, l] of herd) { if (l.length <= 3) { out.push(...l); continue; } l.sort((a, b) => b.n - a.n); const R = { ...l[0], many: l.length, kind: k, members: l, n: l.reduce((a, r) => a + r.n, 0), near: Math.min(...l.map((r) => r.near)), x0: Math.min(...l.map((r) => r.x0)), y0: Math.min(...l.map((r) => r.y0)), x1: Math.max(...l.map((r) => r.x1)), y1: Math.max(...l.map((r) => r.y1)) }; for (const r of l) r.group = R; out.push(R); }
  out.sort((a, b) => (a.sort ? 1 : 0) - (b.sort ? 1 : 0) || a.near - b.near); let n = 0, s = 0; for (const r of out) r.mark = r.sort ? String.fromCharCode(97 + (s++ % 26)) : String(++n); return { list: out, of };
}

/** Labels where they cover neither each other nor a small thing: inside a region that is large enough, else beside it with a line. boxes: { x, y, w, h, spot: [x, y], rect: [x0, y0, x1, y1] }. */
export function arrange(labels, W, H, taken = []) {
  const put = [...taken], hit = (a, b, m = 1) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
  for (const l of labels) {
    const [sx, sy] = l.spot, [x0, y0, x1, y1] = l.rect, tries = []; if (l.r?.sort || l.room > Math.max(l.h, l.w * 0.45)) tries.push([sx - l.w / 2, sy - l.h / 2, 0]); const mx = (x0 + x1) / 2 - l.w / 2;
    if (!l.r?.sort) tries.push([mx, y0 - l.h - 3, 1], [mx, y1 + 3, 2], [x1 + 4, sy - l.h / 2, 3], [x0 - l.w - 4, sy - l.h / 2, 3]); for (let r = 1; r < (l.r?.sort ? 5 : 9); r++) for (let a = 0; a < 12; a++) tries.push([sx - l.w / 2 + Math.sin(a / 12 * 2 * Math.PI) * r * 26, sy - l.h / 2 - Math.cos(a / 12 * 2 * Math.PI) * r * 17, 4 + r]);
    let best = null, least = Infinity; for (const [x, y, c] of tries) { const q = { x: Math.max(1, Math.min(W - l.w - 1, x)), y: Math.max(1, Math.min(H - l.h - 1, y)), w: l.w, h: l.h }; if (put.some((p) => hit(q, p))) continue; let cost = c; for (const o of labels) if (o !== l && o.small && hit(q, { x: o.rect[0], y: o.rect[1], w: o.rect[2] - o.rect[0], h: o.rect[3] - o.rect[1] }, 0)) cost += 3; if (l.small && c && hit(q, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, 0)) cost += 4; if (cost < least) { least = cost; best = q; } }
    l.at = best; if (best) put.push(best);
  }
  return labels;
}

const color = (i, l = 62) => `hsl(${(i * 137.508 + 8) % 360} 95% ${l}%)`, rgbOf = (i) => { const c = new THREE.Color().setHSL(((i * 137.508 + 8) % 360) / 360, 0.95, 0.62, THREE.SRGBColorSpace).convertLinearToSRGB(); return [c.r * 255, c.g * 255, c.b * 255]; };
const SIDES = ["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"], heading = (t) => SIDES[Math.round((((t % 360) + 360) % 360) / 45) % 8];

/** Draws the marks over the picture that stands there now. → { text, clear() } */
export function mark(view, ui, { focus = null, above = false, most = 26 } = {}) {
  const W = innerWidth, H = innerHeight; // words on the screen are not in the world
  const screen = []; if (ui.style.display !== "none") for (const e of ui.children) { const b = e.getBoundingClientRect(), t = e.textContent.trim(); if (!t || !b.width || getComputedStyle(e).display === "none") continue; screen.push({ x: b.left, y: b.top, w: b.width, h: b.height, t }); }
  const g = view.game, C = view.camera, eye = C.position, F = focus ? g.one(focus) : null, S = scan(view, W, H, F), { list, of } = regions(S, { eye, least: (W * H) / 9000, player: g.player, taken: screen }), { id, at } = S;
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H, className: "marks" }); canvas.style.cssText = "position:fixed;left:0;top:0;pointer-events:none"; document.body.append(canvas); const c = canvas.getContext("2d"), img = c.createImageData(W, H), d = img.data, things = list.filter((r) => !r.sort), T = new Map(things.map((r, i) => [r, rgbOf(i)]));
  const top = (r) => (r ? r.group ?? r : null), foot = g.player && !view.free ? g.player.pos : eye, ring = (i) => { const l = Math.hypot(at[i * 3] - foot.x, at[i * 3 + 2] - foot.z); let k = 0; while (k < RINGS.length && l > RINGS[k]) k++; return k; }, rings = RINGS.map(() => null), flat = (r) => r?.sort && /^(ground|floor|water|top)/.test(r.name), aside = F ? (r) => r?.e !== F : () => false;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = of[id[i]], j = i * 4; let edge = false, other = null; for (const k of [x + 1 < W ? i + 1 : i, y + 1 < H ? i + W : i, x ? i - 1 : i, y ? i - W : i]) if (of[id[k]] !== a) { edge = true; other = of[id[k]]; if (top(other) && T.has(top(other))) break; } const m = T.get(top(a));
    if (m && !aside(a)) { d[j] = m[0]; d[j + 1] = m[1]; d[j + 2] = m[2]; d[j + 3] = edge ? 255 : a.group ? 20 : 58; } else if (m) { if (edge) { d[j] = d[j + 1] = d[j + 2] = 200; d[j + 3] = 120; } } else if (edge) { const o = T.has(top(other)); d[j + 3] = o ? 170 : 0; if (!o) { d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = (x + y) % 6 < 3 ? 200 : 0; } }
    if (!above && !F && flat(a) && x + 1 < W && y + 1 < H && !edge) { const k = ring(i), l = flat(of[id[i + W]]) ? ring(i + W) : k, q = flat(of[id[i + 1]]) ? ring(i + 1) : k; if (k !== l || k !== q) { d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = x % 8 < 5 ? 190 : 0; const n = Math.min(k, l, q); if (!rings[n] || Math.abs(x - W * 0.5) < Math.abs(rings[n][0] - W * 0.5)) rings[n] = [x, y]; } }
  }
  const coords = []; if (above) { // lines of the world's own coordinates
    let a = Infinity, b = -Infinity; for (const [x, y] of [[0.1, 0.5], [0.9, 0.5]]) { const q = new THREE.Vector3(x * 2 - 1, 1 - y * 2, 0.5).unproject(C).sub(eye), s = eye.x - (q.x * (eye.y - (g.land?.at(eye.x, eye.z) ?? 0))) / q.y; a = Math.min(a, s); b = Math.max(b, s); } const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => (b - a) / s < 11) ?? 500, seen = new Set();
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x, r = of[id[i]]; if (!flat(r) || !flat(of[id[i + 1]]) || !flat(of[id[i + W]])) continue; for (const [k, n] of [[0, "x"], [2, "z"]]) { const u = Math.floor(at[i * 3 + k] / step), v = k ? Math.floor(at[(i + W) * 3 + 2] / step) : Math.floor(at[(i + 1) * 3] / step); if (u === v || Math.abs(u - v) > 1) continue; const j = i * 4, m = Math.max(u, v) * step; d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = (x + y) % 6 < 3 ? 130 : 0; if (!seen.has(n + m)) { seen.add(n + m); coords.push([`${n} ${m}`, x + 3, y + 8]); } } }
  }
  c.putImageData(img, 0, 0); const px = Math.max(9, Math.round(H / 42)), pad = 3; c.font = `bold ${px}px ui-monospace,Menlo,Consolas,monospace`; c.textBaseline = "middle";
  const chip = (q, t, line, fg = "#fff") => { c.fillStyle = "rgba(8,8,14,.82)"; c.fillRect(q.x, q.y, q.w, q.h); c.strokeStyle = line; c.lineWidth = 1.5; c.strokeRect(q.x + 0.5, q.y + 0.5, q.w - 1, q.h - 1); c.fillStyle = fg; c.fillText(t, q.x + pad, q.y + q.h / 2 + 0.5); }, size = (t) => ({ w: Math.ceil(c.measureText(t).width) + pad * 2, h: px + 5 });
  const ticks = []; c.fillStyle = "#fff"; for (let x = 100; x < W - 20; x += 100) { c.fillRect(x, H - 7, 1, 7); ticks.push([String(x), x + 3, H - 6]); } for (let y = 100; y < H - 20; y += 100) { c.fillRect(0, y, 7, 1); ticks.push([String(y), 9, y]); }
  // things that have no form: zones and marks
  const V = new THREE.Vector3(), project = (x, y, z) => { V.set(x, y, z).project(C); return V.z > 1 || V.z < -1 ? null : [((V.x + 1) / 2) * W, ((1 - V.y) / 2) * H]; }, inside = (p) => p && p[0] >= 0 && p[1] >= 0 && p[0] < W && p[1] < H, cover = (x, y, z) => { const p = project(x, y, z); if (!inside(p)) return null; const i = Math.floor(p[1]) * W + Math.floor(p[0]), r = of[id[i]]; return !r || r.hand ? { p, free: true } : { p, r, free: Math.hypot(at[i * 3] - eye.x, at[i * 3 + 1] - eye.y, at[i * 3 + 2] - eye.z) > Math.hypot(x - eye.x, y - eye.y, z - eye.z) - 0.35 }; };
  const unseen = [], behind = []; if (!F) for (const e of g.entities) { if (e.gone || e === g.player || e._held || !(e.def.use || e.def.opens || e.def.walk || e.def.enter || e.name !== `${e.kind}${e.id}`)) continue; if (list.some((r) => r.e === e)) continue; const bare = !e.def.info || !e.shown, q = cover(e.pos.x, e.pos.y + (bare ? 0.1 : e.tall / 2), e.pos.z); if (!q) continue; if (bare && q.free) unseen.push({ e, p: q.p }); else if (!q.free && q.r) behind.push({ e, r: top(q.r) }); }
  if (F) { let n = 0; for (const r of things) if (r.e === F) r.mark = String(++n); }
  const name = (r) => (r.part ? r.part : r.many ? `${r.kind} x${r.many}` : r.e ? (r.e === g.player ? "you" : r.around ? `around you: ${r.e.name}` : r.e.name) : r.name), shown = [...things].filter((r) => !aside(r)).sort((a, b) => (b.own ? 1 : 0) - (a.own ? 1 : 0) || b.n - a.n).slice(0, most), wide = list.filter((r) => r.sort && r.n > W * H * 0.004 && !F).slice(0, 8);
  const L = [...shown, ...wide].map((r) => { const t = `${r.mark} ${name(r)}`; return { r, t, ...size(t), spot: r.spot, room: r.top * 2, small: r.n < W * H * 0.02, rect: [r.x0, r.y0, r.x1, r.y1] }; }); for (const u of unseen.slice(0, 8)) { const t = `(${u.e.name})`; L.push({ u, t, ...size(t), spot: u.p, room: 0, small: true, rect: [u.p[0] - 5, u.p[1] - 5, u.p[0] + 5, u.p[1] + 5] }); }
  for (const l of L) if (l.r?.many) l.rect = [l.r.members[0].x0, l.r.members[0].y0, l.r.members[0].x1, l.r.members[0].y1]; L.sort((a, b) => (a.small ? 0 : 1) - (b.small ? 0 : 1) || a.w - b.w); arrange(L, W, H, screen);
  for (const l of L) { const line = l.r && T.has(l.r) ? color(things.indexOf(l.r)) : "#fff"; if (l.u) { c.setLineDash([3, 3]); c.strokeStyle = "#fff"; c.beginPath(); c.arc(...l.spot, 7, 0, 7); c.stroke(); c.setLineDash([]); } if (!l.at) continue; const q = l.at, [x, y] = l.spot; if (x < q.x || x > q.x + q.w || y < q.y || y > q.y + q.h) { const tx = Math.max(q.x, Math.min(q.x + q.w, x)), ty = Math.max(q.y, Math.min(q.y + q.h, y)); for (const [s, o] of [[4, "rgba(8,8,14,.8)"], [1.5, line]]) { c.strokeStyle = o; c.lineWidth = s; c.beginPath(); c.moveTo(tx, ty); c.lineTo(x, y); c.stroke(); } c.fillStyle = line; c.fillRect(x - 2, y - 2, 4, 4); } }
  for (const l of L) if (l.at) chip(l.at, l.t, l.r && T.has(l.r) ? color(things.indexOf(l.r)) : "#cfd6e4", l.r?.sort || l.u ? "#cfd6e4" : "#fff");
  const busy = [...screen, ...L.map((l) => l.at).filter(Boolean)]; c.font = `${Math.max(9, px - 2)}px ui-monospace,Menlo,Consolas,monospace`; const small = (t, x, y) => { const w = c.measureText(t).width; if (busy.some((b) => x < b.x + b.w && b.x < x + w && y - 7 < b.y + b.h && b.y < y + 7)) return; c.lineWidth = 3; c.strokeStyle = "rgba(8,8,14,.85)"; c.strokeText(t, x, y); c.fillStyle = "#fff"; c.fillText(t, x, y); }; rings.forEach((p, i) => { if (p) small(`${RINGS[i]} m`, p[0] + 4, p[1] - 6); }); for (const t of [...ticks, ...coords]) small(...t); c.setLineDash([4, 3]); c.strokeStyle = "#ffe08a"; c.lineWidth = 1; for (const s of screen) c.strokeRect(s.x + 0.5, s.y + 0.5, s.w - 1, s.h - 1); c.setLineDash([]);

  // the same in words
  const share = (r) => { const v = (100 * r.n) / (W * H); return v < 1 ? "<1%" : `${Math.round(v)}%`; }, box = (r) => `x ${r.x0}-${r.x1} y ${r.y0}-${r.y1}`, side = (r) => { const p = [r.x0 <= 1 && "left", r.x1 >= W - 2 && "right", r.y0 <= 1 && "top", r.y1 >= H - 2 && "bottom"].filter(Boolean); return p.length && !r.many ? `cut off ${p.join(" and ")}` : ""; };
  const veil = (r) => { const e = r.e, m = e?.def.info; if (!m || r.many || r.part || r.hand) return ""; const by = new Map(); let n = 0, off = 0; for (const u of [0.2, 0.5, 0.8]) for (const v of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const t of [0.3, 0.7]) { const p = g._shift(e, (m.lo[0] + (m.hi[0] - m.lo[0]) * u) * e.scale, (m.lo[2] + (m.hi[2] - m.lo[2]) * t) * e.scale), q = cover(p.x, e.pos.y + (m.lo[1] + (m.hi[1] - m.lo[1]) * v) * e.scale, p.z); if (!q) continue; n++; if (!q.free && q.r && q.r !== r) { off++; const k = name(top(q.r)); by.set(k, (by.get(k) ?? 0) + 1); } } return n > 5 && off / n > 0.15 ? `about ${Math.min(9, Math.round((off / n) * 10)) * 10}% behind ${[...by].sort((a, b) => b[1] - a[1])[0][0]}` : ""; };
  const line = (r) => { const e = r.e, use = e && (e.def.use || e.def.opens) ? `[${g.useLabel(e) ?? "use"}]${g.aim === e ? " in reach now" : ""}` : "", bits = r.hand ? ["in your hand"] : r.many ? [`the nearest ${r1(r.near)} m`] : [above ? "" : `${r1(r.near)} m`, e && !r.part ? `at (${r1(e.pos.x)}, ${r1(e.pos.z)})${Math.abs(e.pos.y) > 0.3 ? ` up ${r1(e.pos.y)}` : ""}` : "", e?.state && !r.part ? e.state : "", e?.clip && !r.part ? `clip ${e.clip}` : "", r.part ? "" : use, r.part ? "" : veil(r)]; return `  ${r.mark.padStart(2)} ${name(r)}${e && !r.many && !r.part && e !== g.player && e.name !== e.kind && !e.name.startsWith(e.kind) ? ` (${e.kind})` : ""}: ${[...bits, side(r), box(r), share(r)].filter(Boolean).join(", ")}`; };
  const sky = id.reduce((n, v) => n + (v === 0 ? 1 : 0), 0) / id.length, V2 = new THREE.Vector3(); C.getWorldDirection(V2); const out = [`MARKED: the same picture; numbers are things, letters are surfaces${F ? `; here the parts of ${F.name}` : ""}. Looking ${above ? "down, north is up" : heading(Math.atan2(V2.x, V2.z) / RAD)}. x and y are pixels from the top left, ${W} x ${H}${above ? "; dotted lines are x and z of the world in metres" : F ? "" : `; dotted lines on the ground: ${RINGS.filter((_, i) => rings[i]).join(", ") || "no"} m from ${view.free ? "the eye" : "you"}`}`];
  const told = things.filter((r) => !aside(r)); out.push(...told.slice(0, 40).map(line)); if (told.length > 40) out.push(`  and ${told.length - 40} more, farther away`); if (!told.length) out.push(F ? `  ${F.name} is not in the picture` : "  no things in the picture"); if (!F) { for (const r of list.filter((q) => q.sort)) out.push(`  ${r.mark.padStart(2)} ${name(r)}: ${share(r)}`); if (sky > 0.005) out.push(`     ${above ? "nothing" : "sky"}: ${Math.round(sky * 100)}%`); }
  if (screen.length) out.push(`  on the screen: ${screen.map((s) => `"${s.t.replace(/\s+/g, " ").slice(0, 60)}" x ${Math.round(s.x)}-${Math.round(s.x + s.w)} y ${Math.round(s.y)}-${Math.round(s.y + s.h)}`).join("; ")}`); if (unseen.length) out.push(`  there, but without a form: ${unseen.map((u) => u.e.name).join(", ")}`); if (behind.length) out.push(`  in this direction but hidden: ${behind.slice(0, 10).map((b) => `${b.e.name} behind ${name(b.r)}`).join(", ")}`);
  return { text: out.join("\n"), clear: () => canvas.remove() };
}
