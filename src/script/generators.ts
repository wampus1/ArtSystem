// Generators for organic objects: an LLM names the object and its size, the generator writes
// ordinary ArtScript (a group of lathe/sweep/sketch/blob/polygon parts with edges, textures and
// shading). The output is plain commands, so every part can be edited afterwards like any other.

import { ArtError } from "../core/errors.js";

export const GENERATORS = ["tree", "pine", "bush", "rock", "cloud", "cloudbank", "cactus", "mountains", "mesa", "sheep"] as const;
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
      // a deciduous tree as pros draw it: ONE crown silhouette built from overlapping leaf clumps
      // (so the foliage texture reads as clusters across the whole crown, not as planes per
      // blob), a couple of dark pockets low in the crown where branches show through, and a
      // tapered trunk with a slight root flare that enters the crown's underside.
      const crownH = Math.max(6, r1(h * 0.72));
      const scale = Math.max(2, r1(Math.min(w, crownH) / 12));
      const cols = Math.max(5, r1(w / scale)), rows = Math.max(4, r1(crownH / scale));
      const lean = a.lean * 0.12;
      const clumps: [number, number, number, number][] = [ // cx, cy, rx, ry in 0..1 crown units
        [0.5 + lean, 0.34, 0.3, 0.32],
        [0.27 + lean * 0.5, 0.52, 0.25, 0.27], [0.73 + lean * 0.5, 0.5, 0.26, 0.28],
        [0.38, 0.72, 0.24, 0.22], [0.64, 0.73, 0.24, 0.21],
      ];
      if (w >= 30) clumps.push([0.15, 0.68, 0.16, 0.17], [0.86, 0.66, 0.15, 0.17]);
      const jit = clumps.map(([cx, cy, rx, ry]) => [cx + (rnd() - 0.5) * 0.08, cy + (rnd() - 0.5) * 0.06, rx * (0.9 + rnd() * 0.2), ry * (0.9 + rnd() * 0.2), rnd() * 6.28] as const);
      const sk: string[] = [];
      for (let j = 0; j < rows; j++) {
        let line = "";
        for (let i = 0; i < cols; i++) {
          const u = (i + 0.5) / cols, v = (j + 0.5) / rows;
          let inside = false;
          for (const [cx, cy, rx, ry, ph] of jit) {
            const du = (u - cx) / rx, dv = (v - cy) / ry, d = Math.hypot(du, dv);
            if (d < 1 + 0.12 * Math.sin(Math.atan2(dv, du) * 4 + ph)) { inside = true; break; }
          }
          line += inside ? "#" : ".";
        }
        sk.push(line);
      }
      const cw = cols * scale, ch = rows * scale;
      const cx0 = x + r1((w - cw) / 2), cy0 = y;
      L.push(`  shape crown sketch rows=[${sk.map((q) => `"${q}"`).join(",")}] scale=${scale} at=(${cx0},${cy0}) fill=${a.leaf} edge=scallop edge_amount=${Math.max(2, scale)} edge_scale=${Math.max(5, scale * 3)} seed=${a.seed % 9973}`);
      // each clump is painted as its own little form, back (top) to front (bottom): a dark
      // underside, the mid-tone body, a lit cap toward the light. Lower clumps overlap the ones
      // above them, so every clump's dark edge separates it from the next — the cluster read
      // pros paint, instead of one flat blob with noise on it.
      const lx = /right/.test(a.light) ? 1 : /left/.test(a.light) ? -1 : 0;
      const ord = jit.map((c, k) => ({ c, k })).sort((p, q) => p.c[1] - q.c[1]);
      for (const { c: [cx, cy, rx, ry], k } of ord) {
        const ew = Math.max(4, r1(rx * cw * 2)), eh = Math.max(4, r1(ry * ch * 2));
        const ex = cx0 + r1(cx * cw - ew / 2), ey = cy0 + r1(cy * ch - eh / 2);
        const ed = `edge=scallop edge_amount=1 edge_scale=${Math.max(4, scale * 2)} seed=${(a.seed + k * 29) % 9973} clip=crown`;
        L.push(`  shape shade${k + 1} ellipse size=${ew}x${eh} at=(${ex},${ey}) fill=${a.step(a.leaf, -1)} ${ed}`);
        const mw = Math.max(3, r1(ew * 0.92)), mh = Math.max(3, r1(eh * 0.8));
        L.push(`  shape body${k + 1} ellipse size=${mw}x${mh} at=(${ex + r1((ew - mw) / 2 + lx * ew * 0.04)},${ey + r1(eh * 0.02)}) fill=${a.leaf} ${ed}`);
        const hw = Math.max(3, r1(ew * 0.55)), hh = Math.max(2, r1(eh * 0.4));
        L.push(`  shape lit${k + 1} ellipse size=${hw}x${hh} at=(${ex + r1((ew - hw) / 2 + lx * ew * 0.16)},${ey + r1(eh * 0.1)}) fill=${a.step(a.leaf, 1)} ${ed}`);
      }
      // pockets: dark gaps low in the crown, between the lower clumps
      const tw = Math.max(2, r1(w / 10));
      const baseX = x + r1(w / 2 - a.lean * w * 0.1), baseY = y + h - 1;
      const forkX = x + r1(w / 2 + a.lean * w * 0.04), forkY = cy0 + r1(ch * 0.8);
      // pockets sit asymmetrically on the crown's underside, opening downward (two matching
      // dots at the same height read as a face, not as foliage)
      const side = rnd() < 0.5 ? -1 : 1;
      const pockets: [number, number, number, number][] = w >= 18
        ? [[0.5 + side * 0.1, 0.76, 0.24, 0.2], [0.5 - side * 0.22, 0.66, 0.12, 0.12]]
        : [[0.5, 0.8, 0.3, 0.2]];
      pockets.forEach(([pu, pv, sw, sh], k) => {
        const pw = Math.max(3, r1(cw * sw)), ph = Math.max(3, r1(ch * sh));
        const px = cx0 + r1(pu * cw - pw / 2), py = cy0 + r1(pv * ch - ph / 2);
        L.push(`  shape pocket${k + 1} ellipse size=${pw}x${ph} at=(${px},${py}) fill=${a.step(a.leaf, -2)} edge=scallop edge_amount=1 edge_scale=4 clip=crown`);
        L.push(`  shape branch${k + 1} sweep points=[(${forkX},${forkY}),(${r1(px + pw / 2)},${r1(py + ph * 0.7)}),(${r1(px + pw / 2 + (pu < 0.5 ? -1 : 1) * pw * 0.4)},${py})] width=[${Math.max(1, tw - 1)},${Math.max(1, tw - 1.5)},1] fill=${a.wood} clip=pocket${k + 1}`);
      });
      L.push(`  shape trunk sweep points=[(${baseX},${baseY}),(${r1((baseX + forkX) / 2 + (rnd() - 0.5) * tw)},${r1((baseY + forkY) / 2)}),(${forkX},${forkY})] width=[${tw + 2},${tw},${Math.max(1, tw - 1)}] fill=${a.wood}`);
      L.push(`  shape roots sweep points=[(${baseX - tw - 1},${baseY}),(${baseX},${baseY - 1}),(${baseX + tw + 1},${baseY})] width=[1,2,1] fill=${a.wood}`);
      L.push(`  shade trunk form=cylinder light=${a.light}`);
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
        const amt = Math.max(2, r1((base - p.py) / 9));
        L.push(`  shape peak${i + 1} polygon points=[${body.join(",")}] fill=${a.stone} edge=crag edge_amount=${amt} edge_scale=${Math.max(5, r1((base - p.py) / 4))} seed=${(a.seed + i * 17) % 9973}`);
        // the ridge: from the summit down, wandering toward the shadow side
        const ridge: string[] = [`(${p.px},${p.py})`];
        let rx = p.px;
        for (let k = 1; k <= 5; k++) { rx += (litLeft ? 1 : -1) * (base - p.py) * (0.05 + rnd() * 0.12) * (k % 2 ? 1 : 0.4); ridge.push(`(${r1(rx)},${r1(p.py + (base - p.py) * k / 5)})`); }
        const lit = litLeft ? [`(${p.l},${base})`, ...ptsL, `(${p.px},${p.py})`] : [`(${p.px},${p.py})`, ...ptsR, `(${p.r},${base})`];
        const face = litLeft ? [...lit, ...ridge.slice(1)] : [...lit, ...ridge.slice(1).reverse()];
        L.push(`  shape face${i + 1} polygon points=[${face.join(",")}] fill=${a.step(a.stone, 1)} clip=peak${i + 1} edge=crag edge_amount=${Math.max(1, r1(amt / 2))} edge_scale=5 seed=${(a.seed + i * 31) % 9973}`);
        // gullies: a few dark lines running down the shadow face from the ridge
        const gul = Math.max(1, Math.min(3, r1((base - p.py) / 14)));
        for (let g = 0; g < gul; g++) {
          const t0 = 0.25 + g * 0.22 + rnd() * 0.08, sx = r1(p.px + (rx - p.px) * t0), sy = r1(p.py + (base - p.py) * t0);
          const ex = r1(sx + (litLeft ? 1 : -1) * (base - p.py) * (0.15 + rnd() * 0.1)), ey = r1(sy + (base - p.py) * (0.25 + rnd() * 0.15));
          L.push(`  shape gully${i + 1}_${g + 1} line points=[(${sx},${sy}),(${r1((sx + ex) / 2 + (rnd() - 0.5) * 3)},${r1((sy + ey) / 2)}),(${ex},${ey})] color=${a.step(a.stone, -1)} clip=peak${i + 1}`);
        }
        if (a.fill) {
          // snow above a ragged snowline, lit on the face side
          const sl = r1(p.py + (base - p.py) * (0.28 + rnd() * 0.1));
          L.push(`  shape snow${i + 1} rect size=${p.r - p.l + 8}x${sl - p.py + 3} at=(${p.l - 4},${p.py - 2}) fill=${a.step(a.fill, -1)} clip=peak${i + 1} edge=rough edge_amount=2 edge_scale=4 seed=${(a.seed + i * 13) % 9973}`);
          L.push(`  shape snowlit${i + 1} polygon points=[${face.join(",")}] fill=${a.fill} clip=snow${i + 1}`);
        }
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
      L.push(`  texture body kind=rock scale=${Math.max(4, r1(h / 9))} density=0.3 light=${a.light}`);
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
    case "sheep": {
      // Level of detail by size: each band draws the fewest parts that make a sheep READ at
      // that size (its read set), not a scaled-down big sheep.
      //   < 16 px wide: wool body, a dark head raised at the front, one ear pixel, two or four
      //                 1 px legs — no eye (it would be noise)
      //   16..40 px:    lumpy wool body (scalloped), skull+snout head, ear, bead eye, four legs
      //                 (far pair a step darker, behind the body)
      //   > 40 px:      plus wool curls distributed over the body
      const dir = a.lean < 0 ? -1 : 1; // facing: lean<0 faces left
      const wool = a.fill, face = a.wood, faceFar = a.step(a.wood, -1);
      const flip = (px: number, pw = 1) => (dir > 0 ? px : x + w - (px - x) - pw);
      if (w < 16) {
        const bodyW = Math.max(5, r1(w * 0.8)), bodyH = Math.max(3, r1(h * 0.62));
        const bx = x + (w - bodyW) * 0, by = y + Math.max(1, r1(h * 0.12));
        const legTop = by + bodyH - 1, legH = Math.max(1, y + h - legTop);
        if (w >= 10) for (const lx of [bx + 2, bx + bodyW - 2]) L.push(`  shape leg_far${lx === bx + 2 ? 1 : 2} rect size=1x${legH} at=(${flip(lx)},${legTop}) fill=${faceFar}`);
        L.push(`  shape body ellipse size=${bodyW}x${bodyH} at=(${flip(bx, bodyW)},${by}) fill=${wool}`);
        for (const lx of [bx + 1, bx + bodyW - 3]) L.push(`  shape leg${lx === bx + 1 ? 1 : 2} rect size=1x${legH} at=(${flip(lx)},${legTop}) fill=${face}`);
        const hw = w >= 11 ? 3 : 2, hh = 2;
        const hx = bx + bodyW - hw + 1, hy = by - 1;
        L.push(`  shape head rect size=${hw}x${hh} at=(${flip(hx, hw)},${hy}) fill=${face}`);
        L.push(`  shape ear rect size=1x1 at=(${flip(hx - 1)},${hy}) fill=${face}`);
        break;
      }
      const bodyW = r1(w * 0.8), bodyH = r1(h * 0.66);
      const bx = x, by = y + r1(h * 0.1);
      const cx = bx + bodyW / 2, cy = by + bodyH / 2;
      const legTop = by + bodyH - 3, legH = y + h - legTop;
      const lw = w >= 28 ? 3 : w >= 22 ? 2 : 1;
      // far legs first (behind the body), offset toward the back
      for (const [k, fx] of [[1, 0.3], [2, 0.78]] as const) { const lx = r1(bx + bodyW * fx) + 1; L.push(`  shape leg_far${k} sweep points=[(${flip(lx)},${legTop}),(${flip(lx)},${y + h - 1})] width=${lw} fill=${faceFar}`); }
      // a lumpy body: a main mass and a few smaller lumps along the back
      const parts = [`(${r1(flip(cx))},${r1(cy)},${r1(bodyW / 2)},${r1(bodyH / 2)})`];
      const lumps = 3 + Math.floor(rnd() * 2);
      for (let i = 0; i < lumps; i++) { const t = (i + 0.5) / lumps; parts.push(`(${r1(flip(bx + bodyW * (0.15 + 0.7 * t)))},${r1(by + bodyH * 0.3)},${Math.max(2, r1(bodyH * (0.28 + rnd() * 0.1)))})`); }
      L.push(`  shape body blobs parts=[${parts.join(",")}] blend=3 fill=${wool} edge=scallop edge_amount=1 edge_scale=${Math.max(3, r1(w / 8))} seed=${a.seed % 9973}`);
      for (const [k, fx] of [[1, 0.2], [2, 0.7]] as const) { const lx = r1(bx + bodyW * fx); L.push(`  shape leg${k} sweep points=[(${flip(lx)},${legTop}),(${flip(lx)},${y + h - 1})] width=${lw} fill=${face}`); }
      // head: a skull and a snout melted together, raised at the front; an ear pointing back
      const hr = Math.max(2, r1(h * (w < 24 ? 0.14 : 0.16)));
      const hx = bx + bodyW - r1(hr * 0.4), hy = by + r1(hr * 0.6);
      L.push(`  shape head blobs parts=[(${flip(hx)},${hy},${hr},${r1(hr * 0.9)}),(${flip(hx + r1(hr * 0.9))},${hy + r1(hr * 0.5)},${Math.max(1, r1(hr * 0.65))})] blend=2 fill=${face}`);
      const ex = hx - r1(hr * 0.6), ey = hy - r1(hr * 0.5);
      L.push(`  shape ear polygon points=[(${flip(ex)},${ey}),(${flip(ex - hr)},${ey + 1}),(${flip(ex)},${ey + Math.max(2, r1(hr * 0.6))})] fill=${face}`);
      L.push(`  feature eye eye style=bead size=${w >= 32 ? 2 : 1} at=(${flip(hx + r1(hr * 0.3))},${hy - 1}) look=${dir > 0 ? "right" : "left"}`);
      L.push(`  shade body form=dome light=${a.light}`);
      if (w > 40) L.push(`  marks body glyph=scale size=3 density=0.5 zone=even flow=across seed=${a.seed % 997}`);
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
        back.push(`  shape back${i + 1} ellipse size=${pw}x${ph} at=(${r1(x + (i + 0.5) / nb * w - pw / 2 + (rnd() - 0.5) * 4)},${base - bh - r1(ph * 0.8)}) fill=${a.fill}`);
      }
      const nf = nb + 1, peak = 0.3 + rnd() * 0.4;
      for (let i = 0; i < nf; i++) {
        const u = i / (nf - 1), mid = 1 - Math.min(1, Math.abs(u - peak) / Math.max(peak, 1 - peak));
        const ph = r1(h * (0.45 + 0.55 * mid) * (0.9 + rnd() * 0.1)), pw = r1(ph * (1.2 + rnd() * 0.4));
        front.push(`  shape puff${i + 1} ellipse size=${pw}x${ph} at=(${r1(x + u * (w - pw))},${base - ph - r1(bh / 2) + 1}) fill=${a.fill}`);
      }
      // the classic cumulus read: bright puffs on top, a flat grey-blue belly underneath
      L.push(`  shape belly rect size=${w}x${bh} at=(${x},${base - bh + 1}) fill=${a.step(a.fill, -1)} edge=smooth`, ...back, ...front);
      break;
    }
    default: throw new ArtError(`unknown generator "${a.kind}"`);
  }
  // effects go after the block, addressed by path
  const isPart = (l: string) => l.startsWith("  shape ") || l.startsWith("  feature ");
  const shapes = L.filter(isPart);
  const fx = L.filter((l) => l.startsWith("  ") && !isPart(l)).map((l) => l.trim().replace(/^(\w+) __group__/, `$1 ${name}`).replace(/^(\w+) (\w+)(?=\s)/, (m, v, t) => t === name ? m : `${v} ${name}.${t}`));
  return [L[0], ...shapes, "end", ...fx].join("\n");
}
