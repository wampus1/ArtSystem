// What the texture shows: every texel looks from the simple mesh at the full model behind it and takes over what is
// there: the letter with its bands, stitches and eyes, the course of a brick, the tuft of fur. Tones are steps of the
// author's ramps, as in a sprite. `soft` leaves the light to the game: only creases and the pattern are painted.
// `baked` paints the light of the model too, with its lamps and their shadows, for worlds without lights.

import { fit } from "../core/fittings.js";
import { textured } from "../core/surface.js";
import { hash3 } from "../core/surface.js";
import { brickAt, drapeFold } from "../core/structure.js";
import { seamGap, Spot, stitched } from "../core/made.js";
import { Built, CellInfo, inner3, Sculpt, Shape3, Solid, V3 } from "../core/sculpt.js";
import { add, cross, dot, len, mul, Piece, sub, unit } from "./forms.js";
import type { Chart } from "./unwrap.js";

export interface Texel { letter: string; step: number; n: V3; /** nothing there: the texel is cut out */ hole: boolean; /** a pattern put it there: it is no stray */ grained: boolean }
const RAD = Math.PI / 180, fr = (v: number) => v - Math.floor(v);
const L0: V3 = unit([0.45, 0.8, 0.4]);

export function painter(s: Sculpt, b: Built, info: (l: string) => CellInfo, light: "soft" | "baked") { let texel = 1;
  const { field, sdPrims, sdSolid, spotOn, nearest, dist, snapTo, spline, worn, skinUV, faceted, ridge, grain, roomy, way } = inner3, S = s.scale, big = Math.max(1, S), solids = b.solids;
  const core = solids.filter((o) => !o.paint && !o.ghost && o.s.kind !== "coat"), paints = solids.filter((o) => o.paint), cuts = core.filter((o) => o.cuts), coats = solids.filter((o) => o.s.kind === "coat"), all = roomy(core), T = (c?: string) => (c ? (s.colors ?? []).indexOf(c) : -1);
  // lights stand where the model has them; the sun and the main light come from a direction
  const at = (q: { joint?: string; v: V3 }): V3 => { const j = q.joint ? b.sk.at.get(q.joint) : undefined; return mul(j ? add(j.p, [0, 1, 2].map((k) => j.r[0][k] * q.v[0] + j.r[1][k] * q.v[1] + j.r[2][k] * q.v[2]) as V3) : q.v, S); };
  const lamps = light === "baked" ? (s.lights ?? []).filter((q) => q.kind === "lamp").map((q) => { const p = at(q.at!); return { p, power: q.power, reach: q.reach * S, hue: T(q.color), ask: roomy(core.filter((o) => { if (o.cuts) return true; const C = info(o.s.letter); return !C.fixed && C.finish !== "glow" && !o.s.clear && sdPrims(o, ...p, 1e9) > 0.4; })) }; }) : [], suns = light === "baked" ? (s.lights ?? []).filter((q) => q.kind === "sun" && q.dir).map((q) => ({ d: unit(q.dir!), power: q.power, hue: T(q.color) })) : [];
  const key = L0, bounds = core.reduce((a, o) => ({ lo: Math.min(a.lo, o.c[1] - o.R), hi: Math.max(a.hi, o.c[1] + o.R) }), { lo: 1e9, hi: -1e9 }), far = Math.min(90, bounds.hi - bounds.lo + 20);

  // --- decals: eyes, rivets, scars, seams, windows; found on the skin once -----------------------------------------
  interface Mark { c: V3; R: number; n: V3; u: V3; v: V3; w: number; h: number; s: Shape3; way?: V3[]; map?: Map<number, [string, number]>; tol: number }
  const marks: Mark[] = [], firm = core.filter((o) => !o.s.clear), skin = firm.length ? firm : core, slope = (p: V3): V3 => { const e = 0.5; return unit([field(skin, p[0] + e, p[1], p[2]) - field(skin, p[0] - e, p[1], p[2]), field(skin, p[0], p[1] + e, p[2]) - field(skin, p[0], p[1] - e, p[2]), field(skin, p[0], p[1], p[2] + e) - field(skin, p[0], p[1], p[2] - e)]); }, frame = (n: V3): [V3, V3] => { const u = Math.abs(n[1]) < 0.92 ? unit(cross([0, 1, 0], n)) : unit(cross(n, [0, 0, 1])); return [u, cross(n, u)]; };
  for (const d of b.decals) { if (d.s.loose) continue;
    if (d.s.kind === "dot") for (const p0 of d.pts) { const p = snapTo(skin, p0, S), n = slope(p), [u, v] = frame(n), [w, h] = d.s.size.map((q) => Math.max(1, Math.round(q * S))); marks.push({ c: p, R: Math.hypot(w, h) / 2 + 1.5, n, u, v, w: w / 2, h: h / 2, s: d.s, tol: 2.4 * big }); }
    else { const l = (d.pts.length > 2 ? spline(d.pts.map((v) => ({ v, r: 0 })), 6).map((q) => q.v) : [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => add(mul(d.pts[0], 1 - k / 8), mul(d.pts[1], k / 8)))).map((p) => snapTo(skin, p, S)), c = mul(l.reduce(add), 1 / l.length); marks.push({ c, R: Math.max(...l.map((p) => len(sub(p, c)))) + d.s.w + 1.5, n: [0, 0, 0], u: [0, 0, 0], v: [0, 0, 0], w: Math.max(0.5, d.s.w / 2), h: 0, s: d.s, way: l, tol: 2.4 * big }); } }
  for (const q of b.fits) { const o = q.s, [a, h] = o.pts[0].v.slice(-2).map((t) => t * S), T = o.set!.turned, C = Math.ceil(Math.hypot(a, h)) + 4, map = new Map<number, [string, number]>(), round = o.kind === "wheel" || o.kind === "dial", X = T ? q.v : q.u, Y = T ? mul(q.u, -1) : q.v;
    fit({ kind: o.kind, a: T ? h : a, b: T ? a : h, bars: o.set!.bars, frame: o.w * S, form: o.set!.form, lit: o.set!.lit, sill: o.set!.sill, pair: o.kind === "tiles" ? ((o.set!.pair ?? (o.set!.form === "boards" ? [6, 40] : o.set!.form === "bricks" ? [8, 4] : [6, 6])).map((t) => t * S) as [number, number]) : o.set!.pair, n: o.n, index: o.index ?? 0, seed: o.seed + o.line, ink: o.ink, letter: o.letter }, [C, C, 0], [1, 0, 0], [0, -1, 0], -1, (x, y, _d, l, t) => { if (x >= 0 && y >= 0 && x < 2 * C && y < 2 * C) map.set(y * 4096 + x, [l, t]); });
    marks.push({ c: q.c, R: C * 1.5, n: q.n, u: X, v: Y, w: C, h: round ? 0 : 1, s: o, map, tol: Math.max(2.4 * big, o.kind === "wheel" || o.kind === "tiles" || o.kind === "dial" ? h + 1.5 : Math.min(a, h) * 0.35) }); }

  // --- one place on the skin -----------------------------------------------------------------------------------------
  const rooms = new Map<Solid[], ReturnType<typeof roomy>>(), eyes = new Map<string, V3>(), gaze = (o: Solid, c: V3): V3 => { const k = c.join(); let g = eyes.get(k); if (!g) { const rest = core.filter((q) => q !== o && !q.cuts && len(sub(q.c, c)) < q.R + 8), e = 0.5, f = (d: V3) => (rest.length ? field(rest, ...add(c, d)) - field(rest, ...sub(c, d)) : d[0]); const out = unit([f([e, 0, 0]), f([0, e, 0]), f([0, 0, e])]); eyes.set(k, (g = unit(add(mul(out, 0.8), [0.6, 0, 0])))); } return g; };
  const near = (l: Solid[], p: V3, m: number) => l.filter((o) => len(sub(p, o.c)) < o.R + m);

  /** `list`: the forms the texel may show. `reach`: how far the detail stands off the mesh. */
  function look(list: Solid[], p0: V3, n0: V3, reach: number, thin: boolean): { p: V3; o: Solid; gone: boolean } {
    const from = reach; let t = -from, gone = false, id = -1; let p = p0, prev = 1e9;
    for (let i = 0; i < 24; i++) { p = sub(p0, mul(n0, t)); const d = field(list, ...p); id = inner3.hit(); if (d < 0.05) break; t += Math.max(0.12, d * 0.9); prev = d; if (t > from) { gone = true; break; } } void prev;
    if (gone) { p = snapTo(list, p0, S); const d = field(list, ...p); id = inner3.hit(); gone = thin && (Math.abs(d) > 0.4 || len(sub(p, p0)) > 0.85); }
    const o = solids[id] ?? list[0]; return { p, o, gone };
  }
  function shade(list: Solid[], p0: V3, n0: V3, reach: number, piece: Piece, chart: Chart, X: number, Y: number): Texel {
    const close = near(list, p0, reach + 4); if (!close.some((o) => !o.cuts)) close.push(...list); const q0 = look(close, p0, n0, reach, piece.look === "thin"); let { o } = q0; const p = q0.p;
    const e = o.s.kind === "cloth" ? 0.9 * big : 0.35, g = (d: V3) => field(close, p[0] + d[0], p[1] + d[1], p[2] + d[2]), f1 = g([e, -e, -e]), f2 = g([-e, -e, e]), f3 = g([-e, e, -e]), f4 = g([e, e, e]); let n = unit([f1 - f2 - f3 + f4, -f1 - f2 + f3 + f4, -f1 + f2 - f3 + f4]); if (q0.gone || o.prims[0].t === 3 || !(len(n) > 0.5)) n = n0; if (dot(n, n0) < 0 || (!piece.dense && !o.s.facet && dot(n, n0) > 0.6)) n = n0;
    const none: Texel = { letter: o.s.letter, step: 0, n, hole: true, grained: false }; if (q0.gone) return none;
    let c = o.s.letter, grown = !!o.s.grow; for (const q of paints) if ((!q.s.on || q.s.on.includes(c)) && len(sub(p, q.c)) < q.R && sdSolid(q, ...p, 0) < (q.s.grow ? 0.9 * (hash3(Math.floor(p[0]), Math.floor(p[1] * 0.7), Math.floor(p[2])) - 0.5) * 2 : 0)) { if (q.s.grow === "hang" && n[1] > 0.55) continue; c = q.s.letter; grown = !!q.s.grow; }
    for (const q of b.wears) if (o.s.kind !== "coat" && (q.s.on ? q.s.on.includes(o.s.letter) : o.s.pts.some((t) => q.s.pts.some((v) => v.joint === t.joint)))) { const m = worn(q, p, S); if (m) c = m; }
    if (o.hosts && o.s.trim) { const a = sdPrims(o, ...p, 1e9), k = 0.3, G = unit([sdPrims(o, p[0] + k, p[1], p[2], 1e9) - a, sdPrims(o, p[0], p[1] + k, p[2], 1e9) - a, sdPrims(o, p[0], p[1], p[2] + k, 1e9) - a]), t = dot(G, n); if (t < 0.965 && -a < (o.s.w === 1 ? 1.5 : o.s.w) * Math.max(1, S * 0.8) * Math.sqrt(Math.max(0.02, 1 - t * t))) c = o.s.trim; }
    if (o.s.trim && o.s.kind === "cloth") { const wide = (o.s.w === 1 ? 1.6 : o.s.w) * Math.max(1, S * 0.8); if (o.prims.some((q) => q.hem && len(sub(p, q.bc)) < q.br + wide && q.hem.some(([a, b]) => { const u = sub(b, a), w = sub(p, a), t = Math.max(0, Math.min(1, dot(w, u) / (dot(u, u) || 1))); return len(sub(w, mul(u, t))) < wide; }))) c = o.s.trim; }
    const q1 = nearest(o, p), w1 = sub(p, q1.a);
    if (o.s.pupil && q1.ra > 1.25 && dot(unit(w1), gaze(o, q1.a)) > 0.8) c = o.s.pupil;
    if (o.s.tip && !o.s.grow && (q1.t === 0 ? q1.u0 + Math.max(0, Math.min(1, dot(w1, q1.ab) / q1.l2)) * q1.L > 0.76 * o.prims.reduce((a, b) => Math.max(a, b.u0 + b.L), 0) : dot(w1, q1.ax[0]) / q1.r[0] > 0.42)) c = o.s.tip;
    let spot: Spot | undefined, sewn = 0, block = 0, seam = false;
    if (o.s.arch || o.s.roof?.rows) { const q = q1, u3 = dot(w1, q.ax[0]), v3 = dot(w1, q.ax[1]), w3 = dot(w1, q.ax[2]);
      if (q.mason) { const k3 = brickAt(q.mason, u3, v3, w3), k = hash3(k3.id, 21, q.mason.seed), up = q.mason.flat ? 0.08 : q.mason.build === "boards" ? 0.1 : 0.15; if (k3.ring && o.s.ink.frame) c = o.s.ink.frame; if (k3.joint) { sewn = -0.26; seam = true; } else if (q.mason.build !== "plain") block = up * (k < 0.22 ? -1 : k > 0.86 ? 0.8 : (k - 0.5) * 0.5); }
      else if (q.saw && dot(n0, q.ax[1]) > 0.15) { const m = Math.abs(dot(n0, q.ax[0])) > Math.abs(dot(n0, q.ax[2])) ? w3 : u3, y = -v3 / Math.max(0.2, Math.sqrt(Math.max(0.04, 1 - dot(n0, q.ax[1]) ** 2))) / q.saw.row, t = Math.floor(y), x = m / (q.saw.row * 1.2) + (t & 1) / 2, k = hash3(Math.floor(x), t, q.saw.seed), f = y - t; block = k < 0.14 ? -0.1 : k > 0.88 ? 0.1 : 0; sewn = f > 1 - 1.15 / q.saw.row ? -0.24 : fr(x) * q.saw.row * 1.2 < 0.9 ? -0.13 : f > 1 - 2.4 / q.saw.row ? 0.08 : 0; seam = sewn < -0.2; }
      else if (q.drape) { block = 0.2 * drapeFold(q.drape, u3, v3) * (w3 < 0 ? -1 : 1); if (o.s.trim && v3 < -q.drape.r[1] + Math.max(1.4, 2 * S)) c = o.s.trim; } }
    if (o.s.made) { const q = q1, k = (spot = spotOn(q, p)), fine = S < 0.62, wide = fine ? Math.max(0.95, o.s.w * S) : (o.s.w === 1 ? 1.5 : o.s.w) * (o.s.w === 1 ? Math.max(1, S * 0.8) : S), I: Record<string, string> = fine ? { ...o.s.ink, stitch: "" } : o.s.ink;
      if (q.turn) { for (const d of q.turn.bands) if (k.y < d.y0 && k.y > d.y1 && !k.inner) { c = d.c; sewn = Math.min(d.y0 - k.y, k.y - d.y1) < 0.7 ? -0.1 : 0; }
        if (o.s.made.seams && c === o.s.letter && !k.inner && k.u > 1.5) { const d = seamGap(k.a, o.s.made.seams, Math.max(1, Math.hypot(dot(w1, q.ax[0]), dot(w1, q.ax[2])))); if (d < 0.62) sewn = -0.3; else if (I.stitch && stitched(k.u, d - 2)) c = I.stitch; else if (d < 1.5) sewn = 0.06; } }
      if (I.vein) { const wing = Math.abs(k.v); if (wing < 0.75 && k.edge > 0.5) c = I.vein; else if (wing >= 0.75) { const f = fr((k.u * 1.0 + wing * 1.5) / 4.2); sewn = f < 0.27 ? -0.17 : f > 0.7 ? 0.05 : 0; if (k.v < 0) sewn -= 0.07; } }
      if (k.inner && q.turn && I.lining) c = I.lining; if (o.s.trim && k.edge < wide) c = o.s.trim; else if (I.stitch && !k.inner && stitched(k.along, k.edge - (o.s.trim ? wide + 1.4 : 2))) c = I.stitch; else if (o.s.trim && k.edge < wide + 0.9 && !k.inner) sewn = -0.16;
    } else if (o.s.leaf === "strap" && o.s.ink.stitch && S >= 0.62 && c === o.s.letter && stitched(q1.u0 + dot(w1, q1.ab) / (Math.sqrt(q1.l2) || 1), -dist(q1, ...p) - 1.4)) c = o.s.ink.stitch;

    // --- decals and fittings lie on top ---
    let cut = 0, over: [string, number] | undefined;
    for (const m of marks) { const d = sub(p, m.c); if (dot(d, d) > m.R * m.R) continue;
      if (m.map) { if (dot(n0, m.n) < 0.35 || Math.abs(dot(d, m.n)) > m.tol) continue; const x = Math.floor(m.w + dot(d, m.u)), y = Math.floor(m.w - dot(d, m.v)), hit = m.map.get(y * 4096 + x); if (!hit) continue; if (m.s.kind === "tiles") { if (c !== m.s.letter) continue; const l = hit[0] || c; over = [l, info(l).base + hit[1]]; continue; } over = hit[0] ? [hit[0], info(hit[0]).base + hit[1]] : over; if (!hit[0]) cut += hit[1]; continue; }
      if (m.way) { let best = 1e9, side = 0, run = 0, where = 0; for (let i = 0; i + 1 < m.way.length; i++) { const A = m.way[i], B = m.way[i + 1], u = sub(B, A), L2 = dot(u, u) || 1e-6, t = Math.max(0, Math.min(1, dot(sub(p, A), u) / L2)), h = sub(p, add(A, mul(u, t))), l = len(h); if (l < best) { best = l; side = dot(cross(unit(u), h), n0) * (Math.abs(u[1]) > Math.abs(u[0]) + Math.abs(u[2]) ? 1 : Math.sign(u[0] + u[2]) || 1); where = run + t * Math.sqrt(L2); } run += Math.sqrt(L2); }
        if (m.s.dash && where % (m.s.dash[0] + m.s.dash[1]) >= m.s.dash[0]) continue; if (best < m.w * Math.max(1, S * 0.7)) { if (m.s.crease) { if (info(c).group === info(m.s.letter).group) cut -= m.s.crease; else if (m.s.lip) over = [m.s.letter, info(m.s.letter).base]; } else over = [m.s.letter, info(m.s.letter).base]; } else if (m.s.lip && best < m.w + 1.05 && side > 0) cut += Math.sign(m.s.lip) * 0.8; continue; }
      if (Math.abs(dot(d, m.n)) > m.tol || dot(n0, m.n) < 0.2) continue; const lie = Math.abs(dot(m.u, chart.t)) < 0.6, [cx, cy] = chart.to(m.c), k = texel, wx = Math.max(1, Math.round(2 * (lie ? m.h : m.w) * k)), wy = Math.max(1, Math.round(2 * (lie ? m.w : m.h) * k)), x0 = Math.round(cx - wx / 2), y0 = Math.round(cy - wy / 2); // whole texels: a pupil one texel wide must not fall between two
      if (X >= x0 && X < x0 + wx && Y >= y0 && Y < y0 + wy) { if (m.s.crease) cut -= m.s.crease; else over = [m.s.letter, info(m.s.letter).base]; } }
    if (over) { c = over[0]; const C = info(c); if (C.fixed) return { letter: c, step: 0, n, hole: false, grained: true }; if (light === "soft") return { letter: c, step: Math.max(0, Math.min(C.n - 1, over[1])), n, hole: false, grained: true }; cut += over[1] - C.base; }

    const C = info(c); if (C.fixed) return { letter: c, step: 0, n, hole: false, grained: true };
    let own = 0, nn = n;
    if (o.s.kind === "coat" || o.s.kind === "fan") { const q = q1; if (o.s.form === "bump") own = 0.06 * q.hue!; else if (q.t === 0) { own = 0.3 * (Math.max(0, Math.min(1, dot(w1, q.ab) / q.l2)) - 0.5) + 0.16 * q.hue!; nn = unit(add(mul(n, 0.5), mul(q.N!, 0.6))); } else { const a = dot(w1, q.ax[0]) / q.r[0], d = dot(w1, q.ax[1]) / q.r[1]; own = (a * a * (a > 0 ? 1 : 0.2) + d * d * (o.s.row ? 0.95 : 0.7) > 0.55 ? (o.s.kind === "fan" ? -0.26 : -0.16) : 0.03 + 0.05 * a) + 0.05 * q.hue!; nn = unit(add(mul(n, 0.2), mul(q.N!, dot(q.N!, n0) < 0 ? -0.8 : 0.8))); } }
    if (o.hosts && o.s.bands && c === o.s.letter) { const t = dot(sub(p, o.prims[0].a), o.axis!) / (o.s.bands * Math.max(0.5, S)), a = fr(t); own = a > 0.76 ? -0.22 : a < 0.26 ? 0.09 : 0; }
    const base = o.hosts ? o.hosts.reduce((a, q) => (!q.cuts && sdPrims(q, ...p, 1e9) < sdPrims(a, ...p, 1e9) ? q : a)) : o, planes = C.relief === "planes" ? faceted(base, p) : null;
    const room = piece.near ? (rooms.get(piece.near) ?? rooms.set(piece.near, roomy(piece.near)).get(piece.near)!) : all; let ao = 0; for (const [r, k] of [[1.6, 0.42], [3.4, 0.32], [7, 0.24]]) ao += (k * Math.max(0, r - room(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r))) / r; if (s.place) for (const [r, k] of [[13, 0.16], [21, 0.14]]) ao += (k * Math.max(0, r - room(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r))) / r; ao = Math.max(0, 1 - ao);
    let v: number, most = 0, tint = -1; const m = planes ?? nn;
    if (light === "soft") { v = 0.487 + (s.place ? 0.06 : 0.115) * m[1] - (s.place ? Math.min(0.27, 0.42 * Math.max(0, 0.88 - ao)) : Math.min(0.12, 0.2 * Math.max(0, 0.8 - ao)) /* creases of a body open and close as it moves: a breath of shadow, no painted band */) + (planes ? 0.22 * (dot(m, L0) - dot(n, L0)) : 0); if (C.finish === "metal") v += m[1] > 0.45 ? 0.16 : m[1] > 0.1 ? 0.05 : m[1] < -0.3 ? -0.1 : 0; else if (C.finish === "gem" || C.finish === "wet") v += 0.3 * Math.max(0, dot(m, L0)) ** 10; }
    else { const nl = dot(m, key), lit = nl > 0 && !lamps.length ? way(all, p[0] + n[0] * 0.9, p[1] + n[1] * 0.9, p[2] + n[2] * 0.9, key[0], key[1], key[2], 1.4, far, 6, 0.8, 0.05, 1) : 1, dim = lamps.length ? 0.72 : 1;
      v = 0.05 + ao * (0.22 * Math.max(0, (nl + 0.45) / 1.45) + 0.1 * Math.max(0, m[1])) + (0.35 + 0.65 * ao) * (0.3 + 0.7 * lit) * 0.6 * Math.max(0, nl) + 0.05; v *= dim; if (C.finish === "metal") v = 0.55 * v + ao * (m[1] > 0.12 ? 0.34 : m[1] > -0.12 ? 0.03 : 0.16); const add2 = (g: number, hue: number) => { v += 0.44 * (1 - Math.exp(-1.7 * g)); if (g > most) { most = g; tint = hue; } };
      for (const q of lamps) { const w = sub(q.p, p), d = len(w), dir = mul(w, 1 / (d || 1)); let fall = Math.max(0, 1 - d / q.reach); if (!fall) continue; if (dot(m, dir) > 0) fall *= 0.12 + 0.88 * way(q.ask, p[0] + n[0] * 0.9, p[1] + n[1] * 0.9, p[2] + n[2] * 0.9, dir[0], dir[1], dir[2], 1.6, d - 1, 7, 0.9, 0.04, 1); add2(q.power * fall * (2 - fall) * (0.12 + 0.88 * Math.max(0, dot(m, dir))) * (0.4 + 0.6 * ao), q.hue); }
      for (const q of suns) { const a = dot(m, q.d); if (a > 0.04) add2(1.4 * q.power * (0.45 + 0.55 * a) * way(all, p[0] + n[0], p[1] + n[1], p[2] + n[2], q.d[0], q.d[1], q.d[2], 1.2, 260, 9, 0.8, 0.05, 1), q.hue); } }
    if (C.finish === "glow") v = 0.62 + 0.2 * m[1];
    if (spot?.inner && o.prims[0].turn) v = Math.min(0.42, v * 0.75); v += sewn + block + own; if (piece.dark) v -= piece.dark;
    if (o.s.ribs && (q1.t === 1 || q1.turn || q1.cyl)) { const x = dot(w1, q1.ax[0]), y = dot(w1, q1.ax[q1.cyl ? 1 : 2]), rr = Math.hypot(x, y), a = (Math.atan2(y, x) / (2 * Math.PI)) * o.s.ribs, f = Math.abs(a - Math.round(a)), arc = ((f * 2 * Math.PI) / o.s.ribs) * rr; if (rr > 0.15 * o.rad) v += arc < 0.75 * big ? (o.s.veil ? 0.17 : -0.2) : 0.07 * (f - 0.25) * 4; }
    if (o.s.fade && q1.t === 0) v -= 0.42 * o.s.fade * ((q1.u0 + Math.max(0, Math.min(1, dot(w1, q1.ab) / q1.l2)) * q1.L) / Math.max(1, o.prims.reduce((a, q) => Math.max(a, q.u0 + q.L), 0))) ** 1.4;
    if (o.s.facet && q1.cuts) v += 0.17 * ridge(q1, p, [0.5, 0.75, 0.45], 1.15 * big);
    const top = C.n - 1, mid = C.base, A = [0.08, 0.26, 0.46, 0.7, 0.92], out = [0.5, Math.max(0.6, mid * 0.55 + 0.2), mid + 0.35, Math.max(mid + 0.6, (mid + top) / 2 + 0.55), top + 0.1]; if (C.shine !== undefined) { const l = Math.min(top, mid + C.shine); out[4] = l + 0.6; out[3] = Math.min(out[3], l + 0.1); } let k = 0; while (k < 3 && v > A[k + 1]) k++; let f = out[k] + ((v - A[k]) / (A[k + 1] - A[k])) * (out[k + 1] - out[k]), mark = 0, grained = seam || block !== 0 || own !== 0 || cut !== 0;
    const surf = C.surface; if (grown) { const h = hash3(Math.floor(p[0] / 1.6), Math.floor(p[1] / 1.3), Math.floor(p[2] / 1.6)); f += h > 0.72 ? 1 : h < 0.26 ? -1 : 0; grained = true; }
    else if (surf && o.s.kind !== "coat" && o.s.kind !== "fan") { if (surf === "folds") { if (q1.t === 3) { const h = Math.abs(n0[1]) < 0.9 ? unit(cross([0, 1, 0], n0)) : ([1, 0, 0] as V3), a = dot(p, h) / big, y = p[1] / big, w = Math.sin(a / 1.35 + 0.8 * Math.sin(y / 11 + o.id) + 1.7 * Math.sin(a / 5.3 + o.id * 2)); f += w > 0.62 ? 0.6 : w < -0.45 ? -0.7 : 0; grained = true; } else if (o.s.kind !== "cloth") f += grain(surf, base, p, o.id * 7 + 3) * 3; } else { let [a, d] = skinUV(base, p); if (q1.t === 3) { const h = Math.abs(n0[1]) < 0.9 ? unit(cross([0, 1, 0], n0)) : ([1, 0, 0] as V3); a = -dot(p, cross(n0, h)); d = dot(p, h); } const t = textured(surf, f, mid, a, d, o.id * 7 + 3, 1, Math.min(12, Math.max(o.rad, 2.4))), calm = light === "soft" && (surf === "fur" || surf === "scales" || surf === "hide") ? 0.72 : 1; f += (t.f - f) * calm; mark = calm < 1 && t.m > 0 ? 0 : t.m; grained = true; } }
    if (light === "baked" && tint >= 0 && most > 0.22) c = s.lit?.[tint]?.[c] ?? c;
    const step = Math.max(C.base > 1 && !seam ? 1 : 0, Math.min(C.shine === undefined ? top : Math.min(top, mid + C.shine), Math.floor(f) + mark + Math.round(cut))); return { letter: s.graded?.[c] ?? c, step, n: nn, hole: false, grained };
  }
  return { /** texels per unit of the form, once the sheet is laid out */ fine: (k: number) => { texel = k; }, shade, coats };
}
