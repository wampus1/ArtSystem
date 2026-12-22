// Seamless material textures (texture ... tile=true): the node's box is ONE PERIOD of a repeating
// surface. Everything is computed on a torus: unit sizes are snapped so a whole number of courses
// fits, and every cluster that leaves one side comes back in on the other. Meant for 8..64 px
// tiles, so each material is drawn the way it is drawn at that size: a recess line, a lit edge,
// a body, and a few irregular accents placed evenly instead of at random.

import { Palette } from "./palette.js";
import { Layered, lightDir, clampTone } from "./effects.js";
import type { TextureParams } from "./texture.js";
import { rng, hash2 } from "./rng.js";

const mod = (a: number, n: number) => ((a % n) + n) % n;

export function applyTileTexture(l: Layered, pal: Palette, p: TextureParams): Layered {
  const { w: rw, h: rh, data } = l.raster;
  let x0 = rw, y0 = rh, x1 = -1, y1 = -1;
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) if (data[y * rw + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return l;
  const W = x1 - x0 + 1, H = y1 - y0 + 1;
  const st = new Int8Array(W * H), color = new Uint8Array(W * H);
  const at = (x: number, y: number) => mod(y, H) * W + mod(x, W);
  const set = (x: number, y: number, v: number) => { st[at(x, y)] = v; };
  const R = rng(p.seed);
  const [lx, ly] = lightDir(p.light);
  // a 32 px tile gets bigger units with something on them, not four times as many small ones
  const s = Math.max(2, Math.round(p.scale * (p.auto && Math.min(W, H) >= 24 ? (p.kind === "rock" || p.kind === "foliage" ? 1.2 : 1.7) : 1)));
  const big = s >= 6;
  /** Cut n px into about n/unit parts (a multiple of `mult`); returns the starting edges. */
  const cuts = (n: number, unit: number, mult = 1): number[] => {
    const k = Math.max(mult, Math.round(n / unit / mult) * mult);
    return Array.from({ length: k }, (_, i) => Math.floor((i * n) / k));
  };
  /** Points spread evenly on the torus (best of several candidates: blue-noise-like). */
  const spread = (n: number): [number, number][] => {
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      let best: [number, number] = [0, 0], bd = -1;
      for (let t = 0; t < 14; t++) {
        const q: [number, number] = [Math.floor(R() * W), Math.floor(R() * H)];
        let d = Infinity;
        for (const o of pts) { const dx = Math.abs(q[0] - o[0]), dy = Math.abs(q[1] - o[1]); d = Math.min(d, Math.hypot(Math.min(dx, W - dx), Math.min(dy, H - dy))); }
        if (d > bd) { bd = d; best = q; }
      }
      pts.push(best);
    }
    return pts;
  };
  const cellOf = (edges: number[], v: number) => { let k = edges.length - 1; while (edges[k] > v) k--; return k; };

  /** Big units get used: cracks running in from a joint, chipped edges, small pits. */
  function wear() {
    const g = (x: number, y: number) => st[at(x, y)], n = Math.max(3, Math.round((W * H * (0.3 + p.density)) / 95));
    spread(n * 2).forEach(([x, y], k) => {
      if (g(x, y) === -2) return;
      if (k % 4 === 0) { // crack
        let cx = x, cy = y; const dx = R() < 0.5 ? 1 : -1, len = 3 + Math.floor(R() * 3), vert = p.kind !== "planks";
        if (!vert) { for (let q = 0; q < len + 3; q++) { if (g(cx + q, cy) === -2) break; set(cx + q, cy, -1); } return; }
        for (let q = 0; q < len; q++) {
          if (g(cx, cy) === -2) break;
          set(cx, cy, q < len - 1 ? -2 : -1);
          if (g(cx - Math.sign(lx || 1), cy) >= -1 && q > 0 && q < len - 1) set(cx - Math.sign(lx || 1), cy, Math.min(1, g(cx - Math.sign(lx || 1), cy) + 1));
          if (q % 2) cx += dx; cy++;
        }
      } else if (k % 4 === 1) { // chip out of the nearest lit edge
        for (let q = 0; q < s; q++) if (g(x, y - q) === 1 && g(x, y - q - 1) === -2) { set(x, y - q, -2); set(x + 1, y - q, -1); set(x, y - q + 1, 1); break; }
      } else { const v = Math.max(-1, g(x, y) - 1); if (g(x + 1, y) !== -2) { set(x, y, v); set(x + 1, y, v); if (k % 4 === 2 && g(x, y + 1) === 0) set(x + 1, y + 1, Math.min(1, g(x, y + 1) + 1)); } }
    });
  }

  switch (p.kind) {
    case "bricks": {
      const bh = Math.max(3, s), rows = cuts(H, bh, 2), cols = cuts(W, bh * 2);
      for (let y = 0; y < H; y++) {
        const r = cellOf(rows, y), yy = y - rows[r], hh = (rows[r + 1] ?? H) - rows[r];
        const off = r & 1 ? Math.round(W / cols.length / 2) : 0;
        for (let x = 0; x < W; x++) {
          const X = mod(x + off, W), c = cellOf(cols, X), xx = X - cols[c], ww = (cols[c + 1] ?? W) - cols[c];
          if (yy === hh - 1 || xx === ww - 1) { set(x, y, -2); continue; }
          const v = hash2(r, c, p.seed), worn = v < p.density * 0.4;
          let t = yy === 0 ? 1 : 0; // lit top edge
          if (yy === hh - 2 && hh > 3) t = -1; // shaded lower edge
          if (worn) t = Math.min(t, yy === 0 ? 0 : -1); // some bricks a tone darker
          if (yy === 0 && xx === ww - 2 && ww > 4) t = Math.min(t, 0);
          set(x, y, t);
        }
      }
      break;
    }
    case "planks": {
      const vert = p.dir === "vertical", A = vert ? W : H, B = vert ? H : W;
      const boards = cuts(A, Math.max(3, s + 1));
      const put = (a: number, b: number, v: number) => (vert ? set(a, b, v) : set(b, a, v));
      for (let k = 0; k < boards.length; k++) {
        const a0 = boards[k], n = (boards[k + 1] ?? A) - a0, joint = Math.floor(((k * 0.618) % 1) * B);
        const tone = hash2(k, 3, p.seed) < 0.2 ? -1 : 0;
        for (let a = 0; a < n; a++) for (let b = 0; b < B; b++) put(a0 + a, b, a === n - 1 ? -2 : a === 0 ? tone + 1 : tone);
        for (let a = 0; a < n - 1; a++) { put(a0 + a, joint, -2); if (n > 3) put(a0 + a, joint + 1, 1); }
        if (big) { const m = a0 + Math.floor((n - 1) / 2); put(m, joint - 2, -2); put(m, joint + 3, -2); } // nails either side of the joint
        // a grain streak or two per board, away from the joint
        if (n >= 4) for (let g = 0; g < Math.max(1, Math.round((B / 10) * p.density * 2)); g++) {
          const len = (big ? 5 : 2) + Math.floor(R() * (big ? 6 : 3)), b0 = joint + 3 + Math.floor(R() * Math.max(1, B - len - 4)), a = a0 + 1 + Math.floor(R() * (n - 2));
          for (let q = 0; q < len; q++) put(a, b0 + q, tone - 1);
        }
      }
      break;
    }
    case "shingles": {
      const rows = cuts(H, Math.max(3, s + 1), 2), cols = cuts(W, Math.max(5, Math.round(s * 1.6)));
      for (let y = 0; y < H; y++) {
        const r = cellOf(rows, y), yy = y - rows[r], hh = (rows[r + 1] ?? H) - rows[r], off = r & 1 ? Math.round(W / cols.length / 2) : 0;
        for (let x = 0; x < W; x++) {
          const X = mod(x + off, W), c = cellOf(cols, X), xx = X - cols[c], ww = (cols[c + 1] ?? W) - cols[c];
          const corner = yy === hh - 1 && (xx === 0 || xx >= ww - 2);
          let t = xx === ww - 1 ? -2 : yy === 0 ? -1 : yy === hh - 1 ? 1 : 0; // the row above shades the top, the lip is lit
          if (corner) t = -2; // rounded lower corners
          if (t === 0 && hash2(r, c, p.seed) < p.density * 0.4) t = -1;
          set(x, y, t);
        }
      }
      break;
    }
    case "cobble": case "rock": {
      // stones/facets: cells of a jittered grid on the torus
      const gap = p.kind === "cobble", u = Math.max(4, gap ? s : s * 0.8);
      const nr = Math.max(2, Math.round(H / (u * 0.85))), nc = Math.max(2, Math.round(W / u));
      const pts: { x: number; y: number; t: number }[] = [];
      for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) pts.push({ x: ((c + (r & 1 ? 0.5 : 0) + 0.5 + (R() - 0.5) * 0.5) * W) / nc, y: ((r + 0.5 + (R() - 0.5) * 0.4) * H) / nr, t: R() });
      const id = new Int16Array(W * H), edge = new Float32Array(W * H);
      const near = (px: number, py: number): [number, number] => {
        let b = 0, d1 = Infinity, d2 = Infinity;
        for (let k = 0; k < pts.length; k++) {
          let dx = Math.abs(px - pts[k].x), dy = Math.abs(py - pts[k].y); dx = Math.min(dx, W - dx); dy = Math.min(dy, H - dy) * 1.15;
          const d = Math.hypot(dx, dy);
          if (d < d1) { d2 = d1; d1 = d; b = k; } else if (d < d2) d2 = d;
        }
        return [b, d2 - d1];
      };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [b, e] = near(mod(x + 0.5, W), mod(y + 0.5, H)); id[at(x, y)] = b; edge[at(x, y)] = e; }
      const sx = Math.sign(Math.round(lx * 1.4)), sy = Math.sign(Math.round(ly * 1.4));
      if (gap) {
        // the recess: a pixel whose right or lower neighbor belongs to another stone (1 px wide)
        const rec = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (id[at(x, y)] !== id[at(x + 1, y)] || id[at(x, y)] !== id[at(x, y + 1)]) rec[at(x, y)] = 1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          if (rec[at(x, y)]) { set(x, y, -2); continue; }
          const lit = (sx && rec[at(x + sx, y)]) || (sy && rec[at(x, y + sy)]), dark = (sx && rec[at(x - sx, y)]) || (sy && rec[at(x, y - sy)]);
          const base = pts[id[at(x, y)]].t < p.density * 0.5 ? -1 : 0;
          set(x, y, lit && !dark ? base + 1 : dark && !lit ? -1 : base);
        }
      } else {
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const a = id[at(x, y)], t = pts[a].t, base = t < 0.3 ? -1 : t > 0.8 ? 1 : 0;
          const up = id[at(x + sx, y + sy)], dn = id[at(x - sx, y - sy)];
          let v = base;
          if (up !== a && base < 1) v = base + 1; // the ledge toward the light catches it
          else if (dn !== a && hash2(Math.min(a, dn), Math.max(a, dn), p.seed) < 0.75) v = -2; // crack behind it
          set(x, y, v);
        }
      }
      break;
    }
    case "foliage": {
      const r0 = Math.max(2, s * 0.7), n = Math.max(4, Math.round((W * H) / (r0 * r0 * 2.4)));
      st.fill(-2);
      const cl = spread(n).map(([x, y]) => ({ x, y, r: r0 * (0.85 + 0.35 * R()) }));
      cl.sort((a, b) => a.y - b.y);
      if (s >= 5) { // room for leaves: each clump is a shaded ball with a scalloped rim and a few leaf tips
        for (const c of cl) {
          const ph = R() * 6, B = Math.ceil(c.r * 1.15);
          for (let dy = -B; dy <= B; dy++) for (let dx = -B; dx <= B; dx++) {
            const d = Math.hypot(dx, dy), r = c.r * (1 + 0.14 * Math.cos(5 * Math.atan2(dy, dx) + ph));
            if (d > r + 0.2) continue;
            const f = (dx * lx + dy * ly) / c.r;
            set(c.x + dx, c.y + dy, d > r - 1 && f < 0.1 ? -2 : Math.hypot(dx - lx * c.r * 0.42, dy - ly * c.r * 0.42) < c.r * 0.42 ? 1 : f > -0.3 ? 0 : -1);
          }
          for (let k = 0; k < 4; k++) {
            const a = R() * 6.283, q = c.r * (0.25 + 0.35 * R()), x = Math.round(c.x + Math.cos(a) * q), y = Math.round(c.y + Math.sin(a) * q), up = Math.cos(a) * lx + Math.sin(a) * ly > 0;
            set(x, y, up ? 1 : 0); set(x + 1, y + 1, up ? 1 : 0); set(x + 1, y, up ? 0 : -1); set(x + 2, y + 1, -1);
          }
        }
        break;
      }
      for (const c of cl) for (let dy = -Math.ceil(c.r); dy <= c.r; dy++) for (let dx = -Math.ceil(c.r); dx <= c.r; dx++) {
        if (dx * dx + dy * dy > c.r * c.r + 0.4) continue;
        const f = (dx * lx + dy * ly) / c.r;
        const rim = dx * dx + dy * dy > (c.r - 1) * (c.r - 1);
        set(c.x + dx, c.y + dy, f > 0.4 ? 1 : f > -0.35 ? 0 : rim ? -2 : -1);
      }
      break;
    }
    case "grass": {
      // seen from above: tufts of 2-3 blades, lit tips over a dark root
      const n = Math.max(3, Math.round((W * H * (0.35 + p.density)) / (s >= 5 ? 42 : 24)));
      let spots = spread(n);
      if (Math.min(W, H) >= 48) {
        // a big tile needs something big on it: patches of deeper grass, the lighter grass in front
        // of them reaching up into them blade by blade, tufts bunched at the edges, calm in between
        const lobes = spread(Math.max(3, Math.round((W * H) / 800))).flatMap(([x, y]) => Array.from({ length: 3 }, () => ({ x: x + (R() - 0.5) * 16, y: y + (R() - 0.5) * 8, r: 5 + R() * 4 })));
        const tor = (d: number, n: number) => { const q = mod(d, n); return Math.min(q, n - q); };
        const deep = new Uint8Array(W * H), was = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lobes.some((o) => Math.hypot(tor(x - o.x, W) / o.r, tor(y - o.y, H) / (o.r * 0.62)) < 1)) was[at(x, y)] = deep[at(x, y)] = 1;
        const reach = Array.from({ length: W }, (_, x) => (x % 3 === 1 ? 2 + Math.floor(R() * 3) : x % 3 === 2 ? Math.floor(R() * 2) : 0));
        for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
          if (was[at(x, y)] && !was[at(x, y + 1)]) { const n = reach[mod(x + y, W)]; for (let q = 0; q < n; q++) deep[at(x, y - q)] = 0; if (n > 2) set(x, y - n + 1, 1); }
          else if (!was[at(x, y)] && was[at(x, y + 1)]) { const n = reach[mod(x + 2 * y, W)]; for (let q = 0; q < n - 1; q++) deep[at(x, y - q)] = 1; } // and its own blades stand up behind
        }
        // inside a patch: rows of taller blades over the dark, or it reads as a hole in the ground
        const rows = cuts(H, 5, 2), cols = cuts(W, 4), jit = Array.from({ length: rows.length * cols.length }, () => R());
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = at(x, y); if (!deep[i] || st[i]) continue;
          const r = cellOf(rows, y), X = mod(x + (r & 1 ? 2 : 0), W), c = cellOf(cols, X), u = X - cols[c], v = y - rows[r], j = jit[r * cols.length + c], lean = j < 0.5 ? 1 : 2;
          const blade = j < 0.85 && ((u === lean && v >= (j < 0.3 ? 0 : 1)) || (u === 3 - lean && v >= 3));
          st[i] = blade ? 0 : -1;
        }
        const edge = (x: number, y: number) => { let a = 0; for (let k = 0; k < 8; k++) a += was[at(x + Math.round(6 * Math.cos(k * 0.785)), y + Math.round(5 * Math.sin(k * 0.785)))]; return a; };
        spots = spots.filter(([x, y], k) => { const e = edge(x, y); return was[at(x, y)] ? k % 3 === 0 : e > 0 ? k % 4 > 0 : k % 4 === 0; });
      }
      spots.forEach(([x, y], k) => {
        if (s >= 5 && k % 3 !== 2) { // a fan of three blades, the middle one tallest
          const m = k % 2 ? 1 : -1;
          for (let q = 0; q < 4; q++) set(x + (q > 2 ? m : 0), y - q, q > 1 ? 1 : 0);
          set(x - 2, y - 1, 1); set(x - 1, y, 0); set(x + 2, y - 2, 1); set(x + 1, y - 1, 0); set(x + 1, y, 0);
          for (let q = 0; q <= 1; q++) set(x + q, y + 1, -1);
          set(x + 1, y - 2, -1); set(x - 1, y - 1, -1);
          return;
        }
        const hgt = s >= 3 && k % 3 !== 2 ? 2 : 1;
        for (let q = 0; q < hgt; q++) set(x, y - q, 1);
        if (k % 2 === 0) { set(x + 2, y, 1); set(x + 1, y + 1, -1); }
        else set(x, y + 1, -1);
      });
      break;
    }
    case "waves": {
      const rows = cuts(H, Math.max(3, s), 1);
      rows.forEach((y, r) => {
        const n = Math.max(1, Math.round(W / (s * 3))), off = Math.floor(((r * 0.618) % 1) * W);
        for (let k = 0; k < n; k++) {
          const len = Math.max(2, Math.round(s * (0.7 + 0.8 * R()))), x = off + Math.floor((k * W) / n) + Math.floor(R() * 2);
          for (let q = 0; q < len; q++) set(x + q, y, 1);
          set(x - 1, y + 1, 1); set(x + len, y + 1, 1); // the crest droops at its ends
          for (let q = 1; q < len - 1; q++) set(x + q, y + 1, -1);
        }
      });
      break;
    }
    case "craters": {
      const n = Math.max(2, Math.round((W * H * p.density) / 45));
      spread(n).forEach(([x, y], k) => {
        const r = k % 3 === 0 ? Math.max(1.6, Math.min(s / 2, Math.min(W, H) / 5)) : 1;
        for (let dy = -Math.ceil(r + 1); dy <= r + 1; dy++) for (let dx = -Math.ceil(r + 1); dx <= r + 1; dx++) {
          const d = Math.hypot(dx, dy), f = dx * lx + dy * ly;
          if (d <= r) set(x + dx, y + dy, f > 0.3 * r ? -2 : -1); else if (d <= r + 1 && f < -0.5 * d) set(x + dx, y + dy, 1);
        }
      });
      break;
    }
    case "grain": {
      const n = Math.max(4, Math.round((W * H * (0.25 + p.density)) / 14));
      const shapes = [[[0, 0], [1, 0]], [[0, 0]], [[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [2, 0]]];
      spread(n).forEach(([x, y], k) => {
        const v = k % 4 === 0 ? 1 : k % 4 === 2 ? Math.min(-1, p.tone - 1) : p.tone;
        for (const [dx, dy] of shapes[k % (s >= 3 ? 5 : 3)]) set(x + dx, y + dy, v);
      });
      break;
    }
    case "stars": {
      if (p.color === null) break;
      const dim = pal.shift(p.color, -1), n = Math.max(2, Math.round((W * H * p.density) / 40));
      spread(n).forEach(([x, y], k) => {
        color[at(x, y)] = k % 3 === 0 ? p.color! : dim;
        if (k === 0 && Math.min(W, H) >= 12) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) color[at(x + dx, y + dy)] = dim;
      });
      break;
    }
  }
  if (big && ["bricks", "planks", "shingles", "cobble", "rock"].includes(p.kind)) wear();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y + y0) * rw + x + x0, c = data[i], k = y * W + x;
    if (!c || (l.lock[i] & 1)) continue;
    if (color[k]) { data[i] = color[k]; continue; }
    if (!pal.rampOf(c)) continue;
    const t = clampTone(Math.max(-2, Math.min(1, st[k])), p.tones ?? 4);
    if (t) data[i] = pal.shift(c, t);
  }
  return l;
}
