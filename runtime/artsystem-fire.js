// Fire, smoke, sparks and other effects of AI Game Toolkit in a three.js world (r160 and later, WebGL2), moving, in flat pixels.
//
// An effect that hangs on a joint of a sculpt (fx NAME fire ... follow=SCULPT.JOINT) travels inside the .glb. This draws
// them: upright pictures that turn to the player, in the steps of their own ramp, hidden by what stands in front of them.
// All effects of a world are one draw call. Two torches never burn in step.
//
//   import { Fire } from "./artsystem-fire.js";
//   const fire = new Fire();
//   fire.add(gltf.scene);                     // moves with it; or { at: matrix } for one of many copies that stand still
//   px.fire = fire;                           // with artsystem-pixels.js: nothing else to do
//   fire.render(renderer, camera);            // without it: every frame, after renderer.render(scene, camera)
//   lamp.intensity = 4 * source.power;        // add() returns its sources: a light that flickers with the flame
//   source.on = false; source.play();         // put it out; let it begin again (a burst plays once each time)

import * as THREE from "three";

const V = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
/** A thing that was hidden, a candle in the player's hand say, takes its flame along. */
const shown = (q) => { for (; q; q = q.parent) if (!q.visible) return false; return true; };
const VERT = /* glsl */ `precision highp float; uniform mat4 projectionMatrix, viewMatrix; uniform vec3 eye; uniform vec3 high;
in vec3 position; in vec4 iAt; in vec4 iBox; in vec4 iTex; in vec4 iWay; out vec2 tx; flat out vec4 part;
void main() {
  vec3 to = eye - iAt.xyz; float far = length(to); to /= max(far, 1e-4); vec3 a = iWay.xyz; float along = abs(dot(a, to));
  a = normalize(mix(a, high * (dot(a, vec3(0, 1, 0)) < -.5 ? -1.0 : 1.0), smoothstep(.55, 1.0, along) * .7)); // from above a flame is still a flame
  vec3 side = normalize(cross(a, to) + 1e-5); vec2 d = (vec2(position.x, 1.0 - position.y) * iBox.xy - iBox.zw) * vec2(1, -1); float c = cos(iWay.w), s = sin(iWay.w);
  vec3 p = iAt.xyz + iAt.w * (a * (d.x * c + d.y * s) + side * (d.x * s - d.y * c)); p += to * min(.3 * iAt.w * min(iBox.x, iBox.y), .4 * far);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); tx = iTex.xy + vec2(position.x, 1.0 - position.y) * iTex.zw; part = vec4(iTex.xy, iTex.xy + iTex.zw - 1.0); }`;
const FRAG = /* glsl */ `precision highp float; uniform sampler2D map; uniform float raw; in vec2 tx; flat in vec4 part; out vec4 color;
void main() { vec4 c = texelFetch(map, ivec2(clamp(floor(tx), part.xy, part.zw)), 0); if (c.a < .5) discard; color = vec4(raw > .5 ? c.rgb : mix(c.rgb / 12.92, pow((c.rgb + .055) / 1.055, vec3(2.4)), step(.04045, c.rgb)), 1.0); }`;

export class Fire {
  /** reach: metres beyond which an effect is not drawn. */
  constructor({ reach = 70 } = {}) {
    this.reach = reach; this.sources = new Set(); this.kinds = new Map(); this.time = 0; this.last = 0; this.stats = { shown: 0 }; this.scene = new THREE.Scene(); this.room = 0;
    this.u = { eye: { value: new THREE.Vector3() }, high: { value: new THREE.Vector3(0, 1, 0) }, map: { value: null }, raw: { value: 1 } };
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.layers.enableAll(); this.scene.add(this.mesh); this.grow(64);
  }
  grow(n) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const k of ["iAt", "iBox", "iTex", "iWay"]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); this.mesh.geometry.dispose(); this.mesh.geometry = g; this.room = n; }

  /** All effects of a model. at: where a copy of it stands (Matrix4); else they follow the model itself. Returns their sources. */
  add(thing, { at } = {}) {
    const root = thing.scene ?? thing, out = []; root.updateWorldMatrix(true, true); const back = at && root.matrixWorld.clone().invert();
    root.traverse((node) => { const f = node.userData?.fx; if (!f) return; const kind = this.kind(f), s = { name: node.name, kind: f.kind, thing: root, node: at ? null : node, matrix: at ? at.clone().multiply(back).multiply(node.matrixWorld) : node.matrixWorld, sheet: kind, f, on: true, power: 1, since: null, phase: 0, position: new THREE.Vector3() };
      s.position.setFromMatrixPosition(s.matrix); const p = s.position, r = Math.sin(p.x * 12.9898 + p.y * 37.719 + p.z * 78.233 + this.sources.size * 4.1) * 43758.5453; s.phase = r - Math.floor(r); s.play = () => { s.on = true; s.since = this.time; }; this.sources.add(s); out.push(s); });
    return out; }
  /** A source, or all of a model. */
  remove(what) { for (const s of [...this.sources]) if (s === what || s.thing === (what.scene ?? what)) this.sources.delete(s); }

  kind(f) { const key = f.rows; let k = this.kinds.get(key); if (k) return k; const [w, h] = f.px, cells = new Uint8Array(w * h * f.frames * 4), ink = f.colors.map((c) => parseInt(c.slice(1), 16)); let i = 0;
    for (const [, sign, n] of f.rows.matchAll(/([.a-j])(\d*)/g)) { const end = i + (+n || 1); if (sign !== ".") { const c = ink[sign.charCodeAt(0) - 97]; for (let j = i; j < end; j++) cells.set([c >> 16, (c >> 8) & 255, c & 255, 255], j * 4); } i = end; }
    k = { w, h, frames: f.frames, cells, x: 0, y: 0, cols: 1 }; this.kinds.set(key, k); this.pack(); return k; }
  pack() { const W = 1024; let x = 0, y = 0, row = 0; for (const k of this.kinds.values()) { k.at = []; for (let f = 0; f < k.frames; f++) { if (x + k.w > W) { x = 0; y += row; row = 0; } k.at.push([x, y]); x += k.w; row = Math.max(row, k.h); } } const H = Math.max(1, y + row), d = new Uint8Array(W * H * 4);
    for (const k of this.kinds.values()) k.at.forEach(([X, Y], f) => { for (let r = 0; r < k.h; r++) d.set(k.cells.subarray((f * k.h + r) * k.w * 4, (f * k.h + r + 1) * k.w * 4), ((Y + r) * W + X) * 4); });
    this.u.map.value?.dispose(); const t = new THREE.DataTexture(d, W, H); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; this.u.map.value = t; }

  /** Draws them over the picture of the world, whose depth is still there. dt: seconds; left out, the clock tells. */
  render(renderer, camera, target = null, dt) {
    const t = performance.now(); this.time += dt ?? Math.min(0.1, (t - (this.last || t)) / 1000); this.last = t; const E = this.u.eye.value.setFromMatrixPosition(camera.matrixWorld), F = (this.frustum ??= new THREE.Frustum()).setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)), ball = (this.ball ??= new THREE.Sphere()); this.u.high.value.setFromMatrixColumn(camera.matrixWorld, 1); if (this.sources.size > this.room) this.grow(this.sources.size * 2);
    const { iAt, iBox, iTex, iWay } = this.mesh.geometry.attributes; let n = 0;
    for (const s of this.sources) { if (s.node && !shown(s.node)) { s.power = 0; continue; } const f = s.f, age = s.since === null ? this.time + s.phase * 97 : this.time - s.since, tick = Math.floor(age * f.fps); if (s.node) s.position.setFromMatrixPosition(s.matrix); s.power = !s.on ? 0 : f.kind === "burst" ? Math.max(0, 1.3 * (1 - tick / f.frames)) : 1 + 0.1 * Math.sin(age * 11.3) + 0.08 * Math.sin(age * 17.9 + 1.3); if (!s.on || (f.kind === "burst" && s.since !== null && tick >= f.frames)) continue;
      const e = s.matrix.elements, k = Math.hypot(e[4], e[5], e[6]); ball.center.copy(s.position); ball.radius = k * Math.max(...f.size); if (E.distanceToSquared(s.position) > this.reach ** 2 || !F.intersectsSphere(ball)) continue;
      iAt.setXYZW(n, s.position.x, s.position.y, s.position.z, k); iBox.setXYZW(n, f.size[0], f.size[1], f.origin[0], f.origin[1]); const c = s.sheet.at[tick % f.frames]; iTex.setXYZW(n, c[0], c[1], s.sheet.w, s.sheet.h); if (f.axis) V.fromArray(f.axis).transformDirection(s.matrix); else V.copy(UP).multiplyScalar(Math.sin(f.turn) < -0.5 ? -1 : 1); iWay.setXYZW(n, V.x, V.y, V.z, f.turn); n++; }
    this.stats.shown = n; if (!n) return; for (const a of [iAt, iBox, iTex, iWay]) { a.clearUpdateRanges?.(); a.addUpdateRange?.(0, n * 4); a.needsUpdate = true; } this.mesh.geometry.instanceCount = n; this.u.raw.value = target === null ? 1 : 0; const auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(target); renderer.render(this.scene, camera); renderer.autoClear = auto; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.u.map.value?.dispose(); this.sources.clear(); this.kinds.clear(); }
}
