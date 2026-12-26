// measure what=creature: how a figure stands next to 1104 creatures drawn by people (Dungeon Crawl
// Stone Soup, 32 px, 642 sprites; The Battle for Wesnoth, 30-110 px, 462). Every value is computed
// the same way for all of them. It names what machine-made creatures miss: depth on the ground, a
// pose with gaps, the full range of light, and structure on the surface.

import { grooves } from "./profile.js";
import { hasFittings, isBuilt, reviewBuilt } from "./built.js";
import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { ArtError } from "../core/errors.js";
import { formCount, formsOf, plainRows, readSculpt, SAnim, Sculpt, stillPose, tiny } from "../core/sculpt.js";
import { contactFaults } from "./contacts.js";
import { isItem, reviewItem } from "./item.js";
import { wayFaults } from "./ways.js";
import { reviewMotion } from "./space.js";
import { bodyOf, hardShare, reviewDesign, twins } from "./design.js";
import { posedAs, sculptProps } from "../core/sculptnode.js";

interface Norm { key: string; what: string; small: number[]; big: number[]; low?: string; high?: string; style?: boolean; pct?: boolean }
// 10th, 25th, 50th, 75th, 90th percentile
const NORMS: Norm[] = [
  { key: "footspread", what: "height between lowest and highest foot", small: [0.0, 0.0, 0.065, 0.156, 0.231], big: [0.0, 0.038, 0.116, 0.2, 0.262], low: "all feet stand on one line, as if cut from paper. Right for a game with a flat side view; else turn the body toward the viewer (sculpt yaw= pitch=), or draw far feet higher than near ones" },
  { key: "flatbase", what: "width resting on the ground line", small: [0.137, 0.241, 0.406, 0.5, 0.656], big: [0.094, 0.125, 0.208, 0.324, 0.488], high: "the lower edge is a ruler line. Fewer, smaller contacts; far feet higher; lift a heel or a paw" },
  { key: "sym", what: "mirror symmetry of the outline", small: [0.503, 0.582, 0.674, 0.752, 0.84], big: [0.531, 0.602, 0.663, 0.734, 0.821], high: "a frontal, mirrored pose. Shift the weight, turn the chest, do something different with each arm" },
  { key: "solid", what: "how much of its hull the figure fills", small: [0.634, 0.679, 0.729, 0.789, 0.839], big: [0.639, 0.684, 0.74, 0.785, 0.857], high: "a lump. Open gaps between arm and body, neck and wing, leg and leg; let horns, tail, weapon reach out" },
  { key: "gaps", what: "gaps between limbs, per row", small: [0.219, 0.429, 0.625, 0.928, 1.149], big: [0.228, 0.429, 0.73, 0.981, 1.283], low: "no limb stands free of the body. Bend elbows and knees away from it" },
  { key: "range", what: "light to dark, 5th to 95th percentile", small: [0.436, 0.559, 0.697, 0.849, 0.973], big: [0.574, 0.636, 0.71, 0.751, 0.815], low: "everything sits in the middle tones. Deep creases and a few near-white glints, or a longer ramp" },
  { key: "local", what: "light to dark within a small window", small: [0.348, 0.445, 0.555, 0.651, 0.769], big: [0.364, 0.54, 0.638, 0.709, 0.754], low: "parts have no inner relief. Shadow under every overlap, a lit edge beside it" },
  { key: "same", what: "neighbors without any difference", small: [0.136, 0.191, 0.264, 0.347, 0.404], big: [0.191, 0.214, 0.247, 0.282, 0.377], high: "large smooth fields. Give the surface structure where the light turns: muscles, folds, fur, plates", style: true },
  { key: "bigflat", what: "area in big single-tone fields", small: [0.017, 0.084, 0.186, 0.318, 0.46], big: [0.0, 0.019, 0.063, 0.124, 0.353], high: "flat patches carry the picture. Split them with the anatomy under the skin, not with random specks", style: true },
];

/** advice for creatures that spoils a person of 16x32: there calm patches and a straight stance are right */
const SMALL_OK = /^(a frontal|a lump|no limb stands|large smooth|flat patches|the lower edge|parts have no inner relief)/;
export interface CreatureStats { [k: string]: number }
export function creatureStats(L: Float32Array, on: Uint8Array, color: Uint8Array, W: number, H: number): CreatureStats | null {
  let x0 = W, y0 = H, x1 = -1, y1 = -1, A = 0;
  for (let i = 0; i < on.length; i++) if (on[i]) { const x = i % W, y = (i / W) | 0; A++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (A < 60) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && on[(y + y0) * W + x + x0] === 1, l = (x: number, y: number) => L[(y + y0) * W + x + x0], c = (x: number, y: number) => color[(y + y0) * W + x + x0];
  const inner = (x: number, y: number) => at(x, y) && at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1);
  let ed = 0, dk = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) && !inner(x, y)) { ed++; if (l(x, y) < 0.32) dk++; }
  const body = dk > 0.6 * ed ? inner : at;
  // where it touches the ground
  const bot = Array.from({ length: w }, (_, x) => { for (let y = h - 1; y >= 0; y--) if (at(x, y)) return y; return -1; }), feet: number[] = [];
  for (let x = 0; x < w;) { let e = x; while (e + 1 < w && bot[e + 1] === bot[x]) e++; if (bot[x] > (x ? bot[x - 1] : -1) && bot[x] > (e + 1 < w ? bot[e + 1] : -1) && bot[x] >= h * 0.68) feet.push(bot[x]); x = e + 1; }
  let sym = 0; for (let d = -Math.floor(w / 4); d <= Math.floor(w / 4) + 1; d++) { let a = 0, b = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = at(x, y), q = at(w - 1 - x + d, y); if (p && q) a++; if (p || q) b++; } sym = Math.max(sym, a / b); }
  const pts: [number, number][] = []; for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (at(x, y)) { if (a < 0) a = x; b = x; } if (a >= 0) pts.push([a, y], [a, y + 1], [b + 1, y], [b + 1, y + 1]); }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const half = (P: [number, number][]) => { const s: [number, number][] = []; for (const p of P) { while (s.length > 1 && (s[s.length - 1][0] - s[s.length - 2][0]) * (p[1] - s[s.length - 2][1]) - (s[s.length - 1][1] - s[s.length - 2][1]) * (p[0] - s[s.length - 2][0]) <= 0) s.pop(); s.push(p); } s.pop(); return s; };
  const hull = [...half(pts), ...half(pts.slice().reverse())]; let area = 0; hull.forEach((p, i) => { const q = hull[(i + 1) % hull.length]; area += p[0] * q[1] - q[0] * p[1]; }); area = Math.abs(area) / 2;
  let gaps = 0; for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) if (at(x, y) && !at(x - 1, y)) r++; gaps += Math.max(0, r - 1); }
  const v: number[] = []; let same = 0, pairs = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (body(x, y)) { v.push(l(x, y)); for (const [dx, dy] of [[1, 0], [0, 1]]) if (body(x + dx, y + dy)) { pairs++; if (Math.abs(l(x, y) - l(x + dx, y + dy)) < 0.02) same++; } }
  v.sort((a, b) => a - b); const seen = new Uint8Array(w * h); let flat = 0;
  for (let i = 0; i < w * h; i++) { const X = i % w, Y = (i / w) | 0; if (seen[i] || !body(X, Y)) continue; const q = [i], k = c(X, Y); seen[i] = 1; for (let n = 0; n < q.length; n++) { const x = q[n] % w, y = (q[n] / w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (y + dy) * w + x + dx; if (body(x + dx, y + dy) && !seen[j] && c(x + dx, y + dy) === k) { seen[j] = 1; q.push(j); } } } if (q.length >= 0.012 * A) flat += q.length; }
  let r = Math.max(3, Math.round(h / 8)); r = (r - (r % 2)) / 2; let loc = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (body(x, y)) { let a = 1, b = 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (body(x + dx, y + dy)) { const q = l(x + dx, y + dy); a = Math.min(a, q); b = Math.max(b, q); } loc += b - a; }
  return { h, w, footspread: feet.length > 1 ? (Math.max(...feet) - Math.min(...feet)) / h : 0, flatbase: bot.filter((b) => b >= h - 2).length / w, sym, solid: A / area, gaps: gaps / h, range: v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)], same: same / (pairs || 1), bigflat: flat / (v.length || 1), local: loc / (v.length || 1) };
}

/** Rows of [value, percentile among drawn creatures, advice]. */
export function creatureReport(s: CreatureStats): { text: string; off: number; tips: string[] } {
  const big = s.h > 38, P = [10, 25, 50, 75, 90]; let off = 0; const tips: string[] = [];
  const lines = NORMS.map((n) => {
    const t = big ? n.big : n.small, v = s[n.key]; let p = v <= t[0] ? 5 : v >= t[4] ? 95 : 0; if (!p) for (let i = 0; i < 4; i++) if (v >= t[i] && v <= t[i + 1]) { p = t[i + 1] > t[i] ? P[i] + ((P[i + 1] - P[i]) * (v - t[i])) / (t[i + 1] - t[i]) : P[i + 1]; break; }
    const eps = 1e-9, lo = v < t[0] - eps, hi = v > t[4] + eps, tip = lo ? n.low : hi ? n.high : undefined; if (tip) { off++; tips.push(tip); }
    return `  ${tip ? "!" : " "} ${n.what.padEnd(46)} ${v.toFixed(2)}   drawn ${t[0].toFixed(2)}-${t[4].toFixed(2)}, middle ${t[2].toFixed(2)}${tip ? `\n      ${lo ? "lower" : "higher"} than 9 of 10 drawn creatures${n.style ? " (partly a matter of style)" : ""}: ${tip}` : ""}`;
  });
  return { text: lines.join("\n"), off, tips };
}

/** What a sculpt still lacks, said without being asked: rough models look finished to their author. */
export function reviewSculpt(doc: ArtDocument, id: number, model: Sculpt, joints: { name: string; x: number; y: number }[]): string[] {
  if (isBuilt(model) && (hasFittings(model) || !model.parts.some((p) => p.lines.some((l) => /^\S\s+(lathe|panel|strap)\b/.test(l.text)) && isItem(doc.get(id).name, model)))) return [...reviewDesign(doc, id, model), ...reviewBuilt(doc, id, model)];
  if (isItem(doc.get(id).name, model)) return reviewItem(doc, id, model); // no haunches, elbows or stances on a hat
  const n = doc.get(id), out: string[] = [...(model.place || model.player ? [...contactFaults(doc, id, model), ...wayFaults(doc, id, model)] : []), ...reviewDesign(doc, id, model)], hard = hardShare(doc, id, model) > 0.45, letters = plainRows(model, n.props.rows).replace(/[./]/g, ""), rows = n.props.rows.split("/"), h = rows.filter((r) => /[^.]/.test(r)).length;
  if (h < 24 || !letters.length) return out;
  const W = Math.max(...rows.map((r) => r.search(/\.*$/))) - Math.min(...rows.map((r) => { const q = r.search(/[^.]/); return q < 0 ? 999 : q; })), size = Math.max(W, h);
  const twins = joints.filter((j) => j.name.endsWith("_l") && !model.joints.some((k) => k.parent === j.name)).filter((j) => { const o = joints.find((k) => k.name === j.name.slice(0, -2) + "_r"); return o && Math.hypot(o.x - j.x, o.y - j.y) < 0.09 * size; }).map((j) => j.name.slice(0, -2));
  const side = Math.abs(Math.sin((model.yaw * Math.PI) / 180)) < 0.3 && model.pitch < 12;
  if (twins.length) out.push(side ? `strict side view: the left and right ${twins.join(", ")} lie on top of each other and read as one. Keep the view and part them: feet about ${Math.max(4, Math.round(size * 0.12))} px apart in x, or one lifted; the far wing, ear or horn raised or swung forward so that its edge shows (a pose: JOINT_r=(SWING,OUT,TWIST)). The engine already darkens the far side` : `the left and right ${twins.join(", ")} lie on top of each other in this view and read as one: give the two sides their own joints, one forward, one back`);
  if (side && size >= 48 && model.parts.some((p) => p.lines.some((q) => /\bdigits\b/.test(q.text) && !/\b(stagger|dir)=/.test(q.text)))) out.push("strict side view: the toes stand behind each other and merge. digits ... stagger=N (about the width of a toe) sets each one further back, so that every claw shows");
  const count = new Map<string, number>(); for (const c of letters) count.set(c, (count.get(c) ?? 0) + 1); const [top, k] = [...count].sort((a, b) => b[1] - a[1])[0];
  if (size >= 48 && k > (hard ? 0.86 : 0.74) * letters.length) out.push(`"${top}" covers ${Math.round((100 * k) / letters.length)}% of the figure: one color reads as clay. Give it two or three large areas (belly, mane, back plates, armor) in other values, small accents last`);
  // people: what gives a built figure away as a pile of tubes
  const J = (q: string) => model.joints.filter((j) => new RegExp(`^${q}(_[lr])?$`).test(j.name)), lines = model.parts.flatMap((p) => p.lines.map((q) => q.text)), worn = (kind: string, j: string) => lines.some((t) => new RegExp(`^\\S\\s+(${kind})\\b`).test(t) && new RegExp(`\\((?:${j})(_[lr])?[,)]`).test(t));
  const human = J("head|skull").length > 0 && J("hand|wrist|palm|fist").length > 0 && J("foot|ankle").length > 0 && J("foot|ankle").length <= 2;
  if (human && size < 48) { // a map character: few pixels, each one placed
    const own = (k: string) => lines.some((t) => new RegExp(`^\\S\\s+${k}\\b`).test(t)), lack = ["head", "hair", "torso", "arm", "leg"].filter((k) => !own(k) && !(k === "hair" && lines.some((t) => /\bhead[,)]/.test(t) && !/^\S\s+head\b/.test(t))) && !(k === "leg" && !lines.some((t) => /\((thigh|knee|shin|calf)/.test(t))));
    if (lack.length && (own("head") || lack.length > 2)) out.push(`a person this small is drawn best by the forms for people; without ${lack.join(", ")} it stays a pile of balls. With LETTER head (head,R) the engine places eyes, tones and lines pixel by pixel (help npc)`);
    const skull = lines.map((t) => /^\S\s+head\s+\([^)]*?([\d.]+)\)/.exec(t)).find(Boolean); if (skull && +skull[1] * model.scale * 2.1 < h * 0.24) out.push(`the head is ${Math.round(+skull[1] * model.scale * 2.1)} of ${h} px: at this size a head of a third of the height has room for eyes and hair`);
    const gone = lines.filter((t) => !/^\S\s+(dot|line|head|hair|hand|foot|torso|arm|leg|cloth|wing|fan|coat)\b/.test(t)).filter((t) => { const r = [...t.matchAll(/\([a-z_]\w*,([^()]*)\)/g)].flatMap((m) => m[1].split(",").slice(-1).map(Number)).filter((v) => v > 0); return r.length && Math.max(...r) * model.scale < 0.55; }); if (gone.length) out.push(`${gone.length} line${gone.length > 1 ? "s are" : " is"} thinner than a pixel and flicker${gone.length > 1 ? "" : "s"} when it moves (${gone[0].slice(0, 40)}): make it at least ${(0.75 / model.scale).toFixed(1)} thick or leave it out`);
    // worn things grow by themselves: a wall, a rim and an outline are three pixels on each side of a head of ten
    const R0 = skull ? +skull[1] : 0, over = (w: string) => lines.filter((t) => /^\S\s+(ball|disc|shell|limb)\b/.test(t)).flatMap((t) => [...t.matchAll(new RegExp(`\\(${w}(?:_[lr])?,([^()]*)\\)`, "g"))].map((q) => ({ t, v: q[1].split(",").map(Number) }))).map(({ t, v }) => ({ t, r: v.length >= 6 ? v[5] : v.length === 5 && /disc/.test(t) ? v[3] : v[v.length - 1] }));
    if (R0) { const big = over("head").filter((q) => q.r > R0 * 1.62); if (big.length) out.push(`${big.length} form${big.length > 1 ? "s" : ""} on the head reach${big.length > 1 ? "" : "es"} more than ${Math.round((Math.max(...big.map((q) => q.r)) / R0) * 100)}% of its radius: at this size a brim of 1.3 to 1.5 head radii is a wide hat. A lathe on the head joint is fitted by the engine`);
      const pads = over("(?:sho|shoulder)").filter((q) => q.r * 1 > R0 * 0.52); if (pads.length) out.push("the shoulder pieces are half as big as the head: 0.35 to 0.45 of the head radius reads as armor, more as balloons"); }
    if (lines.some((t) => /^\S\s+(ball|limb|shell|strap|panel|lathe)\b.*\((hip|chest|pelvis|waist)[,)]/.test(t)) && lines.filter((t) => /^\S\s+(ball|shell|strap|panel|lathe)\b.*\((hip|chest|pelvis|waist)[,)]/.test(t)).length > 2) out.push("three or more solid pieces on the trunk: each adds a pixel all around and the figure turns into a barrel. Vests, aprons, sashes, scarves and breastplates are LETTER wear (hip) (chest) arc=A,B span=LOW,HIGH here: clothing without thickness (help npc)");
  }
  if (human && size >= 48) {
    if (!worn("foot|digits", "foot|ankle")) out.push("the feet are plain tubes: LETTER foot (foot,R) len=N sole=LETTER makes heel, instep and toe in one form with a flat sole that grows out of the shin");
    const own = (k: string) => lines.some((t) => new RegExp(`^\\S\\s+${k}\\b`).test(t));
    if (!own("head") && lines.some((t) => /^\S\s+ball\s+\(head[,)]/.test(t))) out.push("the head is a ball: LETTER head (head,R) eye= white= brows= lips= jaw= nose= brow= chin= has skull, cheeks, nose, jaw and ear, and eyes that fit its size; LETTER hair (head,R) len= fringe= lays locks over it");
    if (!own("torso") && !lines.some((t) => /folds=/.test(t)) && J("chest").length && J("hip|pelvis").length) out.push("the trunk is one tube: LETTER torso (hip,R) (chest,R) (neck,R) wide= waist= has a pelvis, a rib cage and shoulders that lean each on their own");
    const at = (q: string) => J(q)[0]?.p, hip = at("hip|pelvis|root|body"), chest = at("chest"), neck = at("neck"), top = at("head");
    if (hip && chest && top && Math.abs(chest[0] - hip[0]) < size * 0.012 && Math.abs(top[0] - hip[0]) < size * 0.02) out.push("hip, chest and head stand exactly above each other, like a post: let the spine curve (chest forward or back of the hip, head ahead of the neck), and put the weight over one foot");
    const J1 = (q: string) => model.joints.find((j) => j.name === q)?.p, arm = (g: string) => { const a = J1(`sho_${g}`) ?? J1(`shoulder_${g}`), b = J1(`hand_${g}`); return a && b ? Math.atan2(b[0] - a[0], a[1] - b[1]) : undefined; }, al = arm("l"), ar = arm("r"); if (al !== undefined && ar !== undefined && Math.abs(al - ar) < 0.21) out.push("both arms hang the same way: let each do something of its own (hold, point, rest on the belt, balance), with a gap between arm and body");
    const skull = lines.map((t) => /^\S\s+head\s+\([^)]*?([\d.]+)\)/.exec(t)).find(Boolean), low = Math.min(...J("foot").map((j) => j.p[1])), tall = top ? (top[1] - low) * 1.12 : 0; if (skull && tall) { const n = tall / (+skull[1] * 2.1); if (n > 7.6 && size < 150) out.push(`the figure is about ${n.toFixed(1)} heads tall: at ${size} px the face gets few pixels. 5 to 6.5 heads leave room for eyes and hands`); }
    if (!worn("hand|digits", "hand|wrist|palm|fist")) out.push("the hands are lumps: LETTER hand (hand,R) dir= grip=0..1 has a palm, four fingers and a thumb that close around what they hold");
    const weapon = model.joints.find((j) => /sword|blade|dagger|knife/.test(j.name)); if (weapon && !worn("blade", weapon.name)) out.push("the weapon has no edge: LETTER blade (p) (p) form=sword gives straight ground edges, a ridge and a point");
    const hard = lines.filter((t) => /^\S\s+limb\b/.test(t) && /blend=0(\.[0-4]\d*)?(\s|$)/.test(t) && /\((thigh|knee|foot|sho|elb|elbow|shin|calf)/.test(t)).length; if (hard > 2) out.push(`${hard} limb lines on arms and legs have a hard seam (blend under 0.5), so every segment shows: one limb through the whole leg with four or five radii (wide at the muscle, narrow above the joint), blend=1 to 2 where it goes on in the same color`);
    if (!lines.some((t) => /^\S\s+(cloth|coat|fan|sheet)\b/.test(t)) && !lines.some((t) => /folds=|skirt=/.test(t)) && !lines.some((t) => /^\S\s+hair\b/.test(t) && +(/\blen=([\d.]+)/.exec(t)?.[1] ?? 0) >= size / 9)) out.push("nothing on this person hangs or trails: a cape, coat tails, sash, sleeves or long hair (cloth on a chain, limb ... folds=N for a robe) shows weight and makes every move larger");
  }
  const forms = formCount(model), want = Math.round(size / (hard ? 6 : 3));
  if (size >= 48 && forms < want) out.push(`${forms} forms for ${size} px is a block-out: at this size about ${want} or more. Split chest, shoulder blade, belly, haunch, knee, heel; ${human ? "add a collar, belt, cuffs, folds, brows and nose, plates over plates" : "add digits, a jaw, brows, a coat"}`.replace(/ Split chest.*/, hard ? " Large pieces first, then smaller ones where they meet: joints, a brow, broken edges, rivets, pipes" : "$&"));
  const at = (l: string[]) => model.parts.some((p) => p.lines.some((q) => l.includes(q.text.split(/\s+/)[1]?.toLowerCase())));
  if (!hard && size >= 48 && !at(["coat", "spikes", "fan", "branch", "cloth", "crystal", "wing", "hair"])) out.push("nothing breaks the outline: smooth skin all around looks inflated. coat (hair or plates) on the back, neck, elbows and heels, spikes for a crest");
  // tubes and painted eyes, where there is room for more
  if (!hard && size >= 48 && !tiny(model)) {
    const S = model.scale, kind = (k: string) => lines.some((q) => new RegExp(`^\\S\\s+(${k})\\b`).test(q)), limbs = lines.filter((q) => /^\S\s+limb\s/.test(q) && !/folds=|\*/.test(q) && /\((?:[a-z_]*(?:sho|elb|hand|wri|arm|thi|kne|shin|calf|foot|hoc|heel|toe|paw|leg))[a-z_0-9]*,/i.test(q)).filter((q) => { const r = [...q.matchAll(/\(([^()]*)\)/g)].map((m) => Number(m[1].split(",").pop())); return r.length > 1 && Math.max(...r) * S > 3; });
    if (limbs.length && !kind("flesh|muscle|arm|leg")) out.push(`${limbs.length} limb${limbs.length > 1 ? "s are tubes" : " is a tube"} (${limbs[0].slice(0, 44)}): the same joints in one line LETTER flesh (JOINT,R) (JOINT,R) ... get muscle, tendon and bone where the limb bends${kind("body|torso") ? "" : "; LETTER body (REAR,R) (CHEST,R) (NECK,R) does it for the trunk"} (help anatomy)`);
    const bare = grooves(doc, id, model); if (bare.length > 1 && !tiny(model)) { const of = (l: number) => model.parts.flatMap((p) => p.lines).find((q) => q.line === l)?.text.slice(0, 30) ?? ""; out.push(`${bare.length} pairs of masses meet in a bare groove, as balloons do (line ${bare[0].a}: ${of(bare[0].a)} and line ${bare[0].b}: ${of(bare[0].b)}): LETTER hull (PLACE,UP,DOWN,WIDE) (PLACE,UP,DOWN,WIDE) ... draws ONE skin through all of them, or blend=${bare[0].blend} (help space)`); }
    const dots = lines.filter((q) => /^\S\s+dot\b/.test(q) && /eye/i.test(q)), skulls = formsOf(model).filter((o) => o.kind === "ball" && !o.cut && !o.apart && o.pts.some((p) => /head|skull/.test(p.joint ?? o.at ?? ""))).map((o) => Math.max(...o.pts[0].v.slice(-1))), R = Math.max(0, ...skulls); if (dots.length && !kind("eye|head") && R * S > 5) out.push(`the eyes are dots painted on the skin: LETTER eye (HEAD@front+left30+up20,${(R * 0.22).toFixed(1)}) iris= pupil= lid= sets a ball into a socket and lids over it, and the shape of the lids gives the temper (help anatomy)`);
    const ey = lines.map((q) => /^\S\s+eye\s+\([^()]*?([\d.]+)\)/.exec(q)).find(Boolean); if (ey && R && +ey[1] > 0.42 * R) out.push(`an eye of radius ${ey[1]} in a head of ${R.toFixed(1)} stares: a sixth to a fourth of the head`);
  }
  const l = render(doc).nodes.get(id)?.raster; if (l && h <= 140) {
    const T = doc.palette.lightnessTable(), g = n.props.ground ? doc.palette.resolve(n.props.ground.split("|")[0]) : -1, on = Uint8Array.from(l.data, (v) => (v && v !== g ? 1 : 0)), s = creatureStats(Float32Array.from(l.data, (v) => T[v]), on, Uint8Array.from(l.data), l.w, l.h);
    if (s) out.push(...creatureReport(s).tips.filter((t) => !(tiny(model) && SMALL_OK.test(t)) && !(hard && /^(large smooth|flat patches)/.test(t)) && !(model.sunk && t.startsWith("the lower edge")) && !(side && t.startsWith("all feet stand")) && !(twins.length && t.startsWith("no limb")) && !(at(["coat"]) && t.startsWith("large smooth"))).slice(0, 3));
  }
  return out;
}

/** The same for every sculpt in a picture, one line each: for tools that build without reading receipts. */
export function adviceFor(doc: ArtDocument): string[] {
  const all = [...doc.nodes.values()].filter((n) => n.props.sculpt && !n.hidden), same = all.length > 1 ? twins(all.map((n) => { const m = readSculpt(n.props)!; return { body: bodyOf(n.name, m, sculptProps(doc, n.props, stillPose(), m).r.rows) ?? undefined, variant: doc.spec.variant_of as string | undefined }; })) : new Map<string, string>();
  return [...same].map(([k, t]) => `${k}: ${t}`).concat(all.flatMap((n) => { const m = readSculpt(n.props)!; return reviewSculpt(doc, n.id, m, sculptProps(doc, n.props, posedAs(n.props), m).r.joints).map((t) => `${n.name}: ${t}`).concat(Object.entries(JSON.parse(n.props.anims ?? "{}") as Record<string, SAnim>).flatMap(([k, a]) => reviewMotion(m, a).map((t) => `${n.name} ${k}: ${t}`))); }));
}
export function measureCreature(doc: ArtDocument, a?: string): string {
  const r = render(doc), W = doc.canvas.w, H = doc.canvas.h; let on = new Uint8Array(W * H), col = r.canvas.data, name = "the picture";
  if (a) {
    const id = doc.find(a), l = r.nodes.get(id)?.raster; if (!l) throw new ArtError(`${a} has nothing drawn`); name = doc.get(id).name; col = new Uint8Array(W * H) as typeof col;
    const g = doc.get(id).props.ground, shade = g ? doc.palette.resolve(g.split("|")[0]) : -1;
    for (let i = 0; i < l.data.length; i++) { const x = l.x + (i % l.w), y = l.y + ((i / l.w) | 0); if (l.data[i] && l.data[i] !== shade && x >= 0 && y >= 0 && x < W && y < H) { on[y * W + x] = 1; col[y * W + x] = l.data[i]; } }
  } else for (let i = 0; i < col.length; i++) if (col[i]) on[i] = 1;
  const T = doc.palette.lightnessTable(), L = new Float32Array(W * H); for (let i = 0; i < L.length; i++) L[i] = T[col[i]];
  const s = creatureStats(L, on, col as Uint8Array, W, H); if (!s) throw new ArtError(`${name} is too small to compare`);
  if (s.h > 110) throw new ArtError("the comparison covers creatures up to about 110 px");
  const q = creatureReport(s);
  return [`${name}, ${s.w}x${s.h}, next to ${s.h > 38 ? "462 drawn creatures of 30-110 px" : "642 drawn creatures of about 32 px"}:`, q.text, q.off ? `${q.off} of ${NORMS.length} values lie outside what people draw. For creatures only: a chest or a slime may well be flat, whole and still. Not measured: appeal, anatomy, whether it reads as what it is.` : "all values lie within what people draw. Not measured: appeal, anatomy, whether it reads as what it is."].join("\n");
}
