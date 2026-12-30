// What a tape of many keeps of the world itself: the ground, what is built, what runs, timers and tweens. Each is written
// down only when it is another than before; of the ground only the places that changed, of what runs a picture now and then,
// from which it runs on to the very tick that is wanted.

export class Past {
  constructor(game) { this.g = game; this.timers = []; this.tweens = []; this.heights = []; this.built = []; this.wet = []; this.h = null; this.px = null; this.names = 0; this.stamp = undefined; }
  add(i) {
    const g = this.g, T = g._timers, last = this.timers.at(-1); if (!last ? T.length : last.l.length !== T.length || last.l.some((q, k) => q.t !== T[k] || q.at !== T[k].at || q.f !== T[k].f)) this.timers.push({ i, time: g.time, l: T.map((t) => ({ t, at: t.at, f: t.f })) });
    const W = g._tweens; if (W.length || this.tweens.at(-1)?.l.length) this.tweens.push({ i, l: W.map((w) => [w, w.t]) });
    const L = g.land; if (L && !this.h) { this.h = L.h.slice(); this.px = L.over ? L.over.px.slice() : null; this.stamp = L.stamp; } else if (L && L.stamp !== this.stamp) { this.stamp = L.stamp; const at = [], was = []; for (let q = 0; q < L.h.length; q++) if (L.h[q] !== this.h[q]) { at.push(q); was.push(this.h[q]); this.h[q] = L.h[q]; } const pa = [], pw = []; if (L.over) { this.px ??= new Uint8Array(L.over.px.length); const P = L.over.px, O = this.px; for (let q = 0; q < P.length; q++) if (P[q] !== O[q]) { pa.push(q); pw.push(O[q]); O[q] = P[q]; } } this.heights.push({ i, at, was, pa, pw }); }
    if (!this.built.length || this.built.at(-1).stamp !== g.blockStamp) this.built.push({ i, stamp: g.blockStamp, blocks: [...g.blocks], maps: g.maps.map((c) => ({ rows: [...c.rows], holes: c.holes.map((h) => [...h]), opened: c.opened.map((h) => [...h]) })) });
    if (g.fluids.length) { const S = this.wet.at(-1), k = g.fluids.map((F) => F.stamp).join(), size = g.fluids.reduce((s, F) => s + (F.box ? (F.box[2] - F.box[0] + 1) * (F.box[3] - F.box[1] + 1) : 0), 0), src = g.fluids.flatMap((F) => F.sources.map((s) => s.rate)).join(); if (!S || S.src !== src || (S.k !== k && i - S.i >= Math.max(6, Math.round(size / 300)))) this.wet.push({ i, k, src, l: g.fluids.map(picture) }); }
  }
  trim(from) { for (const n of ["timers", "tweens", "built", "wet"]) { const l = this[n]; let k = 0; while (k + 1 < l.length && l[k + 1].i <= from) k++; if (k) l.splice(0, k); } let k = 0; while (k < this.heights.length && this.heights[k].i <= from) k++; if (k) this.heights.splice(0, k); }
  _at(l, i) { let k = l.length - 1; while (k >= 0 && l[k].i > i) k--; l.length = k + 1; return k < 0 ? null : l[k]; }
  /** First what one stands on. */
  ground(i) {
    const g = this.g, L = g.land; this.add(1e12); /* what changed since the last tick is taken back as well */ if (this.heights.at(-1)?.i > i) { while (this.heights.at(-1)?.i > i) { const q = this.heights.pop(); q.at.forEach((c, k) => { L.h[c] = this.h[c] = q.was[k]; }); q.pa.forEach((c, k) => { L.over.px[c] = this.px[c] = q.pw[k]; }); if (q.pa.length) L.repaint = true; } this.stamp = L.stamp = (L.stamp ?? 0) + 1; L.top = undefined; const [x, z] = [L.x0 + L.size[0], L.z0 + L.size[1]]; L.dirty = [L.x0, L.z0, x, z]; g._low = undefined; g._world.changes++; g._world.news.push([L.x0, L.z0, x, z]); }
    const B = this._at(this.built, i); if (B && B.stamp !== g.blockStamp) { const now = new Set(B.blocks), was = new Set(g.blocks); for (const b of g.blocks) if (!now.has(b) && b.handle) g._world.remove(b.handle); g.blocks = B.blocks.map((b) => { if (was.has(b)) return b; const { box, paint, hide, through, handle, ...more } = b; void handle; return g._made(box, paint, hide, through, more); }).filter(Boolean); B.maps.forEach((q, k) => { const c = g.maps[k]; if (!c) return; c.holes = q.holes.map((h) => [...h]); c.opened = q.opened.map((h) => [...h]); g._remap(c, q.rows); }); g._built_(); B.stamp = g.blockStamp; B.blocks = [...g.blocks]; }
  }
  rest(i, last) {
    const g = this.g, ago = (last - i) / 60, T = this._at(this.timers, i), then = g.time - ago; g._timers = (T?.l ?? []).map((q) => { q.t.at = q.at + g.time - then; q.t.f = q.f; return q.t; }); if (T) { T.time = g.time; T.l = g._timers.map((t) => ({ t, at: t.at, f: t.f })); }
    const W = this._at(this.tweens, i); g._tweens = (W?.l ?? []).filter(([w]) => !w.e.gone).map(([w, t]) => { w.t = t; return w; }); g._tweensSet = true;
    const S = this._at(this.wet, i); if (S) { g.fluids.forEach((F, k) => paste(F, S.l[k])); const t = g.ticks; g.ticks -= last - S.i; for (let k = S.i; k < i; k++) { g.ticks++; g._water(1 / 60); } g.ticks = t; S.k = ""; }
  }
}
function picture(F) { const B = F.box, s = { lost: F.lost, calm: F.calm, rates: F.sources.map((q) => [q, q.rate, q.given]), box: B ? [...B] : null }; if (!B) return s; const w = B[2] - B[0] + 1, h = B[3] - B[1] + 1; for (const n of ["d", "fx", "fz"]) { const o = (s[n] = new Float32Array(w * h)); for (let j = 0; j < h; j++) o.set(F[n].subarray((j + B[1]) * F.nx + B[0], (j + B[1]) * F.nx + B[0] + w), j * w); } return s; }
function paste(F, s) { for (const n of ["d", "fx", "fz"]) F[n].fill(0); F.box = null; F.stamp++; F.calm = 0; if (!s) { F.sources.length = 0; return; } F.lost = s.lost; F.sources = s.rates.map(([q, r, v]) => { q.rate = r; q.given = v; return q; }); const B = s.box; if (B) { const w = B[2] - B[0] + 1, h = B[3] - B[1] + 1; for (const n of ["d", "fx", "fz"]) for (let j = 0; j < h; j++) F[n].set(s[n].subarray(j * w, j * w + w), (j + B[1]) * F.nx + B[0]); F.box = [...B]; } F.calm = s.calm; }
