// Lessons: the same plain solid done wrong and done right, as a picture and as rows of tones. They show a
// DECISION (where light goes, how much texture, what covers what), never a subject: balls, tubes, boxes and
// sheets only, so there is nothing here to copy into a drawing.

import { ArtError } from "../core/errors.js";
import { hstack, Img, estimateTokens, ViewResult } from "./views.js";

type RGB = [number, number, number];
type Cell = [ramp: number, tone: number] | null; // tone 0 darkest .. 4 lightest
interface Panel { cap: string; w: number; h: number; at: (x: number, y: number) => Cell; ramps?: RGB[][]; bg?: RGB }
interface Lesson { title: string; panels: () => Panel[]; text: string; /** panels also given as rows of tones */ rows?: number[] }

const hex = (s: string): RGB[] => s.split(" ").map((q) => [0, 2, 4].map((k) => parseInt(q.slice(k, k + 2), 16)) as RGB);
// shadows turn toward blue and violet, lights toward yellow
const CLAY = hex("4a2438 7a3a40 b05f4a d58f5e f0c58a"), BLUE = hex("232048 34407a 4a6ba6 6f9ac8 a9d0e4"), GREY = hex("26242e 47485a 747888 a6abb2 e2e4de"), LEAF = hex("1f3040 2f5a4c 4f8a4e 86b45a c4dc86"), GOLD = hex("4a2a28 8a5426 c88a2e e8c04a fbeea0"), RAMPS = [CLAY, BLUE, GREY, LEAF, GOLD];
const hash = (a: number, b: number) => { let h = Math.imul(a * 374761393 + b * 668265263, 1103515245); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const LAMP = [-0.55, -0.62, 0.56], cut = (v: number, t = [-0.2, 0.16, 0.66, 0.9]) => t.reduce((n, q) => n + (v > q ? 1 : 0), 0);
/** Light on a ball, -1 to 1, and how far from its middle (1 = edge). */
const ball = (x: number, y: number, cx: number, cy: number, r: number) => { const a = (x + 0.5 - cx) / r, b = (y + 0.5 - cy) / r, q = a * a + b * b; if (q > 1) return null; const z = Math.sqrt(1 - q); return { v: a * LAMP[0] + b * LAMP[1] + z * LAMP[2], q: Math.sqrt(q), a, b, z }; };
const edge = (x: number, y: number, cx: number, cy: number, r: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !ball(x + a, y + b, cx, cy, r));
const lit = (x: number, y: number, cx: number, cy: number, r: number, ramp = 0, change?: (t: number, b: { v: number; q: number; a: number; b: number; z: number }) => number): Cell => { const b = ball(x, y, cx, cy, r); if (!b) return null; const t = cut(b.v); return [ramp, Math.max(0, Math.min(4, edge(x, y, cx, cy, r) ? (b.v > 0.45 ? 1 : 0) : change ? change(t, b) : t))]; };
const S = 20, one = (cap: string, at: Panel["at"], more: Partial<Panel> = {}): Panel => ({ cap, w: S, h: S, at, ...more });
const turn = (b: { v: number }) => Math.abs(b.v - 0.16) < 0.2; // where light becomes shade

export const LESSONS: Record<string, Lesson> = {
  light: { title: "one lamp, three areas", rows: [0, 1], panels: () => [
    one("no: follows the edge", (x, y) => { const b = ball(x, y, 10, 10, 9); return b ? [0, Math.min(4, Math.floor((1 - b.q) * 6.2))] : null; }),
    one("yes: from the lamp", (x, y) => lit(x, y, 10, 10, 9)),
    one("no: half black", (x, y) => { const b = ball(x, y, 10, 10, 9); return b ? [0, b.v > 0.86 ? 3 : b.v > 0.55 ? 2 : b.v > 0.4 ? 1 : 0] : null; })],
    text: "Left: rings that get lighter toward the middle. The light has no direction, so the form looks like a pillow. Middle: a light area on the side of the lamp, a broad middle tone, and a crescent of shade on the far side, about a third. The border between them curves with the form. Right: too much shade eats the color.\nDecide the lamp once (spec light=) and let the engine light every form; do not set tones by hand along an outline." },
  forms: { title: "what each solid does with the same light", rows: [1, 2], panels: () => [
    one("ball: crescent", (x, y) => lit(x, y, 10, 10, 9)),
    one("tube: bands along it", (x, y) => { if (x < 4 || x > 15 || y < 1 || y > 18) return null; const a = (x - 9.5) / 6; if (x === 4 || x === 15 || y === 18) return [0, x === 4 ? 1 : 0]; return [0, y < 3 ? 4 : cut(-a * 0.75 + Math.sqrt(1 - a * a) * 0.6)]; }),
    one("box: one tone a side", (x, y) => { const u = x + 0.5 - 10, a = Math.abs(u) / 2; if (a > 4.25) return null; const top = 1.5 + a, mid = 9.5 - a, low = 19 - a; if (y < top || y >= low) return null; if (y < mid) return [0, 4]; return u < 0 ? [0, y < mid + 1 || x === 9 ? 3 : 2] : [0, 0 + (y < mid + 1 ? 1 : 0) || (x > 17 ? 0 : 1)]; }),
    one("cone: wedge", (x, y) => { const w = (y - 1) * 0.48; if (y < 1 || y > 18 || Math.abs(x + 0.5 - 10) > w) return null; const a = (x + 0.5 - 10) / Math.max(1, w); if (Math.abs(x + 0.5 - 10) > w - 1) return [0, a < 0 ? 1 : 0]; return [0, cut(-a * 0.8 + Math.sqrt(Math.max(0, 1 - a * a)) * 0.55)]; })],
    text: "Before you shade anything ask which solid it is. Head, belly, fruit: ball. Arm, trunk, hat crown, barrel: tube, light runs along it. Chest, house, blade, stone: box, every side ONE tone with a hard border and a light line on the edge between them. Spike, skirt, roof: cone. An arm shaded like a ball becomes a sausage; a box shaded like a ball becomes soap." },
  texture: { title: "texture sits where light turns to shade", rows: [1], panels: () => [
    one("no: everywhere", (x, y) => lit(x, y, 10, 10, 9, 3, (t) => t + (hash(x, y) > 0.66 ? 1 : hash(y, x) > 0.66 ? -1 : 0))),
    one("yes: at the turn", (x, y) => lit(x, y, 10, 10, 9, 3, (t, b) => { const u = (x + 2 * y) % 5; return turn(b) && u < 2 ? t - 1 : t === 4 && hash(x >> 1, y) > 0.86 ? 3 : t; })),
    one("no: form is gone", (x, y) => { const b = ball(x, y, 10, 10, 9); return b ? [3, (x + (y >> 1)) % 3 === 0 ? 1 : 3] : null; })],
    text: "Left: marks strewn evenly turn into dirt and the light disappears. Middle: the light is untouched, a few marks of 2 or 3 px cross the border between light and shade, one or two more lie in the light. The eye fills in the rest. Right: a pattern that ignores the form makes it flat.\nOrder: form first, then material, then stop. A third of the figure stays calm. LETTER=COLOR:SURFACE does this." },
  materials: { title: "one ball, six materials: how light is spread says what it is", panels: () => [
    one("cloth: soft, no shine", (x, y) => lit(x, y, 10, 10, 9, 1, (t) => Math.min(3, Math.max(1, t)))),
    one("metal: hard, dark core", (x, y) => lit(x, y, 10, 10, 9, 2, (_, b) => (b.v > 0.9 ? 4 : b.v > 0.66 ? 3 : b.v > 0.5 ? 1 : b.v > 0.12 ? 0 : b.v > -0.25 ? 2 : 1))),
    one("glass: light far side", (x, y) => lit(x, y, 10, 10, 9, 1, (_, b) => (b.v > 0.96 ? 4 : b.q > 0.72 ? (b.v < 0.1 ? 3 : 2) : b.v > 0.6 ? 1 : b.v > 0.1 ? 1 : 2))),
    one("fur: ragged border", (x, y) => { const b = ball(x, y, 10, 10, 8.6), k = hash(x >> 1, (y + x) >> 2); const rag = [0, 0.16, 0.05, 0.22][(x + 3 * (y >> 1)) & 3]; if (!b) return ball(x, y, 10, 10, 9.6) && k > 0.6 ? [0, 1] : null; return [0, cut(b.v - 0.1 + rag)]; }),
    one("leather: creases", (x, y) => lit(x, y, 10, 10, 9, 0, (t, b) => { const u = (x + 2 * y) % 9; return b.v < 0.85 && b.v > 0.1 && u === 0 ? Math.min(4, t + 1) : b.v < 0.85 && b.v > 0.1 && u === 1 ? t - 1 : b.v > 0.93 ? 4 : Math.min(3, t); })),
    one("stone: flat faces", (x, y) => { const b = ball(x, y, 10, 10, 9); if (!b) return null; const f = [[-0.5, -0.5, 4], [0.3, -0.6, 3], [-0.7, 0.3, 2], [0, 0.1, 2.6], [0.65, 0, 1], [0.1, 0.75, 0], [-0.4, 0.8, 1]].map(([p, q, t]) => [(b.a - p) ** 2 + (b.b - q) ** 2, t]).sort((p, q) => p[0] - q[0]); return [2, Math.min(4, Math.round(f[0][1]))]; })],
    text: "Same shape, same lamp. Cloth: three tones, no white. Metal: brightest next to darkest, a dark core, light thrown back at the far edge. Glass: thin, dark inside, light gathers opposite the lamp, one small sharp glint. Fur: the borders of the tones are ragged, and so is the outline. Leather: a crease is a light line above a dark one. Stone: flat faces with hard borders, no gradient.\nNeighbors should differ in this, not only in color. Finishes and surfaces: help materials." },
  overlap: { title: "in front of, not next to", rows: [1], panels: () => [
    one("no: they touch", (x, y) => lit(x, y, 5, 10, 5, 0) ?? lit(x, y, 15, 10, 5, 1)),
    one("yes: covers, shadow", (x, y) => { const f = lit(x, y, 7.5, 11.5, 6.6, 0); if (f) return f; const b = lit(x, y, 13, 8, 6, 1); if (!b) return null; return ball(x - 2, y - 1, 7.5, 11.5, 6.9) ? [1, Math.max(0, b[1] - 1) && 1] : b; }),
    one("no: no shadow, one tone", (x, y) => { const f = ball(x, y, 7.5, 11.5, 6.6); if (f) return [0, 2]; const b = ball(x, y, 13, 8, 6); return b ? [0, 2] : null; })],
    text: "Left: two edges that just touch, both at the same height and equally large: a diagram. Middle: the nearer one is larger, lower, covers a good part of the other and throws a shadow on it. Four signs of depth, each one works alone. Right: overlap without a shadow or a change of tone is one blob.\nCheck: expect FRONT touches BACK · expect FRONT larger than BACK · expect FRONT lighter than BACK." },
  sizes: { title: "large, middle, small", panels: () => [
    { cap: "no: three equal", w: 26, h: S, at: (x, y) => lit(x, y, 4.5, 12, 4, 0) ?? lit(x, y, 13, 12, 4, 0) ?? lit(x, y, 21.5, 12, 4, 0) },
    { cap: "yes: one leads", w: 26, h: S, at: (x, y) => lit(x, y, 10, 10.5, 8.5, 0) ?? lit(x, y, 19.4, 14.3, 4.2, 0) ?? lit(x, y, 22, 6.5, 2, 4) },
    { cap: "no: crumbs", w: 26, h: S, at: (x, y) => (lit(x, y, 13, 11, 8, 0, (t) => ((x * 3 + y * 5) % 11 === 0 ? 0 : (x * 5 + y * 3) % 13 === 0 ? 4 : t))) }],
    text: "Left: equal sizes at equal distances read as a pattern. Middle: about 60, 30 and 10%, with uneven gaps; the smallest carries the accent color. Right: details of 1 px are not details. At any size a shape needs 3 px to be a shape and 5 px to have a light side. If it does not fit, leave it out or make it bigger than it really is: eyes, hands, buckles and blades are always drawn too large.\nmeasure what=layout gives every size." },
  placement: { title: "things follow the form they sit on", rows: [1], panels: () => [
    one("no: a sticker", (x, y) => { const c = lit(x, y, 10, 10, 9, 1); if (!c) return null; if (y >= 9 && y <= 11) return [4, 3]; if (x >= 9 && x <= 11 && y >= 4 && y <= 6) return [2, 4]; return c; }),
    one("yes: wraps around", (x, y) => { const c = lit(x, y, 10, 10, 9, 1), b = ball(x, y, 10, 10, 9); if (!c || !b) return null; const u = b.b * 0.86 - b.z * 0.42 + 0.12; if (Math.abs(u + 0.1) < 0.15) return [4, c[1]]; const p = ball(x, y, 7.2, 5.4, 1.7); return p ? [2, p.v > 0.5 ? 4 : 2] : ball(x - 1, y - 1, 7.2, 5.4, 1.7) ? [1, 1] : c; }),
    one("no: over the edge", (x, y) => { const c = lit(x, y, 10, 10, 6.6, 1); if (y >= 9 && y <= 11 && x > 0 && x < 19) return [4, y === 11 ? 1 : 3]; return c; })],
    text: "Left: a straight band and a flat dot lie ON the picture, not on the ball. Middle: the band bends the way the surface does, goes through the same light and shade as the thing under it, and ends at the edge; the knob has its own light side and a shadow. It sits off the middle, because the form is turned. Right: a band wider than the body is a plank.\nPlace by relation, not by number: anchor=, on=, wear, strap, bands= follow the form by themselves." },
  color: { title: "shade is another color, not less light", panels: () => { const flat = [0.32, 0.55, 0.78, 1, 1.22].map((k) => [176, 95, 74].map((v) => Math.min(255, Math.round(v * k))) as RGB); return [
    one("no: color plus black", (x, y) => lit(x, y, 10, 10, 9), { ramps: [flat] }), one("yes: hue turns", (x, y) => lit(x, y, 10, 10, 9)), one("no: gray shade", (x, y) => lit(x, y, 10, 10, 9), { ramps: [hex("2e2e2e 5a5654 b05f4a d58f5e ffffff")] })]; },
    text: "Left: one hue made darker and lighter: dead. Middle: shadows turn toward blue or violet, lights toward yellow, the middle tones are the strongest in color. Right: gray and white from outside the ramp look like dust.\nGive ONE hex per material and let the engine make the ramp; never write black, white or a hand-made darker version beside it. Few ramps, and one accent on a tenth or less." },
  lines: { title: "clean steps", rows: [0, 1], panels: () => [
    one("no: uneven steps", (x, y) => { const e = [16, 14, 14, 11, 11, 11, 10, 8, 8, 8, 6, 6, 5, 3, 3, 3, 2, 2, 1, 1][x]; return y === e || (y > e && y < 19) ? [1, y === e ? 0 : y === e + 1 ? 3 : 2] : null; }),
    one("yes: runs change slowly", (x, y) => { const e = [17, 15, 13, 11, 10, 9, 8, 7, 6, 6, 5, 5, 4, 4, 4, 3, 3, 3, 3, 3][x]; const p = [17, 17, 15, 13, 11, 10, 9, 8, 7, 6, 6, 5, 5, 4, 4, 4, 3, 3, 3, 3][x]; return y >= e && y < 19 ? [1, y === e || y < p ? 0 : y === Math.max(e, p) + 1 && x > 7 ? 3 : 2] : null; }),
    one("no: two pixel sizes", (x, y) => { const X = x & ~1, Y = y & ~1, b = ball(X + 0.5, Y + 0.5, 10, 10, 9.5); return b ? [1, edge(x, y, 10, 10, 9.4) ? 0 : cut(b.v)] : null; })],
    text: "Left: steps of 1, 3, 1, 2 pixels: the line stumbles. Middle: the runs grow evenly, 1 1 1 2 2 3 5: that is a curve. Right: inner areas drawn in blocks of 2 px beside an outline of 1 px. All pixels of a picture have one size.\nDo not write curves as coordinates: path, limb, sweep and the forms of a sculpt set clean steps. lint names jaggies and mixels with their place." },
  values: { title: "light against dark first, color later", panels: () => { const v = (a: number, b: number, c: number) => (x: number, y: number): Cell => { if (ball(x, y, 10, 5.5, 4)) return [2, a]; if (y > 9 && y < 18 && Math.abs(x - 9.5) < 6 - (y > 14 ? 1 : 0)) return y > 14 ? [2, c] : [2, b]; return null; }; return [one("no: all middle", v(2, 2, 2)), one("yes: three groups", v(4, 1, 2)), one("no: nothing leads", (x, y) => { const q = v(2, 2, 2)(x, y); return q ? [2, (Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? 4 : 0] : null; })]; },
    text: "Take the color away: what is left has to hold. Left: three parts of like lightness are one lump, whatever their hues. Middle: each large part has its own value and the strongest step lies where one should look. Right: contrast everywhere is contrast nowhere.\nview kind=read shows three values. expect HAIR darker than FACE by 0.15 keeps it so." },
  folds: { title: "cloth hangs from somewhere", rows: [1], panels: () => { const body = (x: number, y: number) => y > 1 && y < 19 && Math.abs(x - 9.5) < 4 + y * 0.3; return [
    one("no: stripes", (x, y) => (body(x, y) ? [1, x % 3 === 0 ? 1 : 2] : null)),
    one("yes: from the pull", (x, y) => { if (!body(x, y)) return null; const base = x < 6 ? 3 : x > 13 ? 1 : 2; for (const l of [[[5, 3], [5, 7], [6, 11], [6, 16]], [[6, 3], [8, 6], [10, 10], [11, 14]], [[7, 3], [10, 5], [14, 8]]]) for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1], [bx, by] = l[i], n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); for (let k = 0; k <= n; k++) { const X = Math.round(ax + ((bx - ax) * k) / n), Y = Math.round(ay + ((by - ay) * k) / n); if (y === Y && x === X) return [1, i === l.length - 1 && k > n / 2 ? Math.max(0, base - 1) : 0]; if (y === Y && x === X - 1 && i < l.length - 1) return [1, Math.min(4, base + 1)]; } } return [1, base]; }),
    one("no: too many", (x, y) => (body(x, y) ? [1, [1, 3, 2, 0, 3, 1][(x * 2 + y) % 6]] : null))]; },
    text: "Left: parallel lines at equal distances are a printed pattern. Middle: folds start where the cloth is held (shoulder, belt, knee), run apart like rays, differ in length and die out. Each is a dark line with a light one on its lamp side. Three are enough. The big light and shade of the body stays. Right: folds everywhere, and the body is gone." },
};
export const lessonNames = () => Object.keys(LESSONS);

export function lesson(topic: string): ViewResult & { text: string } {
  const k = topic.toLowerCase().trim(), l = LESSONS[k] ?? LESSONS[k.replace(/s$/, "")] ?? LESSONS[`${k}s`]; if (!l) throw new ArtError(`there is no lesson "${topic}"`, { suggestions: lessonNames() });
  const P = l.panels(), z = P.length > 4 ? 9 : 12, imgs = P.map((p) => { const im = new Img(p.w * z, p.h * z, p.bg ?? [196, 200, 196]); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const c = p.at(x, y); if (c) im.rect(x * z, y * z, z, z, (p.ramps ?? RAMPS)[c[0]][Math.max(0, Math.min(4, c[1]))]); } return im; });
  const rows: Img[] = []; for (let i = 0; i < imgs.length; i += 3 + (imgs.length === 4 ? 1 : 0)) rows.push(hstack(imgs.slice(i, i + 3 + (imgs.length === 4 ? 1 : 0)), P.slice(i, i + 4).map((p) => p.cap), 16)); const img = new Img(Math.max(...rows.map((q) => q.w)), rows.reduce((a, q) => a + q.h + 8, 0)); let Y = 0; for (const q of rows) { for (let y = 0; y < q.h; y++) img.data.set(q.data.subarray(y * q.w * 4, (y + 1) * q.w * 4), (Y + y) * img.w * 4); Y += q.h + 8; }
  const grid = (l.rows ?? []).map((i) => { const p = P[i]; return `${p.cap} (0 darkest, 4 lightest)\n${Array.from({ length: p.h }, (_, y) => "  " + Array.from({ length: p.w }, (_, x) => { const c = p.at(x, y); return c ? String(Math.max(0, Math.min(4, c[1]))) : "."; }).join("")).filter((q) => /\d/.test(q)).join("\n")}`; }).join("\n");
  const text = `LESSON ${k}: ${l.title}\n${l.text}${grid ? `\n\n${grid}` : ""}\n\nPlain solids on purpose: take the decision, not the shape. Other lessons: ${lessonNames().filter((q) => q !== k).join(", ")}.`;
  return { png: img.png(), width: img.w, height: img.h, tokens: estimateTokens(img.w, img.h), note: l.title, text };
}
