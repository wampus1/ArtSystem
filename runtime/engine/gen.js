// Chance and noise that come out the same every time for the same seed, and the makers of places that are built on them.
// Nothing here knows the game: numbers and lists in, numbers and lists out.

export const hash = (x, y = 0, s = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483629); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 1103515245); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
export const textSeed = (t) => { let h = 2166136261; for (const c of String(t)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };

/** A source of chance: r() from 0 to 1. Its whole state is one number, so a game can be saved and played again. */
export function chance(seed) {
  let s = (typeof seed === "number" ? seed * 2654435761 : textSeed(seed)) >>> 0;
  const r = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.between = (a, b) => a + (b - a) * r();
  r.int = (a, b) => a + Math.floor(r() * (b - a + 1)); // both ends count
  r.chance = (p) => r() < p;
  /** One of a list, or of { name: weight }. */
  r.pick = (l) => { if (Array.isArray(l)) { if (!l.length) throw new Error("random.pick from an empty list"); return l[Math.floor(r() * l.length)]; } const e = Object.entries(l); let w = r() * e.reduce((a, q) => a + q[1], 0); for (const [k, v] of e) if ((w -= v) < 0) return k; return e[e.length - 1][0]; };
  r.shuffle = (l) => { const o = [...l]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  /** Another source, by name: what one part of the world asks doesn't change what the next one gets. */
  r.stream = (name) => chance((textSeed(name) ^ s0) >>> 0); const s0 = s;
  Object.defineProperty(r, "state", { get: () => s, set: (v) => { s = v >>> 0; } }); return r;
}

const ease = (t) => t * t * (3 - 2 * t);
/** Smooth noise from 0 to 1; one hill is about 1 wide. */
export function noise(x, y, s = 0) { const X = Math.floor(x), Y = Math.floor(y), u = ease(x - X), v = ease(y - Y), a = hash(X, Y, s), b = hash(X + 1, Y, s), c = hash(X, Y + 1, s), d = hash(X + 1, Y + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
/** Noise with smaller noise on it. */
export function rough(x, y, s = 0, n = 4) { let a = 0, w = 0, k = 1; for (let i = 0; i < n; i++) { a += noise(x / k, y / k, s + i * 17) * k; w += k; k /= 2; } return a / w; }

/** Places with a distance between them, spread over a rectangle: [[x, z], ...]. */
export function spread(r, { size, at = [0, 0], apart, n = Infinity, ok = () => true }) {
  if (!(apart > 0)) throw new Error("scatter needs apart=, the least distance in metres"); const c = apart / Math.SQRT2, seen = new Map(), out = [], tries = Math.min(200000, Math.ceil((size[0] * size[1]) / (apart * apart)) * 14);
  for (let i = 0; i < tries && out.length < n; i++) { const x = at[0] + (r() - 0.5) * size[0], z = at[1] + (r() - 0.5) * size[1], X = Math.floor(x / c), Z = Math.floor(z / c); let free = true;
    for (let a = -2; a <= 2 && free; a++) for (let b = -2; b <= 2; b++) { const q = seen.get(`${X + a},${Z + b}`); if (q && (q[0] - x) ** 2 + (q[1] - z) ** 2 < apart * apart) { free = false; break; } }
    if (free && ok(x, z)) { seen.set(`${X},${Z}`, [x, z]); out.push([x, z]); } }
  return out;
}

/** Rooms and the ways between them, as rows of letters for game.map: "#" wall, "." floor, "+" doorway, " " nothing.
 *  Every room can be reached; loops: share of extra ways, so that there is more than one route.
 *  rooms: [{ x, z, w, d, middle: [column, row], ways: [index, ...], far }], far = rooms to walk through from the first one. */
export function rooms(r, { size, n = 8, small = 4, large = 9, loops = 0.2 } = {}) {
  if (!size) throw new Error("rooms needs size=[columns, rows]"); const [W, H] = size, g = Array.from({ length: H }, () => new Array(W).fill(" ")), list = [];
  for (let i = 0; i < n * 60 && list.length < n; i++) { const w = r.int(small, large), d = r.int(small, large), x = r.int(1, W - w - 1), z = r.int(1, H - d - 1); if (x < 1 || z < 1 || list.some((q) => x < q.x + q.w + 3 && q.x < x + w + 3 && z < q.z + q.d + 3 && q.z < z + d + 3)) continue; list.push({ x, z, w, d, middle: [x + (w >> 1), z + (d >> 1)], ways: [] }); }
  if (!list.length) throw new Error(`no room of ${small} to ${large} cells fits into ${W}x${H}`); const far = (a, b) => Math.abs(list[a].middle[0] - list[b].middle[0]) + Math.abs(list[a].middle[1] - list[b].middle[1]), links = [], inn = new Set([0]);
  while (inn.size < list.length) { let best = null; for (const a of inn) for (let b = 0; b < list.length; b++) if (!inn.has(b) && (!best || far(a, b) < far(...best))) best = [a, b]; inn.add(best[1]); links.push(best); }
  const more = []; for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (!links.some(([p, q]) => (p === a && q === b) || (p === b && q === a))) more.push([a, b]); more.sort((p, q) => far(...p) - far(...q)); for (const l of more.slice(0, list.length)) if (r() < loops) links.push(l);
  for (const q of list) for (let j = q.z; j < q.z + q.d; j++) for (let i = q.x; i < q.x + q.w; i++) g[j][i] = ".";
  const home = (x, z) => list.findIndex((q) => x >= q.x && x < q.x + q.w && z >= q.z && z < q.z + q.d);
  for (const [a, b] of links) { // the shortest way, that rather uses a corridor that is there than digs a new one
    const [ax, az] = list[a].middle, [bx, bz] = list[b].middle, cost = new Float64Array(W * H).fill(1e9), from = new Int32Array(W * H).fill(-1), open = [[0, ax, az]]; cost[az * W + ax] = 0;
    while (open.length) { let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const [, x, z] = open.splice(m, 1)[0]; if (x === bx && z === bz) break; const c = cost[z * W + x];
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Z = z + j; if (X < 1 || Z < 1 || X >= W - 1 || Z >= H - 1) continue; const h = home(X, Z); if (h >= 0 && h !== a && h !== b) continue; const p = home(x, z), side = h < 0 && list.some((q) => X >= q.x - 1 && X <= q.x + q.w && Z >= q.z - 1 && Z <= q.z + q.d && !(p >= 0)), k = c + (g[Z][X] === " " ? 3 : 1) + (side ? 6 : 0) + 0.01 * (Math.abs(X - bx) + Math.abs(Z - bz)); if (k < cost[Z * W + X]) { cost[Z * W + X] = k; from[Z * W + X] = z * W + x; open.push([k, X, Z]); } } }
    if (from[bz * W + bx] < 0) continue; const line = []; for (let k = bz * W + bx; k >= 0; k = from[k]) line.push([k % W, Math.floor(k / W)]); line.forEach(([x, z], i) => { if (g[z][x] !== " ") return; const next = [line[i - 1], line[i + 1]].some((q) => q && home(...q) >= 0); g[z][x] = next ? "+" : "."; }); list[a].ways.push(b); list[b].ways.push(a);
  }
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (g[z][x] === " ") for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (".+".includes(g[z + j]?.[x + i] ?? " ") && g[z][x] === " ") g[z][x] = "#";
  list.forEach((q) => { q.far = -1; }); list[0].far = 0; for (const q = [0]; q.length;) { const a = q.shift(); for (const b of list[a].ways) if (list[b].far < 0) { list[b].far = list[a].far + 1; q.push(b); } }
  return { rows: g.map((q) => q.join("")), rooms: list };
}

/** A way over the land from place to place that goes around what is steep: [[x, z], ...] about a cell apart. cost(x, z): how unwelcome a place is, from 0. */
export function road(points, { cell = 2, height = () => 0, cost = () => 0, steep = 40, bounds } = {}) {
  const out = []; for (let n = 0; n + 1 < points.length; n++) {
    const [a, b] = [points[n], points[n + 1]].map((p) => p.map((v) => Math.round(v / cell))), key = (x, z) => `${x},${z}`, open = [[0, 0, ...a]], best = new Map([[key(...a), 0]]), from = new Map(); let end = null;
    for (let i = 0; open.length && i < 60000; i++) { const top = pop(open), [, c, x, z] = top; if (x === b[0] && z === b[1]) { end = key(x, z); break; } if (c > best.get(key(x, z))) continue; const h = height(x * cell, z * cell);
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const X = x + u, Z = z + v; if (bounds && (Math.abs(X * cell - bounds.at[0]) > bounds.size[0] / 2 || Math.abs(Z * cell - bounds.at[1]) > bounds.size[1] / 2)) continue; const l = Math.hypot(u, v), up = Math.abs(height(X * cell, Z * cell) - h) / (l * cell), k = c + l * (1 + steep * up * up + Math.max(0, cost(X * cell, Z * cell))), e = key(X, Z); if (k < (best.get(e) ?? 1e9)) { best.set(e, k); from.set(e, key(x, z)); push(open, [k + Math.hypot(X - b[0], Z - b[1]), k, X, Z]); } } }
    if (!end) throw new Error(`no way for a road from (${points[n]}) to (${points[n + 1]})`); const l = []; for (let k = end; k; k = from.get(k)) l.push(k.split(",").map((v) => v * cell)); l.reverse(); l[0] = [...points[n]]; l[l.length - 1] = [...points[n + 1]]; out.push(...(n ? l.slice(1) : l)); }
  for (let k = 0; k < 2; k++) for (let i = 1; i + 1 < out.length; i++) if (!points.some((p) => p[0] === out[i][0] && p[1] === out[i][1])) out[i] = [0, 1].map((c) => (out[i - 1][c] + 2 * out[i][c] + out[i + 1][c]) / 4); return out;
}
/** How far a place is from a line of points. */
export function fromLine(line, x, z) { let d = Infinity; for (let i = 0; i + 1 < line.length; i++) { const [a, b] = line[i], u = line[i + 1][0] - a, v = line[i + 1][1] - b, t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1))); d = Math.min(d, Math.hypot(x - a - u * t, z - b - v * t)); } return d; }

// a heap, least first
export function push(h, v) { let i = h.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= v[0]) break; h[i] = h[p]; i = p; } h[i] = v; }
export function pop(h) { const top = h[0], v = h.pop(); if (h.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[c][0] >= v[0]) break; h[i] = h[c]; i = c; } h[i] = v; } return top; }
