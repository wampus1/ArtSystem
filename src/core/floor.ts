// Ground seen at an angle. A tile texture laid flat over a floor stands up like a wall: what tells "ground" is that
// its courses get lower and its joints run together toward the horizon, and that both fade out there.

import { Palette } from "./palette.js";
import { Layered, clampTone } from "./effects.js";
import type { TextureParams } from "./texture.js";
import { hash2 } from "./rng.js";

export const FLOOR_KINDS = ["cobble", "bricks", "planks", "checker"];
/** `horizon`: canvas row where the ground would end; `vanish`: canvas column where the joints meet. */
export function applyFloor(l: Layered, pal: Palette, p: TextureParams & { horizon: number; vanish?: number }): Layered {
  const { w, h, data } = l.raster; let x0 = w, x1 = -1, y0 = h, y1 = -1; for (let i = 0; i < data.length; i++) if (data[i]) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return l; const H = p.horizon, up = H > y1, near = up ? y0 : y1 + 1, D = Math.max(2, Math.abs(near - H)), vx = p.vanish ?? (x0 + x1 + 1) / 2, s = Math.max(3, p.scale), q = 0.55, vert = p.dir === "vertical";
  // where a pixel lies on the ground, in units of one near pixel
  const cu = p.kind === "planks" ? (vert ? s : s * 9) : p.kind === "bricks" ? s * 2 : p.kind === "cobble" ? s * 1.35 : s, cw = p.kind === "planks" ? (vert ? s * 9 : s) : s, depth = (y: number) => D / Math.max(0.6, Math.abs(y - H));
  const cell = (x: number, y: number) => { const t = depth(y + 0.5), X = (x + 0.5 - vx) * t, Z = (D * t) / q; if (p.kind === "planks" && vert) { const u = Math.floor(X / cu), off = hash2(u, 1, p.seed) * cw, v = Math.floor((Z + off) / cw); return [u, v]; } const v = Math.floor(Z / cw), off = p.kind === "checker" ? 0 : p.kind === "cobble" ? (v & 1 ? 0.5 : 0) + (hash2(v, 9, p.seed) - 0.5) * 0.3 : p.kind === "planks" ? hash2(v, 1, p.seed) : v & 1 ? 0.5 : 0; let u = Math.floor(X / cu + off); if (p.kind === "cobble") { const f = X / cu + off - u, a = 0.3 * (hash2(u, v, p.seed) - 0.5), b = 1 + 0.3 * (hash2(u + 1, v, p.seed) - 0.5); if (f < a) u--; else if (f >= b) u++; } return [u, v]; };
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * w + x, c = data[i]; if (!c || l.lock[i] & 1 || !pal.rampOf(c)) continue;
    const t = depth(y + 0.5), tall = (Math.min(cw, cu * 3) * q) / (t * t), wide = cu / t; if (tall < 1.1 && !(vert && wide >= 6)) continue; // too far away to part one stone from the next
    const [u, v] = cell(x, y), R = cell(x + 1, y), B = cell(x, y + (up ? -1 : 1)), T = cell(x, y - (up ? -1 : 1)), far = tall < 2.6, k = hash2(u, v, p.seed + 3), diff = (a: number[]) => a[0] !== u || a[1] !== v; let g = 0;
    if (p.kind === "checker") { g = (u + v) & 1 ? -2 : 0; if (!far && tall > 5 && diff(B)) g -= 1; else if (!far && tall > 5 && diff(T) && !((u + v) & 1)) g = 1; }
    else {
      const joint = diff(B) || diff(R), base = k < p.density * 0.45 ? -1 : k > 1 - p.density * (p.kind === "planks" ? 0.05 : 0.12) && !far ? 1 : 0;
      if (far) g = p.kind === "planks" && vert ? (R[0] !== u ? -1 : 0) : diff(B) && k < 0.8 ? -1 : 0; // only courses are left
      else if (joint) g = tall > 4 && !(p.kind === "planks" && B[1] !== v && B[0] === u && vert) ? -2 : -1;
      else if (diff(T) || (p.kind === "planks" && vert && cell(x - 1, y)[0] !== u)) g = tall > 4 ? Math.min(1, base + 1) : base;
      else g = base;
      if (p.kind === "planks" && !joint && !far && g === 0) { const a = vert ? (x + 0.5 - vx) * t : (D * t) / q, b = vert ? (D * t) / q : (x + 0.5 - vx) * t; if (hash2(Math.floor(a / 1.6), Math.floor(b / (s * 2.5)), p.seed + 5) < p.density * 0.16) g = -1; } // grain runs along the board
    }
    const n = clampTone(Math.max(-3, Math.min(1, g)), p.tones ?? 4); if (n) data[i] = pal.shift(c, n);
  }
  return l;
}
