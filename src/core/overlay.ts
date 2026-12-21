// Manual pixel edits for one node, in node-local coordinates.
//
// Stored as sparse 32x32 tiles rather than one Map entry per pixel, so a 2048x2048 pixels node
// (an imported image, or a heavily hand-painted layer) costs ~2 bytes/px instead of ~80, iterates
// in cache-friendly row order, and clones in O(tiles) instead of O(pixels):
//
//  * Copy-on-write: clone() shares tile buffers; the first write to a shared tile copies it.
//    History snapshots (up to 200 per session) therefore cost almost nothing for untouched tiles.
//  * A global stamp changes on every mutation and is copied by clone(), so `sig` identifies the
//    content without hashing pixels (used by the render cache).
//  * Each cell is a Uint16: 0 = no edit, v+1 = palette index v (index 0 = "erase" edit).

const T = 32, TS = 5, TM = T - 1, TO = 1024; // tile size, shift, mask, tile-coordinate offset
let STAMP = 0;

interface Tile { d: Uint16Array; n: number }

const tkey = (tx: number, ty: number) => (ty + TO) * 4096 + (tx + TO);

export class Overlay {
  private tiles = new Map<number, Tile>();
  private owned = new Set<number>();
  private count = 0;
  private stamp = 0;

  get size() { return this.count; }
  /** Content identity: equal sigs mean equal content (copied across clones). */
  get sig() { return `${this.count}:${this.stamp}`; }

  private touch() { this.stamp = ++STAMP; }

  private writable(k: number, create: boolean): Tile | undefined {
    let t = this.tiles.get(k);
    if (!t) {
      if (!create) return undefined;
      t = { d: new Uint16Array(T * T), n: 0 };
      this.tiles.set(k, t); this.owned.add(k);
    } else if (!this.owned.has(k)) {
      t = { d: t.d.slice(), n: t.n };
      this.tiles.set(k, t); this.owned.add(k);
    }
    return t;
  }

  get(x: number, y: number): number | undefined {
    const t = this.tiles.get(tkey(x >> TS, y >> TS));
    if (!t) return undefined;
    const v = t.d[((y & TM) << TS) | (x & TM)];
    return v ? v - 1 : undefined;
  }

  has(x: number, y: number) { return this.get(x, y) !== undefined; }

  set(x: number, y: number, v: number) {
    const k = tkey(x >> TS, y >> TS);
    const cur = this.tiles.get(k);
    const i = ((y & TM) << TS) | (x & TM);
    if (cur && cur.d[i] === v + 1) return; // no-op writes don't invalidate caches
    const t = this.writable(k, true)!;
    if (!t.d[i]) { t.n++; this.count++; }
    t.d[i] = v + 1;
    this.touch();
  }

  delete(x: number, y: number): boolean {
    const k = tkey(x >> TS, y >> TS);
    const cur = this.tiles.get(k);
    const i = ((y & TM) << TS) | (x & TM);
    if (!cur || !cur.d[i]) return false;
    const t = this.writable(k, false)!;
    t.d[i] = 0; t.n--; this.count--;
    if (!t.n) { this.tiles.delete(k); this.owned.delete(k); }
    this.touch();
    return true;
  }

  clear() { if (this.count) { this.tiles.clear(); this.owned.clear(); this.count = 0; this.touch(); } }

  /** Remove edits inside an inclusive local rectangle; returns how many were removed. */
  clearRect(x0: number, y0: number, x1: number, y1: number): number {
    let removed = 0;
    for (const [k, t] of [...this.tiles]) {
      const tx = (k % 4096) - TO, ty = Math.floor(k / 4096) - TO;
      const bx = tx << TS, by = ty << TS;
      if (bx > x1 || by > y1 || bx + T <= x0 || by + T <= y0) continue;
      let w: Tile | undefined;
      for (let ly = Math.max(0, y0 - by); ly <= Math.min(TM, y1 - by); ly++)
        for (let lx = Math.max(0, x0 - bx); lx <= Math.min(TM, x1 - bx); lx++) {
          const i = (ly << TS) | lx;
          if (!(w ?? t).d[i]) continue;
          w ??= this.writable(k, false)!;
          w.d[i] = 0; w.n--; this.count--; removed++;
        }
      if (w && !w.n) { this.tiles.delete(k); this.owned.delete(k); }
    }
    if (removed) this.touch();
    return removed;
  }

  /** Visit every edit, tile by tile in row order within a tile. */
  forEach(fn: (x: number, y: number, v: number) => void) {
    for (const [k, t] of this.tiles) {
      const bx = ((k % 4096) - TO) << TS, by = (Math.floor(k / 4096) - TO) << TS;
      const d = t.d;
      for (let i = 0; i < T * T; i++) { const v = d[i]; if (v) fn(bx + (i & TM), by + (i >> TS), v - 1); }
    }
  }

  /** Replace every edit's color (a recolor). */
  map(fn: (v: number) => number) {
    const ch: [number, number, number][] = [];
    this.forEach((x, y, v) => { const n = fn(v); if (n !== v) ch.push([x, y, n]); });
    for (const [x, y, v] of ch) this.set(x, y, v);
  }

  /** Exact bounds [x0,y0,x1,y1) of all edits, or null. */
  bounds(): [number, number, number, number] | null {
    if (!this.count) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [k, t] of this.tiles) {
      const bx = ((k % 4096) - TO) << TS, by = (Math.floor(k / 4096) - TO) << TS;
      // cheap reject: tile entirely inside current bounds
      if (bx >= x0 && by >= y0 && bx + T <= x1 && by + T <= y1) continue;
      const d = t.d;
      for (let i = 0; i < T * T; i++) if (d[i]) {
        const x = bx + (i & TM), y = by + (i >> TS);
        if (x < x0) x0 = x; if (y < y0) y0 = y; if (x + 1 > x1) x1 = x + 1; if (y + 1 > y1) y1 = y + 1;
      }
    }
    return [x0, y0, x1, y1];
  }

  /**
   * Write all edits into a raster whose top-left is at local (ox, oy). Calls mark(i, v) per
   * written index so the caller can update owner/lock maps without a second pass.
   */
  paint(data: Uint8Array, w: number, h: number, ox: number, oy: number, mark: (i: number, v: number) => void) {
    for (const [k, t] of this.tiles) {
      const bx = (((k % 4096) - TO) << TS) - ox, by = ((Math.floor(k / 4096) - TO) << TS) - oy;
      const d = t.d;
      for (let ly = 0; ly < T; ly++) {
        const y = by + ly;
        if (y < 0 || y >= h) continue;
        const row = y * w, src = ly << TS;
        for (let lx = 0; lx < T; lx++) {
          const v = d[src | lx];
          if (!v) continue;
          const x = bx + lx;
          if (x < 0 || x >= w) continue;
          data[row + x] = v - 1;
          mark(row + x, v - 1);
        }
      }
    }
  }

  clone(): Overlay {
    const o = new Overlay();
    o.tiles = new Map(this.tiles); // shared buffers; owned is empty on BOTH sides so writes copy
    this.owned.clear();
    o.count = this.count;
    o.stamp = this.stamp;
    return o;
  }

  equals(o: Overlay): boolean {
    if (this.stamp === o.stamp && this.count === o.count) return true;
    if (this.count !== o.count) return false;
    for (const [k, t] of this.tiles) {
      const u = o.tiles.get(k);
      if (!u || u.n !== t.n) return false;
      if (u.d === t.d) continue;
      for (let i = 0; i < T * T; i++) if (u.d[i] !== t.d[i]) return false;
    }
    return true;
  }

  /**
   * Compact JSON: small overlays as flat [x,y,v,...] triples (readable, diffable); large ones as
   * base64 tiles {t:[[tx,ty,"<b64 of 1024 cells, 255=unset>"],...]}. fromJSON accepts both.
   */
  toJSON(): number[] | { t: [number, number, string][] } {
    if (this.count <= 2048) {
      const out: number[] = [];
      this.forEach((x, y, v) => out.push(x, y, v));
      return out;
    }
    const t: [number, number, string][] = [];
    for (const [k, tile] of this.tiles) {
      const b = new Uint8Array(T * T);
      for (let i = 0; i < T * T; i++) b[i] = tile.d[i] ? tile.d[i] - 1 : 255;
      t.push([(k % 4096) - TO, Math.floor(k / 4096) - TO, Buffer.from(b).toString("base64")]);
    }
    // index 255 is reserved as "unset" in this encoding; refuse silently-wrong output
    let bad = false;
    this.forEach((_x, _y, v) => { if (v === 255) bad = true; });
    if (bad) { const out: number[] = []; this.forEach((x, y, v) => out.push(x, y, v)); return out; }
    return { t };
  }

  static fromJSON(j: unknown): Overlay {
    const o = new Overlay();
    if (Array.isArray(j)) { for (let i = 0; i + 2 < j.length; i += 3) o.set(j[i], j[i + 1], j[i + 2]); return o; }
    if (j && typeof j === "object" && Array.isArray((j as any).t)) {
      for (const [tx, ty, s] of (j as any).t as [number, number, string][]) {
        const b = Buffer.from(s, "base64");
        const bx = tx << TS, by = ty << TS;
        for (let i = 0; i < Math.min(b.length, T * T); i++) if (b[i] !== 255) o.set(bx + (i & TM), by + (i >> TS), b[i]);
      }
    }
    return o;
  }

  /** Bulk load a dense block (e.g. an imported image). `unset` marks cells with no edit. */
  static fromDense(data: Uint8Array, w: number, h: number, unset = -1): Overlay {
    const o = new Overlay();
    for (let ty = 0; ty < h; ty += T) for (let tx = 0; tx < w; tx += T) {
      let tile: Tile | null = null;
      for (let ly = 0; ly < T && ty + ly < h; ly++) for (let lx = 0; lx < T && tx + lx < w; lx++) {
        const v = data[(ty + ly) * w + tx + lx];
        if (v === unset) continue;
        if (!tile) { tile = { d: new Uint16Array(T * T), n: 0 }; const k = tkey(tx >> TS, ty >> TS); o.tiles.set(k, tile); o.owned.add(k); }
        tile.d[(ly << TS) | lx] = v + 1; tile.n++; o.count++;
      }
    }
    o.touch();
    return o;
  }
}
