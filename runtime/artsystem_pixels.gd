class_name ArtSystemPixels extends Node
## 3D pixels for Godot 4.3 and later. No voxels: the scene stays a scene of light meshes.
##
## The scene is drawn from a point in the world that stands still (the probe), into a cube of N x N pixels a side. Every
## pixel of that cube goes back into the world as a small tile on the surface it came from, and the player looks at the
## tiles. The cube does not turn with the head and the probe moves in steps, so pixels keep their place on walls instead
## of crawling. What the probe could not see (through a window, behind a post, right in front of the eye) is drawn from the
## eye, in pixels of the same size that stand still while the head turns. Nothing is ever shown as a smooth model.
##
## Add this node to the running scene. Bodies that move (CharacterBody3D, RigidBody3D, AnimatableBody3D), scenes with an
## AnimationPlayer and everything in the group "moving" are drawn anew every frame; all else counts as standing still
## and only one side of its cube is drawn per frame. Call refresh_scene() after adding or removing things.
## Models of AI Game Toolkit with an ink map beside them (NAME.glb, NAME_ink.png) are lit by artsystem_ink.gd: like the sprite,
## in the exact colors of their ramps, with a drawn line around them. Then nothing in the scene is cut to steps of light.
## It uses the render layers 16 to 20. Keep the tonemapper of the environment on Linear.

@export var camera: Camera3D ## Left empty: the current camera.
@export_range(80, 720) var rows := 180 ## Pixels over the height of the screen.
@export var cell := 0.8 ## How far the probe steps, in metres.
@export_range(0, 6) var refresh := 1 ## Sides of standing things drawn again per frame. 0: only after refresh_scene().
@export_range(0, 64) var steps := 14 ## Levels of light. 0: all of them.
@export_range(0, 1) var dither := 0.0
@export_range(0, 1) var outline := 0.75
@export var line := Color("#1c1426") ## Of the line around things that move.
@export var palette: PackedColorArray ## If any, every pixel gets one of these colors.
@export var fade := 0.18 ## Seconds in which the pixels of the next probe take over.
@export var fill := true ## Draw what the probe could not see. Off: holes.
@export_range(1, 4) var grain := 2.0 ## How much finer than the pixels the picture for these places is taken.
@export var lamp_shadows_outside := false ## The view of the player itself draws no meshes any more, so it needs no shadows of lamps, except for glass and particles.
@export var near := 0.04
@export var far := 400.0

const T := 32
const FROM_MOVING := 1 << 15 # seen by the other set of cameras only for their shadows: Godot leaves out casters a camera can't see
const FROM_STILL := 1 << 16
const MOVES := 1 << 17
const TILES := 1 << 18
const POST := 1 << 19
const F: Array[Vector3] = [Vector3(1, 0, 0), Vector3(-1, 0, 0), Vector3(0, 1, 0), Vector3(0, -1, 0), Vector3(0, 0, 1), Vector3(0, 0, -1)]
const U: Array[Vector3] = [Vector3(0, 1, 0), Vector3(0, 1, 0), Vector3(0, 0, 1), Vector3(0, 0, 1), Vector3(0, 1, 0), Vector3(0, 1, 0)]

# depth beside the picture: a camera twice as wide, whose right half is covered by this
const DEPTH := "shader_type spatial; render_mode unshaded, cull_disabled, depth_test_disabled, depth_draw_never, shadows_disabled, fog_disabled;
uniform sampler2D dep : hint_depth_texture, filter_nearest, repeat_disable; uniform float near; uniform float far;
void vertex() { POSITION = vec4(VERTEX.x * 0.5 + 0.5, VERTEX.y, 0.5, 1.0); }
uniform sampler2D codes : filter_nearest; vec3 code(vec3 c) { ivec3 i = ivec3(c * 255.0 + 0.5); return vec3(texelFetch(codes, ivec2(i.r, 0), 0).r, texelFetch(codes, ivec2(i.g, 0), 0).r, texelFetch(codes, ivec2(i.b, 0), 0).r); }
void fragment() { vec2 uv = SCREEN_UV - vec2(0.5, 0.0); float z = textureLod(dep, uv, 0.0).r; vec4 v = INV_PROJECTION_MATRIX * vec4(uv * 2.0 - 1.0, OPENGL ? z * 2.0 - 1.0 : z, 1.0);
	float d = -v.z / v.w; float q = z <= 0.0 || d >= far * 0.999 ? 0.0 : clamp(near / d, 0.0, 1.0); float k = floor(sqrt(q) * 16777215.0 + 0.5);
	ALBEDO = code(vec3(floor(k / 65536.0), floor(mod(k, 65536.0) / 256.0), mod(k, 256.0)) / 255.0); ALPHA = 1.0; }"
const COVER := "shader_type spatial; render_mode unshaded, cull_disabled, shadows_disabled, fog_disabled;
void vertex() { POSITION = vec4(VERTEX.x * 0.5 + 0.5, VERTEX.y, 0.9999, 1.0); } void fragment() { ALBEDO = vec3(0.0); }"
const TONES := "float slope(float a, float b, float q) { float s = abs(a) < abs(b) ? a : b; return abs(s) > 0.035 * q && abs(a - b) > 0.6 * abs(s) ? 0.0 : s; }
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toLab(vec3 c) { vec3 l = pow(max(mat3(vec3(0.4122214708, 0.2119034982, 0.0883024619), vec3(0.5363325363, 0.6806995451, 0.2817188376), vec3(0.0514459929, 0.1073969566, 0.6299787005)) * c, vec3(0.0)), vec3(1.0 / 3.0)); return mat3(vec3(0.2104542553, 1.9779984951, 0.0259040371), vec3(0.7936177850, -2.4285922050, 0.7827717662), vec3(-0.0040720468, 0.4505937099, -0.8086757660)) * l; }
vec3 toRgb(vec3 c) { vec3 l = mat3(vec3(1.0), vec3(0.3963377774, -0.1055613458, -0.0894841775), vec3(0.2158037573, -0.0638541728, -1.2914855480)) * c; l = l * l * l; vec3 r = clamp(mat3(vec3(4.0767416621, -1.2684380046, -0.0041960863), vec3(-3.3077115913, 2.6097574011, -0.7034186147), vec3(0.2309699292, -0.3413193965, 1.7076147010)) * l, vec3(0.0), vec3(1.0)); return mix(12.92 * r, 1.055 * pow(r, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, r)); }

vec3 toned(vec3 c, ivec2 m, float dots, bool edge) { vec3 k = toLab(lin(c)); if (look.x > 0.0) { m = m & ivec2(3); int e = ((m.x ^ m.y) & 1) * 8 + (m.y & 1) * 4 + ((m.x ^ m.y) >> 1) * 2 + (m.y >> 1); float d = (float(e) + 0.5) / 16.0 - 0.5; float x = k.x * look.x; float w = look.y * dots;
		float L = (floor(x) + step(0.5, clamp((fract(x) - 0.5) / max(w, 0.001) + 0.5, 0.0, 1.0) + d * 0.98 * step(0.001, w))) / look.x; k.yz *= k.x > 0.001 ? mix(1.0, L / k.x, 0.6) : 1.0; k.x = L; }
	if (edge) { k = mix(k, vec3(k.x * 0.45, k.yz * 0.7 + vec2(0.004, -0.02)), look.z); } return toRgb(k); }
vec3 kept(vec3 o) { if (pal) { ivec3 i = ivec3(o * 31.0 + 0.5); o = texelFetch(lut, ivec2(i.r + i.b * 32, i.g), 0).rgb; } return o; }
"
# colors, outlines and the slope of the surface, once per pixel of the cube. Three pictures side by side: color, depth, slope
const RESOLVE := "shader_type canvas_item; render_mode unshaded, blend_disabled; uniform sampler2D raw : filter_nearest, repeat_disable; uniform sampler2D lut : filter_nearest, repeat_disable;
uniform float n; uniform float near; uniform vec4 look; uniform bool pal; uniform bool sky; uniform vec3 line;
float Q(ivec2 p) { vec3 c = floor(texelFetch(raw, clamp(p, ivec2(0), ivec2(int(n) - 1)) + ivec2(int(n), 0), 0).rgb * 255.0 + 0.5); float k = (c.r * 65536.0 + c.g * 256.0 + c.b) / 16777215.0; return k * k / near; }
" + TONES + "vec2 half2(float v) { float k = floor(clamp(v * 0.5 + 0.5, 0.0, 1.0) * 4095.0 + 0.5); return vec2(floor(k / 16.0), mod(k, 16.0)); }
void fragment() { ivec2 a = ivec2(UV * vec2(3.0 * n, n)); int part = a.x / int(n); bool edge = false; ivec2 p = ivec2(a.x - part * int(n), a.y); float q = Q(p); float l = Q(p - ivec2(1, 0)); float r = Q(p + ivec2(1, 0)); float t = Q(p - ivec2(0, 1)); float b = Q(p + ivec2(0, 1)); if (q <= 0.0 && !sky && look.z > 0.0) { float m = max(max(l, r), max(t, b)); if (m > 0.0) { edge = true; q = m * 0.997; } } vec2 s = q <= 0.0 || edge ? vec2(0.0) : clamp(vec2(slope(r - q, q - l, q), slope(b - q, q - t, q)), -0.3 * q, 0.3 * q); vec3 o;
	if (part == 1) { float k = floor(sqrt(q * near) * 65535.0 + 0.5); o = vec3(floor(k / 256.0), mod(k, 256.0), q > 0.0 || sky ? 255.0 : 0.0) / 255.0; }
	else if (part == 2) { vec2 x = half2(s.x / max(q, 1e-9) * 2.0); vec2 y = half2(s.y / max(q, 1e-9) * 2.0); o = vec3(x.x, y.x, x.y * 16.0 + y.y) / 255.0; }
	else if (edge) { vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { ivec2 e = clamp(p + ivec2(i == 0 ? 1 : (i == 1 ? -1 : 0), i == 2 ? 1 : (i == 3 ? -1 : 0)), ivec2(0), ivec2(int(n) - 1)); if (Q(e) > 0.0) { c = max(c, texelFetch(raw, e, 0).rgb); } } o = line * min(1.0, 0.12 + 1.6 * max(c.r, max(c.g, c.b))); }
	else if (look.w > 0.5) { vec4 f = vec4(l > 0.0 ? l - q + s.x : 0.0, r > 0.0 ? r - q - s.x : 0.0, t > 0.0 ? t - q + s.y : 0.0, b > 0.0 ? b - q - s.y : 0.0); float w = max(max(f.x, f.y), max(f.z, f.w)) / max(q, 1e-9) * n * 0.5; float k = w > 7.0 ? 0.45 : (w > 3.2 ? 0.68 : 1.0);
		if (sky && q > 0.0 && max(max(q - s.x - l, q + s.x - r), max(q - s.y - t, q + s.y - b)) > 0.1 * q) { k = min(k, 1.0 - 0.55 * look.z); } if (q <= 0.0) { k = 1.0; } k = mix(1.0, k, min(1.0, look.z * 1.34)); o = kept(texelFetch(raw, p, 0).rgb * k + line * (1.0 - k) * 0.6); }
	else { o = kept(toned(texelFetch(raw, p, 0).rgb, p, q > 0.0 ? 0.8 : 0.0, q > 0.0 && max(max(q - s.x - l, q + s.x - r), max(q - s.y - t, q + s.y - b)) > 0.1 * q)); }
	COLOR = vec4(o, 1.0); }"
const TILE := "shader_type spatial; render_mode unshaded, cull_disabled, shadows_disabled, fog_disabled;
uniform sampler2D atlas : filter_nearest, repeat_disable; uniform vec3 origin; uniform vec3 fw[6]; uniform vec3 up[6]; uniform float n; uniform float near; uniform float shown = 1.0; uniform float nearer = 0.0; varying flat vec3 col;
uniform sampler2D codes : filter_nearest; vec3 code(vec3 c) { ivec3 i = ivec3(c * 255.0 + 0.5); return vec3(texelFetch(codes, ivec2(i.r, 0), 0).r, texelFetch(codes, ivec2(i.g, 0), 0).r, texelFetch(codes, ivec2(i.b, 0), 0).r); }
void vertex() { int f = int(INSTANCE_CUSTOM.z); ivec2 t = ivec2(INSTANCE_CUSTOM.xy) + ivec2(VERTEX.xy); int N = int(n); ivec2 a = t + ivec2(f % 2 * 3, f / 2) * N; vec3 g = floor(texelFetch(atlas, a + ivec2(N, 0), 0).rgb * 255.0 + 0.5);
	if (g.b < 128.0 || (shown < 1.0 && fract(52.9829189 * fract(dot(vec2(a), vec2(0.06711056, 0.00583715)))) > shown)) { POSITION = vec4(2.0, 2.0, 2.0, 1.0); }
	else { float k = (g.r * 256.0 + g.g) / 65535.0; float q = max(k * k / near, 0.0012); vec3 h = floor(texelFetch(atlas, a + ivec2(2 * N, 0), 0).rgb * 255.0 + 0.5); vec2 s = (vec2(h.r * 16.0 + floor(h.b / 16.0), h.g * 16.0 + mod(h.b, 16.0)) / 4095.0 - 0.5) * q; vec2 e = (UV - 0.5) * 1.04; float w = max(q + dot(e, s), q * 0.3);
		vec2 c = (vec2(t) + 0.5 + e) / n * 2.0 - 1.0; vec4 v = PROJECTION_MATRIX * VIEW_MATRIX * vec4(origin + (fw[f] + cross(fw[f], up[f]) * c.x - up[f] * c.y) / w, 1.0); v.z += nearer * v.w; POSITION = v; col = code(texelFetch(atlas, a, 0).rgb); } }
void fragment() { ALBEDO = col; }"
# the plain meshes. The player never sees them, only what was made of them
const VARS := "uniform vec3 eye; uniform vec3 probe_a; uniform vec3 probe_b; uniform vec3 probe_c; uniform int mine;"
const SEAT := "POSITION = PROJECTION_MATRIX * VIEW_MATRIX * MODEL_MATRIX * vec4(VERTEX, 1.0); if ((CAMERA_VISIBLE_LAYERS & uint(262144)) != uint(0) && distance(INV_VIEW_MATRIX[3].xyz, eye) < 0.001) { POSITION = vec4(2.0, 2.0, 2.0, 1.0); }
	if ((CAMERA_VISIBLE_LAYERS & uint(mine)) == uint(0) && min(distance(INV_VIEW_MATRIX[3].xyz, probe_a), min(distance(INV_VIEW_MATRIX[3].xyz, probe_b), distance(INV_VIEW_MATRIX[3].xyz, probe_c))) < 0.001) { POSITION = vec4(2.0, 2.0, 2.0, 1.0); }"
# What the probe did not see. The scene once more as the eye sees it, small; every pixel of the screen then asks which pixel of a cube around the EYE it
# lies in, and shows what the middle of that pixel sees. That cube does not turn with the head either, so these pixels keep still too.
# Where the probe did look and saw farther than this, its tiles have rounded off an outline: there it shows only if nothing else does.
const FILL := "shader_type spatial; render_mode unshaded, cull_disabled, shadows_disabled, fog_disabled, depth_draw_always;
uniform sampler2D raw : filter_nearest, repeat_disable; uniform sampler2D lut : filter_nearest, repeat_disable; uniform sampler2D atlas_a : filter_nearest, repeat_disable; uniform sampler2D atlas_b : filter_nearest, repeat_disable; uniform sampler2D codes : filter_nearest;
uniform vec3 from_a; uniform vec3 from_b; uniform bool both; uniform vec3 fw[6]; uniform vec3 up[6]; uniform float n; uniform float near; uniform vec4 look; uniform bool pal; uniform vec3 line;
" + TONES + "
vec3 code(vec3 c) { ivec3 i = ivec3(c * 255.0 + 0.5); return vec3(texelFetch(codes, ivec2(i.r, 0), 0).r, texelFetch(codes, ivec2(i.g, 0), 0).r, texelFetch(codes, ivec2(i.b, 0), 0).r); }
void vertex() { POSITION = vec4(VERTEX.xy, 0.5, 1.0); }
int side(vec3 d) { vec3 a = abs(d); return a.x >= a.y && a.x >= a.z ? (d.x > 0.0 ? 0 : 1) : (a.y >= a.z ? (d.y > 0.0 ? 2 : 3) : (d.z > 0.0 ? 4 : 5)); }
vec3 ray(int f, vec2 t) { vec2 s = t / n * 2.0 - 1.0; return fw[f] + cross(fw[f], up[f]) * s.x - up[f] * s.y; }
ivec3 seen(mat4 vp, vec3 d) { vec4 c = vp * vec4(d, 0.0); vec2 z = vec2(textureSize(raw, 0)) * vec2(0.5, 1.0); return ivec3(ivec2(clamp((c.xy / c.w * 0.5 + 0.5) * z, vec2(0.0), z - 1.0)), int(z.x)); }
float far1(mat4 vp, vec3 d) { ivec3 p = seen(vp, d); vec3 c = floor(texelFetch(raw, p.xy + ivec2(p.z, 0), 0).rgb * 255.0 + 0.5); float k = (c.r * 65536.0 + c.g * 256.0 + c.b) / 16777215.0; return k * k / near * (vp * vec4(d, 0.0)).w; }
bool past(vec3 at, vec3 from, sampler2D atlas) { vec3 d = at - from; int f = side(d); vec3 a = abs(d); float w = max(a.x, max(a.y, a.z)); vec2 c = vec2(dot(d, cross(fw[f], up[f])), -dot(d, up[f])) / w * 0.5 + 0.5; int N = int(n);
	vec3 g = floor(texelFetch(atlas, ivec2(clamp(c * n, vec2(0.0), vec2(n - 1.0))) + ivec2(f % 2 * 3 + 1, f / 2) * N, 0).rgb * 255.0 + 0.5); float k = (g.r * 256.0 + g.g) / 65535.0; return g.b < 128.0 || k * k / near * w < 0.94; }
void fragment() { mat4 view = VIEW_MATRIX; mat4 vp = PROJECTION_MATRIX * view; vec4 h = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, 0.5, 1.0); vec3 d = mat3(INV_VIEW_MATRIX) * (h.xyz / h.w); int f = side(d); vec3 a = abs(d); d /= max(a.x, max(a.y, a.z));
	vec2 at = (vec2(dot(d, cross(fw[f], up[f])), -dot(d, up[f])) * 0.5 + 0.5) * n; vec2 t = floor(at) + 0.5; vec3 m = ray(f, t); vec3 c = texelFetch(raw, seen(vp, m).xy, 0).rgb; float q = far1(vp, m); float z = 1e6; vec3 o;
	if (q <= 0.0) { o = look.w > 0.5 ? kept(c) : kept(toned(c, ivec2(t), 0.0, false)); }
	else { float l = far1(vp, ray(f, t - vec2(1.0, 0.0))); float r = far1(vp, ray(f, t + vec2(1.0, 0.0))); float u = far1(vp, ray(f, t - vec2(0.0, 1.0))); float b = far1(vp, ray(f, t + vec2(0.0, 1.0)));
		vec2 s = clamp(vec2(slope(r - q, q - l, q), slope(b - q, q - u, q)), -0.3 * q, 0.3 * q); bool jump = max(max(q - s.x - l, q + s.x - r), max(q - s.y - u, q + s.y - b)) > 0.1 * q;
		if (look.w > 0.5) { vec4 e = vec4(l > 0.0 ? l - q + s.x : 0.0, r > 0.0 ? r - q - s.x : 0.0, u > 0.0 ? u - q + s.y : 0.0, b > 0.0 ? b - q - s.y : 0.0); float w = max(max(e.x, e.y), max(e.z, e.w)) / q * n * 0.5; float k = w > 7.0 ? 0.45 : (w > 3.2 ? 0.68 : 1.0); if (jump) { k = min(k, 1.0 - 0.55 * look.z); } k = mix(1.0, k, min(1.0, look.z * 1.34)); o = kept(c * k + line * (1.0 - k) * 0.6); }
		else { o = kept(toned(c, ivec2(t), 0.8, jump)); }
		vec3 P = INV_VIEW_MATRIX[3].xyz + m / q; if (!(past(P, from_a, atlas_a) && (!both || past(P, from_b, atlas_b)))) { z = 1.012 / max(q + dot(at - t, s), 0.3 * q); } }
	vec4 e = vp * vec4(INV_VIEW_MATRIX[3].xyz + d * z, 1.0); float y = e.z / e.w; DEPTH = max(OPENGL ? y * 0.5 + 0.5 : y, 1e-7); ALBEDO = code(o); }"
const PLAIN := "shader_type spatial; render_mode cull_SIDE;
uniform vec4 albedo : source_color; uniform sampler2D tex : source_color, filter_nearest_mipmap, repeat_enable; uniform vec4 glow : source_color; uniform sampler2D glowtex : source_color, filter_nearest_mipmap, repeat_enable; uniform float power; uniform float rough; uniform float metal; uniform float cut; uniform bool vcol;
" + VARS + "
void vertex() { " + SEAT + " }
void fragment() {
	vec4 c = albedo * texture(tex, UV); if (vcol) { c *= COLOR; } if (c.a < cut) { discard; } ALBEDO = c.rgb; ROUGHNESS = rough; METALLIC = metal; EMISSION = glow.rgb * texture(glowtex, UV).rgb * power; }"

# how near the nearest thing in each tile is: what is far away needs fewer tiles beyond the edge of the view
const NEAREST := "shader_type canvas_item; render_mode unshaded, blend_disabled; uniform sampler2D atlas : filter_nearest, repeat_disable; uniform float n;
void fragment() { int N = int(n); ivec2 t = ivec2(UV * vec2(2.0, 3.0) * n / 32.0); int m = N / 32; ivec2 b = (t % m) * 32 + ivec2(t.x / m * 3 + 1, t.y / m) * N; float k = 0.0; float any = 0.0;
	for (int y = 0; y < 32; y++) { for (int x = 0; x < 32; x++) { vec3 g = floor(texelFetch(atlas, b + ivec2(x, y), 0).rgb * 255.0 + 0.5); if (g.b > 127.0) { any = 1.0; } k = max(k, g.r * 256.0 + g.g); } } k = min(65535.0, ceil(k * 1.12)); COLOR = vec4(floor(k / 256.0) / 255.0, mod(k, 256.0) / 255.0, any, 1.0); }"
const RAMP := "shader_type spatial; render_mode unshaded, cull_disabled, depth_test_disabled, shadows_disabled, fog_disabled;
void vertex() { POSITION = vec4(VERTEX.xy, 0.5, 1.0); } void fragment() { ALBEDO = vec3(SCREEN_UV.x * SCREEN_UV.x); }"

class Layer:
	var atlas: SubViewport
	var raw: Array[SubViewport] = []
	var cams: Array[Camera3D] = []
	var rects: Array[ColorRect] = []
	var tiles: MultiMeshInstance3D
	var mat: ShaderMaterial
	var origin := Vector3.ZERO
	var done := [false, false, false, false, false, false]
	var per := PackedInt32Array([0, 0, 0, 0, 0, 0])
	var plain: Array[ShaderMaterial] = []
	var small: SubViewport
	var asked := -1
	var start := PackedFloat32Array()
	var seen := Transform3D(Basis(), Vector3(INF, 0, 0))
	var close := INF

var stats := {sides = 0, tiles = 0}
var _now: Layer
var _next: Layer
var _mov: Layer
var _n := 0
var _state := 0
var _shown := 0.0
var _turn := 0
var _things: Array[Dictionary] = []
var _known := {}
var _was := {}
var _made := {}
var _shaders := {}
var _env: Environment
var _white: Texture2D
var _lut: Texture2D
var _codes: Texture2D
var _eye: SubViewport # the view of the player, small, and beside it its depth
var _eyecam: Camera3D
var _rest: MeshInstance3D
var _restmat: ShaderMaterial
var _atlas_was := -1
var _inked := false # something here has an ink map: colors stay as their ramps have them

func _ready() -> void:
	process_priority = 1000
	var img := Image.create(1, 1, false, Image.FORMAT_RGBA8); img.fill(Color.WHITE); _white = ImageTexture.create_from_image(img)
	_lut = _make_lut(); await _measure(); _quad(DEPTH, 127); _quad(COVER, -128); _others(); _resize()

## Renderers and versions differ in what they do to a color on its way to the screen. Here it is looked up which value to
## write for each of the 256 levels, so that depth survives the trip to the last bit.
func _measure() -> void:
	var v := SubViewport.new(); v.own_world_3d = true; v.size = Vector2i(4096, 2); v.render_target_update_mode = SubViewport.UPDATE_ALWAYS; add_child(v); var c := Camera3D.new(); c.environment = Environment.new(); v.add_child(c); c.current = true
	var q := MeshInstance3D.new(); var m := QuadMesh.new(); m.size = Vector2(2, 2); q.mesh = m; var mat := ShaderMaterial.new(); mat.shader = _shader(RAMP); q.material_override = mat; q.custom_aabb = AABB(Vector3.ONE * -1e5, Vector3.ONE * 2e5); v.add_child(q)
	for i in 3: await RenderingServer.frame_post_draw
	var img := v.get_texture().get_image(); v.queue_free(); var first := {}; var last := {}
	for x in 4096: var b := roundi(img.get_pixel(x, 0).g * 255.0); last[b] = x; first[b] = first.get(b, x)
	var out := Image.create(256, 1, false, Image.FORMAT_RF); var was := 0.0
	for b in 256: was = (first[b] + last[b] + 1) / 8192.0 if first.has(b) and b > 0 else was; out.set_pixel(b, 0, Color(was * was, 0, 0))
	_codes = ImageTexture.create_from_image(out)

func _shader(code: String) -> Shader:
	if not _shaders.has(code):
		var s := Shader.new(); s.code = code.replace("OPENGL", "true" if RenderingServer.get_rendering_device() == null else "false"); _shaders[code] = s
	return _shaders[code]

func _quad(code: String, order: int) -> void:
	var q := MeshInstance3D.new(); var m := QuadMesh.new(); m.size = Vector2(2, 2); q.mesh = m; var mat := ShaderMaterial.new(); mat.shader = _shader(code); mat.render_priority = order; mat.set_shader_parameter("near", near); mat.set_shader_parameter("far", far); mat.set_shader_parameter("codes", _codes)
	q.material_override = mat; q.layers = POST; q.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; q.custom_aabb = AABB(Vector3.ONE * -1e5, Vector3.ONE * 2e5); q.gi_mode = GeometryInstance3D.GI_MODE_DISABLED; add_child(q)

## The places that no tile covers.
func _others() -> void:
	_eye = SubViewport.new(); _eye.msaa_3d = Viewport.MSAA_DISABLED; _eye.positional_shadow_atlas_size = get_viewport().positional_shadow_atlas_size; _eye.render_target_update_mode = SubViewport.UPDATE_ALWAYS if fill else SubViewport.UPDATE_DISABLED; add_child(_eye); _eyecam = Camera3D.new(); _eyecam.keep_aspect = Camera3D.KEEP_HEIGHT; _eye.add_child(_eyecam); _eyecam.current = true
	_rest = MeshInstance3D.new(); var m := QuadMesh.new(); m.size = Vector2(2, 2); _rest.mesh = m; _restmat = ShaderMaterial.new(); _restmat.shader = _shader(FILL); _restmat.set_shader_parameter("raw", _eye.get_texture()); _restmat.set_shader_parameter("lut", _lut); _restmat.set_shader_parameter("pal", palette.size() > 0); _restmat.set_shader_parameter("codes", _codes)
	_rest.material_override = _restmat; _rest.layers = TILES; _rest.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; _rest.gi_mode = GeometryInstance3D.GI_MODE_DISABLED; _rest.custom_aabb = AABB(Vector3.ONE * -1e5, Vector3.ONE * 2e5); _rest.visible = fill; add_child(_rest)

func _look_again(cam: Camera3D) -> void:
	var s := get_viewport().get_visible_rect().size; if s.y < 1: return
	var h := roundi(minf(s.y, rows * grain)); var w := maxi(1, roundi(h * s.x / s.y)); if _eye.size != Vector2i(w * 2, h): _eye.size = Vector2i(w * 2, h)
	var tall := near / cam.get_camera_projection().y.y; _eyecam.set_frustum(tall * 2.0, Vector2(tall * w / h, 0), near, far); _eyecam.global_transform = cam.global_transform; _eyecam.environment = _env; _eyecam.cull_mask = (cam.cull_mask | MOVES | POST) & ~(TILES | FROM_MOVING | FROM_STILL)
	_restmat.set_shader_parameter("look", Vector4(steps, dither, outline, 1 if _inked else 0)); _restmat.set_shader_parameter("line", Vector3(line.r, line.g, line.b)); _restmat.set_shader_parameter("atlas_a", _now.atlas.get_texture()); _restmat.set_shader_parameter("atlas_b", _mov.atlas.get_texture()); _restmat.set_shader_parameter("from_a", _now.origin); _restmat.set_shader_parameter("from_b", _mov.origin); _restmat.set_shader_parameter("both", _mov.tiles.visible)

## How far the probe may step when the nearest thing is this near.
func _stride(close: float) -> float: return cell if close > cell * 2.0 else (cell / 2.0 if close > cell else (cell / 4.0 if close > cell * 0.45 else cell / 8.0))

## Something that stands still was added, moved or removed.
func refresh_scene() -> void:
	if not _now: return
	_adopt(get_tree().root, false); var shade := get_tree().root.find_children("*", "Light3D", true, false).any(func(l: Light3D) -> bool: return l.shadow_enabled)
	for l: Layer in [_now, _next]:
		_move(l, l.origin); for c in l.cams: c.cull_mask = 0xFFFFF & ~(MOVES | TILES | FROM_MOVING | FROM_STILL) | POST | (FROM_MOVING if shade else 0)
	for c in _mov.cams: c.cull_mask = MOVES | POST | (FROM_STILL if shade else 0)

## From now on this node, with all in it, counts as moving.
func moving(node: Node3D) -> void: node.add_to_group("moving"); refresh_scene()

func _layer(first: bool) -> Layer:
	var l := Layer.new(); l.atlas = SubViewport.new(); l.atlas.size = Vector2i(_n * 6, _n * 3); l.atlas.disable_3d = true; l.atlas.render_target_update_mode = SubViewport.UPDATE_DISABLED; l.atlas.render_target_clear_mode = SubViewport.CLEAR_MODE_NEVER; add_child(l.atlas)
	for f in 6:
		var v := SubViewport.new(); v.size = Vector2i(_n * 2, _n); v.render_target_update_mode = SubViewport.UPDATE_DISABLED; v.positional_shadow_atlas_size = get_viewport().positional_shadow_atlas_size; v.msaa_3d = Viewport.MSAA_DISABLED; l.atlas.add_child(v); l.raw.append(v)
		var c := Camera3D.new(); c.keep_aspect = Camera3D.KEEP_HEIGHT; c.set_frustum(near * 2.0, Vector2(near, 0), near, far); c.basis = Basis(F[f].cross(U[f]), U[f], -F[f]); c.environment = _env; v.add_child(c); c.current = true; l.cams.append(c)
		var r := ColorRect.new(); r.position = Vector2((f % 2) * 3 * _n, int(f / 2.0) * _n); r.size = Vector2(_n * 3, _n); var m := ShaderMaterial.new(); m.shader = _shader(RESOLVE); m.set_shader_parameter("raw", v.get_texture()); m.set_shader_parameter("lut", _lut); m.set_shader_parameter("pal", palette.size() > 0); m.set_shader_parameter("sky", first); r.material = m; r.visible = false; l.atlas.add_child(r); l.rects.append(r)
	if first:
		l.small = SubViewport.new(); l.small.size = Vector2i(2, 3) * (_n / T); l.small.disable_3d = true; l.small.render_target_update_mode = SubViewport.UPDATE_DISABLED; add_child(l.small); var r := ColorRect.new(); r.size = l.small.size; var m := ShaderMaterial.new(); m.shader = _shader(NEAREST); m.set_shader_parameter("atlas", l.atlas.get_texture()); m.set_shader_parameter("n", float(_n)); r.material = m; l.small.add_child(r)
	l.start.resize(6 * (_n / T) * (_n / T)); l.start.fill(near); l.mat = ShaderMaterial.new(); l.mat.shader = _shader(TILE); l.mat.set_shader_parameter("atlas", l.atlas.get_texture()); l.mat.set_shader_parameter("codes", _codes); _place(l.mat)
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_custom_data = true; mm.mesh = _tile_mesh(); mm.instance_count = 6 * (_n / T) * (_n / T); mm.visible_instance_count = 0
	l.tiles = MultiMeshInstance3D.new(); l.tiles.multimesh = mm; l.tiles.material_override = l.mat; l.tiles.layers = TILES; l.tiles.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; l.tiles.custom_aabb = AABB(Vector3.ONE * -1e5, Vector3.ONE * 2e5); add_child(l.tiles); return l

func _place(m: ShaderMaterial) -> void:
	m.set_shader_parameter("fw", PackedVector3Array(F)); m.set_shader_parameter("up", PackedVector3Array(U)); m.set_shader_parameter("n", float(_n)); m.set_shader_parameter("near", near)

func _tile_mesh() -> ArrayMesh:
	var p := PackedVector3Array(); var uv := PackedVector2Array(); var ix := PackedInt32Array()
	for y in T: for x in T:
		var k := p.size(); for c: Vector2 in [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]: p.append(Vector3(x, y, 0)); uv.append(c)
		ix.append_array([k, k + 1, k + 2, k, k + 2, k + 3])
	var a := []; a.resize(Mesh.ARRAY_MAX); a[Mesh.ARRAY_VERTEX] = p; a[Mesh.ARRAY_TEX_UV] = uv; a[Mesh.ARRAY_INDEX] = ix; var m := ArrayMesh.new(); m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a); return m

func _make_lut() -> Texture2D:
	var img := Image.create(1024, 32, false, Image.FORMAT_RGB8)
	if palette.size():
		var labs: Array[Vector3] = []; for c in palette: labs.append(_lab(c))
		for b in 32: for g in 32: for r in 32:
			var q := _lab(Color(r / 31.0, g / 31.0, b / 31.0)); var best := 0; var e := INF
			for i in labs.size():
				var d := labs[i] - q; d.x *= 1.18; if d.length_squared() < e: e = d.length_squared(); best = i
			img.set_pixel(r + b * 32, g, palette[best])
	return ImageTexture.create_from_image(img)

func _lab(c: Color) -> Vector3:
	c = c.srgb_to_linear(); var l := pow(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 1 / 3.0); var m := pow(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 1 / 3.0); var s := pow(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 1 / 3.0)
	return Vector3(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s)

func _resize() -> void:
	var cam := _camera(); if not cam: return
	var n := clampi(roundi(rows / tan(deg_to_rad(cam.fov) * 0.5) / T) * T, 64, 1344); if n == _n: return
	_n = n; for l: Layer in [_now, _next, _mov]: if l: l.atlas.queue_free(); l.tiles.queue_free(); if l.small: l.small.queue_free()
	var e := cam.environment if cam.environment else cam.get_world_3d().environment; _env = e.duplicate() if e else Environment.new(); _env.tonemap_mode = Environment.TONE_MAPPER_LINEAR; _env.glow_enabled = false; _env.ssao_enabled = false; _env.ssr_enabled = false; _env.adjustment_enabled = false
	_now = _layer(true); _next = _layer(true); _mov = _layer(false); _state = 0; for m in _known.values(): _wire(m[0], m[1])
	_place(_restmat); refresh_scene()
	if fill and not lamp_shadows_outside and _atlas_was < 0: _atlas_was = get_viewport().positional_shadow_atlas_size; get_viewport().positional_shadow_atlas_size = 0

func _camera() -> Camera3D: return camera if is_instance_valid(camera) else get_viewport().get_camera_3d()

func _wire(m: ShaderMaterial, moves: bool) -> void:
	(_mov if moves else _now).plain.append(m); if not moves: _next.plain.append(m)

func _adopt(node: Node, moves: bool, map: Texture2D = null) -> void:
	if node == self or node is SubViewport or node.has_meta("artsystem_fire"): return
	if node.scene_file_path and node is Node3D and ResourceLoader.exists("res://artsystem_fire.gd"): load("res://artsystem_fire.gd").apply(node)
	if node.scene_file_path and ResourceLoader.exists("res://artsystem_ink.gd"): var ink: GDScript = load("res://artsystem_ink.gd"); map = ink.map_of(node)
	var starts := not moves and node is Node3D and (node.is_in_group("moving") or node is CharacterBody3D or node is RigidBody3D or node is AnimatableBody3D or node.get_children().any(func(c: Node) -> bool: return c is AnimationPlayer))
	if starts: moves = true
	if node is Light3D: node.light_cull_mask |= MOVES; node.layers |= MOVES | 1
	elif node is GeometryInstance3D:
		if moves: node.layers = MOVES
		var all := node is MeshInstance3D and node.mesh != null
		if node is MeshInstance3D and node.mesh:
			for i in node.mesh.get_surface_count():
				var m: Material = node.get_active_material(i); if m is BaseMaterial3D and m.transparency in [BaseMaterial3D.TRANSPARENCY_DISABLED, BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR] and not node.material_override: _was[[node, i]] = node.get_surface_override_material(i); node.set_surface_override_material(i, _plain(m, moves, map))
				elif not (m is ShaderMaterial and m in _made): all = false
			if all: node.layers |= FROM_MOVING if moves else FROM_STILL
	for c in node.get_children(): _adopt(c, moves, map)
	if starts:
		if not _things.any(func(t: Dictionary) -> bool: return t.node == node): _things.append({node = node, parts = _parts(node, [])})

## What a moving thing is made of: meshes with their boxes; skeletons, and how far the skin reaches beyond the bones.
func _parts(node: Node, out: Array) -> Array:
	if node is GeometryInstance3D:
		var sk: Skeleton3D = node.get_node_or_null(node.skeleton) as Skeleton3D if node is MeshInstance3D and node.skin else null
		if sk:
			var b := _bones(sk); var m: AABB = node.global_transform * node.get_aabb(); var a := b.position - m.position; var e := m.end - b.end; out.append([sk, maxf(0.05, maxf(maxf(a.x, maxf(a.y, a.z)), maxf(e.x, maxf(e.y, e.z)))) * 1.1])
		else: out.append([node, node.get_aabb()])
	for c in node.get_children(): _parts(c, out)
	return out

func _bones(sk: Skeleton3D) -> AABB:
	var b := AABB(sk.get_bone_global_pose(0).origin, Vector3.ZERO); for i in range(1, sk.get_bone_count()): b = b.expand(sk.get_bone_global_pose(i).origin)
	return sk.global_transform * b

func _plain(m: BaseMaterial3D, moves: bool, map: Texture2D) -> ShaderMaterial:
	var key := [m, moves]; if _known.has(key): return _known[key][0]
	if map:
		var ink: GDScript = load("res://artsystem_ink.gd"); var k: ShaderMaterial = ink.material(map, m, get_tree(), func(code: String) -> Shader: return _shader(code), VARS, SEAT, ""); k.set_shader_parameter("texels", false); k.set_shader_parameter("mine", MOVES if moves else 1); _inked = true; _made[k] = true; _known[key] = [k, moves]; _wire(k, moves); return k
	var s := ShaderMaterial.new(); s.shader = _shader(PLAIN.replace("SIDE", "disabled" if m.cull_mode == BaseMaterial3D.CULL_DISABLED else ("front" if m.cull_mode == BaseMaterial3D.CULL_FRONT else "back")))
	var smooth := m.texture_filter in [BaseMaterial3D.TEXTURE_FILTER_LINEAR, BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS]; if smooth: s.shader = _shader(s.shader.code.replace("filter_nearest_mipmap", "filter_linear_mipmap"))
	s.set_shader_parameter("albedo", m.albedo_color); s.set_shader_parameter("tex", m.albedo_texture if m.albedo_texture else _white); s.set_shader_parameter("glow", m.emission if m.emission_enabled else Color.BLACK); s.set_shader_parameter("power", m.emission_energy_multiplier); s.set_shader_parameter("rough", m.roughness); s.set_shader_parameter("metal", m.metallic)
	s.set_shader_parameter("cut", m.alpha_scissor_threshold if m.transparency == BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR else 0.0); s.set_shader_parameter("vcol", m.vertex_color_use_as_albedo)
	if m.emission_enabled and m.emission_texture:
		s.set_shader_parameter("glowtex", m.emission_texture); if m.emission_operator == BaseMaterial3D.EMISSION_OP_ADD and m.emission == Color.BLACK: s.set_shader_parameter("glow", Color.WHITE)
	else: s.set_shader_parameter("glowtex", _white)
	s.set_shader_parameter("mine", MOVES if moves else 1); _made[s] = true; _known[key] = [s, moves]; _wire(s, moves); return s

func _exit_tree() -> void:
	if _atlas_was >= 0: get_viewport().positional_shadow_atlas_size = _atlas_was; _atlas_was = -1
	for k in _was: if is_instance_valid(k[0]): k[0].set_surface_override_material(k[1], _was[k])

func _move(l: Layer, to: Vector3) -> void: l.origin = to; l.done.fill(false); l.start.fill(near); l.asked = -1; l.seen.origin.x = INF; for c in l.cams: c.position = to

func _side(l: Layer, f: int) -> void:
	l.raw[f].render_target_update_mode = SubViewport.UPDATE_ONCE; l.atlas.render_target_update_mode = SubViewport.UPDATE_ONCE; l.rects[f].visible = true; l.done[f] = true; stats.sides += 1
	var m: ShaderMaterial = l.rects[f].material; m.set_shader_parameter("n", float(_n)); m.set_shader_parameter("near", near); m.set_shader_parameter("look", Vector4(steps, dither, outline, 1 if _inked else 0)); m.set_shader_parameter("line", Vector3(line.r, line.g, line.b))

## Which tiles the player may see: a tile is a beam from the probe, out of sight if all of it lies behind one plane of the view.
func _sight(l: Layer, cam: Camera3D, planes: Array[Plane], only: Array) -> void:
	if only.is_empty() and l.seen == cam.global_transform: stats.tiles += l.tiles.multimesh.visible_instance_count; return
	l.seen = cam.global_transform; var close := INF; var m := _n / T; var buf := PackedFloat32Array(); var w := 2.0 / m; l.per.fill(0)
	for f in 6:
		if not only.is_empty() and only[f] == null: continue
		var part: Rect2i = Rect2i(0, 0, m, m) if only.is_empty() else only[f]; var r := F[f].cross(U[f]); var ks: Array[PackedFloat32Array] = []; var gone := false
		for p in planes:
			var a := -p.normal.dot(F[f]); var x := -p.normal.dot(r) * w; var y := p.normal.dot(U[f]) * w; var h := -p.distance_to(l.origin); var best := a + (absf(x) + absf(y)) * m * 0.5
			if best <= 0.0 and h + best * near < 0.0: gone = true; break
			ks.append(PackedFloat32Array([a - (x + y) * m * 0.5 + maxf(x, 0.0) + maxf(y, 0.0), x, y, h])) # the best corner of tile 0, 0
		if gone: continue
		for y in range(part.position.y, part.end.y):
			var lo := part.position.x; var hi := part.end.x - 1 # each plane cuts a row of tiles at one place
			for k in ks:
				var e := k[0] + k[2] * y; var lim := 0.0 if k[3] < 0.0 else -k[3] / near # out if not above
				if absf(k[1]) < 1e-9: if e <= lim: hi = -1
				elif k[1] > 0.0: lo = maxi(lo, floori((lim - e) / k[1]) + 1)
				else: hi = mini(hi, ceili((lim - e) / k[1]) - 1)
			if hi >= lo:
				for x in range(lo, hi + 1):
					var z := l.start[(f * m + y) * m + x]; if z > near:
						var out := false
						for k in ks: var e := k[0] + k[2] * y + k[1] * x; if e <= 0.0 and k[3] + e * z < 0.0: out = true; break
						if out: continue
						close = minf(close, z)
					l.per[f] += 1; buf.append_array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x * T, y * T, f, 0])
	if close < INF: l.close = close
	var mm := l.tiles.multimesh; var c := int(buf.size() / 16.0); buf.resize(mm.instance_count * 16); mm.buffer = buf; mm.visible_instance_count = c; stats.tiles += c

func _process(dt: float) -> void:
	if not _codes: return
	var cam := _camera(); if not cam: return
	_resize(); stats.sides = 0; stats.tiles = 0; cam.cull_mask = (cam.cull_mask | TILES | MOVES) & ~POST; var planes := cam.get_frustum(); planes.remove_at(1); var eye := cam.global_position
	var pace := _stride(_now.close); var at := (eye / pace).round() * pace; var quick := fade * maxf(0.35, pace / cell) # near a wall the probe takes smaller steps: from half a step away its pixels would be twice too large and hide much
	for l: Layer in [_now, _next, _mov]: for r in l.rects: r.visible = false
	var off := (eye - _now.origin).abs(); var d := maxf(off.x, maxf(off.y, off.z))
	if _state == 0 or d > maxf(pace * 2.5, cell): _move(_now, at); _state = 1
	elif _state == 1 and d > pace * 0.62: _move(_next, at); _state = 2
	if _state == 2: # one side of the next probe a frame
		_sight(_next, cam, planes, []); var f := _best(_next); if f >= 0: _side(_next, f)
		if _best(_next) < 0: _state = 3; _shown = 0.0
	elif _state == 3:
		_shown += dt / quick; _sight(_next, cam, planes, []); while _best(_next) >= 0: _side(_next, _best(_next))
		if _shown >= 1.0: var k := _now; _now = _next; _next = k; _state = 1
	var fresh: int = stats.sides; _sight(_now, cam, planes, []); while _best(_now) >= 0: _side(_now, _best(_now))
	if fresh == stats.sides: for i in refresh:
		for j in 6: _turn = (_turn + 1) % 6; if _now.per[_turn]: _side(_now, _turn); break
	_ask(_now); _ask(_next)
	_things = _things.filter(func(t: Dictionary) -> bool: return is_instance_valid(t.node)); var by := _stride(_bounds(planes, eye) / 3.0); var away := (eye - _mov.origin).abs() # moving things are drawn anew anyway: whoever stands close is drawn from close to the eye
	_move(_mov, (_next.origin if _state == 3 and _shown > 0.5 else _now.origin) if by >= cell else ((eye / by).round() * by if maxf(away.x, maxf(away.y, away.z)) > by * 0.62 else _mov.origin)); var parts := _touched(); _mov.tiles.visible = parts.any(func(p: Variant) -> bool: return p != null)
	if _mov.tiles.visible:
		_sight(_mov, cam, planes, parts); for f in 6: if _mov.per[f]: _side(_mov, f)
	_next.tiles.visible = _state == 3; for l: Layer in [_now, _next, _mov]: l.mat.set_shader_parameter("origin", l.origin); l.mat.set_shader_parameter("shown", _shown if l == _next else 1.0); l.mat.set_shader_parameter("nearer", 2e-5 if l == _next else 0.0)
	for l: Layer in [_now, _mov]: for m in l.plain: m.set_shader_parameter("eye", eye); m.set_shader_parameter("probe_a", _now.origin); m.set_shader_parameter("probe_b", _next.origin); m.set_shader_parameter("probe_c", _mov.origin)
	if fill: _look_again(cam)

## Reads once per place of the probe, two frames after its sides were drawn, how near things are in each tile.
func _ask(l: Layer) -> void:
	if l.asked == -2: return
	if l.asked < 0:
		if l == _now and _state != 0 or l == _next and _state == 3: l.small.render_target_update_mode = SubViewport.UPDATE_ONCE; l.asked = 0; l.set_meta("sides", l.done.duplicate())
		return
	l.asked += 1; if l.asked < 3: return
	var img := l.small.get_texture().get_image(); var m := _n / T; var sides: Array = l.get_meta("sides"); l.asked = -2; l.seen.origin.x = INF
	for f in 6: if sides[f]: for y in m: for x in m:
		var c := img.get_pixel(x + f % 2 * m, y + int(f / 2.0) * m); var k := (roundf(c.r * 255.0) * 256.0 + roundf(c.g * 255.0)) / 65535.0; l.start[(f * m + y) * m + x] = INF if c.b < 0.5 else maxf(near, minf(near / maxf(k * k, 1e-9), far))

func _best(l: Layer) -> int:
	var b := -1; for f in 6: if l.per[f] and not l.done[f] and (b < 0 or l.per[f] > l.per[b]): b = f
	return b

## Boxes around the moving things in view. Returns how near the nearest is to the eye.
func _bounds(planes: Array[Plane], eye: Vector3) -> float:
	var close := INF
	for t in _things:
		t.box = null; if not t.node.is_visible_in_tree(): continue
		var box := AABB(); for q: Array in t.parts: if is_instance_valid(q[0]):
			var b: AABB = _bones(q[0]).grow(q[1]) if q[0] is Skeleton3D else q[0].global_transform * q[1]; box = b if box.size == Vector3.ZERO else box.merge(b)
		if box.size == Vector3.ZERO or planes.any(func(p: Plane) -> bool: return p.distance_to(box.get_support(-p.normal)) > 0.0): continue
		t.box = box; close = minf(close, eye.distance_to(eye.clamp(box.position, box.end)))
	return close

## The part of each side that the moving things cover, in tiles.
func _touched() -> Array:
	var out := [null, null, null, null, null, null]; var m := _n / T; _mov.start.fill(near)
	for t in _things:
		if t.box == null: continue
		var box: AABB = t.box
		var at: Array[Vector3] = []; for i in 8: at.append(box.get_endpoint(i) - _mov.origin)
		for f in 6:
			var r := F[f].cross(U[f]); var x0 := INF; var y0 := INF; var x1 := -INF; var y1 := -INF
			for i in 8:
				var a := at[i]; var w := a.dot(F[f])
				if w >= near: var x := a.dot(r) / w; var y := -a.dot(U[f]) / w; x0 = minf(x0, x); x1 = maxf(x1, x); y0 = minf(y0, y); y1 = maxf(y1, y)
				for k: int in [1, 2, 4]: # edges that pass through the face of the probe
					if i & k: continue
					var b := at[i | k]; var v := b.dot(F[f]); if (w < near) == (v < near): continue
					var c := a.lerp(b, (near - w) / (v - w)); var x := c.dot(r) / near; var y := -c.dot(U[f]) / near; x0 = minf(x0, x); x1 = maxf(x1, x); y0 = minf(y0, y); y1 = maxf(y1, y)
			if x0 >= 1.0 or y0 >= 1.0 or x1 <= -1.0 or y1 <= -1.0: continue
			var k := Rect2i(clampi(floori((x0 + 1.0) * 0.5 * m - 1.5 / T), 0, m), clampi(floori((y0 + 1.0) * 0.5 * m - 1.5 / T), 0, m), 0, 0); k.end = Vector2i(clampi(ceili((x1 + 1.0) * 0.5 * m + 1.5 / T), 0, m), clampi(ceili((y1 + 1.0) * 0.5 * m + 1.5 / T), 0, m)); out[f] = k if out[f] == null else out[f].merge(k)
	return out
