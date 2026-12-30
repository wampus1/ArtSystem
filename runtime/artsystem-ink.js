// The ink shader for three.js (r160 and later, WebGL2): models of AI Game Toolkit lit the way its sprites are.
//
// Usual materials darken a color by the light that is missing, which makes shadows muddy. Here the light of a pixel is
// summed up as one number and looked up in the ramp of the material, so shadows, lit sides and glints are the colors the
// author chose. How the full model slopes, how open a place is and what its pattern adds are baked per texel ("ink map").
//
//   import { ink } from "./artsystem-ink.js";
//   const gltf = await new GLTFLoader().loadAsync("beast.glb");    // exported with ink=true or pixels=true
//   await ink(gltf);                                              // its materials are ink from now on
//
// It takes the first directional light (with its shadow), ambient and hemisphere lights, and point lights with their
// colors. Costs per pixel: three reads of one texture and the shadow. No normal, roughness or environment maps.

import * as THREE from "three";

const VERTEX = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <fog_pars_vertex>
#ifndef USE_TANGENT
attribute vec4 tangent;
#endif
uniform highp sampler2D inkMap; uniform float inkFollow;
varying vec2 inkUv; varying vec3 inkN, inkT, inkP; flat varying vec4 inkSize; flat varying vec3 inkSide;
#ifdef INK_WRAP
attribute vec4 wrap; attribute vec2 den; flat varying vec4 inkWrap; varying vec2 inkDen;
#elif defined(INK_TILE)
attribute float layer; flat varying float inkLayer;
#endif
void main() {
  #ifdef INK_WRAP
  inkWrap = wrap; inkDen = den;
  #elif defined(INK_TILE)
  inkLayer = layer;
  #endif
  vec3 objectNormal = normal, inkTan = tangent.xyz;
  #include <morphinstance_vertex>
  #include <skinbase_vertex>
  #ifdef USE_SKINNING
  mat4 inkM = bindMatrixInverse * (skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * bindMatrix;
  objectNormal = mat3(inkM) * objectNormal; inkTan = mat3(inkM) * inkTan;
  #endif
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  #include <fog_vertex>
  mat3 m = mat3(modelMatrix); vec4 w = vec4(transformed, 1.0); vec3 seat = modelMatrix[3].xyz;
  #ifdef USE_INSTANCING
  m = m * mat3(instanceMatrix); w = instanceMatrix * w; seat = (modelMatrix * instanceMatrix[3]).xyz;
  #endif
  inkP = (modelMatrix * w).xyz; inkN = m * objectNormal; inkT = m * inkTan; inkUv = uv;
  int last = textureSize(inkMap, 0).y - 1; vec3 a = texelFetch(inkMap, ivec2(0, last), 0).rgb * 255.0 + .5, b = texelFetch(inkMap, ivec2(1, last), 0).rgb * 255.0 + .5;
  inkSize = vec4(floor(a.r) * 256.0 + floor(a.g), floor(b.r) * 256.0 + floor(b.g), tangent.w, inkFollow * texelFetch(inkMap, ivec2(0, last), 0).b);
  // the light on the form stands as it does for a sprite, high and to the left of who looks at the model as a whole
  vec2 e = cameraPosition.xz - seat.xz; e = length(e) > 1e-4 ? normalize(e) : vec2(0.0, 1.0); inkSide = normalize(vec3(e.y * -.54 + e.x * .59, .62, e.x * .54 + e.y * .59)); if (inkSize.w == 0.0) inkSide = vec3(.46, .83, .32); // a place: what stands still is lit from one side for all
}`;
const FRAGMENT = /* glsl */ `
#include <common>
#include <packing>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
#include <fog_pars_fragment>
uniform highp sampler2D inkMap; uniform sampler2D map; uniform vec2 inkGain; uniform float inkTexels, opacity;
varying vec2 inkUv; varying vec3 inkN, inkT, inkP; flat varying vec4 inkSize; flat varying vec3 inkSide;
#ifdef INK_WRAP
flat varying vec4 inkWrap; varying vec2 inkDen;
#elif defined(INK_TILE)
flat varying float inkLayer;
#endif
#ifdef INK_LAND
uniform sampler2D inkKind, inkWander; uniform vec4 inkArea; // which paint lies where; a slow noise that lets their borders wander
#endif
#ifdef INK_LAND
#define INK_SLOW slow
#else
#define INK_SLOW 0.0
#endif
float inkLum(vec3 c) { return dot(c, vec3(.3, .55, .15)); }
void main() {
  #ifdef INK_CUT
  if (texture2D(map, inkUv).a < .5) discard;
  #endif
  float hand = inkSize.z; vec3 side = inkT;
  #ifdef INK_WRAP
  // a skin without a layout of its own: a pattern is laid on from above and from both sides, and the one that fits the slope is worn. Between two the lighter texel wins, so a border runs along the joints of the stones and never through them
  vec3 W = normalize(inkN), A = abs(W), gq = (floor(inkP * 24.0) + .5) / 24.0; float cell = inkSize.x, slow = 0.0, nz = texture(inkWander, (gq.xz + gq.y * vec2(.7, .4)) / 3.7).r - .5; bool top = inkDen.y + nz * .5 > .5, foot = top || W.y + nz * .3 > .76; float layer = foot ? inkWrap.x : inkWrap.y, wide = top ? 4.0 : foot ? inkWrap.z : inkWrap.w;
  vec2 uv = inkP.xz / wide, step1 = fwidth(inkP.xz); vec2 dy = fwidth(inkP.zy), dz = fwidth(inkP.xy); hand = -sign(W.y); side = vec3(1.0, -W.x / (abs(W.y) < .05 ? .05 : W.y), 0.0);
  if (!foot) {
    #define INK_OFF(q) (texelFetch(inkMap, ivec2(min(fract(q) * cell, cell - .01)) + ivec2(int(inkSize.x), int(layer) * int(cell)), 0).g)
    vec2 ux = vec2(inkP.z, -inkP.y) / wide, uz = vec2(inkP.x, -inkP.y) / wide; vec3 fit = A * A + vec3(INK_OFF(ux), INK_OFF(uz), INK_OFF(uv)).xzy * .9;
    if (fit.x > fit.y && fit.x > fit.z) { uv = ux; step1 = dy; side = vec3(0.0, 0.0, 1.0); hand = sign(W.x); } else if (fit.z > fit.y) { uv = uz; step1 = dz; side = vec3(1.0, 0.0, 0.0); hand = -sign(W.z); }
  }
  vec2 at = min(fract(uv) * cell, cell - .01);
  if (top) {
  #elif defined(INK_TILE)
  float cell = inkSize.x, layer = inkLayer, slow = 0.0; vec2 at = min(fract(inkUv) * cell, cell - .01);
  #endif
  #ifdef INK_TILE
  #ifdef INK_LAND
  vec2 gp = (floor(inkP.xz * 24.0) + .5) / 24.0, j1 = texture(inkWander, gp / 15.0).rg - .5, j2 = texture(inkWander, gp / 3.7).rg - .5; slow = floor((texture(inkWander, gp / 97.0).r - .5) * 6.0 + .5) / 6.0 * .16;
  layer = floor(texture(inkKind, (gp + j1 * 1.5 + j2 * .7 - inkArea.xy) * inkArea.zw).r * 255.0 + .5);
  #endif
  #ifdef INK_WRAP
  }
  #endif
  ivec2 t = ivec2(at) + ivec2(0, int(layer) * int(cell)); vec2 soft = (inkTexels > .5 ? floor(at) + .5 : clamp(at, vec2(.5), vec2(cell - .5))) + vec2(0.0, layer * cell);
  #else
  vec2 at = clamp(inkUv * inkSize.xy, vec2(0.0), inkSize.xy - .01); ivec2 t = ivec2(at); vec2 soft = inkTexels > .5 ? floor(at) + .5 : clamp(at, vec2(.5), inkSize.xy - .5);
  #endif
  vec3 a = texture(inkMap, soft / vec2(textureSize(inkMap, 0))).rgb, b = floor(texelFetch(inkMap, t + ivec2(int(inkSize.x), 0), 0).rgb * 255.0 + .5);
  #ifdef INK_TILE
  #ifdef INK_WRAP
  vec2 step2 = step1 / wide * cell;
  #else
  vec2 step2 = fwidth(inkUv) * cell;
  #endif
  float calm = 1.0 / (1.0 + .35 * pow(max(step2.x, step2.y), 1.5)); a = mix(vec3(.502, .502, .93), a, calm);
  #else
  vec2 step2 = fwidth(inkUv * inkSize.xy); float calm = clamp(1.75 - .5 * max(step2.x, step2.y), 0.0, 1.0); // from afar one texel stands for many
  #endif
  vec3 N = normalize(inkN) * (gl_FrontFacing ? 1.0 : -1.0), T = normalize(side - N * dot(side, N)); vec2 s = (a.xy * 255.0 - 128.0) / 127.0;
  vec3 n = normalize(T * s.x + cross(N, T) * hand * s.y + N * sqrt(max(.04, 1.0 - dot(s, s)))), V = normalize(cameraPosition - inkP);
  float ao = a.z, kind = b.z, off = (b.y - 128.0) / 255.0 * calm + INK_SLOW, lit = 1.0, sun = 0.0; vec3 L = inkSide, sunC = vec3(0.0);
  vec3 sky = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
  for (int i = 0; i < NUM_HEMI_LIGHTS; i++) sky += mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, .5 + .25 * n.y);
  #endif
  sky *= inkGain.y;
  #ifdef INK_WRAP
  sky *= 1.0 - .5 * smoothstep(0.0, 4.5, inkDen.x);
  #endif
  #if NUM_DIR_LIGHTS > 0
  vec3 S = inverseTransformDirection(directionalLights[0].direction, viewMatrix); sunC = directionalLights[0].color * inkGain.x;
  #ifdef INK_WRAP
  sunC *= 1.0 - smoothstep(1.0, 4.0, inkDen.x);
  #endif
  sun = min(1.25, inkLum(sunC));
  L = normalize(mix(S, inkSide, inkSize.w)); lit = 1.0 - clamp(dot(n, S) * 5.0, 0.0, 1.0) * (1.0 - getShadowMask());
  #endif
  float amb = min(1.25, inkLum(sky)), v, nl = kind == 10.0 ? .28 + .72 * max(dot(n, L), -.6 * dot(n, L)) : dot(n, L), nv = max(0.0, dot(n, V)), key = max(0.0, nl), sp = max(0.0, dot(n, normalize(L + V))), g = sun * lit;
  if (kind < .5) v = .5;
  else {
    v = .05 + amb * ao * (.2 * max(0.0, (nl + .45) / 1.45) + .1 * max(0.0, n.y) + (kind == 2.0 || kind == 10.0 ? 0.0 : .5 * max(0.0, -nl - .1) * max(0.0, .75 - nv))) + sun * (.35 + .65 * ao) * (.3 + .7 * lit) * .62 * key + .14 * amb * ao * nv * nv * (1.0 - (.3 + .7 * lit) * min(1.0, 1.6 * key));
    if (kind == 4.0) { float up = 2.0 * nv * n.y - V.y; v = .45 * v + amb * ao * (up > .12 ? .42 : up > -.12 ? .08 : .2) + .6 * g * pow(sp, 18.0); }
    else if (kind == 5.0) v = .12 + .3 * amb * (.5 + .5 * n.y) * ao + .6 * g * key + .25 * g * pow(sp, 24.0);
    else if (kind == 6.0) v += .55 * g * pow(sp, 24.0);
    else if (kind == 9.0) v = .2 + .7 * v + .35 * g * pow(sp, 60.0);
    else if (kind == 7.0) v = .55 + .45 * nv;
    else if (kind == 3.0) v = .18 + .82 * v;
    else if (kind == 8.0) v = .5;
  }
  vec3 all = sky * .4 + sunC * .6 * key * lit;
  #if NUM_POINT_LIGHTS > 0
  vec3 vp = (viewMatrix * vec4(inkP, 1.0)).xyz;
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 w = pointLights[i].position - vp; float d = length(w); vec3 c = pointLights[i].color * getDistanceAttenuation(d, pointLights[i].distance, pointLights[i].decay) * .36 * (.12 + .88 * max(0.0, dot(n, inverseTransformDirection(w / d, viewMatrix)))) * (.4 + .6 * ao); if (kind > .5 && kind != 7.0) v += .62 * (1.0 - exp(-1.3 * inkLum(c))); all += min(c, vec3(4.0)); }
  #endif
  if (kind > .5) v += off * clamp(v * 2.4, .4, 1.0); // a crease in the dark is hardly seen
  float most = max(max(all.r, all.g), max(all.b, 1e-3)); vec3 tint = pow(all / most, vec3(.5)); tint = kind == 7.0 ? vec3(1.0) : floor(tint * mix(1.0, 1.0 / inkLum(tint), .45) * 14.0 + .5) / 14.0 * min(1.0, .4 + most * 1.6);
  vec3 c = texelFetch(inkMap, ivec2(int(clamp(v * 64.0, 0.0, 63.0)), int(inkSize.y) + int(b.x)), 0).rgb * tint;
  vec3 outgoingLight = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); vec4 diffuseColor = vec4(outgoingLight, opacity);
  #include <opaque_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Gives the models of a loaded .glb (what GLTFLoader returns) their ink materials.
 *  follow 0..1: how far the light on the form turns with who looks (0: it stands with the sun; what is in the shade is dark).
 *  sun, sky: gain of directional and of ambient light; 1 fits a sun of intensity 3 and a sky of 1 to 1.5. texels: light in whole texels. */
export async function ink(gltf, o = {}) {
  const maps = new Map(), known = new Map(), jobs = []; gltf.scene.traverse((q) => { if (q.isMesh) for (const m of [q.material].flat()) { const i = m.userData.ink; if (i !== undefined && !maps.has(i)) { maps.set(i, null); jobs.push(gltf.parser.getDependency("texture", i).then((t) => { t = t.clone(); t.colorSpace = THREE.NoColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; maps.set(i, t); })); } } });
  await Promise.all(jobs); if (!maps.size) console.warn("ink: this .glb has no ink map. Export it with ink=true or pixels=true.");
  const of = (m) => { const t = maps.get(m.userData.ink); if (!t) return m; let k = known.get(m); if (!k) known.set(m, (k = inkMaterial(t, m, o))); return k; };
  gltf.scene.traverse((q) => { if (q.isMesh) q.material = Array.isArray(q.material) ? q.material.map(of) : of(q.material); }); return gltf;
}
/** tile: the map is a stack of square patterns that repeat (engine/paint.js); the attribute "layer" says which one a face wears.
 *  wrap: the pattern is laid on by where a face lies and how it slopes; needs land, and attributes "wrap" (layers of floor and walls, their metres) and "den" (how far in, how much it is ground).
 *  land: { kind, wander, area }: which pattern lies where is read from a small picture of the ground instead. */
export function inkMaterial(texture, was = {}, o = {}) {
  const { follow = 0.75, sun = 1, sky = 1, texels = true, tile = false, wrap = false, land = null, /* smoke, rain, stains: nothing draws a line around them */ soft = false } = o, m = new THREE.ShaderMaterial({ name: was.name ?? "ink", lights: true, fog: true, toneMapped: false, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: was.side ?? THREE.FrontSide, transparent: !!was.transparent, depthWrite: was.depthWrite ?? true, defines: { ...(was.alphaTest > 0 ? { INK_CUT: 1 } : {}), ...(tile ? { INK_TILE: 1 } : {}), ...(soft ? { INK_SOFT: 1 } : {}), ...(land ? { INK_LAND: 1 } : {}), ...(wrap ? { INK_WRAP: 1 } : {}) },
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, { inkGain: { value: new THREE.Vector2(sun / 2.8, sky * 1.6) }, inkFollow: { value: follow }, inkTexels: { value: texels ? 1 : 0 }, opacity: { value: was.opacity ?? 1 } }]) });
  m.uniforms.inkMap = { value: texture }; m.uniforms.map = { value: was.map ?? null }; if (land) Object.assign(m.uniforms, { inkKind: { value: land.kind }, inkWander: { value: land.wander }, inkArea: { value: new THREE.Vector4(...land.area) } }); if (was.alphaTest > 0) m.alphaTest = 0; m.isInk = true; m.shadowSide = was.shadowSide ?? null; return m;
}
