// Grid I/O designed around tokenization:
//  * every cell is a separate whitespace-delimited token (no merged runs of repeated characters),
//  * every row carries its y label, and a column ruler gives x — the model reads coordinates
//    instead of counting,
//  * a legend lists only the keys present,
//  * output can be pasted straight back into a `grid` block (labels/ruler are accepted).

import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { toHex } from "../core/color.js";
import { ArtError } from "../core/errors.js";

export type GridFormat = "keyed" | "rle" | "owners";

export interface Region { x0: number; y0: number; x1: number; y1: number } // inclusive

export const MAX_CELLS = 1024;

export function regionFor(doc: ArtDocument, spec: { node?: string; x0?: number; y0?: number; x1?: number; y1?: number; pad?: number }): Region {
  const { w, h } = doc.canvas;
  let reg: Region;
  if (spec.node) {
    const r = render(doc);
    const id = doc.find(spec.node);
    const l = r.nodes.get(id);
    const b = l && l.raster.w ? { x: l.raster.x, y: l.raster.y, w: l.raster.w, h: l.raster.h } : r.layout.boxes.get(id);
    if (!b || !b.w) throw new ArtError(`${spec.node} has nothing drawn`);
    const p = spec.pad ?? 0;
    reg = { x0: b.x - p, y0: b.y - p, x1: b.x + b.w - 1 + p, y1: b.y + b.h - 1 + p };
  } else {
    reg = { x0: spec.x0 ?? 0, y0: spec.y0 ?? 0, x1: spec.x1 ?? w - 1, y1: spec.y1 ?? h - 1 };
  }
  reg = { x0: Math.max(0, reg.x0), y0: Math.max(0, reg.y0), x1: Math.min(w - 1, reg.x1), y1: Math.min(h - 1, reg.y1) };
  if (reg.x1 < reg.x0 || reg.y1 < reg.y0) throw new ArtError("region is empty or outside the canvas");
  return reg;
}

export function inspectRegion(doc: ArtDocument, reg: Region, format: GridFormat = "keyed", force = false): string {
  const r = render(doc);
  const { w } = doc.canvas;
  const rw = reg.x1 - reg.x0 + 1, rh = reg.y1 - reg.y0 + 1;
  if (rw * rh > MAX_CELLS && !force) {
    throw new ArtError(`region ${rw}x${rh} = ${rw * rh} cells exceeds ${MAX_CELLS}`, { hint: `inspect a node or a smaller region (e.g. half: y=${reg.y0}..${reg.y0 + Math.floor(rh / 2) - 1}), use format=rle, or pass force=true` });
  }
  const pal = doc.palette;
  const keyOf = (v: number) => (v === 0 ? "." : pal.entry(v)?.key ?? "?");
  const lines: string[] = [];
  lines.push(`region x=${reg.x0}..${reg.x1} y=${reg.y0}..${reg.y1} (${rw}x${rh}), format=${format}`);

  if (format === "owners") {
    const ids = new Map<number, string>();
    const code = (i: number) => {
      if (!i) return ".";
      if (!ids.has(i)) ids.set(i, String.fromCharCode(65 + (ids.size % 26)) + (ids.size >= 26 ? String(Math.floor(ids.size / 26)) : ""));
      return ids.get(i)!;
    };
    const grid: string[][] = [];
    for (let y = reg.y0; y <= reg.y1; y++) { const row: string[] = []; for (let x = reg.x0; x <= reg.x1; x++) row.push(code(r.owner[y * w + x])); grid.push(row); }
    emitGrid(lines, reg, grid);
    lines.push("owners: " + [...ids].map(([id, c]) => `${c}=${doc.path(id)}`).join("  ") + "  .=none");
    lines.push("(edits at a pixel are stored on its owner; use in=NODE to override)");
    return lines.join("\n");
  }

  const used = new Map<number, number>();
  const grid: string[][] = [];
  for (let y = reg.y0; y <= reg.y1; y++) {
    const row: string[] = [];
    for (let x = reg.x0; x <= reg.x1; x++) { const v = r.canvas.data[y * w + x]; used.set(v, (used.get(v) ?? 0) + 1); row.push(keyOf(v)); }
    grid.push(row);
  }
  if (format === "rle") {
    for (let i = 0; i < grid.length; i++) {
      const row = grid[i], parts: string[] = [];
      let k = 0;
      while (k < row.length) { let j = k; while (j < row.length && row[j] === row[k]) j++; parts.push(`${j - k}${row[k]}`); k = j; }
      lines.push(`${reg.y0 + i}: ${parts.join(" ")}`);
    }
    lines.push(`(rle: count+key per run, rows start at x=${reg.x0})`);
  } else {
    emitGrid(lines, reg, grid);
  }
  const legend = [...used.keys()].filter((v) => v).sort((a, b) => a - b).map((v) => { const e = pal.entry(v)!; return `${e.key}=${e.name}${toHex(e.rgb)}`; });
  lines.push(`legend: ${legend.join("  ")}  .=transparent`);
  return lines.join("\n");
}

function emitGrid(lines: string[], reg: Region, grid: string[][]) {
  const labelW = String(reg.y1).length + 1;
  const cellW = Math.max(String(reg.x1).length, ...grid.flat().map((c) => c.length));
  const pad = (s: string) => s.padEnd(cellW, " ");
  const ruler: string[] = [];
  for (let x = reg.x0; x <= reg.x1; x++) ruler.push(pad(String(x)));
  lines.push(" ".repeat(labelW + 1) + ruler.join(" ").trimEnd());
  grid.forEach((row, i) => lines.push(`${String(reg.y0 + i).padStart(labelW - 1, " ")}: ${row.map(pad).join(" ").trimEnd()}`));
}
