// Water that runs: it falls down slopes, fills hollows, spills over edges, is held by what is solid and never gets more or
// less by itself. Columns on a grid, joined by pipes: every tick the difference in height pushes water from one to the next.
// Only where it is wet is anything done, and still water costs nothing.

const G = 9.8;
export class Fluid {
  /** bed(x, z): the height of what is under the water there. edge: "wall", or "open": it runs out. soak: metres a second that go into the ground. */
  constructor({ x0, z0, size, cell = 0.5, bed, edge = "wall", soak = 0, drag = 0.6 }) {
    this.nx = Math.max(3, Math.round(size[0] / cell)); this.nz = Math.max(3, Math.round(size[1] / cell)); this.cell = cell; this.x0 = x0; this.z0 = z0; this.under = bed; this.edge = edge; this.soak = soak; this.drag = drag; const n = this.nx * this.nz; this.b = new Float32Array(n); this.d = new Float32Array(n); this.fx = new Float32Array(n); this.fz = new Float32Array(n); this.k = new Float32Array(n); this.sources = []; this.lost = 0; this.stamp = 0; this.box = null; this.calm = 0; this.rebed();
  }
  /** What is under it has changed between these places. */
  rebed(X0 = -Infinity, Z0 = -Infinity, X1 = Infinity, Z1 = Infinity) { const C = this.cell, i0 = Math.max(0, Math.floor((X0 - this.x0) / C) - 1), i1 = Math.min(this.nx - 1, Math.ceil((X1 - this.x0) / C) + 1), j0 = Math.max(0, Math.floor((Z0 - this.z0) / C) - 1), j1 = Math.min(this.nz - 1, Math.ceil((Z1 - this.z0) / C) + 1); let any = false; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * this.nx + i, y = this.under(this.x0 + (i + 0.5) * C, this.z0 + (j + 0.5) * C); if (Math.abs(y - this.b[q]) > 1e-4) { this.b[q] = y; any = true; } } if (any) { this.calm = 0; this.stamp++; } return any; }
  index(x, z) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i; }
  wet(i0, j0, i1 = i0, j1 = j0) { const B = this.box; if (!B) this.box = [i0, j0, i1, j1]; else { B[0] = Math.min(B[0], i0); B[1] = Math.min(B[1], j0); B[2] = Math.max(B[2], i1); B[3] = Math.max(B[3], j1); } this.calm = 0; }
  depth(x, z) { const q = this.index(x, z); return q < 0 ? 0 : this.d[q]; }
  /** Height of its surface there, or null where it is dry. */
  level(x, z) { const q = this.index(x, z); return q < 0 || this.d[q] < 0.01 ? null : this.b[q] + this.d[q]; }
  /** How fast it runs there, metres a second. */
  flow(x, z) { const q = this.index(x, z); if (q < 0 || this.d[q] < 0.02) return { x: 0, z: 0 }; const w = Math.max(0.05, this.d[q]) * this.cell, i = q % this.nx; return { x: ((i ? this.fx[q - 1] : 0) + this.fx[q]) / 2 / w, z: ((q >= this.nx ? this.fz[q - this.nx] : 0) + this.fz[q]) / 2 / w }; }
  get total() { let s = 0; for (const v of this.d) s += v; return s * this.cell * this.cell; }
  /** Adds (or takes, below zero) cubic metres in a circle; what lies under a wall gets none. Returns how much it was. */
  pour(x, z, m3, r = 0.5) { const C = this.cell, list = [], R = Math.ceil(r / C), ci = Math.floor((x - this.x0) / C), cj = Math.floor((z - this.z0) / C); let low = Infinity; for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) { if (i < 0 || j < 0 || i >= this.nx || j >= this.nz || (Math.hypot(i - ci, j - cj) * C > r && (i !== ci || j !== cj))) continue; const q = j * this.nx + i; list.push(q); low = Math.min(low, this.b[q] + this.d[q]); } const L = list.filter((q) => this.b[q] < low + 1.5); if (!L.length) return 0; let done = 0; const each = m3 / L.length / (C * C); for (const q of L) { const v = Math.max(-this.d[q], each); this.d[q] += v; done += v; this.wet(q % this.nx, Math.floor(q / this.nx)); } this.stamp++; return done * C * C; }
  step(dt) {
    for (const s of this.sources) if (s.rate) s.given += this.pour(s.x, s.z, s.rate * dt, s.r); const B = this.box; if (!B || this.calm > 40) return false;
    const { nx, nz, b, d, fx, fz, k, cell: C } = this, i0 = Math.max(0, B[0] - 1), j0 = Math.max(0, B[1] - 1), i1 = Math.min(nx - 1, B[2] + 1), j1 = Math.min(nz - 1, B[3] + 1), push = dt * G * C, slow = Math.max(0, 1 - this.drag * dt), A = C * C, open = this.edge === "open"; let most = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * nx + i, h = b[q] + d[q]; if (i + 1 < nx) { const o = q + 1; if (d[q] > 0 || d[o] > 0) { const deep = Math.max(h, b[o] + d[o]) - Math.max(b[q], b[o]); fx[q] = deep > 0.002 ? fx[q] * slow + push * deep * (h - b[o] - d[o]) : 0; } else fx[q] = 0; } if (j + 1 < nz) { const o = q + nx; if (d[q] > 0 || d[o] > 0) { const deep = Math.max(h, b[o] + d[o]) - Math.max(b[q], b[o]); fz[q] = deep > 0.002 ? fz[q] * slow + push * deep * (h - b[o] - d[o]) : 0; } else fz[q] = 0; } }
    // no column gives more than it has
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * nx + i; let o = Math.max(0, fx[q]) + Math.max(0, fz[q]); if (i) o += Math.max(0, -fx[q - 1]); if (j) o += Math.max(0, -fz[q - nx]); k[q] = o > 0 ? Math.min(1, (d[q] * A) / (o * dt)) : 1; }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * nx + i; if (fx[q] && i + 1 < nx) fx[q] *= fx[q] > 0 ? k[q] : i < i1 ? k[q + 1] : 1; if (fz[q] && j + 1 < nz) fz[q] *= fz[q] > 0 ? k[q] : j < j1 ? k[q + nx] : 1; }
    let w0 = nx, w1 = -1, h0 = nz, h1 = -1; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * nx + i, v = ((i ? fx[q - 1] : 0) - (i + 1 < nx ? fx[q] : 0) + (j ? fz[q - nx] : 0) - (j + 1 < nz ? fz[q] : 0)) * (dt / A); if (v) { d[q] = Math.max(0, d[q] + v); const a = Math.abs(v); if (a > most) most = a; } if (this.soak && d[q]) { const s = Math.min(d[q], this.soak * dt); d[q] -= s; this.lost += s * A; most = 1; } if (open && d[q] && (i === 0 || j === 0 || i === nx - 1 || j === nz - 1)) { this.lost += d[q] * A; d[q] = 0; } if (d[q] > 0) { if (i < w0) w0 = i; if (i > w1) w1 = i; if (j < h0) h0 = j; if (j > h1) h1 = j; } }
    this.box = w1 < 0 ? null : [w0, h0, w1, h1]; this.calm = most / dt < 0.0004 ? this.calm + 1 : 0; this.stamp++; return true;
  }
}
