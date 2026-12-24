// How the pixels of a picture hang together. People place pixels as shapes: areas, bands, lines that run.
// What a program leaves behind is crumbs, ragged borders and grain. Every value here is computed the same
// way for our portraits and for the ones drawn by people that NORMS come from.

export interface ClusterStats { /** share of pixels in groups of 1 or 2 */ crumbs: number; /** share in groups up to 5 */ small: number; /** size of the group a typical pixel sits in, relative to the area */ mass: number; /** border length inside the figure per pixel */ busy: number; /** share of inner borders that belong to runs of 3 px and more */ runs: number; /** light to dark, 5th to 95th percentile */ range: number; /** share of the darkest tenth of the lightness scale: accents */ dark: number; n: number }

/** key: one number per color, -1 outside. L: lightness 0..1 */
export function clusterStats(key: Int32Array, L: Float32Array, W: number, H: number, use: (i: number) => boolean = () => true): ClusterStats | null {
  const on = (i: number) => key[i] >= 0 && use(i), seen = new Uint8Array(W * H); let n = 0, crumbs = 0, small = 0, sq = 0; const v: number[] = [];
  for (let i = 0; i < W * H; i++) { if (!on(i)) continue; n++; v.push(L[i]); if (seen[i]) continue; const q = [i]; seen[i] = 1; for (let k = 0; k < q.length; k++) { const x = q[k] % W, y = (q[k] / W) | 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { if (!a && !b) continue; const X = x + b, Y = y + a; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (!seen[j] && on(j) && key[j] === key[i]) { seen[j] = 1; q.push(j); } } } if (q.length <= 2) crumbs += q.length; if (q.length <= 5) small += q.length; sq += q.length * Math.sqrt(q.length); }
  if (n < 40) return null; let edge = 0, run = 0;
  const scan = (outer: number, inner: number, at: (o: number, i: number) => number, d: number) => { for (let o = 0; o < outer; o++) { let len = 0, ka = -2, kb = -2; const end = () => { edge += len; if (len >= 3) run += len; len = 0; }; for (let i = 0; i < inner; i++) { const p = at(o, i), q = p + d; if (on(p) && on(q) && key[p] !== key[q]) { if (len && (key[p] === ka || key[q] === kb)) len++; else { end(); len = 1; } ka = key[p]; kb = key[q]; } else end(); } end(); } };
  scan(W - 1, H, (o, i) => i * W + o, 1); scan(H - 1, W, (o, i) => o * W + i, W);
  v.sort((a, b) => a - b); return { crumbs: crumbs / n, small: small / n, mass: (sq / n) ** 2 / n, busy: edge / n, runs: edge ? run / edge : 1, range: v[Math.floor(n * 0.95)] - v[Math.floor(n * 0.05)], dark: v.filter((x) => x < 0.3).length / n, n };
}
