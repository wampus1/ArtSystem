class_name ArtSystemFire extends RefCounted
## Fire, smoke, sparks and other effects of AI Game Toolkit in a Godot 4 world, moving, in flat pixels.
##
## An effect that hangs on a joint of a sculpt (fx NAME fire ... follow=SCULPT.JOINT) is exported with the model:
## NAME.glb holds a node where it burns, NAME_fx.gd its pictures. This lights them:
##
##     ArtSystemFire.apply($Torch)               # an instance of torch.glb in the scene; ArtSystemPixels does it by itself
##     ArtSystemFire.power_of($Torch, time)      # about 1, for a light that flickers with it
##
## They turn to the player, keep the steps of their own ramp and are hidden by what stands in front of them.
## To put one out: hide its node.

const CODE := "shader_type spatial; render_mode unshaded, cull_disabled, shadows_disabled, ambient_light_disabled, fog_disabled;
uniform sampler2D map : source_color, filter_nearest, repeat_disable; uniform vec4 box; uniform vec3 way; uniform float turn; uniform float world_way; uniform float frames; uniform float fps; uniform float once; uniform float since = 0.0;
varying float at;
void vertex() {
	vec3 eye = INV_VIEW_MATRIX[3].xyz; vec3 o = MODEL_MATRIX[3].xyz; float k = length(MODEL_MATRIX[1].xyz); vec3 to = eye - o; float far = length(to); to /= max(far, 1e-4);
	vec3 a = world_way > 0.5 ? way : normalize(mat3(MODEL_MATRIX) * way); vec3 high = INV_VIEW_MATRIX[1].xyz; a = normalize(mix(a, high * (a.y < -0.5 ? -1.0 : 1.0), smoothstep(0.55, 1.0, abs(dot(a, to))) * 0.7));
	vec3 side = normalize(cross(a, to) + vec3(1e-5)); vec2 d = (UV * box.xy - box.zw) * vec2(1.0, -1.0); float c = cos(turn); float s = sin(turn);
	vec3 p = o + k * (a * (d.x * c + d.y * s) + side * (d.x * s - d.y * c)); p += to * min(0.3 * k * min(box.x, box.y), 0.4 * far);
	float t = (TIME - since) * fps; float own = fract(sin(dot(o, vec3(12.9898, 37.719, 78.233))) * 43758.5453); at = once > 0.5 ? floor(t) : mod(floor(t + own * frames), frames);
	POSITION = PROJECTION_MATRIX * VIEW_MATRIX * vec4(p, 1.0); if ((CAMERA_VISIBLE_LAYERS & uint(262144)) == uint(0) || at >= frames || at < 0.0) { POSITION = vec4(2.0, 2.0, 2.0, 1.0); }
}
void fragment() { vec4 c = texture(map, vec2((at + clamp(UV.x, 0.001, 0.999)) / frames, UV.y)); if (c.a < 0.5) { discard; } ALBEDO = c.rgb; }"
static var _shader: Shader
static var _made := {}

## Lights every effect of a model (or of another node, with the pictures of a model given by hand).
static func apply(node: Node3D, pictures: Script = null) -> void:
	var of := pictures; if not of: var p := node.scene_file_path.get_basename() + "_fx.gd"; if node.scene_file_path and ResourceLoader.exists(p): of = load(p)
	if not of: return
	if not _shader: _shader = Shader.new(); _shader.code = CODE
	for f: Dictionary in of.get_script_constant_map()["FX"]:
		var at := node.find_child(f.node, true, false) as Node3D; if not at or at.has_node("pixels"): continue
		var key := "%s/%s" % [of.resource_path, f.node]; if not _made.has(key):
			var m := ShaderMaterial.new(); m.shader = _shader; m.set_shader_parameter("map", _sheet(f)); m.set_shader_parameter("box", Vector4(f.size[0], f.size[1], f.origin[0], f.origin[1])); m.set_shader_parameter("turn", f.turn); m.set_shader_parameter("frames", float(f.frames)); m.set_shader_parameter("fps", float(f.fps)); m.set_shader_parameter("world_way", 0.0 if f.has("axis") else 1.0)
			m.set_shader_parameter("way", Vector3(f.axis[0], f.axis[1], f.axis[2]) if f.has("axis") else Vector3(0, -1 if sin(f.turn) < -0.5 else 1, 0)); m.set_shader_parameter("once", 0.0); _made[key] = m
		var q := QuadMesh.new(); q.size = Vector2.ONE; var i := MeshInstance3D.new(); i.name = "pixels"; i.set_meta("artsystem_fire", true); i.mesh = q; i.material_override = _made[key]; i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; var r: float = maxf(f.size[0], f.size[1]); i.custom_aabb = AABB(Vector3(-r, -r, -r), Vector3(2 * r, 2 * r, 2 * r)); at.add_child(i)

## Lets a burst begin: from now on it plays once each time this is called.
static func play(node: Node3D) -> void:
	for i in node.find_children("pixels", "MeshInstance3D", true, false):
		var m: ShaderMaterial = i.material_override.duplicate(); m.set_shader_parameter("once", 1.0); m.set_shader_parameter("since", Time.get_ticks_msec() / 1000.0); i.material_override = m

static func power_of(node: Node3D, time: float) -> float:
	var a := time + absf(node.global_position.x * 3.7 + node.global_position.z * 1.9); return 1.0 + 0.1 * sin(a * 11.3) + 0.08 * sin(a * 17.9 + 1.3)

static func _sheet(f: Dictionary) -> ImageTexture:
	var w: int = f.px[0]; var h: int = f.px[1]; var img := Image.create(w * int(f.frames), h, false, Image.FORMAT_RGBA8); var i := 0; var re := RegEx.create_from_string("([.a-j])(\\d*)")
	for m in re.search_all(f.rows):
		var n := maxi(1, int(m.get_string(2))); var s := m.get_string(1)
		if s != ".":
			var c := Color(f.colors[s.unicode_at(0) - 97])
			for j in range(i, i + n): img.set_pixel((j / (w * h)) * w + (j % w), (j / w) % h, c)
		i += n
	return ImageTexture.create_from_image(img)
