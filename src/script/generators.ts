// Generators for organic objects: an LLM names the object and its size, the generator writes
// ordinary ArtScript (a group of lathe/sweep/sketch/blob/polygon parts with edges, textures and
// shading). The output is plain commands, so every part can be edited afterwards like any other.

import { ArtError } from "../core/errors.js";

export const GENERATORS = ["tree", "pine", "bush", "rock", "cloud"] as const;
export type GeneratorKind = (typeof GENERATORS)[number];

export interface GenArgs {
  name: string;
  kind: GeneratorKind;
  x: number; y: number; // top-left of the object's box, canvas pixels
  w: number; h: number;
  seed: number;
  leaf: string; wood: string; stone: string; fill: string; // colors / ramps
  lean: number; // -1..1, trunks and crowns lean left/right
  light: string;
}

function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const r1 = (v: number) => Math.round(v);

/** A lumpy canopy as an ASCII sketch: an ellipse with a noisy rim, a few bites and an uneven, lifted underside. */
function canopyRows(cols: number, rows: number, rnd: () => number, lean: number): string[] {
  const out: string[] = [];
  const lumps = 3 + Math.floor(rnd() * 3);
  const ph = rnd() * Math.PI * 2;
  const amp = 0.18 + rnd() * 0.12;
  for (let j = 0; j < rows; j++) {
    let line = "";
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols * 2 - 1 - lean * 0.15 * (1 - (j + 0.5) / rows);
      const v = (j + 0.5) / rows * 2 - 1;
      const a = Math.atan2(v, u);
      const rim = 1 + amp * Math.sin(a * lumps + ph) + (rnd() - 0.5) * 0.18;
      const d = Math.hypot(u, v * (v > 0 ? 1.15 : 1));
      line += d < rim ? "#" : ".";
    }
    out.push(line);
  }
  // keep it one piece: drop isolated cells
  return out.map((line, j) => line.split("").map((ch, i) => {
    if (ch !== "#") return ch;
    const nb = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(([dx, dy]) => out[j + dy]?.[i + dx] === "#").length;
    return nb === 0 ? "." : "#";
  }).join(""));
}

export function generate(a: GenArgs): string {
  const rnd = rng(a.seed);
  const L: string[] = [];
  const { name, x, y, w, h } = a;
  L.push(`group ${name}`);
  switch (a.kind) {
    case "tree": {
      const crownH = r1(h * 0.76), scale = Math.max(3, r1(Math.min(w, crownH) / 7));
      const cols = Math.max(4, r1(w / scale)), rows = Math.max(3, r1(crownH / scale));
      const sk = canopyRows(cols, rows, rnd, a.lean);
      const cw = cols * scale, ch = rows * scale;
      const cx = x + r1((w - cw) / 2), cy = y;
      const baseX = x + r1(w / 2 - a.lean * w * 0.12), baseY = y + h - 1;
      const topX = x + r1(w / 2 + a.lean * w * 0.1), topY = cy + r1(ch * 0.6);
      const tw = Math.max(2, r1(w / 9));
      const midX = r1((baseX + topX) / 2 + (rnd() - 0.5) * tw * 1.5), midY = r1((baseY + topY) / 2);
      L.push(`  shape trunk sweep points=[(${baseX},${baseY}),(${midX},${midY}),(${topX},${topY})] width=[${tw + 1},${Math.max(1, tw - 0.5)},${Math.max(1, tw - 1)}] fill=${a.wood}`);
      L.push(`  shape crown sketch rows=[${sk.map((s) => `"${s}"`).join(",")}] scale=${scale} at=(${cx},${cy}) fill=${a.leaf} edge=scallop edge_amount=${Math.max(1, r1(scale / 2))} edge_scale=${Math.max(4, scale * 2)} seed=${a.seed % 9973}`);
      L.push(`  texture crown kind=foliage light=${a.light}`);
      L.push(`  shade trunk form=cylinder light=${a.light}`);
      break;
    }
    case "pine": {
      // stacked, overlapping tiers, each wider than the one above, drooping at the tips
      const trunkH = Math.max(2, r1(h * 0.12)), coneH = h - trunkH;
      const tiers = Math.max(2, Math.min(6, r1(coneH / 9)));
      const cx = x + w / 2, tw = Math.max(2, r1(w / 8));
      L.push(`  shape trunk rect size=${tw}x${trunkH + 2} at=(${r1(cx - tw / 2)},${y + coneH - 2}) fill=${a.wood}`);
      for (let t = 0; t < tiers; t++) {
        const top = y + r1(coneH * t / (tiers + 0.6));
        const bot = y + r1(coneH * (t + 1.6) / (tiers + 0.6)) - 1;
        const hw = (w / 2) * (0.4 + 0.6 * (t + 1) / tiers) * (0.92 + rnd() * 0.08);
        const droop = Math.max(1, r1((bot - top) * 0.18));
        const sk = (rnd() - 0.5) * 1.5;
        L.push(`  shape tier${t + 1} polygon points=[(${r1(cx + sk)},${top}),(${r1(cx + hw)},${bot}),(${r1(cx + hw * 0.45)},${bot - droop}),(${r1(cx)},${bot}),(${r1(cx - hw * 0.45)},${bot - droop}),(${r1(cx - hw)},${bot})] fill=${a.leaf} clean=true`);
      }
      for (let t = 0; t < tiers; t++) L.push(`  texture tier${t + 1} kind=foliage scale=${Math.max(2, r1(w / 7))} light=${a.light}`);
      break;
    }
    case "bush": {
      L.push(`  shape body blob size=${w}x${h} at=(${x},${y}) fill=${a.leaf} flat=true lumps=${3 + Math.floor(rnd() * 3)} seed=${a.seed % 9973} edge=scallop edge_amount=${Math.max(1, r1(h / 8))} edge_scale=${Math.max(4, r1(w / 5))}`);
      L.push(`  texture body kind=foliage scale=${Math.max(2, r1(Math.min(w, h) / 3))} light=${a.light}`);
      break;
    }
    case "rock": {
      // a few angular facets around a flattened bottom
      const n = 6 + Math.floor(rnd() * 3), pts: string[] = [];
      const cx = x + w / 2, by = y + h - 1;
      for (let i = 0; i <= n; i++) {
        const t = Math.PI * (i / n); // left (pi) .. right (0) over the top
        const ang = Math.PI - t;
        const rx = (w / 2) * (0.82 + rnd() * 0.18), ry = (h - 1) * (0.75 + rnd() * 0.25);
        pts.push(`(${r1(cx + Math.cos(ang) * rx)},${r1(by - Math.sin(ang) * ry)})`);
      }
      L.push(`  shape body polygon points=[${pts.join(",")}] fill=${a.stone} edge=crag edge_amount=${Math.max(1, r1(Math.min(w, h) / 10))} edge_scale=${Math.max(4, r1(w / 5))} seed=${a.seed % 9973}`);
      L.push(`  texture body kind=rock light=${a.light}`);
      break;
    }
    case "cloud": {
      // overlapping puffs sharing a base line, each shaded as its own round form; the biggest in
      // the middle, smaller toward the ends (a row of bumps, not one dome)
      const n = Math.max(3, Math.min(7, r1(w / h * 1.6) + Math.floor(rnd() * 2)));
      const base = y + h - 1;
      const parts: string[] = [];
      const peak = 0.3 + rnd() * 0.4; // the tallest puff sits off-center
      for (let i = 0; i < n; i++) {
        const u = n === 1 ? 0.5 : i / (n - 1), mid = 1 - Math.min(1, Math.abs(u - peak) / Math.max(peak, 1 - peak));
        const ph = Math.max(4, r1(h * (0.5 + 0.5 * mid) * (0.85 + rnd() * 0.15)));
        const pw = Math.max(5, r1(ph * (1.2 + rnd() * 0.4)));
        const px = r1(x + u * (w - pw));
        parts.push(`  shape puff${i + 1} ellipse size=${pw}x${ph} at=(${px},${base - ph + 1}) fill=${a.fill}`);
      }
      // middle puffs in front so the outline reads as overlapping forms
      const order = parts.map((p, i) => ({ p, d: Math.abs(i - (n - 1) / 2) })).sort((q, r) => r.d - q.d).map((q) => q.p);
      L.push(...order);
      L.push(`  shade ${"__group__"} light=${a.light} strength=0.5 highlight=false scope=whole`);
      break;
    }
    default: throw new ArtError(`unknown generator "${a.kind}"`);
  }
  // effects go after the block, addressed by path
  const shapes = L.filter((l) => l.startsWith("  shape "));
  const fx = L.filter((l) => l.startsWith("  ") && !l.startsWith("  shape ")).map((l) => l.trim().replace(/^(\w+) __group__/, `$1 ${name}`).replace(/^(\w+) (\w+)(?=\s)/, (m, v, t) => t === name ? m : `${v} ${name}.${t}`));
  return [L[0], ...shapes, "end", ...fx].join("\n");
}
