// 3D pixels for three.js (r160 and later, WebGL2). No voxels: the scene stays a scene of light meshes.
//
// It is drawn from a point in the world that stands still (the probe), into a cube of N x N pixels a side. Every pixel
// of that cube goes back into the world as a small tile, lying on the surface it came from, and the player looks at the
// tiles. The cube does not turn with the head and the probe only moves in steps, so pixels keep their place on walls and
// their steps along outlines, instead of crawling.
// Models with ink materials (artsystem-ink.js) keep the exact colors of their ramps and get a drawn line around them.
//
//   import { Pixels } from "./artsystem-pixels.js";
//   const px = new Pixels(renderer, scene, camera, { rows: 180 });
//   px.moving(wolf);                 // what moves or plays clips; everything else counts as standing still
//   function frame() { ...; px.render(); }
//
// What keeps it cheap: standing things are drawn again only one cube side a frame, moving things only on the sides and
// tiles they touch, sides and tiles out of sight not at all; all tiles of a layer are one draw call; colors, outlines
// and slopes are worked out once per pixel of the cube, not per frame and corner.

import * as THREE from "three";

const T = 16, MOVES = 30, V = (x, y, z) => new THREE.Vector3(x, y, z);
const SIDES = [[V(1, 0, 0), V(0, 1, 0)], [V(-1, 0, 0), V(0, 1, 0)], [V(0, 1, 0), V(0, 0, 1)], [V(0, -1, 0), V(0, 0, 1)], [V(0, 0, 1), V(0, 1, 0)], [V(0, 0, -1), V(0, 1, 0)]].map(([f, u]) => ({ f, u, r: f.clone().cross(u) }));

// one place decides what color a pixel gets: light in steps, dots where two tones meet, dark outlines, the palette
const TONE = /* glsl */ `uniform highp sampler3D pxLut; uniform vec4 pxLook; uniform vec2 pxMore; // steps, dither, outline, exposure; palette on, ink
vec3 toLab(vec3 c) { vec3 l = pow(max(mat3(.4122214708, .2119034982, .0883024619, .5363325363, .6806995451, .2817188376, .0514459929, .1073969566, .6299787005) * c, 0.0), vec3(1.0 / 3.0)); return mat3(.2104542553, 1.9779984951, .0259040371, .7936177850, -2.4285922050, .7827717662, -.0040720468, .4505937099, -.8086757660) * l; }
vec3 toRgb(vec3 c) { vec3 l = mat3(1.0, 1.0, 1.0, .3963377774, -.1055613458, -.0894841775, .2158037573, -.0638541728, -1.2914855480) * c; l = l * l * l; return mat3(4.0767416621, -1.2684380046, -.0041960863, -3.3077115913, 2.6097574011, -.7034186147, .2309699292, -.3413193965, 1.7076147010) * l; }
vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - .055, step(.0031308, c)); }
vec3 pixelTone(vec3 lin, ivec2 p, bool dots, bool edge) {
  vec3 k = toLab(max(lin * pxLook.w, 0.0)); if (k.x > 1.0) k /= k.x;
  if (pxLook.x > 0.0) { ivec2 m = p & 3; int e = ((m.x ^ m.y) & 1) * 8 + (m.y & 1) * 4 + ((m.x ^ m.y) >> 1) * 2 + (m.y >> 1); float o = (float(e) + .5) / 16.0 - .5, x = k.x * pxLook.x, w = dots ? pxLook.y * .8 : 0.0;
    float L = (floor(x) + step(.5, clamp((fract(x) - .5) / max(w, .001) + .5, 0.0, 1.0) + o * .98 * step(.001, w))) / pxLook.x; k.yz *= k.x > .001 ? mix(1.0, L / k.x, .6) : 1.0; k.x = L; }
  if (edge) k = mix(k, vec3(k.x * .45, k.yz * .7 + vec2(.004, pxMore.y)), pxLook.z);
  vec3 g = srgb(toRgb(k)); if (pxMore.x > .5) g = texelFetch(pxLut, ivec3(g * 31.0 + .5), 0).rgb; return g;
}
vec3 pixelLin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
`;
const RESOLVE = /* glsl */ `precision highp float;
uniform sampler2D tColor, tDepth; uniform ivec2 off; uniform float n, near, far, sky; uniform vec3 pxLine; uniform vec4 rim; // color of the line; the part of the picture that was drawn
${TONE}
layout(location = 0) out vec4 oColor; layout(location = 1) out vec4 oForm;
float Q(ivec2 p) { return (1.0 - texelFetch(tDepth, clamp(p, ivec2(0), textureSize(tDepth, 0) - 1), 0).r * (far - near) / far) / near; }
// the slope of the surface here: the side that changes less; a steep one counts only if both sides agree, else it is a jump
float slope(float a, float b, float q) { float s = abs(a) < abs(b) ? a : b; return abs(s) > .035 * q && abs(a - b) > .6 * abs(s) ? 0.0 : s; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) - off; vec4 c = texelFetch(tColor, p, 0); float d = texelFetch(tDepth, p, 0).r;
  if (d >= 1.0 && sky < .5 && pxLook.z > 0.0) { // beside a thing that moves: the line around it lies in the air next to it, so thin things stay as thick as they are
    float m = 0.0; vec3 by = vec3(0.0); for (int k = 0; k < 4; k++) { ivec2 o = p + ivec2(k == 0 ? 1 : k == 1 ? -1 : 0, k == 2 ? 1 : k == 3 ? -1 : 0); if (float(o.x) < rim.x || float(o.y) < rim.y || float(o.x) >= rim.z || float(o.y) >= rim.w) continue; if (texelFetch(tColor, o, 0).a > 1.5) { m = max(m, Q(o)); by = max(by, texelFetch(tColor, o, 0).rgb); } }
    if (m <= 0.0) discard; oColor = vec4(pxLine * min(1.0, .12 + 1.6 * max(by.r, max(by.g, by.b))), 1.0); oForm = vec4(m * .997, 0.0, 0.0, 0.0); return; }
  if (d >= 1.0) { if (sky < .5) discard; } // nothing there; a sky still needs its pixels, or it would show between the steps of an outline
  float q = Q(p), l = Q(p - ivec2(1, 0)), r = Q(p + ivec2(1, 0)), b = Q(p - ivec2(0, 1)), t = Q(p + ivec2(0, 1));
  vec2 s = d >= 1.0 ? vec2(0) : vec2(slope(r - q, q - l, q), slope(t - q, q - b, q)); // 1/depth is straight on a plane, so the tile lies in its wall
  s = clamp(s, -.3 * q, .3 * q);
  float far4 = d >= 1.0 ? 0.0 : max(max(q - s.x - l, q + s.x - r), max(q - s.y - b, q + s.y - t)); vec3 g;
  if (c.a > 1.5) { // ink: its tones are chosen already. What lies behind an edge goes dark, as a pixel artist draws it
    vec4 f = vec4(l > 0.0 ? l - q + s.x : 0.0, r > 0.0 ? r - q - s.x : 0.0, b > 0.0 ? b - q + s.y : 0.0, t > 0.0 ? t - q - s.y : 0.0); float w = max(max(f.x, f.y), max(f.z, f.w)) / q * n * .5, k = w > 7.0 ? .45 : w > 3.2 ? .68 : 1.0;
    if (sky > .5 && far4 > .1 * q) k = min(k, 1.0 - .55 * pxLook.z); k = mix(1.0, k, min(1.0, pxLook.z * 1.34)); g = srgb(c.rgb) * k + pxLine * (1.0 - k) * .6; if (pxMore.x > .5) g = texelFetch(pxLut, ivec3(g * 31.0 + .5), 0).rgb; }
  else g = pixelTone(c.rgb, p, d < 1.0, far4 > .1 * q);
  oColor = vec4(g, 1.0); oForm = vec4(q, s, 0.0);
}`;
// how near the nearest thing in each block of a side is, in 254 steps: what is far away needs fewer tiles beyond the edge of the view
const NEAREST = /* glsl */ `precision highp float; uniform sampler2D tForm; uniform ivec2 off; uniform float near, far; out vec4 o;
void main() { ivec2 b = ivec2(gl_FragCoord.xy) * ${T} + off; float q = 0.0; for (int y = 0; y < ${T}; y++) for (int x = 0; x < ${T}; x++) { vec3 g = texelFetch(tForm, b + ivec2(x, y), 0).xyz; q = max(q, g.x + .52 * (abs(g.y) + abs(g.z))); }
  o = vec4(q <= 0.0 ? 1.0 : floor(clamp(log(1.0 / (q * near)) / log(far / near), 0.0, 1.0) * 254.0) / 255.0, 0, 0, 1); }`;
const TILE_V = /* glsl */ `precision highp float; precision highp int;
in vec4 position; in vec3 tile; uniform sampler2D tColor, tForm; uniform mat4 view; uniform vec3 origin; uniform vec3 F[6], R[6], U[6]; uniform float n, shown, nearer; flat out vec3 vC;
void main() {
  ivec2 a = ivec2(tile.xy * ${T}.0 + position.xy); vec4 c = texelFetch(tColor, a, 0);
  if (c.a < .5 || (shown < 1.0 && fract(52.9829189 * fract(dot(vec2(a), vec2(.06711056, .00583715)))) > shown)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 g = texelFetch(tForm, a, 0); vec2 k = (position.zw - .5) * 1.04; float q = max(g.x + dot(k, g.yz), g.x * .3); int f = int(tile.z);
  vec2 s = (vec2(a) - vec2(float(f % 3), float(f / 3)) * n + .5 + k) / n * 2.0 - 1.0;
  gl_Position = view * vec4(origin + (F[f] + R[f] * s.x + U[f] * s.y) / q, 1.0);
  gl_Position.z -= nearer * gl_Position.w; vC = c.rgb;
}`;
const TILE_F = /* glsl */ `precision mediump float; flat in vec3 vC; out vec4 o; uniform float raw;
void main() { o = vec4(raw > .5 ? vC : mix(vC / 12.92, pow((vC + .055) / 1.055, vec3(2.4)), step(.04045, vC)), 1.0); }`;
const FLAT_V = `void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;

// The plain meshes drawn after the tiles and a hair behind them. A place the probe saw is the business of its tiles, also where they round an
// outline off; a place that something hid from the probe has no tiles, and is drawn as it is.
const FILL_V = /* glsl */ `#include <project_vertex>
pxAt = mvPosition.xyz; if (pxMode > .5) { gl_Position = projectionMatrix * vec4(mvPosition.xyz * 1.012, 1.0); }`;
const FILL_F = /* glsl */ `void main() { ivec2 pxT = ivec2(0); if (pxMode > .5) { vec3 d = (pxCam * vec4(pxAt, 1.0)).xyz - pxFrom, a = abs(d); int f = a.x >= a.y && a.x >= a.z ? (d.x > 0.0 ? 0 : 1) : a.y >= a.z ? (d.y > 0.0 ? 2 : 3) : (d.z > 0.0 ? 4 : 5); float w = max(a.x, max(a.y, a.z));
  vec2 u = vec2(dot(d, pxR[f]), dot(d, pxU[f])) / w * .5 + .5; pxT = ivec2(clamp(u * pxN, vec2(0), vec2(pxN - 1.0))) + ivec2(f % 3, f / 3) * int(pxN);
  if (texelFetch(pxC, pxT, 0).a < .5 || texelFetch(pxG, pxT, 0).x * w < .94) discard; }`;

const P3 = new THREE.Vector3(), bones = (list, box) => { box.makeEmpty(); for (const b of list) box.expandByPoint(P3.setFromMatrixPosition(b.matrixWorld)); return box; };
const TAUGHT = new WeakMap(); let made = 0; // materials and what they were before

/** Nearest color of a palette for each of 32 x 32 x 32 colors, judged as the eye does. */
function lutOf(colors) {
  const lab = (r, g, b) => { [r, g, b] = [r, g, b].map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
  const P = colors.map((c) => { const v = parseInt(String(c).replace("#", ""), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }), L = P.map((p) => lab(p[0] / 255, p[1] / 255, p[2] / 255)), d = new Uint8Array(32 ** 3 * 4);
  for (let b = 0, i = 0; b < 32; b++) for (let g = 0; g < 32; g++) for (let r = 0; r < 32; r++, i += 4) { const q = lab(r / 31, g / 31, b / 31); let best = 0, e = 1e9; L.forEach((l, k) => { const v = (l[0] - q[0]) ** 2 * 1.4 + (l[1] - q[1]) ** 2 + (l[2] - q[2]) ** 2; if (v < e) { e = v; best = k; } }); d.set([...P[best], 255], i); }
  const t = new THREE.Data3DTexture(d, 32, 32, 32); t.needsUpdate = true; return t;
}

export class Pixels {
  /** rows: pixels over the height of the screen. cell: how far the probe steps, in metres. refresh: sides of the cube with
   *  standing things drawn again per frame (0: only when px.touch() says that something changed). steps: levels of light.
   *  dither 0..1, outline 0..1, palette: ["#rrggbb", ...] keeps every pixel to these colors. */
  constructor(renderer, scene, camera, o = {}) {
    Object.assign(this, { renderer, scene, camera, rows: 180, cell: 0.8, fade: 0.18, refresh: 1, steps: 14, dither: 0, outline: 0.75, exposure: 1, shadows: 1, near: 0.04, far: 400, fill: true, hand: null, line: "#1c1426", ...o });
    this.dyn = []; this.taught = new Set(); this.id = made++; this.frame = 0; this.stats = {}; this.last = performance.now();
    const v4 = new THREE.Vector4(), v2 = new THREE.Vector2(0, -0.02); this.lut = lutOf(o.palette ?? ["#000000"]); this.look = { pxLut: { value: this.lut }, pxLook: { value: v4 }, pxMore: { value: v2 } };
    this.own = { ...this.look, pxMode: { value: 0 }, pxCam: { value: camera.matrixWorld }, pxFrom: { value: V(0, 0, 0) }, pxN: { value: 1 }, pxC: { value: null }, pxG: { value: null }, pxR: { value: SIDES.map((s) => s.r) }, pxU: { value: SIDES.map((s) => s.u) } };
    const quad = new THREE.BufferGeometry(); quad.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    const raw = (vertexShader, fragmentShader, uniforms, more = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, toneMapped: false, ...more }), u = (q) => Object.fromEntries(Object.entries(q).map(([k, value]) => [k, { value }]));
    this.resolve = new THREE.Mesh(quad, raw(FLAT_V, RESOLVE, { ...u({ tColor: null, tDepth: null, off: new THREE.Vector2(), n: 0, near: 0, far: 0, sky: 0, pxLine: new THREE.Color(0, 0, 0), rim: new THREE.Vector4(0, 0, 1e5, 1e5) }), ...this.look }, { depthTest: false, depthWrite: false })); this.resolve.frustumCulled = false;
    this.deep = new THREE.Mesh(quad, raw(FLAT_V, NEAREST, u({ tForm: null, off: new THREE.Vector2(), near: 0, far: 0 }), { depthTest: false, depthWrite: false })); this.deep.frustumCulled = false; this.depths = new THREE.Scene(); this.depths.add(this.deep);
    this.flat = new THREE.Scene(); this.flat.add(this.resolve); this.stage = new THREE.Scene(); this.eye = new THREE.PerspectiveCamera(90, 1, this.near, this.far); this.none = new THREE.Camera();
    const q = [], ix = []; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = q.length / 4; q.push(x, y, 0, 0, x, y, 1, 0, x, y, 1, 1, x, y, 0, 1); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); } const corners = new THREE.BufferAttribute(new Uint8Array(q), 4), index = new THREE.BufferAttribute(new Uint16Array(ix), 1);
    this.layer = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", corners); g.setIndex(index); g.instanceCount = 0;
      const m = new THREE.Mesh(g, raw(TILE_V, TILE_F, { ...u({ tColor: null, tForm: null, view: new THREE.Matrix4(), origin: V(0, 0, 0), n: 0, shown: 1, nearer: 0, raw: 0 }), F: { value: SIDES.map((s) => s.f) }, R: { value: SIDES.map((s) => s.r) }, U: { value: SIDES.map((s) => s.u) } })); m.frustumCulled = false; m.visible = false; this.stage.add(m); return { mesh: m, u: m.material.uniforms, done: new Uint8Array(6), origin: V(0, 0, 0), rt: null, start: null, turn: 0 }; };
    this.now = this.layer(); this.next = this.layer(); this.mov = this.layer(); this.state = "start";
    const show = new THREE.Mesh(quad, raw(FLAT_V, `precision highp float; uniform sampler2D t; uniform vec2 size; uniform float raw; out vec4 o; void main() { vec4 c = texelFetch(t, ivec2(gl_FragCoord.xy / size * vec2(textureSize(t, 0))), 0); if (c.a < .5) discard; o = vec4(raw > .5 ? c.rgb : mix(c.rgb / 12.92, pow((c.rgb + .055) / 1.055, vec3(2.4)), step(.04045, c.rgb)), 1.0); }`, u({ t: null, size: new THREE.Vector2(), raw: 0 }), { depthTest: false, depthWrite: false })); show.frustumCulled = false; this.show = show; this.over = new THREE.Scene(); this.over.add(show);
    this.adopt(scene);
  }
  /** Lights reach both layers, materials learn to fill the gaps between tiles. Called again by touch() and moving(). */
  adopt(root) {
    root.traverse((q) => { if (q.isLight) q.layers.enableAll(); if (!q.isMesh) return; for (const m of [q.material].flat()) { const had = TAUGHT.get(m); if (had?.own === this.own || m.isRawShaderMaterial || (m.isShaderMaterial && !m.vertexShader.includes("<project_vertex>"))) continue; const was = had?.was ?? m.onBeforeCompile, key = had?.key ?? m.customProgramCacheKey(); TAUGHT.set(m, { own: this.own, was, key }); this.taught.add(m);
      m.onBeforeCompile = (s, R) => { was.call(m, s, R); if (!/#include <project_vertex>/.test(s.vertexShader) || !/#include <opaque_fragment>/.test(s.fragmentShader)) return; Object.assign(s.uniforms, this.own); s.vertexShader = `varying vec3 pxAt; uniform float pxMode;\n${s.vertexShader.replace("#include <project_vertex>", FILL_V)}`;
        s.fragmentShader = `varying vec3 pxAt; uniform float pxMode, pxN; uniform mat4 pxCam; uniform vec3 pxFrom, pxR[6], pxU[6]; uniform sampler2D pxC, pxG;\n${TONE}${s.fragmentShader.replace("void main() {", FILL_F).replace("#include <opaque_fragment>", "#include <opaque_fragment>\n" + (m.isInk ? "gl_FragColor.a = pxMode > .5 ? 1.0 : 2.0;" : "if (pxMode > .5) gl_FragColor.rgb = pixelLin(pixelTone(gl_FragColor.rgb, pxT, true, false));"))}`; if (m.isInk) { m.uniforms.inkTexels.value = 0; } };
      m.customProgramCacheKey = () => `${key}|pixels${this.id}`; m.needsUpdate = true; } });
  }
  /** Things that move, bend or play clips. Their size is followed by their bones and parts. */
  moving(obj) {
    obj.updateWorldMatrix(true, true); this.adopt(obj); const parts = [], a = new THREE.Box3(), b = new THREE.Box3();
    obj.traverse((q) => { if (!q.isLight) q.layers.set(MOVES); if (!q.geometry) return;
      if (q.isSkinnedMesh) { q.frustumCulled = false; if (parts.some((p) => p.bones === q.skeleton.bones)) return; a.setFromObject(q, true); bones(q.skeleton.bones, b); parts.push({ bones: q.skeleton.bones, more: 1.1 * Math.max(0.05, b.min.x - a.min.x, b.min.y - a.min.y, b.min.z - a.min.z, a.max.x - b.max.x, a.max.y - b.max.y, a.max.z - b.max.z) }); }
      else { if (!q.geometry.boundingBox) q.geometry.computeBoundingBox(); parts.push({ mesh: q, box: q.geometry.boundingBox }); } });
    this.dyn.push({ obj, parts }); this.touch(); return obj;
  }
  /** Something that stood still has changed or gone. */
  touch() { this.adopt(this.scene); this.fresh(this.now); this.fresh(this.next); }
  /** Nothing drawn from here yet, and nothing known about how far things are. */
  fresh(l) { l.done.fill(0); l.start?.fill(this.near); l.turn++; }
  remove(obj) { this.dyn = this.dyn.filter((d) => d.obj !== obj); this.touch(); }
  /** Gives everything back: the memory, and the materials as they were. */
  dispose() { for (const m of this.taught) { const h = TAUGHT.get(m); if (h?.own !== this.own) continue; m.onBeforeCompile = h.was; delete m.customProgramCacheKey; TAUGHT.delete(m); m.needsUpdate = true; } this.deep.material.dispose(); this.resolve.material.dispose(); this.show.material.dispose(); for (const l of [this.now, this.next, this.mov]) { l.rt?.dispose(); l.small?.forEach((s) => s.rt.dispose()); l.mesh.geometry.dispose(); l.mesh.material.dispose(); } this.raw?.dispose(); this.handRaw?.dispose(); this.handRt?.dispose(); this.lut.dispose(); }

  size() {
    const tan = Math.tan((this.camera.fov * Math.PI) / 360) / this.camera.zoom, n = Math.max(64, Math.min(1360, Math.round(this.rows / tan / T) * T)); if (n === this.n) return; this.n = n; this.raw?.dispose();
    this.raw = this.target(n, n, false); for (const l of [this.now, this.next, this.mov]) { l.rt?.dispose(); l.small?.forEach((s) => s.rt.dispose()); l.rt = this.target(n * 3, n * 2, true); l.u.tColor.value = l.rt.textures[0]; l.u.tForm.value = l.rt.textures[1]; l.u.n.value = n; l.start = new Float32Array((6 * n * n) / T / T); l.small = Array.from({ length: 6 }, () => ({ rt: new THREE.WebGLRenderTarget(n / T, n / T, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }), busy: false, bytes: new Uint8Array((n / T) ** 2 * 4) })); this.fresh(l); const a = new THREE.InstancedBufferAttribute(new Float32Array(((6 * n * n) / T / T) * 3), 3); a.setUsage(THREE.DynamicDrawUsage); l.mesh.geometry.setAttribute("tile", a); }
  }
  target(w, h, two) { const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }; if (!two) return new THREE.WebGLRenderTarget(w, h, { ...near, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); const rt = new THREE.WebGLRenderTarget(w, h, { ...near, count: 2, depthBuffer: false }); rt.textures[1].type = THREE.HalfFloatType; return rt; }

  /** One side of the cube: the scene, then its colors, outlines and slopes. rect: [x0, y0, x1, y1] in pixels. */
  side(l, f, layer, rect) {
    const R = this.renderer, n = this.n, s = SIDES[f], e = this.eye; e.near = this.near; e.far = this.far; e.updateProjectionMatrix(); e.position.copy(l.origin); e.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(s.r, s.u, s.f.clone().negate())); e.layers.set(layer); e.updateMatrixWorld(true);
    const bg = this.scene.background, fog = this.scene.fog; if (layer === MOVES) this.scene.background = null; void fog;
    this.raw.scissorTest = !!rect; if (rect) this.raw.scissor.set(rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]); else this.raw.scissor.set(0, 0, n, n);
    R.setRenderTarget(this.raw); R.setClearColor(0, 0); R.clear(); R.render(this.scene, e); this.scene.background = bg; this.note();
    const ox = (f % 3) * n, oy = Math.floor(f / 3) * n, [x0, y0, x1, y1] = rect ?? [0, 0, n, n]; l.rt.viewport.set(ox, oy, n, n); l.rt.scissorTest = true; l.rt.scissor.set(ox + x0, oy + y0, x1 - x0, y1 - y0); this.finish(this.raw, l.rt, ox, oy, e, layer !== MOVES && !!bg, rect);
    l.done[f] = 1; this.stats.sides++; if (layer !== MOVES) this.measure(l, f, ox, oy);
  }
  measure(l, f, ox, oy) {
    const R = this.renderer, s = l.small[f], u = this.deep.material.uniforms, m = this.n / T, turn = l.turn, start = l.start, near = this.near, far = this.far, empty = this.scene.background ? far : 0; if (s.busy || !R.readRenderTargetPixelsAsync) return; s.busy = true;
    u.tForm.value = l.rt.textures[1]; u.off.value.set(ox, oy); u.near.value = near; u.far.value = far; R.setRenderTarget(s.rt); R.render(this.depths, this.none); this.note();
    R.readRenderTargetPixelsAsync(s.rt, 0, 0, m, m, s.bytes).then((b) => { if (l.turn === turn && l.start === start) for (let i = 0; i < m * m; i++) start[f * m * m + i] = b[i * 4] === 255 ? empty : near * (far / near) ** (b[i * 4] / 254); }).catch(() => {}).finally(() => { s.busy = false; });
  }
  finish(from, to, ox, oy, e, sky, rect) { const u = this.resolve.material.uniforms, R = this.renderer; u.tColor.value = from.texture; u.tDepth.value = from.depthTexture; u.off.value.set(ox, oy); u.near.value = e.near; u.far.value = e.far; u.sky.value = sky ? 1 : 0; const c = parseInt(this.line.slice(1), 16); u.pxLine.value.setRGB(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, THREE.LinearSRGBColorSpace); if (rect) u.rim.value.set(...rect); else u.rim.value.set(0, 0, 1e5, 1e5); R.setRenderTarget(to); R.setClearColor(0, 0); R.clear(); R.render(this.flat, this.none); this.note(); }
  note() { this.stats.calls += this.renderer.info.render.calls; this.stats.tris += this.renderer.info.render.triangles; }

  /** Tiles the player may see. A tile is a beam from the probe: it is out of sight when all of it lies behind one plane of the view. */
  sight(l) {
    const g = l.mesh.geometry, a = g.attributes.tile, d = a.array, m = this.n / T, w = m + 1, O = l.origin, P = this.planes, per = l.per ??= new Uint16Array(6), start = l.start, C = this.dots?.length === w * w * 5 ? this.dots : (this.dots = new Float32Array(w * w * 5)), H = [0, 1, 2, 3, 4].map((k) => P[k].normal.dot(O) + P[k].constant); const box = (l.box ??= new Int16Array(24)); let c = 0; per.fill(0);
    for (let f = 0; f < 6; f++) { const s = SIDES[f], first = c, base = f * m * m, fx = (f % 3) * m, fy = Math.floor(f / 3) * m; let gone = false, bx0 = m, by0 = m, bx1 = 0, by1 = 0;
      for (let k = 0; k < 5; k++) { const N = P[k].normal, F = N.dot(s.f), A = (N.dot(s.r) * 2) / m, B = (N.dot(s.u) * 2) / m, v = F + (Math.abs(A) + Math.abs(B)) * m * 0.5; if (v <= 0 && H[k] + v * this.near < 0) { gone = true; break; } for (let y = 0; y < w; y++) for (let x = 0, i = y * w * 5 + k, e = F + A * (x - m / 2) + B * (y - m / 2); x < w; x++, i += 5, e += A) C[i] = e; }
      if (gone) continue;
      for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const z = start[base + y * m + x]; if (z <= 0) continue; const i = (y * w + x) * 5, j = i + w * 5; let out = false;
        for (let k = 0; k < 5; k++) { let v = C[i + k]; if (C[i + 5 + k] > v) v = C[i + 5 + k]; if (C[j + k] > v) v = C[j + k]; if (C[j + 5 + k] > v) v = C[j + 5 + k]; if (v <= 0 && H[k] + v * z < 0) { out = true; break; } }
        if (!out) { d[c] = x + fx; d[c + 1] = y + fy; d[c + 2] = f; c += 3; if (x < bx0) bx0 = x; if (x >= bx1) bx1 = x + 1; if (y < by0) by0 = y; by1 = y + 1; } }
      per[f] = (c - first) / 3; box[f * 4] = bx0 * T; box[f * 4 + 1] = by0 * T; box[f * 4 + 2] = bx1 * T; box[f * 4 + 3] = by1 * T; }
    g.instanceCount = c / 3; l.mesh.visible = c > 0; a.clearUpdateRanges(); a.addUpdateRange(0, c); a.needsUpdate = true; this.stats.tiles += c / 3; return per;
  }
  /** Which tiles the moving things may cover, and from how near on. */
  touched(l) {
    const n = this.n, m = n / T, start = l.start, near = this.near, box = (this.box ??= new THREE.Box3()), one = (this.one ??= new THREE.Box3()), at = (this.at ??= Array.from({ length: 8 }, () => V(0, 0, 0))), c = V(0, 0, 0); start.fill(0);
    for (const d of this.dyn) { if (!d.obj.visible) continue; box.makeEmpty(); for (const p of d.parts) box.union(p.bones ? bones(p.bones, one).expandByScalar(p.more) : one.copy(p.box).applyMatrix4(p.mesh.matrixWorld)); if (box.isEmpty() || !this.frustum.intersectsBox(box)) continue;
      for (let i = 0; i < 8; i++) at[i].set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(l.origin);
      SIDES.forEach((s, f) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z = Infinity; const put = (p, w) => { const x = p.dot(s.r) / w, y = p.dot(s.u) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (w < z) z = w; };
        for (let i = 0; i < 8; i++) { const w = at[i].dot(s.f); if (w >= near) put(at[i], w); for (let k = 1; k < 8; k *= 2) { if (i & k) continue; const v = at[i | k].dot(s.f); if (w < near !== v < near) put(c.copy(at[i]).lerp(at[i | k], (near - w) / (v - w)), near); } } // edges that pass by the probe
        const lo = (v) => Math.max(0, Math.min(m, Math.floor(((v + 1) / 2) * m - 1.5 / T))), hi = (v) => Math.max(0, Math.min(m, Math.ceil(((v + 1) / 2) * m + 1.5 / T))); if (!(x0 < 1 && y0 < 1 && x1 > -1 && y1 > -1)) return;
        for (let y = lo(y0), Y = hi(y1), X = hi(x1); y < Y; y++) for (let x = lo(x0); x < X; x++) { const i = (f * m + y) * m + x; if (!start[i] || start[i] > z) start[i] = z; } }); }
  }

  render(target = null) {
    const R = this.renderer, cam = this.camera, scene = this.scene, t = performance.now(), dt = Math.min(0.1, (t - this.last) / 1000); this.last = t; this.frame++; this.stats = { sides: 0, tiles: 0, calls: 0, tris: 0 }; this.size();
    const keep = { auto: R.autoClear, tone: R.toneMapping, sh: R.shadowMap.autoUpdate, color: R.getClearColor(new THREE.Color()), alpha: R.getClearAlpha(), layers: cam.layers.mask, matrix: scene.matrixWorldAutoUpdate }; R.autoClear = false; R.toneMapping = THREE.NoToneMapping; R.shadowMap.autoUpdate = false;
    scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false; cam.updateMatrixWorld(); const view = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.planes = (this.frustum ??= new THREE.Frustum()).setFromProjectionMatrix(view).planes.filter((_, k) => k !== 4); const E = V(0, 0, 0).setFromMatrixPosition(cam.matrixWorld);
    this.look.pxLook.value.set(this.steps, this.dither, this.outline, this.exposure); this.look.pxMore.value.x = this.palette ? 1 : 0; this.own.pxMode.value = 0;
    // shadows once for all sides, with everything in them
    if (R.shadowMap.enabled && (this.frame === 1 || (this.shadows && this.frame % this.shadows === 0))) { this.eye.layers.enableAll(); this.eye.far = 0.05; this.eye.updateProjectionMatrix(); R.shadowMap.needsUpdate = true; R.setRenderTarget(this.raw); R.render(scene, this.eye); this.note(); }

    // the probe follows in steps, and only when the player is well past the middle between two places
    const at = V(...["x", "y", "z"].map((k) => Math.round(E[k] / this.cell) * this.cell)), off = (l) => Math.max(...["x", "y", "z"].map((k) => Math.abs(E[k] - l.origin[k])));
    if (this.state === "start" || off(this.now) > this.cell * 2.5) { this.now.origin.copy(at); this.fresh(this.now); this.state = "still"; this.next.mesh.visible = false; }
    else if (this.state === "still" && off(this.now) > this.cell * 0.62) { this.next.origin.copy(at); this.fresh(this.next); this.state = "coming"; }
    const need = (l, max) => { const per = this.sight(l); let left = max; for (const f of [0, 1, 2, 3, 4, 5].sort((a, b) => per[b] - per[a])) if (per[f] && !l.done[f] && left > 0) { this.side(l, f, 0); left--; } return per.every((v, f) => !v || l.done[f]); };
    if (this.state === "coming") { this.stats.tiles = 0; if (need(this.next, 1)) { this.state = "fading"; this.shown = 0; } else this.next.mesh.visible = false; }
    if (this.state === "fading") { this.shown += dt / this.fade; if (this.shown >= 1) { [this.now, this.next] = [this.next, this.now]; this.next.mesh.visible = false; this.state = "still"; } else need(this.next, 6); }
    const before = this.stats.sides; need(this.now, 6); if (this.refresh && before === this.stats.sides) { const seen = [0, 1, 2, 3, 4, 5].filter((f) => this.now.per[f]); for (let k = 0; k < Math.min(this.refresh, seen.length); k++) this.side(this.now, seen[(this.turn = ((this.turn ?? 0) + 1) % seen.length)], 0); }
    const M = this.mov; M.mesh.visible = false; if (this.dyn.length) { M.origin.copy(this.state === "fading" && this.shown > 0.5 ? this.next.origin : this.now.origin); M.rt.scissorTest = false; R.setRenderTarget(M.rt); R.setClearColor(0, 0); R.clear(); this.touched(M); const per = this.sight(M); for (let f = 0; f < 6; f++) if (per[f]) this.side(M, f, MOVES, M.box.subarray(f * 4, f * 4 + 4)); }

    // the tiles, then the plain meshes behind them: they show only in the slits where the probe could not look
    const bg = scene.background, plain = target === null ? 1 : 0; for (const l of [this.now, this.next, M]) { const u = l.u; u.view.value.copy(view); u.origin.value.copy(l.origin); u.raw.value = plain; u.shown.value = l === this.next ? this.shown : 1; u.nearer.value = l === this.next ? 2e-5 : 0; }
    this.stage.background = bg; if (target) { target.scissorTest = false; } R.setRenderTarget(target); R.setClearColor(keep.color, keep.alpha); R.clear(); R.render(this.stage, cam); this.note();
    if (this.fill) { const o = this.own; scene.background = null; o.pxMode.value = 1; o.pxN.value = this.n; for (const [l, layer] of [[this.now, 0], [M, MOVES]]) { if (l === M && !M.mesh.visible) continue; o.pxFrom.value.copy(l.origin); o.pxC.value = l.rt.textures[0]; o.pxG.value = l.rt.textures[1]; cam.layers.set(layer); R.render(scene, cam); this.note(); } o.pxMode.value = 0; o.pxC.value = o.pxG.value = null; scene.background = bg; cam.layers.mask = keep.layers; }
    if (this.hand) this.held(target, plain);
    R.autoClear = keep.auto; R.toneMapping = keep.tone; R.shadowMap.autoUpdate = keep.sh; R.setClearColor(keep.color, keep.alpha); scene.matrixWorldAutoUpdate = keep.matrix; return this.stats;
  }
  /** What the player holds: a scene of its own, in the space of the camera, with pixels that stay on the screen. */
  held(target, plain) {
    const R = this.renderer, c = this.camera, h = this.rows, w = Math.round(h * c.aspect), e = (this.handEye ??= new THREE.PerspectiveCamera()); if (this.handRaw?.width !== w || this.handRaw?.height !== h) { this.handRaw?.dispose(); this.handRt?.dispose(); this.handRaw = this.target(w, h, false); this.handRt = this.target(w, h, true); }
    e.fov = this.handFov ?? 55; e.aspect = c.aspect; e.near = 0.02; e.far = 10; e.layers.enableAll(); e.updateProjectionMatrix(); this.hand.matrixWorldAutoUpdate = true; R.setRenderTarget(this.handRaw); R.setClearColor(0, 0); R.clear(); R.render(this.hand, e); this.note(); this.finish(this.handRaw, this.handRt, 0, 0, e, false);
    const u = this.show.material.uniforms; u.t.value = this.handRt.textures[0]; if (target) u.size.value.set(target.width, target.height); else R.getDrawingBufferSize(u.size.value); u.raw.value = plain; R.setRenderTarget(target); R.render(this.over, this.none); this.note();
  }
}
