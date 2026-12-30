class_name ArtSystemInk
## The ink shader for Godot 4.3 and later: models of AI Game Toolkit lit the way its sprites are.
##
## Usual materials darken a color by the light that is missing, which makes shadows muddy. Here the light of a pixel is
## summed up as one number and looked up in the ramp of the material, so shadows, lit sides and glints are the colors the
## author chose. The slopes of the full model, how open a place is and what its pattern adds are baked per texel.
##
##     ArtSystemInk.apply($Beast)      # an instance of beast.glb, with beast_ink.png beside it, in the scene already
##
## A node ArtSystemPixels does this by itself. One texture, three reads per pixel and light. Sun and sky: a DirectionalLight3D
## of energy 1 and the ambient color of the environment (white, if that comes from the sky picture).

const CODE := "shader_type spatial; render_mode SIDE, ambient_light_disabled, specular_disabled;
uniform sampler2D ink : filter_linear, repeat_disable; uniform sampler2D tex : source_color, filter_nearest, repeat_disable; uniform float follow = 0.75; uniform vec3 sky = vec3(1.0); uniform float sunny = 1.0; uniform bool texels = true; uniform bool apart_sun = false; uniform bool apart_lamps = false;
VARS
varying vec3 inkN; varying vec3 inkT; varying vec3 inkB; varying vec3 inkP; varying flat vec3 inkSide; varying flat vec2 inkSize; varying flat float inkTurn; varying vec3 inkV; varying vec4 inkA; varying vec3 inkM;
float lum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void vertex() { mat3 m = mat3(MODEL_MATRIX); inkN = m * NORMAL; inkT = m * TANGENT; inkB = m * BINORMAL; inkP = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	int last = textureSize(ink, 0).y - 1; vec3 a = floor(texelFetch(ink, ivec2(0, last), 0).rgb * 255.0 + 0.5); vec3 b = floor(texelFetch(ink, ivec2(1, last), 0).rgb * 255.0 + 0.5); inkSize = vec2(a.r * 256.0 + a.g, b.r * 256.0 + b.g);
	vec2 e = INV_VIEW_MATRIX[3].xz - MODEL_MATRIX[3].xz; e = length(e) > 1e-4 ? normalize(e) : vec2(0.0, 1.0); inkSide = normalize(vec3(e.y * -0.54 + e.x * 0.59, 0.62, e.x * 0.54 + e.y * 0.59)); inkTurn = follow * a.b / 255.0; if (inkTurn == 0.0) { inkSide = vec3(0.46, 0.83, 0.32); } // a place: lit from one side for all
	SEAT }
// how much light a place takes. The same sum as in artsystem-ink.js and in the previews
float amount(vec3 m, vec3 L, vec3 V, float ao, float kind, float amb, float sun, float lit) {
	if (kind < 0.5) { return 0.5; } if (kind == 7.0) { return 0.55 + 0.45 * max(0.0, dot(m, V)); } if (kind == 8.0) { return 0.5; }
	float nl = dot(m, L); if (kind == 10.0) { nl = 0.28 + 0.72 * max(nl, -0.6 * nl); } float nv = max(0.0, dot(m, V)); float key = max(0.0, nl); float sp = max(0.0, dot(m, normalize(L + V))); float g = sun * lit;
	float v = 0.05 + amb * ao * (0.2 * max(0.0, (nl + 0.45) / 1.45) + 0.1 * max(0.0, m.y) + (kind == 2.0 || kind == 10.0 ? 0.0 : 0.5 * max(0.0, -nl - 0.1) * max(0.0, 0.75 - nv))) + sun * (0.35 + 0.65 * ao) * (0.3 + 0.7 * lit) * 0.62 * key + 0.14 * amb * ao * nv * nv * (1.0 - (0.3 + 0.7 * lit) * min(1.0, 1.6 * key));
	if (kind == 4.0) { float high = 2.0 * nv * m.y - V.y; v = 0.45 * v + amb * ao * (high > 0.12 ? 0.42 : (high > -0.12 ? 0.08 : 0.2)) + 0.6 * g * pow(sp, 18.0); }
	else if (kind == 5.0) { v = 0.12 + 0.3 * amb * (0.5 + 0.5 * m.y) * ao + 0.6 * g * key + 0.25 * g * pow(sp, 24.0); }
	else if (kind == 6.0) { v += 0.55 * g * pow(sp, 24.0); } else if (kind == 9.0) { v = 0.2 + 0.7 * v + 0.35 * g * pow(sp, 60.0); } else if (kind == 3.0) { v = 0.18 + 0.82 * v; }
	return v; }
// the color for that much light, in the hue of what shines. rows: of the map, from the top
vec3 tone(vec4 a, float v, vec3 all, float rows) { if (a.y > 0.5) { v += a.z * clamp(v * 2.4, 0.4, 1.0); } float most = max(max(all.r, all.g), max(all.b, 1e-3)); vec3 t = vec3(1.0);
	if (a.y != 7.0) { t = sqrt(all / most); t = floor(t * mix(1.0, 1.0 / lum(t), 0.45) * 14.0 + 0.5) / 14.0 * min(1.0, 0.4 + most * 1.6); }
	return clamp(texelFetch(ink, ivec2(int(clamp(v * 64.0, 0.0, 63.0)), int(rows + a.x + 0.5)), 0).rgb * t, 0.0, 1.0); }
void fragment() { HIDE
	CUT
	vec2 spot = clamp(UV * inkSize, vec2(0.0), inkSize - 0.01); vec2 soft = texels ? floor(spot) + 0.5 : clamp(spot, vec2(0.5), inkSize - 0.5); vec3 a = texture(ink, soft / vec2(textureSize(ink, 0))).rgb; vec3 b = floor(texelFetch(ink, ivec2(spot) + ivec2(int(inkSize.x), 0), 0).rgb * 255.0 + 0.5);
	vec2 wide = fwidth(UV * inkSize); vec3 N = normalize(inkN) * (FRONT_FACING ? 1.0 : -1.0); vec2 s = (a.xy * 255.0 - 128.0) / 127.0; inkA = vec4(b.x, b.z, (b.y - 128.0) / 255.0 * clamp(1.75 - 0.5 * max(wide.x, wide.y), 0.0, 1.0), a.z);
	inkM = normalize(normalize(inkT) * s.x + normalize(inkB) * s.y + N * sqrt(max(0.04, 1.0 - dot(s, s)))); inkV = normalize(INV_VIEW_MATRIX[3].xyz - inkP);
	ALBEDO = vec3(1.0); ROUGHNESS = 1.0; vec3 c = tone(inkA, amount(inkM, inkSide, inkV, a.z, b.z, min(1.25, lum(sky)), 0.0, 1.0), sky * 0.4, inkSize.y);
	EMISSION = OUTPUT_IS_SRGB ? c : linear(c); } // the Compatibility renderer takes this color as it is shown
void light() { float amb = min(1.25, lum(sky)); float dark = amount(inkM, inkSide, inkV, inkA.w, inkA.y, amb, 0.0, 1.0); vec3 was = tone(inkA, dark, sky * 0.4, inkSize.y); vec3 now; vec3 S = normalize(mat3(INV_VIEW_MATRIX) * LIGHT); vec3 C = LIGHT_COLOR / PI;
	if (LIGHT_IS_DIRECTIONAL) { C *= sunny; vec3 L = normalize(mix(S, inkSide, inkTurn)); float lit = 1.0 - clamp(dot(inkM, S) * 5.0, 0.0, 1.0) * (1.0 - ATTENUATION); now = tone(inkA, amount(inkM, L, inkV, inkA.w, inkA.y, amb, min(1.25, lum(C)), lit), sky * 0.4 + C * 0.6 * max(0.0, dot(inkM, L)) * lit, inkSize.y); }
	else { vec3 c = C * ATTENUATION * (0.12 + 0.88 * max(0.0, dot(inkM, S))) * (0.4 + 0.6 * inkA.w); now = inkA.y > 0.5 && inkA.y != 7.0 ? tone(inkA, dark + 0.62 * (1.0 - exp(-1.3 * lum(c))), sky * 0.4 + min(c, vec3(4.0)), inkSize.y) : was; }
	// each light adds what it changes. The Compatibility renderer adds lights with shadows as they are shown, not as they shine
	DIFFUSE_LIGHT += (LIGHT_IS_DIRECTIONAL ? apart_sun : apart_lamps) ? linear(max(now - was, 0.0)) : max(linear(now) - linear(was), 0.0); }"

static var _shaders := {}

## The ink map that belongs to the scene of a node: NAME_ink.png beside NAME.glb.
static func map_of(node: Node) -> Texture2D:
	var p := node.scene_file_path.get_basename() + "_ink.png"
	return load(p) if node.scene_file_path and ResourceLoader.exists(p) else null

## Every surface of the model gets its ink material. follow 0..1: how far the light on the form turns with the camera, as in a
## sprite; 0: it stands with the sun, and what is in the shade is dark. sunny: gain of the sun.
static func apply(node: Node3D, map: Texture2D = null, follow := 0.75, sunny := 1.0) -> void:
	if not map: map = map_of(node)
	if not map: push_warning("ArtSystemInk: %s has no NAME_ink.png beside its .glb. Export it with ink=true or pixels=true." % node.name); return
	var known := {}
	for q: MeshInstance3D in node.find_children("*", "MeshInstance3D", true, false): if q.mesh: for i in q.mesh.get_surface_count():
		var m := q.get_active_material(i) as BaseMaterial3D; if not m: continue
		if not known.has(m): known[m] = material(map, m, node.get_tree()); known[m].set_shader_parameter("follow", follow); known[m].set_shader_parameter("sunny", sunny)
		q.set_surface_override_material(i, known[m])

static func material(map: Texture2D, m: BaseMaterial3D, tree: SceneTree, make := Callable(), vars := "", seat := "", hide := "") -> ShaderMaterial:
	var cut := "if (texture(tex, UV).a < 0.5) { discard; }" if m.transparency == BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR else ("ALPHA = %f;" % m.albedo_color.a if m.transparency == BaseMaterial3D.TRANSPARENCY_ALPHA else "")
	var code := CODE.replace("render_mode SIDE", "render_mode " + ("cull_disabled" if m.cull_mode == BaseMaterial3D.CULL_DISABLED else "cull_back")).replace("\nVARS\n", "\n%s\n" % vars).replace("\tSEAT }", "\t%s }" % seat).replace("{ HIDE\n\tCUT\n", "{ %s\n\t%s\n" % [hide, cut])
	var s := ShaderMaterial.new()
	if make.is_valid(): s.shader = make.call(code)
	else:
		if not _shaders.has(code): var sh := Shader.new(); sh.code = code; _shaders[code] = sh
		s.shader = _shaders[code]
	s.set_shader_parameter("ink", map); if m.albedo_texture: s.set_shader_parameter("tex", m.albedo_texture)
	var sky := Color(1, 1, 1); var e := tree.root.find_world_3d().environment if tree else null
	if e and e.ambient_light_source == Environment.AMBIENT_SOURCE_COLOR: sky = e.ambient_light_color.srgb_to_linear() * e.ambient_light_energy
	s.set_shader_parameter("sky", Vector3(sky.r, sky.g, sky.b) * 1.3)
	if tree and RenderingServer.get_rendering_device() == null:
		var cast := func(kind: String) -> bool: return tree.root.find_children("*", kind, true, false).any(func(l: Light3D) -> bool: return l.shadow_enabled)
		s.set_shader_parameter("apart_sun", cast.call("DirectionalLight3D")); s.set_shader_parameter("apart_lamps", cast.call("OmniLight3D") or cast.call("SpotLight3D"))
	return s
