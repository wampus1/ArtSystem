// Expectations: what the picture has to show, said as relations before it is drawn and measured on the
// pixels after every change. A model is good at saying "the hat is wider than the head" and bad at seeing
// that it is not; the engine is the other way round.

import { ArtDocument } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { render } from "../core/render.js";
import { findRegion, formStats, hueOf, Region } from "./regions.js";
import { lightDir } from "../core/effects.js";

const REL = ["wider", "narrower", "taller", "shorter", "larger", "smaller", "lighter", "darker", "above", "below", "left_of", "right_of", "inside", "touches", "apart", "centered_on", "level_with", "same_size", "visible", "lightest", "darkest", "strongest", "share", "width", "height", "lit"] as const;
type Rel = (typeof REL)[number];
const ALIAS: Record<string, Rel> = { bigger: "larger", brighter: "lighter", over: "above", under: "below", left: "left_of", right: "right_of", within: "inside", in: "inside", touching: "touches", touch: "touches", overlaps: "touches", clear_of: "apart", away: "apart", centered: "centered_on", level: "level_with", brightest: "lightest", w: "width", h: "height", seen: "visible", accent: "strongest", colorful: "strongest", higher: "taller", lower: "below", wide: "width", tall: "height", high: "height" };
const LONE: Rel[] = ["visible", "lightest", "darkest", "strongest", "share", "width", "height", "lit"], DROP = new Set(["is", "are", "be", "the", "a", "than", "of", "to", "from", "as", "on", "with", "must", "should", "at", "least"]);
export interface Expectation { a: string; not: boolean; rel: Rel; b?: string; by?: number; lo?: number; hi?: number }
export const EXPECT_WORDS = REL;

export function parseExpect(words: string[]): Expectation {
  const src = words.join(" "), bad = (m: string, s?: string[]) => new ArtError(m, { hint: 'expect PART RELATION [than PART] [by N]: expect hat wider than head by 1.2 · expect hair darker than face by 0.15 · expect lamp lightest · expect eyes share 2..6', ...(s ? { suggestions: s } : {}) }), w = words.flatMap((q) => q.split(/\s+/)).filter(Boolean), a = w.shift(); if (!a) throw bad("expect what?");
  let not = false, rel: Rel | undefined, b: string | undefined, by: number | undefined, lo: number | undefined, hi: number | undefined;
  for (let i = 0; i < w.length; i++) { const q = w[i], l = q.toLowerCase().replace(/^(by|share|width|height)=/, "$1 "); if (l.includes(" ")) { w.splice(i, 1, ...l.split(" ")); i--; continue; } if (l === "not") { not = true; continue; } if (l === "by") { by = Number(w[++i]); if (Number.isNaN(by)) throw bad(`by needs a number, got "${w[i]}"`); continue; }
    const r = /^(\d*\.?\d+)?\.\.(\d*\.?\d+)?%?$/.exec(l); if (r) { if (r[1]) lo = Number(r[1]); if (r[2]) hi = Number(r[2]); continue; } if (rel && LONE.includes(rel) && /^\d*\.?\d+%?$/.test(l)) { lo = hi = parseFloat(l); continue; }
    const m = (REL as readonly string[]).includes(l) ? (l as Rel) : ALIAS[l]; if (!rel) { if (m) { rel = m; continue; } if (DROP.has(l)) continue; throw bad(`"${q}" in "${src}" is not a relation`, [...REL]); } if (DROP.has(l) && i + 1 < w.length) continue; if (!b) b = q; else throw bad(`"${q}" is one word too many in "${src}"`); }
  if (!rel) throw bad(`"${src}" names no relation`, [...REL]); if (!LONE.includes(rel) && !b) throw bad(`${rel} needs a second part`); if (["share", "width", "height"].includes(rel) && lo === undefined && hi === undefined) throw bad(`${rel} needs a range, like ${rel} 10..20`); return { a, not, rel, ...(b ? { b } : {}), ...(by !== undefined ? { by } : {}), ...(lo !== undefined ? { lo } : {}), ...(hi !== undefined ? { hi } : {}) };
}
const say = (e: Expectation) => `${e.a} ${e.not ? "not " : ""}${e.rel}${e.b ? `${["wider", "narrower", "taller", "shorter", "larger", "smaller", "lighter", "darker"].includes(e.rel) ? " than" : e.rel === "same_size" ? " as" : ""} ${e.b}` : ""}${e.by !== undefined ? ` by ${e.by}` : ""}${e.lo !== undefined || e.hi !== undefined ? ` ${e.lo === e.hi ? e.lo : `${e.lo ?? ""}..${e.hi ?? ""}`}` : ""}`;
export interface Checked { text: string; ok: boolean; /** what is there, in numbers */ is: string; /** its part is not drawn yet */ wait?: boolean; /** what would make it so */ need?: string; at?: Region }

export function checkExpect(doc: ArtDocument): Checked[] {
  const list = (doc.spec.expect as string[] | undefined) ?? []; if (!list.length) return []; const r = render(doc), W = doc.canvas.w, H = doc.canvas.h, d = r.canvas.data, lut = doc.palette.lut(), Q = new Map<number, { C: number; h: number; L: number }>(), of = (c: number) => { let q = Q.get(c); if (!q) { q = hueOf({ r: lut[c * 4], g: lut[c * 4 + 1], b: lut[c * 4 + 2] }); Q.set(c, q); } return q; };
  let all = 0; for (const v of d) if (v) all++; const mean = (g: Region, f: (c: number) => number) => g.cells.reduce((s, i) => s + f(d[i]), 0) / g.cells.length, L = (g: Region) => mean(g, (c) => of(c).L), w = (g: Region) => g.x1 - g.x0 + 1, h = (g: Region) => g.y1 - g.y0 + 1, n1 = (v: number) => String(+v.toFixed(1)), n2 = (v: number) => v.toFixed(2);
  return list.map((src) => { const e = parseExpect(src.split(" ")), text = say(e); try {
    const A = findRegion(doc, e.a); if (!A) return { text, ok: e.rel === "visible" && e.not, is: `nothing of ${e.a} can be seen` }; const B = e.b ? findRegion(doc, e.b) : null; if (e.b && !B) return { text, ok: false, is: `nothing of ${e.b} can be seen`, at: A }; let ok = false, is = "";
    const times = (u: number, v: number, more: boolean, what: string) => { const k = e.by ?? 1; ok = more ? u > v && u >= v * k - 1e-6 : u < v && u * k <= v + 1e-6; is = `${what} ${n1(u)} to ${n1(v)}, that is ${n2(more ? u / v : v / u)}`; };
    const rest = () => { const inA = new Set(A.cells); let s = 0, n = 0; const o = { L: 0, C: 0 }; for (let i = 0; i < d.length; i++) if (d[i] && !inA.has(i)) { o.L += of(d[i]).L; o.C += of(d[i]).C; n++; } s = n || 1; return { L: o.L / s, C: o.C / s }; };
    const gap = () => { if (!B) return 0; const inB = new Uint8Array(W * H); let q = B.cells.slice(); const dist = new Int32Array(W * H).fill(-1); for (const i of q) { inB[i] = 1; dist[i] = 0; } const goal = new Set(A.cells); for (let k = 0; q.length; k++) { const next: number[] = []; for (const i of q) { if (goal.has(i)) return Math.max(0, k - 1); const x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && dist[j] < 0) { dist[j] = k + 1; next.push(j); } } q = next; } return 999; };
    switch (e.rel) {
      case "wider": times(w(A), w(B!), true, "px"); break; case "narrower": times(w(A), w(B!), false, "px"); break; case "taller": times(h(A), h(B!), true, "px"); break; case "shorter": times(h(A), h(B!), false, "px"); break;
      case "larger": times(A.cells.length, B!.cells.length, true, "area"); break; case "smaller": times(A.cells.length, B!.cells.length, false, "area"); break;
      case "lighter": case "darker": { const v = (L(A) - L(B!)) * (e.rel === "lighter" ? 1 : -1); ok = v >= (e.by ?? 0.06); is = `lightness ${n2(L(A))} to ${n2(L(B!))}`; break; }
      case "above": case "below": { const v = (B!.cy - A.cy) * (e.rel === "above" ? 1 : -1); ok = v >= (e.by ?? 1); is = `its middle is ${n1(Math.abs(v))} px ${v > 0 === (e.rel === "above") ? "above" : "below"}`; break; }
      case "left_of": case "right_of": { const v = (B!.cx - A.cx) * (e.rel === "left_of" ? 1 : -1); ok = v >= (e.by ?? 1); is = `its middle is ${n1(Math.abs(v))} px to the ${v > 0 === (e.rel === "left_of") ? "left" : "right"}`; break; }
      case "inside": { const k = A.cells.filter((i) => { const x = i % W, y = (i / W) | 0; return x >= B!.x0 && x <= B!.x1 && y >= B!.y0 && y <= B!.y1; }).length / A.cells.length; ok = k >= 0.95; is = `${Math.round(k * 100)}% of it lies within the box of ${e.b}`; break; }
      case "touches": case "apart": { const g = gap(); ok = e.rel === "touches" ? g <= 1 : g >= (e.by ?? 2); is = g ? `${g} px between them` : "they touch"; break; }
      case "centered_on": { const v = A.cx - B!.cx; ok = Math.abs(v) <= (e.by ?? 1); is = `${n1(Math.abs(v))} px off to the ${v > 0 ? "right" : "left"}`; break; } case "level_with": { const v = A.cy - B!.cy; ok = Math.abs(v) <= (e.by ?? 1); is = `${n1(Math.abs(v))} px too ${v > 0 ? "low" : "high"}`; break; }
      case "same_size": { const k = Math.max(A.cells.length, B!.cells.length) / Math.min(A.cells.length, B!.cells.length); ok = k <= (e.by ?? 1.15); is = `areas ${A.cells.length} and ${B!.cells.length} px`; break; }
      case "visible": ok = A.cells.length >= (e.lo ?? 6); is = `${A.cells.length} px are seen`; break;
      case "lightest": case "darkest": { const v = (L(A) - rest().L) * (e.rel === "lightest" ? 1 : -1); ok = v >= (e.by ?? 0.15); is = `lightness ${n2(L(A))}, everything else ${n2(rest().L)} on average`; break; }
      case "strongest": { const c = mean(A, (q) => of(q).C), o = rest().C; ok = c >= o * (e.by ?? 1.5); is = `color strength ${n2(c)}, everything else ${n2(o)}`; break; }
      case "share": { const v = (100 * A.cells.length) / all; ok = v >= (e.lo ?? 0) - 0.05 && v <= (e.hi ?? 100) + 0.05; is = `${n1(v)}% of the drawing`; break; }
      case "width": case "height": { const v = e.rel === "width" ? w(A) : h(A); ok = v >= (e.lo ?? 0) && v <= (e.hi ?? 1e9); is = `${v} px`; break; }
      case "lit": { const [x, y] = lightDir(String(doc.spec.light ?? "top_left")), s = formStats(A.cells, W, H, d, (c) => of(c).L, of, [x, y]); ok = s.tones > 1 && s.lamp > (e.by ?? 0.1); is = s.tones < 2 ? "one flat tone" : `light toward the lamp ${n2(s.lamp)} (1 = fully, below 0 = the wrong side)`; }
    }
    let need = ""; if (!e.not && !ok) { const k = e.by ?? 1, up = (v: number) => Math.max(1, Math.ceil(v - 1e-6)), a = e.a, b = e.b;
      switch (e.rel) {
        case "wider": { const t = Math.max(w(B!) + 1, up(w(B!) * k)), o = `${b} ${Math.floor(w(A) / Math.max(k, 1.01))}`; need = t > W ? `make ${o} px wide (${a} would need ${t}, more than the canvas has)` : `make ${a} ${t} px wide, or ${o}`; break; } case "taller": { const t = Math.max(h(B!) + 1, up(h(B!) * k)), o = `${b} ${Math.floor(h(A) / Math.max(k, 1.01))}`; need = t > H ? `make ${o} px high (${a} would need ${t}, more than the canvas has)` : `make ${a} ${t} px high, or ${o}`; break; }
        case "narrower": need = `make ${a} ${Math.min(w(B!) - 1, Math.floor(w(B!) / k))} px wide, or ${b} ${Math.max(w(A) + 1, up(w(A) * k))}`; break; case "shorter": need = `make ${a} ${Math.min(h(B!) - 1, Math.floor(h(B!) / k))} px high, or ${b} ${Math.max(h(A) + 1, up(h(A) * k))}`; break;
        case "larger": case "smaller": { const r0 = Math.sqrt((B!.cells.length * (e.rel === "larger" ? k : 1 / k)) / A.cells.length); need = `scale ${a} by about ${n2(r0)} in both directions${e.rel === "larger" ? "" : `, or let ${b} grow`}`; break; }
        case "lighter": case "darker": need = `${a} at about ${n2(Math.max(0.05, Math.min(0.97, L(B!) + (e.rel === "lighter" ? 1 : -1) * (e.by ?? 0.06))))} would do; it helps as much to move ${b} the other way`; break;
        case "above": case "below": case "left_of": case "right_of": need = `place ${a} by relation: ${e.rel}=${b}`; break;
        case "centered_on": need = `move ${a} ${n1(Math.abs(A.cx - B!.cx))} px to the ${A.cx > B!.cx ? "left" : "right"}`; break; case "level_with": need = `move ${a} ${n1(Math.abs(A.cy - B!.cy))} px ${A.cy > B!.cy ? "up" : "down"}`; break;
        case "touches": need = `move ${a} ${gap()} px toward ${b}, better a few more so that it overlaps`; break; case "apart": need = `leave ${e.by ?? 2} px of background between them`; break;
        case "lightest": need = `it is a matter of difference: darken what lies around ${a} before you lighten ${a} itself`; break; case "darkest": need = `lighten what lies around ${a}, or give ${a} one step less`; break; case "strongest": need = `take color out of the large areas; ${a} gets the one strong hue`; break;
        case "share": { const v = (100 * A.cells.length) / all, t = v < (e.lo ?? 0) ? e.lo! : e.hi!; need = `scale ${a} by about ${n2(Math.sqrt(t / v))} in both directions`; break; }
        case "lit": need = `shade ${a} from the lamp; do not set its tones by hand (lesson light)`; break; case "visible": need = `bring ${a} forward (order) or make it larger`; break;
      } }
    return { text, ok: e.not ? !ok : ok, is, at: A, ...(need ? { need } : {}) };
  } catch (x) { const m = x instanceof ArtError ? x.message : String(x), p = /no part "([^"]+)"/.exec(m)?.[1]; return p ? { text, ok: false, wait: true, is: `nothing is called "${p}" yet`, need: "draw it under that name (measure what=layout lists the names there are)" } : { text, ok: false, is: m }; } });
}
/** For receipts: silent when all is well. */
export function expectLines(doc: ArtDocument): string[] { const c = checkExpect(doc); if (!c.length) return []; const no = c.filter((q) => !q.ok && !q.wait), wait = c.filter((q) => q.wait), later = wait.length ? [`${wait.length} expectation${wait.length > 1 ? "s wait for their parts" : " waits for its part"}: ${[...new Set(wait.map((q) => q.is.split('"')[1]))].join(", ")}`] : []; if (!no.length && wait.length) return later; return no.length ? [`expected, but not so (${c.length - no.length} of ${c.length} hold):`, ...no.slice(0, 6).map((q) => `  - ${q.text}: ${q.is}${q.need ? ` → ${q.need}` : ""}`), ...later] : [`all ${c.length} expectations hold`]; }
