// Generators for organic objects: an LLM names the object and its size, the generator writes
// ordinary ArtScript (a group of lathe/sweep/sketch/blob/polygon parts with edges, textures and
// shading). The output is plain commands, so every part can be edited afterwards like any other.

import { ArtError } from "../core/errors.js";

export const GENERATORS = ["tree", "pine", "bush", "rock", "cloud", "cloudbank", "cactus", "mountains", "mesa"] as const;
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
  /** name of the color `d` ramp steps from `color` (clamped); identity when not a ramp color */
  step: (color: string, d: number) => string;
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
      // a deciduous tree as pros draw it: a flared trunk that forks into branches, each branch
      // carrying its own leaf clump; clumps overlap (back ones first), each shaded as its own
      // form so the gaps between them read as dark pockets with branches showing through
      const tw = Math.max(2, r1(w / 9));
      const baseX = x + r1(w / 2 - a.lean * w * 0.12), baseY = y + h - 1;
      const forkY = y + r1(h * 0.58), forkX = x + r1(w / 2 + a.lean * w * 0.05);
      const n = w >= 18 ? 3 + (w >= 34 ? 1 : 0) + Math.floor(rnd() * 2) : 2;
      const clumps: { cx: number; cy: number; cw: number; ch: number; back: boolean }[] = [];
      const crownH = h * 0.8;
      // the top clump, then side clumps lower down alternating left/right, a back clump behind
      clumps.push({ cx: x + w / 2 + a.lean * w * 0.12, cy: y + crownH * 0.3, cw: w * 0.66, ch: crownH * 0.6, back: false });
      for (let i = 1; i < n; i++) {
        const side = i % 2 ? -1 : 1, lvl = (i + 1) >> 1;
        const back = i === n - 1 && n >= 4;
        clumps.push({ cx: x + w / 2 + side * w * (0.22 + 0.04 * lvl) * (back ? 0.4 : 1) + (rnd() - 0.5) * w * 0.06, cy: y + crownH * (back ? 0.25 : 0.55 + 0.06 * lvl), cw: w * (back ? 0.55 : 0.5 - 0.04 * lvl), ch: crownH * (back ? 0.5 : 0.48 - 0.04 * lvl), back });
      }
      const order = clumps.map((c, i) => ({ c, i })).sort((p, q) => Number(q.c.back) - Number(p.c.back));
      const sketch = (c: typeof clumps[0], i: number) => {
        const scale = Math.max(2, r1(Math.min(c.cw, c.ch) / 6));
        const cols = Math.max(3, r1(c.cw / scale)), rows = Math.max(3, r1(c.ch / scale));
        const sk = canopyRows(cols, rows, rnd, a.lean);
        return `  shape leaves${i + 1} sketch rows=[${sk.map((q) => `"${q}"`).join(",")}] scale=${scale} at=(${r1(c.cx - cols * scale / 2)},${r1(c.cy - rows * scale / 2)}) fill=${a.leaf} edge=scallop edge_amount=${Math.max(1, r1(scale / 2))} edge_scale=${Math.max(4, scale * 2)} seed=${(a.seed + i * 131) % 9973}`;
      };
      for (const { c, i } of order) if (c.back) L.push(sketch(c, i));
      // roots: two short flares at the base
      L.push(`  shape roots polygon points=[(${baseX - tw - 2},${baseY}),(${baseX - 1},${baseY - tw - 2}),(${baseX + 1},${baseY - tw - 2}),(${baseX + tw + 2},${baseY})] fill=${a.wood}`);
      L.push(`  shape trunk sweep points=[(${baseX},${baseY}),(${r1((baseX + forkX) / 2 + (rnd() - 0.5) * tw)},${r1((baseY + forkY) / 2)}),(${forkX},${forkY})] width=[${tw + 1},${tw},${Math.max(1, tw - 0.5)}] fill=${a.wood}`);
      clumps.forEach((c, i) => {
        if (c.back) return;
        const ex = r1(c.cx + (c.cx - forkX) * 0.1), ey = r1(c.cy + c.ch * 0.1);
        const mx = r1((forkX + ex) / 2), my = r1(Math.max(ey, forkY - (forkY - ey) * 0.4));
        L.push(`  shape branch${i + 1} sweep points=[(${forkX},${forkY}),(${mx},${my}),(${ex},${ey})] width=[${Math.max(1, tw - 0.5)},${Math.max(1, tw - 1)},1] fill=${a.wood}`);
      });
      for (const { c, i } of order) if (!c.back) L.push(sketch(c, i));
      clumps.forEach((_, i) => L.push(`  texture leaves${i + 1} kind=foliage light=${a.light}`));
      for (const p of ["trunk", "roots"]) L.push(`  shade ${p} form=cylinder light=${a.light}`);
      break;
    }
    case "cactus": {
      // a saguaro: a round-topped column with one or two arms that bend up, ribbed (vertical
      // grooves) and shaded as cylinders
      const tw = Math.max(3, r1(w * 0.3)), cx = x + r1(w / 2 - tw / 2);
      const tx = cx + (tw - 1) / 2;
      L.push(`  shape trunk sweep points=[(${tx},${y + h - 1}),(${tx},${y + r1(tw / 2)})] width=${tw} fill=${a.leaf}`);
      const arms = w >= tw * 2.4 ? (rnd() < 0.7 ? 2 : 1) : 0;
      const aw = Math.max(2, r1(tw * 0.72));
      for (let i = 0; i < arms; i++) {
        const side = i === 0 ? (rnd() < 0.5 ? -1 : 1) : 0;
        const s = i === 0 ? side : -(L.some((l) => l.includes("arm1") && l.includes("-")) ? -1 : 1);
        const dir = i === 0 ? side : -side || 1;
        const ay = y + r1(h * (0.38 + rnd() * 0.22) + i * h * 0.08);
        const ox = dir < 0 ? x + r1(aw / 2) : x + w - 1 - r1(aw / 2);
        const sx = dir < 0 ? cx + 1 : cx + tw - 2;
        const top = y + r1(h * (0.08 + rnd() * 0.2) + i * h * 0.1);
        void s;
        L.push(`  shape arm${i + 1} sweep points=[(${sx},${ay}),(${r1((sx + ox) / 2)},${ay + 1}),(${ox},${ay - 1}),(${ox},${top + r1(aw / 2)})] width=${aw} fill=${a.leaf}`);
      }
      L.push(`  texture trunk kind=planks dir=vertical scale=2 density=0.5`);
      L.push(`  shade trunk form=cylinder light=${a.light}`);
      for (let i = 0; i < arms; i++) L.push(`  shade arm${i + 1} form=cylinder light=${a.light}`);
      break;
    }
    case "mountains": {
      // a range of peaks; each peak has a lit face and a shadow face split by a jagged ridge line
      // running down from the summit (two big value planes, not a dome), with crag edges
      const litLeft = !/right/.test(a.light);
      const n = Math.max(1, Math.min(5, r1(w / (h * 1.4)) + Math.floor(rnd() * 2)));
      const base = y + h - 1;
      const peaks: { px: number; py: number; l: number; r: number }[] = [];
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5 + (rnd() - 0.5) * 0.5) / n;
        const px = r1(x + u * w), py = r1(y + (i === Math.floor(n / 2) ? 0 : h * (0.15 + rnd() * 0.35)));
        const half = (base - py) * (1.1 + rnd() * 0.5);
        peaks.push({ px, py, l: r1(px - half), r: r1(px + half) });
      }
      peaks.sort((p, q) => q.py - p.py).reverse(); // tallest first = back
      peaks.forEach((p, i) => {
        const steps = 4, ptsL: string[] = [], ptsR: string[] = [];
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          ptsL.push(`(${r1(p.px + (p.l - p.px) * t + (rnd() - 0.5) * 3)},${r1(p.py + (base - p.py) * t + (rnd() - 0.5) * 3)})`);
          ptsR.push(`(${r1(p.px + (p.r - p.px) * t + (rnd() - 0.5) * 3)},${r1(p.py + (base - p.py) * t + (rnd() - 0.5) * 3)})`);
        }
        const body = [`(${p.l},${base})`, ...ptsL.reverse(), `(${p.px},${p.py})`, ...ptsR, `(${p.r},${base})`];
        const amt = Math.max(1, r1((base - p.py) / 18));
        L.push(`  shape peak${i + 1} polygon points=[${body.join(",")}] fill=${a.stone} edge=crag edge_amount=${amt} edge_scale=${Math.max(4, r1((base - p.py) / 3))} seed=${(a.seed + i * 17) % 9973}`);
        // the ridge: from the summit down, wandering toward the shadow side
        const ridge: string[] = [`(${p.px},${p.py})`];
        let rx = p.px;
        for (let k = 1; k <= 5; k++) { rx += (litLeft ? 1 : -1) * (base - p.py) * (0.05 + rnd() * 0.12) * (k % 2 ? 1 : 0.4); ridge.push(`(${r1(rx)},${r1(p.py + (base - p.py) * k / 5)})`); }
        const lit = litLeft ? [`(${p.l},${base})`, ...ptsL, `(${p.px},${p.py})`] : [`(${p.px},${p.py})`, ...ptsR, `(${p.r},${base})`];
        const face = litLeft ? [...lit, ...ridge.slice(1)] : [...lit, ...ridge.slice(1).reverse()];
        L.push(`  shape face${i + 1} polygon points=[${face.join(",")}] fill=${a.step(a.stone, 1)} clip=peak${i + 1}`);
      });
      break;
    }
    case "mesa": {
      // a flat-topped butte: steep sides, a lit cap band, horizontal strata, a talus apron
      const litLeft = !/right/.test(a.light);
      const capH = Math.max(2, r1(h * 0.12)), base = y + h - 1, apron = r1(h * 0.28);
      const inset = r1(w * (0.08 + rnd() * 0.1)), slope = r1(w * (0.03 + rnd() * 0.06));
      const pts = [`(${x},${base})`, `(${x + inset},${base - apron})`, `(${x + inset + slope},${y + capH})`, `(${x + inset + slope + 1},${y})`, `(${x + w - inset - slope - 2},${y})`, `(${x + w - inset - slope - 1},${y + capH})`, `(${x + w - inset},${base - apron})`, `(${x + w - 1},${base})`];
      L.push(`  shape body polygon points=[${pts.join(",")}] fill=${a.stone} edge=crag edge_amount=${Math.max(1, r1(h / 20))} edge_scale=${Math.max(4, r1(h / 4))} seed=${a.seed % 9973}`);
      const nl = Math.max(2, r1(h / 9)), strata: string[] = [];
      for (let k = 1; k <= nl; k++) { const ly = y + capH + r1((base - apron - y - capH) * k / (nl + 1)) + (rnd() < 0.5 ? 0 : 1); strata.push(`  shape stratum${k} line points=[(${x},${ly}),(${r1(x + w * (0.3 + rnd() * 0.2))},${ly + (rnd() < 0.5 ? 0 : 1)}),(${x + w - 1},${ly})] color=${a.step(a.stone, -1)} clip=body`); }
      L.push(`  shape cap rect size=${w}x${capH} at=(${x},${y}) fill=${a.step(a.stone, 1)} clip=body`);
      // the lit face's inner edge is a jagged gully line, not a straight cut
      const inner: string[] = [];
      const ix0 = litLeft ? x + r1(w * 0.42) : x + r1(w * 0.58);
      for (let k = 0; k <= 5; k++) inner.push(`(${ix0 + r1((rnd() - 0.5) * w * 0.08 + (litLeft ? -1 : 1) * k * w * 0.015)},${r1(y + capH + (base - y - capH) * k / 5)})`);
      const outer = litLeft ? [`(${x - 1},${base})`, `(${x - 1},${y + capH})`] : [`(${x + w},${base})`, `(${x + w},${y + capH})`];
      L.push(`  shape face polygon points=[${[...inner, ...outer].join(",")}] fill=${a.step(a.stone, 1)} clip=body`);
      L.push(...strata);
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
    case "cloudbank": {
      // a big cumulus mass: a broad flat base with large puffs on top, a back row a step darker
      // (depth), and a lit upper rim on each front puff, the way pros paint skies with few, big shapes
      const base = y + h - 1, bh = Math.max(3, r1(h * 0.3));
      const back: string[] = [], front: string[] = [];
      const nb = Math.max(2, r1(w / (h * 0.9)));
      for (let i = 0; i < nb; i++) {
        const ph = r1(h * (0.6 + rnd() * 0.4)), pw = r1(ph * (1.3 + rnd() * 0.5));
        back.push(`  shape back${i + 1} ellipse size=${pw}x${ph} at=(${r1(x + (i + 0.5) / nb * w - pw / 2 + (rnd() - 0.5) * 4)},${base - bh - r1(ph * 0.8)}) fill=${a.step(a.fill, -1)}`);
      }
      const nf = nb + 1, peak = 0.3 + rnd() * 0.4;
      for (let i = 0; i < nf; i++) {
        const u = i / (nf - 1), mid = 1 - Math.min(1, Math.abs(u - peak) / Math.max(peak, 1 - peak));
        const ph = r1(h * (0.45 + 0.55 * mid) * (0.9 + rnd() * 0.1)), pw = r1(ph * (1.2 + rnd() * 0.4));
        front.push(`  shape puff${i + 1} ellipse size=${pw}x${ph} at=(${r1(x + u * (w - pw))},${base - ph - r1(bh / 2) + 1}) fill=${a.fill}`);
      }
      L.push(...back, ...front, `  shape belly rect size=${w}x${bh} at=(${x},${base - bh + 1}) fill=${a.fill} edge=smooth`);
      L.push(`  shade __group__ light=${a.light} strength=0.4 highlight=true scope=whole`);
      break;
    }
    default: throw new ArtError(`unknown generator "${a.kind}"`);
  }
  // effects go after the block, addressed by path
  const shapes = L.filter((l) => l.startsWith("  shape "));
  const fx = L.filter((l) => l.startsWith("  ") && !l.startsWith("  shape ")).map((l) => l.trim().replace(/^(\w+) __group__/, `$1 ${name}`).replace(/^(\w+) (\w+)(?=\s)/, (m, v, t) => t === name ? m : `${v} ${name}.${t}`));
  return [L[0], ...shapes, "end", ...fx].join("\n");
}
