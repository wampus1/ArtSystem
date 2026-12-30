# Moves a cut-out rig exported by AI Game Toolkit (NAME.rig.json + NAME.rig.png) in Godot 4.
# Add a Node2D with this script and set "rig", or use the exported NAME_rig.tscn.
# In _process: call play("walk") and set auto = true, or advance(delta) and then your own rules.
class_name ArtSystemRig
extends Node2D

@export_file("*.json") var rig: String = ""
@export var animation: String = ""
@export var auto: bool = true

var data: Dictionary = {}
var bones: Dictionary = {}
var kids: Dictionary = {}
var parents: Dictionary = {}
var sprites: Array = []
var time: float = 0.0
var springs: Dictionary = {}
signal finished

func _ready() -> void:
	if rig != "":
		load_rig(rig)

func load_rig(path: String) -> void:
	data = JSON.parse_string(FileAccess.get_file_as_string(path))
	for c in sprites:
		c.queue_free()
	sprites = []; bones = {}; kids = {}; parents = {}
	for b in data.bones:
		kids[b.name] = []
		parents[b.name] = b.parent if b.parent != null else ""
		if b.parent != null:
			kids[b.parent].append(b.name)
	var tex: Texture2D = load(path.get_base_dir().path_join(data.image))
	for p in data.parts:
		var s := Sprite2D.new()
		s.texture = tex; s.region_enabled = true; s.region_rect = Rect2(p.x, p.y, p.w, p.h)
		s.centered = false; s.offset = Vector2(-p.px, -p.py); s.name = p.bone
		s.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
		add_child(s); sprites.append(s)
	rest(); show_bones()

func rest() -> void:
	for b in data.bones:
		bones[b.name] = {"p": Vector2(b.x, b.y), "rot": 0.0}

func play(name_: String) -> void:
	if animation != name_:
		animation = name_; time = 0.0

func _process(delta: float) -> void:
	if auto and not data.is_empty():
		advance(delta); show_bones()

# Sets every bone to the animation. Your own rules come after it, then show_bones().
func advance(delta: float) -> void:
	time += delta
	if not data.animations.has(animation):
		if data.poses.has(animation):
			for b in bones:
				var u: Array = data.poses[animation][b]
				bones[b] = {"p": Vector2(u[0], u[1]), "rot": u[2]}
		else:
			rest()
		return
	var a: Dictionary = data.animations[animation]
	var n := int(a.frames)
	var f: float = time * a.fps
	var j: int
	if a.mode == "once":
		if f >= n - 1 and f - delta * a.fps < n - 1:
			finished.emit()
		f = min(f, n - 1.0); j = min(n - 1, int(f) + 1)
	elif a.mode == "pingpong" and n > 1:
		f = fmod(f, 2.0 * (n - 1))
		if f > n - 1:
			f = 2.0 * (n - 1) - f
		j = min(n - 1, int(f) + 1)
	else:
		f = fmod(f, n); j = (int(f) + 1) % n
	var i := int(f)
	var t := f - i
	for b in bones:
		var u: Array = a.tracks[b][i]
		var v: Array = a.tracks[b][j]
		bones[b] = {"p": Vector2(u[0], u[1]).lerp(Vector2(v[0], v[1]), t), "rot": u[2] + wrapf(v[2] - u[2], -180.0, 180.0) * t}

func show_bones() -> void:
	for i in sprites.size():
		var part: Dictionary = data.parts[i]
		var b: Dictionary = bones[part.bone]
		sprites[i].position = b.p
		sprites[i].rotation_degrees = rad_to_deg((bones[part.to].p - b.p).angle()) - part.dir if part.has("to") else b.rot

func _each(n: String, f: Callable) -> void:
	f.call(bones[n])
	for k in kids[n]:
		_each(k, f)

func turn(n: String, deg: float) -> void:
	var c: Vector2 = bones[n].p
	_each(n, func(q): q.p = c + (q.p - c).rotated(deg_to_rad(deg)); q.rot += deg)

func shift(n: String, by: Vector2) -> void:
	_each(n, func(q): q.p += by)

func aim(n: String, at: Vector2, most: float = 180.0) -> void:
	var now: float = (bones[kids[n][0]].p - bones[n].p).angle() if kids[n].size() > 0 else (PI if data.facing == "left" else 0.0) + deg_to_rad(bones[n].rot)
	turn(n, clampf(wrapf(rad_to_deg((at - bones[n].p).angle() - now), -180.0, 180.0), -most, most))

func _folded(long: Array, bend: Array, f: float) -> Vector2:
	var v := Vector2.ZERO
	for k in 3:
		v += Vector2.from_angle(bend[k] * f) * long[k]
	return v

# Hip to foot of a leg with three bones; empty for a limb with two.
func leg(n: String) -> Array:
	var l := [n]
	for k in 3:
		var q = parents.get(l[0])
		if not q or (k < 2 and kids[q].size() > 1):
			return []
		l.push_front(q)
	var up = parents.get(l[0])
	return l if up and kids[l[0]].size() == 1 and kids[up].size() > 1 else []

# Bends the bones above a hand or foot (two, or all three of a hind leg) so that it gets there. Returns the missing pixels.
func reach(n: String, at: Vector2) -> float:
	var l := leg(n)
	if l.size() == 4: # thigh, shank and hock fold together
		var p0: Vector2 = bones[l[0]].p
		var chord: float = (bones[n].p - p0).angle()
		var long: Array = []
		var bend: Array = []
		var most := 0.05
		for k in 3:
			var v: Vector2 = bones[l[k + 1]].p - bones[l[k]].p
			long.append(v.length())
			bend.append(wrapf(v.angle() - chord, -PI, PI))
			most = maxf(most, absf(bend[k]))
		var goal := p0.distance_to(at)
		var lo := 0.0
		var hi := minf(3.0, deg_to_rad(150.0) / most)
		if _folded(long, bend, hi).length() < goal + 0.5:
			for i in 24:
				var m := (lo + hi) / 2.0
				if _folded(long, bend, m).length() > goal:
					lo = m
				else:
					hi = m
			var f := (lo + hi) / 2.0
			var all := (at - p0).angle() - _folded(long, bend, f).angle()
			var was: float = bones[n].rot
			for k in 3:
				var now: float = (bones[l[k + 1]].p - bones[l[k]].p).angle()
				turn(l[k], rad_to_deg(wrapf(all + bend[k] * f - now, -PI, PI)))
			turn(n, wrapf(was - bones[n].rot, -180.0, 180.0))
			return maxf(0.0, goal - _folded(long, bend, 0.0).length())
	var mid: String = parents[n]
	var top: String = parents[mid]
	var keep: float = bones[n].rot
	var pa: Vector2 = bones[top].p
	var pb: Vector2 = bones[mid].p
	var pc: Vector2 = bones[n].p
	var a := pa.distance_to(pb)
	var b := pb.distance_to(pc)
	var d0 := pa.distance_to(at)
	var d := clampf(d0, absf(a - b) + 0.01, a + b - 0.01)
	var side := 1.0 if (pb - pa).cross(pc - pa) >= 0.0 else -1.0
	var want := (at - pa).angle() - side * acos(clampf((a * a + d * d - b * b) / (2.0 * a * d), -1.0, 1.0))
	turn(top, rad_to_deg(wrapf(want - (pb - pa).angle(), -PI, PI)))
	turn(mid, rad_to_deg(wrapf((at - bones[mid].p).angle() - (bones[n].p - bones[mid].p).angle(), -PI, PI)))
	turn(n, wrapf(keep - bones[n].rot, -180.0, 180.0))
	return maxf(0.0, d0 - a - b)

# Bones with weight that arrive late; list them from the root to the tip, call every frame.
func spring(names: Array, delta: float, stiff: float = 0.35, damp: float = 0.35, gravity: float = 0.0) -> void:
	var key: String = names[0]
	if not springs.has(key):
		springs[key] = names.map(func(_n): return {"off": 0.0, "v": 0.0, "p": null, "ang": 0.0})
	var h := minf(delta, 0.05)
	for i in names.size():
		var n: String = names[i]
		var q: Dictionary = springs[key][i]
		var d: Vector2 = bones[kids[n][0]].p - bones[n].p if kids[n].size() > 0 else Vector2.RIGHT.rotated(deg_to_rad(bones[n].rot)) * 8.0
		var here: Vector2 = to_global(bones[n].p)
		var ang := rad_to_deg(d.angle())
		var l := maxf(1.0, d.length())
		if q.p != null:
			q.v += -rad_to_deg(d.cross(here - q.p) / (l * l)) * 6.0
			q.off -= wrapf(ang - q.ang, -180.0, 180.0) * 0.6
		q.p = here; q.ang = ang
		q.v += rad_to_deg(gravity / l * cos(deg_to_rad(ang + q.off)) * h) - q.off * (4.0 + 400.0 * stiff * stiff) * h
		q.v *= exp(-(1.0 + 14.0 * damp) * h)
		q.off = clampf(q.off + q.v * h, -100.0, 100.0)
		turn(n, q.off)
