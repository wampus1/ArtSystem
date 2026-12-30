// Moves a cut-out rig exported by AI Game Toolkit (NAME.rig.json + NAME.rig.png). No dependencies; works in
// a browser, in Node, and next to any engine: ask for pieces() and draw them your way, or call draw()
// with a 2D canvas context. Pixels, y down, degrees clockwise, origin on the ground under the creature.
//
//   const rig = new ArtRig(json);
//   every frame:  rig.play("walk"); rig.update(dt);            // baked motion
//                 rig.reach("hand_l", x, y);                   // then your own rules, in this order
//                 rig.spring(["tail1","tail2","tail3"], dt, { stiff: 0.3, gravity: 200 });
//                 rig.draw(ctx, image, screenX, screenY);

const RAD = Math.PI / 180;

export class ArtRig {
  constructor(data) {
    if (data?.format !== "artsystem-rig") throw new Error("not an AI Game Toolkit rig");
    this.data = data; this.time = 0; this.name = null; this.done = false; this.bones = {}; this.kids = {}; this.springs = new Map(); this.walk = 0; this.fade = null;
    for (const b of data.bones) { this.kids[b.name] = []; if (b.parent) this.kids[b.parent].push(b.name); }
    this.rest();
  }
  rest() { for (const b of this.data.bones) this.bones[b.name] = { x: b.x, y: b.y, rot: 0, long: 1 }; return this; }
  /** Start an animation (or go on with it). blend = seconds to cross over from what is shown now. */
  play(name, { blend = 0.12, restart = false } = {}) {
    if (!this.data.animations[name] && !this.data.poses[name]) throw new Error(`no animation "${name}": ${[...Object.keys(this.data.animations), ...Object.keys(this.data.poses)].join(", ")}`);
    if (name !== this.name || restart) { this.fade = this.name === null || !blend ? null : { from: structuredClone(this.bones), left: blend, all: blend }; this.name = name; this.time = 0; this.done = false; }
    return this;
  }
  /** Move time on and set every bone to the animation. Call your own rules after it. */
  update(dt) {
    this.time += dt; const a = this.data.animations[this.name], p = this.data.poses[this.name]; if (!a && !p) { this.rest(); return this; }
    let i = 0, j = 0, t = 0;
    if (a) { const n = a.frames; let f = this.time * a.fps; if (a.mode === "once") { this.done = f >= n - 1; f = Math.min(f, n - 1); i = Math.floor(f); j = Math.min(n - 1, i + 1); } else if (a.mode === "pingpong" && n > 1) { f %= 2 * (n - 1); if (f > n - 1) f = 2 * (n - 1) - f; i = Math.floor(f); j = Math.min(n - 1, i + 1); } else { f %= n; i = Math.floor(f); j = (i + 1) % n; } t = f - Math.floor(f); }
    for (const b in this.bones) { const u = a ? a.tracks[b][i] : p[b], v = a ? a.tracks[b][j] : u; this.bones[b] = { x: u[0] + (v[0] - u[0]) * t, y: u[1] + (v[1] - u[1]) * t, rot: u[2] + wrap(v[2] - u[2]) * t, long: u[3] + (v[3] - u[3]) * t }; }
    if (this.fade) { this.fade.left -= dt; const k = Math.max(0, this.fade.left / this.fade.all); for (const b in this.bones) { const q = this.bones[b], o = this.fade.from[b]; q.x += (o.x - q.x) * k; q.y += (o.y - q.y) * k; q.rot += wrap(o.rot - q.rot) * k; q.long += (o.long - q.long) * k; } if (!k) this.fade = null; }
    return this;
  }
  /** Turn a bone and everything that hangs on it. */
  rotate(name, deg) { const c = this.bone(name); this.each(name, (q) => { const x = q.x - c.x, y = q.y - c.y, s = Math.sin(deg * RAD), k = Math.cos(deg * RAD); q.x = c.x + x * k - y * s; q.y = c.y + x * s + y * k; q.rot += deg; }); return this; }
  move(name, dx, dy) { this.each(name, (q) => { q.x += dx; q.y += dy; }); return this; }
  /** Point a bone at a place. from = the direction it has at rest in degrees; without it, the way to its child. */
  aim(name, x, y, { amount = 1, max = 180, from } = {}) { const b = this.bone(name), kid = this.kids[name][0], now = from !== undefined ? from + b.rot : kid ? Math.atan2(this.bones[kid].y - b.y, this.bones[kid].x - b.x) / RAD : (this.data.facing === "left" ? 180 : 0) + b.rot, d = wrap(Math.atan2(y - b.y, x - b.x) / RAD - now) * amount; return this.rotate(name, Math.max(-max, Math.min(max, d))); }
  /** The three bones of a hind leg, from the hip; null for a limb with two. */
  leg(name) { const l = [name]; for (let k = 0; k < 3; k++) { const p = this.parent(l[0]); if (!p || (k < 2 && this.kids[p].length > 1)) return null; l.unshift(p); } const up = this.parent(l[0]); return up && this.kids[l[0]].length === 1 && this.kids[up].length > 1 ? l.slice(0, 3) : null; }
  /** Bring a hand or foot to a place by bending the bones above it (two, or all three of a hind leg); it keeps its own angle. Returns how many pixels are missing. */
  reach(name, x, y) {
    const leg = this.leg(name);
    if (leg) { // thigh, shank and hock fold together
      const P = [...leg, name].map((n) => this.bones[n]), chord = Math.atan2(P[3].y - P[0].y, P[3].x - P[0].x), l = [0, 1, 2].map((k) => dist(P[k], P[k + 1])), bend = [0, 1, 2].map((k) => wrap((Math.atan2(P[k + 1].y - P[k].y, P[k + 1].x - P[k].x) - chord) / RAD) * RAD);
      const at = (f) => [l.reduce((s, q, k) => s + q * Math.cos(bend[k] * f), 0), l.reduce((s, q, k) => s + q * Math.sin(bend[k] * f), 0)], size = (f) => Math.hypot(...at(f)), goal = Math.hypot(x - P[0].x, y - P[0].y); let lo = 0, hi = Math.min(3, (150 * RAD) / Math.max(0.05, ...bend.map(Math.abs)));
      if (size(hi) < goal + 0.5) {
        for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (size(m) > goal) lo = m; else hi = m; }
        const f = (lo + hi) / 2, q = at(f), all = Math.atan2(y - P[0].y, x - P[0].x) - Math.atan2(q[1], q[0]), keep = P[3].rot;
        for (let k = 0; k < 3; k++) this.rotate(leg[k], wrap((all + bend[k] * f - Math.atan2(P[k + 1].y - P[k].y, P[k + 1].x - P[k].x)) / RAD));
        this.rotate(name, wrap(keep - P[3].rot)); return Math.max(0, goal - size(0));
      }
    }
    const mid = this.parent(name), top = this.parent(mid); if (!top) throw new Error(`${name} needs two bones above it`);
    const A = this.bones[top], B = this.bones[mid], C = this.bones[name], keep = C.rot, a = dist(A, B), b = dist(B, C), d0 = Math.hypot(x - A.x, y - A.y), d = Math.max(Math.abs(a - b) + 0.01, Math.min(a + b - 0.01, d0)), side = Math.sign((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)) || 1;
    const want = Math.atan2(y - A.y, x - A.x) - side * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d))); this.rotate(top, wrap((want - Math.atan2(B.y - A.y, B.x - A.x)) / RAD));
    this.rotate(mid, wrap((Math.atan2(y - B.y, x - B.x) - Math.atan2(C.y - B.y, C.x - B.x)) / RAD)); this.rotate(name, wrap(keep - C.rot)); return Math.max(0, d0 - a - b);
  }
  /** Feet on real ground: ground(x) gives its height under a point of the creature (0 = level, negative = higher). */
  plant(feet, ground) { const low = Math.max(0, ...feet.map((f) => ground(this.bone(f).x))), root = this.data.bones[0].name; if (low) this.move(root, 0, low); for (const f of feet) { const b = this.bones[f]; this.reach(f, b.x, b.y - low + ground(b.x)); } return this; }
  /** Bones with weight that arrive late: tails, ears, ropes, cloaks. List them from the root to the tip. */
  spring(names, dt, { stiff = 0.35, damp = 0.35, gravity = 0, key = names[0], shiftX = 0, shiftY = 0 } = {}) {
    // each bone keeps an angle and a speed of its own; shiftX/Y = how far the creature itself moved since the last frame
    const S = this.springs.get(key) ?? names.map(() => ({ off: 0, v: 0, was: null })); this.springs.set(key, S); const h = Math.min(dt, 0.05);
    names.forEach((n, i) => {
      const b = this.bones[n], kid = this.kids[n][0], K = kid ? this.bones[kid] : { x: b.x + 8 * Math.cos(b.rot * RAD), y: b.y + 8 * Math.sin(b.rot * RAD) }, q = S[i], dx = K.x - b.x, dy = K.y - b.y, L = Math.hypot(dx, dy) || 1, wx = b.x + shiftX, wy = b.y + shiftY, ang = Math.atan2(dy, dx) / RAD; let pull = 0;
      if (q.was) { const vx = wx - q.was.x, vy = wy - q.was.y; pull = (-(dx * vy - dy * vx) / (L * L)) / RAD; q.off -= wrap(ang - q.was.ang) * 0.6; } q.was = { x: b.x, y: b.y, ang }; // the root moves, the tip stays behind
      const cur = (ang + q.off) * RAD; q.v += pull * 6 + (gravity / L) * Math.cos(cur) * h / RAD; q.v += -q.off * (4 + 400 * stiff * stiff) * h; q.v *= Math.exp(-(1 + 14 * damp) * h); q.off = Math.max(-100, Math.min(100, q.off + q.v * h)); this.rotate(n, q.off);
    });
    return this;
  }
  /** Steps without a baked animation: feet stand while the body passes over them. distance = pixels walked since the last call. */
  step(feet, distance, { stride = 16, lift = 5, duty = 0.6, lag = 1 / feet.length } = {}) {
    this.walk = (this.walk + (distance * duty) / stride) % 1; const f = this.data.facing === "left" ? -1 : 1, home = Object.fromEntries(this.data.bones.map((b) => [b.name, b]));
    feet.forEach((n, i) => { let u = this.walk + i * lag; u -= Math.floor(u); const stand = u < duty, q = stand ? u / duty : (u - duty) / (1 - duty), x = stand ? 0.5 - q : q * q * (3 - 2 * q) - 0.5; this.reach(n, home[n].x + f * x * stride, home[n].y - (stand ? 0 : lift * Math.sin(Math.PI * q))); }); return this;
  }
  /** Where a point of a bone is now (dx, dy from its joint at rest): for torches, held things, hit boxes. */
  point(name, dx = 0, dy = 0) { const b = this.bone(name), s = Math.sin(b.rot * RAD), c = Math.cos(b.rot * RAD); return { x: b.x + dx * c - dy * s, y: b.y + dx * s + dy * c, rot: b.rot }; }
  /** Everything to draw, back to front: part (its rectangle x, y, w, h in the image and its pivot px, py), where the pivot goes, and the turn. */
  pieces() { return this.data.parts.map((part) => { const b = this.bones[part.bone], t = part.to && this.bones[part.to]; return { part, x: b.x, y: b.y, rot: t ? Math.atan2(t.y - b.y, t.x - b.x) / RAD - part.dir : b.rot, long: b.long }; }); }
  draw(ctx, image, x = 0, y = 0, { scale = 1, flip = false } = {}) {
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.translate(Math.round(x), Math.round(y)); ctx.scale(flip ? -scale : scale, scale);
    for (const q of this.pieces()) { ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot * RAD); ctx.drawImage(image, q.part.x, q.part.y, q.part.w, q.part.h, -q.part.px, -q.part.py, q.part.w, q.part.h); ctx.restore(); }
    ctx.restore();
  }
  bone(name) { const b = this.bones[name]; if (!b) throw new Error(`no bone "${name}": ${Object.keys(this.bones).join(", ")}`); return b; }
  parent(name) { return this.data.bones.find((b) => b.name === name)?.parent ?? null; }
  each(name, f) { f(this.bone(name)); for (const k of this.kids[name]) this.each(k, f); }
}
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180, clamp = (v) => Math.max(-1, Math.min(1, v)), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export default ArtRig;
