// Tweens: one thing goes from here to there in so many frames, along a curve of its own. Keys pose the whole body at
// once; a tween moves one joint, group, camera or picture on its own clock, on top of whatever the keys do.

import { ArtError, suggest } from "./errors.js";

type V3 = [number, number, number];
type Fn = (t: number) => number;
const IN: Record<string, (p?: number) => Fn> = {
  sine: () => (t) => 1 - Math.cos((t * Math.PI) / 2), quad: () => (t) => t ** 2, cubic: () => (t) => t ** 3, quart: () => (t) => t ** 4, quint: () => (t) => t ** 5,
  expo: () => (t) => (t <= 0 ? 0 : t >= 1 ? 1 : (2 ** (10 * t - 10) - 2 ** -10) / (1 - 2 ** -10)), circ: () => (t) => 1 - Math.sqrt(Math.max(0, 1 - t * t)),
  back: (p = 1.7) => (t) => (p + 1) * t ** 3 - p * t ** 2,
  elastic: (p = 3) => (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-9 * (1 - t)) * Math.cos((1 - t) * p * 2 * Math.PI)),
  bounce: (p = 3) => (t) => { // p rebounds, each half as high as the one before
    let u = 1 - t, w = 1; const r = Math.SQRT1_2; const n = Math.round(p); let total = 1; for (let i = 1, k = 2; i <= n; i++) { k *= r; total += k; } u *= total; if (u < 1) return 1 - u * u;
    u -= 1; for (let i = 1, k = 2; i <= n; i++) { k *= r; w *= 0.25; if (u <= k || i === n) { const q = Math.min(1, u / k); return 1 - (1 - 4 * w * q * (1 - q)); } u -= k; } return 0; },
};
const OLD: Record<string, Fn> = { smooth: (t) => t * t * (3 - 2 * t), snap: (t) => (t >= 1 ? 1 : 0), linear: (t) => t, in: (t) => t ** 2.4, out: (t) => 1 - (1 - t) ** 2.4, over: (t) => 1 + 2.6 * (t - 1) ** 3 + 1.6 * (t - 1) ** 2 };
export const FAMILIES = Object.keys(IN);
export const EASE_HINT = `smooth, linear, snap, in, out, over; ${FAMILIES.join(", ")} with _in, _out or _in_out (back:2.5 goes further past, elastic:4 swings and bounce:4 rebounds more often); steps:4 for a jerky mechanism; (x1,y1,x2,y2) is a bezier curve as in CSS`;
const made = new Map<string, Fn>();
/** The curve of a name: 0 at the start, 1 at the end; it may go past either on the way. */
export function easeOf(name: string): Fn {
  const hit = made.get(name); if (hit) return hit; const bad = (): never => { throw new ArtError(`there is no ease "${name}"`, { suggestions: suggest(name, [...Object.keys(OLD), ...FAMILIES.flatMap((f) => [`${f}_in`, `${f}_out`, `${f}_in_out`]), "steps:4"]), hint: EASE_HINT }); };
  let fn: Fn | undefined = OLD[name]; const bz = /^\(([^()]*)\)$/.exec(name), st = /^steps:(\d+)$/.exec(name), m = /^([a-z]+?)(_in_out|_in|_out)?(?::(\d*\.?\d+))?$/.exec(name);
  if (name in OLD) { /* one of the old ones */ } else if (bz) { const q = bz[1].split(",").map(Number); if (q.length !== 4 || q.some((v) => !Number.isFinite(v)) || q[0] < 0 || q[0] > 1 || q[2] < 0 || q[2] > 1) bad(); const B = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3; fn = (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const c = (lo + hi) / 2; if (B(q[0], q[2], c) < x) lo = c; else hi = c; } return B(q[1], q[3], (lo + hi) / 2); }; }
  else if (st) { const n = Math.max(1, +st[1]); fn = (t) => Math.min(1, Math.floor(t * n + 1e-9) / n); }
  else if (m && IN[m[1]]) { const f = IN[m[1]](m[3] === undefined ? undefined : +m[3]), way = m[2] ?? (["back", "elastic", "bounce"].includes(m[1]) ? "_out" : "_in_out"); fn = way === "_in" ? f : way === "_out" ? (t) => 1 - f(1 - t) : (t) => (t < 0.5 ? f(2 * t) / 2 : 1 - f(2 - 2 * t) / 2); }
  else bad();
  made.set(name, fn!); return fn!;
}

export type TweenProp = "turn" | "move" | "size" | "yaw" | "pitch" | "power" | "reach";
/** at: the values it passes, from the first to the last. */
export interface Tween { k: "tween"; joints: string[]; /** how many turns in the line each joint waits */ nth: number[]; prop: TweenProp; at: V3[]; start: number; len: number; ease: string; stagger: number; repeat: number; yoyo: boolean; gap: number }
export const WHOLE = "@whole", CAMERA = "@camera", LAMP = "@lamp";

function along(P: V3[], u: number): V3 {
  if (P.length === 2) return [0, 1, 2].map((k) => P[0][k] + (P[1][k] - P[0][k]) * u) as V3;
  const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.max(1e-6, Math.hypot(...P[i].map((v, k) => v - P[i - 1][k])))); const d = u * L[L.length - 1]; let i = 1; while (i < P.length - 1 && L[i] < d) i++;
  const a = P[i - 1], b = P[i], h = L[i] - L[i - 1], t = (d - L[i - 1]) / h, slope = (j: number, k: number) => (j <= 0 ? (P[1][k] - P[0][k]) / (L[1] - L[0]) : j >= P.length - 1 ? (P[j][k] - P[j - 1][k]) / (L[j] - L[j - 1]) : (P[j + 1][k] - P[j - 1][k]) / (L[j + 1] - L[j - 1]));
  if (t < 0 || t > 1) return [0, 1, 2].map((k) => (t < 0 ? a[k] + slope(i - 1, k) * t * h : b[k] + slope(i, k) * (t - 1) * h)) as V3;
  const t2 = t * t, t3 = t2 * t; return [0, 1, 2].map((k) => a[k] * (2 * t3 - 3 * t2 + 1) + slope(i - 1, k) * h * (t3 - 2 * t2 + t) + b[k] * (3 * t2 - 2 * t3) + slope(i, k) * h * (t3 - t2)) as V3;
}
/** What the i-th of its joints gets at frame f. */
export function tweenAt(w: Tween, i: number, f: number): V3 {
  const n = Math.max(...w.nth), late = w.stagger < 0 ? n - w.nth[i] : w.nth[i], t = f - w.start - late * Math.abs(w.stagger); if (t <= 0) return w.at[0]; const one = w.len + w.gap, all = w.repeat * one - w.gap, k = t >= all ? w.repeat - 1 : Math.floor(t / one), u = t >= all ? 1 : Math.min(1, (t - k * one) / w.len), back = w.yoyo && k % 2 === 1, e = easeOf(w.ease)(back ? 1 - u : u); return along(w.at, e);
}
/** Its last frame. */
export const tweenEnd = (w: Tween) => w.start + Math.max(...w.nth) * Math.abs(w.stagger) + w.repeat * (w.len + w.gap) - w.gap;

/** All that tweens do at frame f, added up: turns and moves are sums, sizes and powers products. */
export function tweened(l: Tween[], f: number): Map<string, Partial<Record<TweenProp, V3>>> {
  const out = new Map<string, Partial<Record<TweenProp, V3>>>(); for (const w of l) w.joints.forEach((j, i) => { const v = tweenAt(w, i, f), o = out.get(j) ?? {}, was = o[w.prop], times = w.prop === "size" || w.prop === "power" || w.prop === "reach"; o[w.prop] = was ? (was.map((q, k) => (times ? q * v[k] : q + v[k])) as V3) : v; out.set(j, o); }); return out;
}
/** In a loop the end has to meet the beginning. */
export function openEnds(l: Tween[], frames: number): string[] {
  const a = tweened(l, 0), b = tweened(l, frames), bad: string[] = []; for (const [j, q] of b) for (const [p, v] of Object.entries(q) as [TweenProp, V3][]) { const was = a.get(j)?.[p] ?? [0, 0, 0]; if (v.some((x, k) => { const d = Math.abs(x - was[k]); return d > 0.05 && !((p === "turn" || p === "yaw") && Math.abs(d / 360 - Math.round(d / 360)) < 1e-6 && d > 1); })) bad.push(`${j.replace("@", "")} ${p}`); }
  return bad.length ? [`the loop jumps at its end: ${bad.slice(0, 5).join(", ")} does not come back to where it began. repeat=2 yoyo goes there and back; or a second tween with the opposite values; or mode=once`] : [];
}

export const TWEEN_SAY = "tween [NAMES] turn=|move=|size=VALUE [from] [start=F|after|with] [for=N] [ease=NAME] [stagger=N] [repeat=N] [yoyo] [gap=N] · VALUE is where it goes from its place; [(..),(..),(..)] is a path through these values · tween camera yaw= pitch= · tween lamp power= reach= · tween whole move=(dx,dy) in pixels of the picture";
interface Line { pos: string[]; kv: Map<string, string> }
/** `named` finds the joints of a word: a pair counts as one, so both sides go together. */
export function parseTween(w: Line, line: number, frames: number, fps: number, before: Tween[], named: (word: string) => string[], flat: boolean): Tween[] {
  const at = `line ${line}: `, bad = (m: string): never => { throw new ArtError(`${at}${m}`, { hint: TWEEN_SAY }); }, PROPS: TweenProp[] = ["turn", "move", "size", "yaw", "pitch", "power", "reach"], OTHER = ["start", "for", "end", "ease", "stagger", "repeat", "gap"];
  for (const k of w.kv.keys()) if (!PROPS.includes(k as TweenProp) && !OTHER.includes(k)) bad(`tween has no "${k}="`);
  const flags = w.pos.filter((q) => q === "from" || q === "yoyo"), words = w.pos.filter((q) => q !== "from" && q !== "yoyo").flatMap((q) => q.replace(/^\[|\]$/g, "").split(",")).map((q) => q.trim().toLowerCase()).filter(Boolean); if (!words.length) bad("tween needs what it moves");
  const time = (k: string, d: number): number => { const v = w.kv.get(k); if (v === undefined) return d; const q = /^([+-]?\d*\.?\d+)(s?)$/.exec(v); if (!q) return bad(`${k}= is a number of frames, or seconds as 0.4s; got "${v}"`); return +q[1] * (q[2] ? fps : 1); };
  const joints: string[] = [], nth: number[] = [], special = words.length === 1 ? { whole: WHOLE, camera: CAMERA, lamp: LAMP }[words[0]] : undefined; words.forEach((q, i) => { let l: string[]; try { l = named(q); } catch (e) { if (!special) throw e; l = [special]; } for (const j of l) if (!joints.includes(j)) { joints.push(j); nth.push(i); } }); if (words.length === 1 && joints.length > 1 && words[0].includes("*")) joints.forEach((_, i) => (nth[i] = i));
  const props = PROPS.filter((k) => w.kv.has(k)); if (!props.length) bad("tween needs turn=, move= or size="); const s0 = joints[0], may: TweenProp[] = s0 === WHOLE ? ["move"] : s0 === CAMERA ? ["yaw", "pitch"] : s0 === LAMP ? ["power", "reach"] : ["turn", "move", "size"]; for (const k of props) if (!may.includes(k)) bad(`${words[0]} takes ${may.map((q) => `${q}=`).join(", ")}, not ${k}=`);
  const st = w.kv.get("start"), last = before[before.length - 1], rel = st ? /^(after|with)([+-]\d*\.?\d+)?$/.exec(st) : null; if (rel && !last) bad(`start=${st} needs a tween line before it`);
  const start = rel ? (rel[1] === "after" ? tweenEnd(last) : last.start) + Number(rel[2] ?? 0) : time("start", 0), stagger = time("stagger", 0), gap = Math.max(0, time("gap", 0)), forever = w.kv.get("repeat") === "loop", n = Number(forever ? 1 : w.kv.get("repeat") ?? (flags.includes("yoyo") ? 2 : 1)); if (!(n >= 1 && n <= 64 && n % 1 === 0)) bad("repeat is how often it runs, 1 to 64, or loop (until the end)");
  const wait = Math.max(...nth) * Math.abs(stagger), room = frames - start - wait, given = w.kv.has("for") ? time("for", 0) : w.kv.has("end") ? time("end", 0) - start : undefined; if (start < 0 || start >= frames) bad(`it starts at frame ${start}, the animation has 0 to ${frames - 1}`);
  const len = given ?? (room - (n - 1) * gap) / n; if (!(len >= 0.5)) bad(given === undefined ? `there is no time left for it: it starts at ${start}${wait ? ` and the last one waits ${wait} more` : ""} of ${frames} frames` : "for= must be at least half a frame"); const repeat = forever ? Math.max(1, Math.ceil((room + gap) / (len + gap) - 1e-6)) : n, ease = (w.kv.get("ease") ?? "smooth").replace(/\s/g, ""); easeOf(ease);
  return props.map((prop) => { const times = prop === "size" || prop === "power" || prop === "reach", zero: V3 = times ? [1, 1, 1] : [0, 0, 0], v = w.kv.get(prop)!, one = (q: string): V3 => { const l = q.replace(/[()]/g, "").split(",").map((x) => Number(x.trim())); if (l.some((x) => !Number.isFinite(x)) || l.length > 3 || (l.length === 2 && !(flat || s0 === WHOLE)) || (l.length === 1 && prop === "move") || (times && l.some((x) => x < 0))) bad(`${prop}=${v}: ${prop === "move" ? (flat || s0 === WHOLE ? "(dx,dy)" : "(x,y,z)") : prop === "turn" ? (flat ? "degrees" : "degrees or (swing,out,twist)") : times ? "a factor, 1 = as it is" : "a number"} expected`); return l.length === 1 ? (times ? [l[0], l[0], l[0]] : [l[0], 0, 0]) : [l[0], l[1], l[2] ?? (times ? 1 : 0)]; };
    const list = v.startsWith("[") ? (v.includes("(") ? [...v.matchAll(/\(([^()]*)\)/g)].map((m) => one(m[1])) : v.replace(/[[\]]/g, "").split(",").map(one)) : [zero, one(v)]; if (list.length < 2) bad(`a path has two values or more`); return { k: "tween" as const, joints, nth, prop, at: flags.includes("from") ? list.reverse() : list, start, len, ease, stagger, repeat, yoyo: flags.includes("yoyo"), gap }; });
}
/** "walk@3" → the name and the frame. */
export const frameRef = (w: string): [string, number] | null => { const m = /^([a-z_][\w-]*)@(\d+(?:\.\d+)?)$/i.exec(w); return m ? [m[1].toLowerCase(), +m[2]] : null; };
