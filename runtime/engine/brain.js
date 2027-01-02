// A small neural network that says how good one option is in one situation. Two layers, written out in plain arrays: no package,
// no graphics card, a few microseconds an answer. What it is told about the situation goes in once for all options of a moment.

import { chance } from "./gen.js";

export const ABOUT = 64, CHOICE = 48, H1 = 64, H2 = 32, HEADS = 3; // heads: how near the goal is that way, how much new it brings, whether the best plays did it here
const SIZE = (ABOUT + CHOICE + 1) * H1 + (H1 + 1) * H2 + (H2 + 1) * HEADS, A1 = 0, B1 = (ABOUT + CHOICE) * H1, A2 = B1 + H1, B2 = A2 + H1 * H2, A3 = B2 + H2, B3 = A3 + H2 * HEADS;
const leak = (v) => (v > 0 ? v : v * 0.05);

export class Net {
  constructor(seed = 1, w = null) {
    this.w = w ? Float32Array.from(w) : new Float32Array(SIZE); this.m = new Float32Array(SIZE); this.v = new Float32Array(SIZE); this.g = new Float32Array(SIZE); this.t = 0; this.s1 = new Float32Array(H1); this.z1 = new Float32Array(H1); this.h1 = new Float32Array(H1); this.z2 = new Float32Array(H2); this.h2 = new Float32Array(H2); this.out = new Float32Array(HEADS); this.d1 = new Float32Array(H1); this.d2 = new Float32Array(H2);
    if (!w) { const r = chance(`net ${seed}`), fill = (from, n, k) => { for (let i = from; i < from + n; i++) this.w[i] = r.between(-k, k); }; fill(A1, (ABOUT + CHOICE) * H1, Math.sqrt(3 / (ABOUT + CHOICE)) * 2); fill(A2, H1 * H2, Math.sqrt(3 / H1) * 1.4); fill(A3, H2 * HEADS, 0.02); }
  }
  static get size() { return SIZE; }
  /** The situation: the same for every option of this moment. */
  about(s) { const { w, s1 } = this; for (let j = 0; j < H1; j++) s1[j] = w[B1 + j]; for (let i = 0; i < ABOUT; i++) { const x = s[i]; if (x === 0) continue; const r = A1 + i * H1; for (let j = 0; j < H1; j++) s1[j] += x * w[r + j]; } }
  /** One option in it. Returns the heads; the array is used again by the next call. */
  judge(o) {
    const { w, s1, z1, h1, z2, h2, out } = this; z1.set(s1); for (let i = 0; i < CHOICE; i++) { const x = o[i]; if (x === 0) continue; const r = A1 + (ABOUT + i) * H1; for (let j = 0; j < H1; j++) z1[j] += x * w[r + j]; } for (let j = 0; j < H1; j++) h1[j] = leak(z1[j]);
    for (let k = 0; k < H2; k++) { let a = w[B2 + k]; const r = A2 + k * H1; for (let j = 0; j < H1; j++) a += h1[j] * w[r + j]; z2[k] = a; h2[k] = leak(a); } for (let q = 0; q < HEADS; q++) { let a = w[B3 + q]; const r = A3 + q * H2; for (let k = 0; k < H2; k++) a += h2[k] * w[r + k]; out[q] = a; } return out;
  }
  /** One step back through the network: what each head should have been less. The option was judged just before. */
  back(s, o, e) {
    const { w, g, z1, h1, z2, h2, d1, d2 } = this; {
      d2.fill(0); d1.fill(0); for (let q = 0; q < HEADS; q++) { const c = e[q]; if (c === 0) continue; g[B3 + q] += c; const r = A3 + q * H2; for (let k = 0; k < H2; k++) { g[r + k] += c * h2[k]; d2[k] += c * w[r + k]; } }
      for (let k = 0; k < H2; k++) { const d = d2[k] * (z2[k] > 0 ? 1 : 0.05); if (d === 0) continue; g[B2 + k] += d; const r = A2 + k * H1; for (let j = 0; j < H1; j++) { g[r + j] += d * h1[j]; d1[j] += d * w[r + j]; } } for (let j = 0; j < H1; j++) { d1[j] *= z1[j] > 0 ? 1 : 0.05; g[B1 + j] += d1[j]; }
      for (let i = 0; i < ABOUT; i++) { const x = s[i]; if (x === 0) continue; const r = A1 + i * H1; for (let j = 0; j < H1; j++) g[r + j] += x * d1[j]; } for (let i = 0; i < CHOICE; i++) { const x = o[i]; if (x === 0) continue; const r = A1 + (ABOUT + i) * H1; for (let j = 0; j < H1; j++) g[r + j] += x * d1[j]; }
    }
  }
  /** Learns from a handful of moments: each { s, o, y: [for the first two heads] }, an error that counts linearly when it is large; and from choices
   *  of good plays: each { s, O: the options there were, k: the one taken }. */
  learn(batch, demos = [], rate = 0.002) {
    const { out, g } = this, e = new Float32Array(HEADS); let sum = 0; g.fill(0);
    for (const { s, o, y } of batch) { this.about(s); this.judge(o); for (let q = 0; q < 2; q++) { const d = out[q] - y[q]; sum += Math.abs(d); e[q] = Math.max(-1, Math.min(1, d)); } e[2] = 0; this.back(s, o, e); }
    for (const { s, O, k, much = 1 } of demos) { this.about(s); const n = O.length / CHOICE, l = new Float64Array(n), at = (i) => O.subarray(i * CHOICE, (i + 1) * CHOICE); let top = -1e9, all = 0; for (let i = 0; i < n; i++) { l[i] = this.judge(at(i))[2]; top = Math.max(top, l[i]); } for (let i = 0; i < n; i++) all += l[i] = Math.exp(l[i] - top); e[0] = e[1] = 0; for (let i = 0; i < n; i++) { const p = l[i] / all; e[2] = (p - (i === k ? 1 : 0)) * much * 2; if (Math.abs(e[2]) < 0.004) continue; this.judge(at(i)); this.back(s, at(i), e); } }
    this.step(batch.length + demos.length, rate); return sum / Math.max(1, batch.length) / 2;
  }
  /** Adam. */
  step(n, rate) {
    const { w, g, m, v } = this; this.t++; const a = (rate * Math.sqrt(1 - 0.999 ** this.t)) / (1 - 0.9 ** this.t); for (let i = 0; i < SIZE; i++) { const q = g[i] / n; m[i] += 0.1 * (q - m[i]); v[i] += 0.001 * (q * q - v[i]); w[i] -= (a * m[i]) / (Math.sqrt(v[i]) + 1e-7); }
  }
}
/** A short number for a word: names, kinds and labels reach the network that way, so that it also works in a game that has changed. */
export function word(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; }
/** Writes a word into n places of a list from `at` on: two of them, with a sign. Two words rarely share both. */
export function put(a, at, n, t, k = 1) { const h = word(t); a[at + (h % n)] += h & 0x10000 ? k : -k; a[at + ((h >>> 8) % n)] += h & 0x20000 ? k : -k; }
