// Places said as relations. A model that writes coordinates guesses where a surface is; one that says
// "on the front of the chest, a little up" is right. The engine finds the number and writes it into the line.

import { ArtError, suggest } from "./errors.js";
import { Sculpt, skinNear, skinRay, V3 } from "./sculpt.js";

const DIRS: Record<string, V3> = { front: [1, 0, 0], forward: [1, 0, 0], back: [-1, 0, 0], up: [0, 1, 0], top: [0, 1, 0], down: [0, -1, 0], under: [0, -1, 0], left: [0, 0, 1], out: [0, 0, 1], right: [0, 0, -1], in: [0, 0, -1] };
export const DIR_HINT = "front, back, up, down, left (or out), right (or in); lean one toward another with degrees: front+up30, left+back45; lift2 stands off the skin by 2, lift-1 sinks in by 1";
/** front+up30+left10+lift2 → a direction and how far off the skin. */
export function readDir(t: string, at: string): { d: V3; lift: number } {
  let d: V3 | null = null, lift = 0;
  for (const w of t.toLowerCase().split("+").map((q) => q.trim()).filter(Boolean)) {
    const l = /^lift(-?\d*\.?\d+)$/.exec(w), m = /^([a-z]+)(\d*\.?\d*)$/.exec(w); if (l) { lift = +l[1]; continue; }
    const v = m && DIRS[m[1]]; if (!v) throw new ArtError(`${at}"${w}" is no direction`, { hint: DIR_HINT, suggestions: m ? suggest(m[1], Object.keys(DIRS)) : [] });
    if (!d) { if (m![2]) throw new ArtError(`${at}the first direction takes no degrees: "${w}"`, { hint: DIR_HINT }); d = v; continue; }
    const a = ((m![2] ? +m![2] : 45) * Math.PI) / 180, dot = d[0] * v[0] + d[1] * v[1] + d[2] * v[2], s = v.map((q, k) => q - dot * d![k]) as V3, n = Math.hypot(...s); if (n < 1e-6) throw new ArtError(`${at}"${t}" leans toward itself or its opposite`, { hint: DIR_HINT });
    d = d.map((q, k) => q * Math.cos(a) + (s[k] / n) * Math.sin(a)) as V3;
  }
  if (!d) throw new ArtError(`${at}after @ comes a direction`, { hint: DIR_HINT }); return { d, lift };
}
const r2 = (v: number) => +v.toFixed(2) + 0;
/** Turns every (JOINT@DIR,...) and (A:B:PART,...) of the lines into a plain (JOINT,dx,dy,dz,...). `fresh`: the parts written now. */
export function settle(s: Sculpt, fresh: Set<string>): string[] {
  const said: string[] = [], open = /\(([^()]*[@:][^()]*)\)/;
  const joint = (n: string, at: string) => { const k = n.trim().toLowerCase(), j = s.joints.find((q) => q.name === k) ?? s.joints.find((q) => q.name === `${k}_l`); if (!j) throw new ArtError(`${at}there is no joint "${n.trim()}"`, { suggestions: suggest(k, s.joints.map((q) => q.name)), hint: `joints: ${s.joints.map((q) => q.name).join(", ")}` }); return { k, p: j.p }; };
  const waiting = (p: { name: string }) => fresh.has(p.name);
  s.parts.forEach((part, pi) => part.lines.forEach((l, li) => {
    const muscle = /^\S\s+muscle\b/.test(l.text); if (!open.test(l.text) && !muscle) return; const at = `line ${l.line}: `;
    const before: Sculpt = { ...s, lights: undefined, parts: s.parts.map((p, k) => (k < pi || (k > pi && !waiting(p)) ? p : k === pi ? { ...p, lines: p.lines.slice(0, li) } : { ...p, lines: [] })) };
    part.lines[li] = { ...l, text: l.text.replace(/(=)?\(([^()]*[@:][^()]*)\)/g, (all, eq: string | undefined, body: string) => {
      if (eq) return all; const i = body.indexOf("@"), place = i < 0 ? "" : body.slice(0, i), tail = i < 0 ? [] : body.slice(i + 1).split(","), head = (i < 0 ? body : place).split(",").map((q) => q.trim());
      const via = head[0].split(":"), J = joint(via[0], at); let from: V3 = J.p, rest = head.slice(1);
      if (via.length > 1) { const B = joint(via[1], at), t = via[2] === undefined ? 0.5 : Number(via[2]); if (via.length > 3 || !(t >= -0.5 && t <= 1.5)) throw new ArtError(`${at}"${head[0]}" is JOINT:JOINT:PART, with PART from 0 (the first) to 1 (the second)`); from = [0, 1, 2].map((k) => J.p[k] + (B.p[k] - J.p[k]) * t) as V3; }
      let word = head[0];
      const bare = !/^\S\s+(ball|box|shell|rock|limb|disc)\b/.test(l.text); if (i < 0 && (rest.length > 3 || (rest.length === 3 && bare))) { const off = rest.slice(0, 3).map(Number); if (off.some(Number.isNaN)) throw new ArtError(`${at}can't read the numbers of (${body})`); from = from.map((v, k) => v + off[k]) as V3; rest = rest.slice(3); }
      if (i >= 0) {
        const off = rest.map(Number); if (rest.length && (off.length !== 3 || off.some(Number.isNaN))) throw new ArtError(`${at}before @ stands a place: JOINT, JOINT:JOINT:PART or JOINT,dx,dy,dz`); if (off.length) from = from.map((v, k) => v + off[k]) as V3;
        const { d, lift } = readDir(tail[0], at), deep = /^\S\s+eye\b/.test(l.text) && !/lift/i.test(tail[0]) ? 0.42 * (Number(tail[tail.length - 1]) || 0) : 0 /* an eye sits in the head, not on it */, t = skinRay(before, from, d); if (t === null) throw new ArtError(`${at}there is no skin on the ${tail[0].trim()} side of ${head.join(",")}`, { hint: "the form it should sit on must stand on an earlier line and surround that place" });
        from = from.map((v, k) => v + d[k] * (t + lift - deep)) as V3; rest = tail.slice(1); word += `@${tail[0].trim()}`;
      }
      const o = from.map((v, k) => r2(v - J.p[k])); said.push(`${word} = (${J.k},${o.join(",")})`); return `(${[J.k, ...o, ...rest.map((q) => q.trim())].join(",")})`;
    }) };
    if (muscle) part.lines[li] = { ...l, text: hug(part.lines[li].text, before, (n) => joint(n, at).p) };
  }));
  return said;
}
/** A joint said from another one: down=12 forward=2, or between=A,B at=0.4. */
export const RELATIVE = ["up", "down", "forward", "back", "left", "right", "out", "in", "between", "at"];
export function relativeJoint(kv: Map<string, string>, parent: V3 | null, find: (n: string) => V3 | null, at: string): V3 {
  const num = (k: string) => { const v = Number(kv.get(k)); if (Number.isNaN(v)) throw new ArtError(`${at}${k}= takes a number of units, got "${kv.get(k)}"`); return v; };
  let p = parent; const two = kv.get("between")?.split(/[:,]/).map((q) => q.trim().toLowerCase());
  if (two) { const [a, b] = two.map(find); if (two.length !== 2 || !a || !b) throw new ArtError(`${at}between= names two joints that stand on earlier lines`); const t = kv.has("at") ? num("at") : 0.5; p = a.map((v, k) => v + (b[k] - v) * t) as V3; } else if (kv.has("at")) throw new ArtError(`${at}at= belongs to between=A,B`);
  if (!p) throw new ArtError(`${at}a joint without (x,y,z) is said from its parent: give parent=`); const o = [...p] as V3;
  for (const [k, v] of Object.entries(DIRS)) if (kv.has(k) && RELATIVE.includes(k)) { const n = num(k); for (let q = 0; q < 3; q++) o[q] += v[q] * n; }
  return o.map(r2) as V3;
}

/** A muscle lies ON the body: its ends sink in, and its middle follows the skin instead of cutting across a bend. */
function hug(text: string, body: Sculpt, joint: (n: string) => V3): string {
  const T = [...text.matchAll(/(?<!=)\(([^()=]*)\)/g)]; if (T.length !== 2) return text; const r = Number(/\br=([\d.]+)/.exec(text)?.[1] ?? 0.9), peak = Number(/\bpeak=([\d.]+)/.exec(text)?.[1] ?? 0.4);
  const P = T.map((t) => { const q = t[1].split(",").map((v) => v.trim()), named = /^[a-z_]/i.test(q[0]), o = (named ? q.slice(1) : q).map(Number); if (o.some(Number.isNaN) || (o.length !== 3 && !(named && !o.length))) return null; const J = named ? joint(q[0]) : ([0, 0, 0] as V3); return { j: named ? q[0] : "", J, p: J.map((v, k) => v + (o[k] ?? 0)) as V3 }; }); const [a, b] = P; if (!a || !b) return text;
  const A = skinNear(body, a.p), B = skinNear(body, b.p); if (!A || !B) return text; let n = A.n.map((v, k) => v + B.n[k]) as V3; const l = Math.hypot(...n); if (l < 0.2) n = A.n; else n = n.map((v) => v / l) as V3;
  const m = a.p.map((v, k) => v + (b.p[k] - v) * Math.max(0.1, Math.min(0.9, peak))) as V3, t = skinRay(body, m, n), near = t === null ? skinNear(body, m)?.p : (m.map((v, k) => v + n[k] * t) as V3); if (!near) return text;
  const say = (g: { j: string; J: V3 }, p: V3) => `(${[...(g.j ? [g.j] : []), ...p.map((v, k) => r2(v - g.J[k]))].join(",")})`, sunk = (p: V3, w: V3, d: number) => p.map((v, k) => v - w[k] * d) as V3, words = [say(a, sunk(a.p, A.n, r * 0.35)), `${say(a, sunk(near, n, r * 0.5))} ${say(b, sunk(b.p, B.n, r * 0.3))}`]; let i = 0;
  return text.replace(/(?<!=)\(([^()=]*)\)/g, () => words[i++]);
}
