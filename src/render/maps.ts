// Pictures that go with the picture: which way every pixel faces (normal map) and what shines by
// itself (glow map). Engines light the sprite with them, so a lamp in the game moves over the art.

import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { decodeLegend } from "../core/sprite.js";
import { plainRows, readSculpt } from "../core/sculpt.js";
import { posedAs, sculptProps } from "../core/sculptnode.js";

/** RGBA. x right, y UP (OpenGL style, as Godot and Unity expect), z toward the viewer. */
export function normalMap(doc: ArtDocument): Uint8Array {
  const r = render(doc), { w, h, data } = r.canvas, out = new Uint8Array(w * h * 4), N = new Float32Array(w * h * 2), has = new Uint8Array(w * h);
  for (const n of doc.nodes.values()) {
    const model = n.kind === "sprite" ? readSculpt(n.props) : null, b = r.layout.boxes.get(n.id); if (!model || !b || n.hidden) continue; const q = sculptProps(doc, n.props, posedAs(n.props), model).r;
    q.rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const X: number = b.x + x, Y: number = b.y + y, i: number = Y * w + X; if (row[x] === "." || X < 0 || Y < 0 || X >= w || Y >= h || r.owner[i] !== n.id) continue; N[i * 2] = q.nx[y * model.w + x]; N[i * 2 + 1] = q.ny[y * model.w + x]; has[i] = 1; } });
  }
  // everything else is a drawing: its silhouette swells a little toward the viewer, outlines take after their neighbors
  const inside = new Float32Array(w * h); for (let pass = 0; pass < 2; pass++) for (let k = 0; k < w * h; k++) { const i = pass ? w * h - 1 - k : k, x = i % w, y = (i / w) | 0, d = pass ? 1 : -1, a = x + d < 0 || x + d >= w ? 0 : inside[i + d], b = y + d < 0 || y + d >= h ? 0 : inside[i + d * w]; if (!data[i]) inside[i] = 0; else { const v = Math.min(a, b) + 1; inside[i] = pass ? Math.min(inside[i], v) : v; } }
  for (let i = 0; i < w * h; i++) {
    if (!data[i]) { out[i * 4] = out[i * 4 + 1] = 128; out[i * 4 + 2] = 255; continue; } const x = i % w, y = (i / w) | 0; let nx = N[i * 2], ny = N[i * 2 + 1];
    if (!has[i]) {
      let k = 0; nx = ny = 0; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy, j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && has[j]) { nx += N[j * 2]; ny += N[j * 2 + 1]; k++; } }
      if (k) { nx /= k; ny /= k; } else { const at = (X: number, Y: number) => (X < 0 || Y < 0 || X >= w || Y >= h ? 0 : Math.min(6, inside[Y * w + X])), e = Math.max(0, 1 - at(x, y) / 6); nx = (at(x - 1, y) - at(x + 1, y)) * 0.35 * e; ny = (at(x, y + 1) - at(x, y - 1)) * 0.35 * e; }
    }
    const l = Math.hypot(nx, ny), m = l > 0.98 ? 0.98 / l : 1; nx *= m; ny *= m; out[i * 4] = Math.round(127.5 + 127.5 * nx); out[i * 4 + 1] = Math.round(127.5 + 127.5 * ny); out[i * 4 + 2] = Math.round(127.5 + 127.5 * Math.sqrt(1 - nx * nx - ny * ny)); out[i * 4 + 3] = 255;
  }
  return out;
}
/** RGBA: only what has the finish :glow (effects have it), in its own color. */
export function glowMap(doc: ArtDocument): Uint8Array {
  const r = render(doc), { w, h, data } = r.canvas, lut = doc.palette.lut(), out = new Uint8Array(w * h * 4);
  for (const n of doc.nodes.values()) {
    if (n.kind !== "sprite" || n.hidden) continue; const shine = new Set([...decodeLegend(n.props.legend)].filter(([, e]) => e.finish === "glow").map(([k]) => k)), b = r.layout.boxes.get(n.id); if (!shine.size || !b) continue;
    n.props.rows.split("/").forEach((row, y) => { for (let x = 0; x < row.length; x++) { const X: number = b.x + x, Y: number = b.y + y, i: number = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || !shine.has(row[x]) || r.owner[i] !== n.id) continue; out.set(lut.subarray(data[i] * 4, data[i] * 4 + 4), i * 4); } });
  }
  return out;
}
/** RGBA: the art almost without its baked light and with none of its colored light, for scenes that the game lights itself through the normal map. */
export function baseMap(doc: ArtDocument): Uint8Array {
  const r = render(doc), { w, h, data } = r.canvas, lut = doc.palette.lut(), out = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) if (data[i]) out.set(lut.subarray(data[i] * 4, data[i] * 4 + 4), i * 4);
  for (const n of doc.nodes.values()) {
    const model = n.kind === "sprite" ? readSculpt(n.props) : null, b = r.layout.boxes.get(n.id); if (!model || !b || n.hidden) continue; const lg = decodeLegend(n.props.legend), was = [...n.props.rows], plain = [...plainRows(model, n.props.rows)]; let x = 0, y = 0;
    plain.forEach((c, k) => { if (c === "/") { x = 0; y++; return; } const X = b.x + x++, Y = b.y + y, i = Y * w + X, e = lg.get(c); if (c === "." || !e || X < 0 || Y < 0 || X >= w || Y >= h || r.owner[i] !== n.id || e.finish === "glow" || !data[i]) return;
      const at = doc.palette.resolve(e.color) * 4, base = lut.subarray(at, at + 3), keep = was[k] === c ? 0.3 : 0; for (let q = 0; q < 3; q++) out[i * 4 + q] = Math.round(base[q] * (1 - keep) + out[i * 4 + q] * keep); });
  }
  return out;
}
