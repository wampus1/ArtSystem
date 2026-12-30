// The skin of hollows (runtime/engine/cave.js): with the ground around it one shut surface, whatever the land, and the same
// one that is walked on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const load = (f: string): Promise<any> => import(pathToFileURL(join(process.cwd(), "runtime/engine", f)).href), { Land } = await load("land.js"), { form } = await load("cave.js");
const c1 = (v: number) => Math.max(0, Math.min(1, v)), land = (size: number, cell: number, height: (x: number, z: number) => number) => new Land({ size: [size, size], cell, paints: new Map([["a", {}]]), height });
const skin = (L: any, o = {}) => form(L, () => 0, () => 4, o) as Map<string, any>;
const cases: Record<string, () => any> = {
  "a bend into a cliff": () => { const L = land(60, 0.5, (_x, z) => 6 * c1((-z - 4) / 3)); L.cave({ line: [[0, 0, 0], [0, 0, -14], [6, -1, -20]], wide: 4, tall: 3 }); return L; },
  "a mouth on a gentle slope, cells of 1 m": () => { const L = land(70, 1, (_x, z) => -z * 0.12); L.cave({ line: [[0, -1, 8], [0, -2.4, -6], [8, -2.5, -20]], wide: 4, tall: 3 }); return L; },
  "three that meet": () => { const L = land(80, 0.5, (x, z) => 9 * c1((30 - Math.hypot(x, z)) / 4)); for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4; L.cave({ line: [[Math.sin(a) * 34, 0, Math.cos(a) * 34], [0, -0.5 * k, 0]], wide: 4 + k, tall: 3 + k * 0.5, seed: k + 1, uneven: 0.8 }); } return L; },
  "one above the other": () => { const L = land(80, 0.7, (x, z) => 14 * c1((34 - Math.hypot(x, z)) / 4)); L.cave({ line: [[-36, 0, 0], [36, 0, 0]], wide: 4, tall: 3 }); L.cave({ line: [[0, 6, -36], [0, 6, 36]], wide: 4, tall: 3, seed: 3 }); return L; },
  "a hole in level ground down to a hall": () => { const L = land(60, 0.8, () => 8); L.cave({ line: [[0, 8, 0, 5, 4], [0, 0, -9, 4, 3], [0, 0, -20, 14, 7]] }); return L; },
  "hills, cells of 1.3 m, thin roofs": () => { const L = land(90, 1.3, (x, z) => 5 * Math.sin(x * 0.2) * Math.cos(z * 0.23) + 4); L.cave({ line: [[-35, 2, -30], [0, 1, 0], [35, 3, 28]], wide: 5, tall: 3.4, uneven: 1 }); return L; },
  "roofs broken from above": () => { const L = land(60, 0.5, (_x, z) => 6 * c1((-z - 4) / 3)); L.cave({ line: [[0, 0, 0], [0, 0, -20]], wide: 4, tall: 3 }); L.change({ x: 1, z: -14, r: 3, by: -4 }); L.change({ x: -1, z: -19, r: 5, by: -9 }); return L; },
};

/** Sides of triangles that no other triangle shares, but for the border of the land. Corners must be equal to the last bit. */
function openEdges(L: any, parts: Map<string, any>): number {
  const n = Math.max(L.nx, L.nz), E = new Map<string, [number, number, number]>(); for (const p of [...parts.values(), L.piece(0, 0, n)]) { if (!p) continue; const f = new Float32Array(p.pos), K = (i: number) => `${f[i * 3]},${f[i * 3 + 1]},${f[i * 3 + 2]}`; for (let i = 0; i < p.ix.length; i += 3) for (let e = 0; e < 3; e++) { const u = p.ix[i + e], v = p.ix[i + ((e + 1) % 3)], a = K(u), b = K(v); if (a === b) continue; const k = a < b ? `${a}|${b}` : `${b}|${a}`, o = E.get(k); if (o) o[0] += a < b ? 1 : -1; else E.set(k, [a < b ? 1 : -1, (f[u * 3] + f[v * 3]) / 2, (f[u * 3 + 2] + f[v * 3 + 2]) / 2]); } }
  let open = 0; for (const [k, x, z] of E.values()) if (k && L.inside(x, z, 0.001)) open++; return open;
}
for (const [name, make] of Object.entries(cases)) test(`shut without a gap: ${name}`, () => { const L = make(), parts = skin(L); assert.equal(openEdges(L, parts), 0); assert.ok([...parts.values()].some((p) => p?.ix.length > 1000)); });

test("what is drawn is what one stands on", () => {
  for (const make of Object.values(cases)) { const L = make(), all = [...skin(L).values()].filter(Boolean); let n = 0; for (const c of L.caves) for (const p of all) for (let i = 0; i < p.pos.length; i += 3) { const [x, y, z] = [p.pos[i], p.pos[i + 1], p.pos[i + 2]], f = c.at(x, z); if (!f || p.nor[i + 1] < 0.95 || f[1] - f[0] < 1.5 || Math.abs(y - f[0]) > 0.5 || p.den[(i / 3) * 2 + 1] > 0) continue; n++; assert.ok(Math.abs(L.floor(x, z, y + 0.6) - y) < 0.12, `${x},${y},${z}: ${L.floor(x, z, y + 0.6)}`); } assert.ok(n > 50, `${n} places looked at`); }
});
test("where the ground is dug only the squares around are made anew, and come out the same", () => {
  const L = cases["hills, cells of 1.3 m, thin roofs"](), parts = skin(L), all = parts.size; L.near = null; L.change({ x: -30, z: -26, r: 3, by: -3 }); const some = skin(L, { near: L.near }); assert.ok(some.size < all); for (const [k, p] of some) parts.set(k, p);
  assert.equal(openEdges(L, parts), 0); const whole = skin(L), key = (p: any) => (p ? p.ix.map((v: number) => p.pos.slice(v * 3, v * 3 + 3).concat(p.nor.slice(v * 3, v * 3 + 3)).map((q: number) => q.toFixed(4)).join()).sort().join("|") : ""); for (const [k, p] of whole) assert.equal(key(parts.get(k)), key(p), k);
});
test("the slope runs on across the widest place of a wall", () => {
  const L = cases["a bend into a cliff"](); for (const p of skin(L).values()) if (p) for (let i = 0; i < p.ix.length; i += 3) for (let e = 0; e < 3; e++) { const a = p.ix[i + e] * 3, b = p.ix[i + ((e + 1) % 3)] * 3; if (p.den[(a / 3) * 2] < 2) continue; const c = p.nor[a] * p.nor[b] + p.nor[a + 1] * p.nor[b + 1] + p.nor[a + 2] * p.nor[b + 2]; assert.ok(c > 0.2, `slopes of neighbors ${c.toFixed(2)} apart at ${p.pos.slice(a, a + 3)}`); }
});
