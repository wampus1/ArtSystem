// The ramps of the ink map, set by the sprite itself. A guess at how bright a dark, a middle and a lit place are made models flatter
// than their sprites: the shade a step too light, the lights a step too dull. The sprite is there, so it is asked: the finished model
// is seen once from where the author stands, and every material gets its steps as often as the sprite uses them there.
import { ArtDocument, ArtNode } from "../core/document.js";
import { Sculpt, stillPose, V3 } from "../core/sculpt.js";
import { cellInfo, sculptProps } from "../core/sculptnode.js";
import { inkShot } from "../render/inkview.js";
import { Eye } from "../render/meshview.js";
import { add, len, mul, sub } from "./forms.js";
import { InkRamp, rampStep, TONES } from "./ink.js";
import type { Model } from "./model.js";

/** Where the author of a sculpt stands: `half` = how many units above and below the middle are in the picture. */
export function authorEye(m: Model, s: Sculpt, half: number): Eye {
  const mid = mul(add(m.lo, m.hi), 0.5), a = ((90 - s.yaw) * Math.PI) / 180, h = (s.pitch * Math.PI) / 180, far = half / Math.tan((6 * Math.PI) / 180);
  return { at: add(mid, mul([Math.cos(a) * Math.cos(h), Math.sin(h), Math.sin(a) * Math.cos(h)] as V3, far)), to: mid, fov: 12 };
}
/** 1 if the light the sprite was seen in is the light of the other sides, less if those are much brighter or darker. */
function known(h: number[], all?: number[]): number { if (!all || all.length < 40) return 1; const a = [...all].sort((x, y) => x - y)[all.length >> 1], d = Math.abs(h.filter((v) => v < a).length / h.length - 0.5); return Math.max(0.15, Math.min(1, (0.5 - d) / 0.2)); }
export function tune(doc: ArtDocument, node: ArtNode, s: Sculpt, m: Model, ramps: InkRamp[]): void {
  const r = sculptProps(doc, node.props, stillPose(), s).r, info = cellInfo(doc, node.props), want = new Map<string, number[]>();
  r.rows.forEach((row, y) => { for (let x = 0; x < s.w; x++) { const c = row[x]; if (!c || c === ".") continue; const C = info(c); if (!C || C.fixed || C.finish === "glow") continue; let l = want.get(C.group); if (!l) want.set(C.group, (l = [])); const t = r.tones[y * s.w + x], k = t === "." || t === undefined ? C.base : +t; l[k] = (l[k] ?? 0) + 1; } });
  if (!want.size) return;
  const N = 128, row = new Int16Array(N * N).fill(-1), light = new Float32Array(N * N); inkShot(m, N, N, authorEye(m, s, 0.52 * len(sub(m.hi, m.lo))), { line: false, seen: { row, dark: new Uint8Array(N * N), light } });
  const have = new Map<string, number[]>(); for (let i = 0; i < N * N; i++) if (row[i] >= 0) { const g = ramps[row[i]].group; let l = have.get(g); if (!l) have.set(g, (l = [])); l.push(light[i]); }
  // a cape shows the sprite only its inside: what the author did not see in the light keeps the usual levels
  const round = new Map<string, number[]>(); for (const turn of [120, 240]) { row.fill(-1); inkShot(m, N, N, authorEye(m, { ...s, yaw: s.yaw + turn }, 0.52 * len(sub(m.hi, m.lo))), { line: false, seen: { row, dark: new Uint8Array(N * N), light } }); for (let i = 0; i < N * N; i++) if (row[i] >= 0) { const g = ramps[row[i]].group; let l = round.get(g); if (!l) round.set(g, (l = [])); l.push(light[i]); } }
  ramps.forEach((R, y) => {
    const w = want.get(R.group), h = have.get(R.group); if (R.fixed || R.glow || !w || !h) return; const top = R.colors.length - 1, n = w.reduce((a, b) => a + (b ?? 0), 0), trust = 0.9 * Math.min(1, Math.min(n, h.length) / 90) * (R.soft ? known(h, round.get(R.group)) : 1); if (trust < 0.15) return;
    h.sort((a, b) => a - b); const cum: number[] = []; let run = 0; for (let k = 0; k <= top; k++) { run += (w[k] ?? 0) / n; cum.push(run); } let most = 0; for (let k = 0; k <= top; k++) if ((w[k] ?? 0) > 0.012 * n) most = k;
    let i = 0, k = 0; const line: number[] = []; for (let x = 0; x < TONES; x++) { const lo = i; while (i < h.length && h[i] < (x + 1) / TONES) i++; const F = (lo + i) / 2 / h.length; /* a flat face is one light: it counts by its middle */ while (k < most && F >= cum[k]) k++; const from = k ? cum[k - 1] : 0, f = k + Math.min(0.999, Math.max(0, (F - from) / Math.max(1e-6, cum[k] - from))); line.push(f * trust + rampStep(m.ink, y, x) * (1 - trust)); }
    for (let x = 0; x < TONES; x++) { const f = Math.max(0, Math.min(trust > 0.5 ? most : top, Math.floor(line[x]))), c = R.colors[f], j = ((m.ink.H + y) * m.ink.w + x) * 4; for (let z = 0; z < 3; z++) m.ink.px[j + z] = c[z]; m.ink.steps[y * TONES + x] = line[x]; }
  });
}
