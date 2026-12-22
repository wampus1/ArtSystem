// The text side of sculpts: block lines, poses and animations as numbers. The commands themselves
// are in commands.ts.

import { ArtError, suggest } from "../core/errors.js";
import { isSculptLine, Sculpt, SAnim, SJoint, SPart, SPose, SWave, stillPose, V3 } from "../core/sculpt.js";
import { splitList } from "../core/layout.js";
import { Command, toCommand, tokenize } from "./parse.js";

const LINE = "sculpt lines: joint NAME (x,y,z) [parent=] [mirror] · part NAME · LETTER limb|ball|box|sheet|spikes|digits|coat|dot|line (points)";
function vec(v: string, what: string, one = false): V3 {
  const q = v.replace(/[()]/g, "").split(",").map((t) => (t.trim() ? Number(t) : NaN));
  if (q.some(Number.isNaN) || (q.length !== 3 && !(one && q.length === 1))) throw new ArtError(`${what} must be ${one ? "one number or " : ""}(a,b,c), got "${v}"`);
  return [q[0], q[1] ?? 0, q[2] ?? 0];
}

/** Joints and parts of a block; with `old`, parts and joints of the same name are replaced, the rest stays. */
export function parseModel(rows: { text: string; line: number }[], old?: Sculpt | null): { joints: SJoint[]; parts: SPart[] } {
  const joints: SJoint[] = old ? old.joints.map((j) => ({ ...j })) : [], parts: SPart[] = old ? old.parts.map((p) => ({ ...p })) : [];
  let cur: SPart | null = null; const fresh = new Set<string>();
  const put = (j: SJoint, line: number) => { const i = joints.findIndex((k) => k.name === j.name); if (i < 0) joints.push(j); else if (fresh.has(j.name)) throw new ArtError(`line ${line}: joint ${j.name} is given twice`); else joints[i] = j; fresh.add(j.name); };
  for (const r of rows) {
    const word = r.text.split(/\s/)[0].toLowerCase();
    if (word === "joint") {
      const c = toCommand(tokenize(r.text), r.line, r.text), name = (c.pos[0] ?? "").toLowerCase();
      if (!/^[a-z_][a-z0-9_]*$/.test(name) || !c.pos[1]) throw new ArtError(`line ${r.line}: a joint is: joint NAME (x,y,z) [parent=JOINT] [mirror]`);
      const p = vec(c.pos[1], `line ${r.line}: the place of ${name}`), par = c.kv.get("parent")?.toLowerCase(), has = (n: string) => joints.some((j) => j.name === n);
      for (const w of c.pos.slice(2)) if (w !== "mirror") throw new ArtError(`line ${r.line}: unknown word "${w}"`, { hint: "the only flag is mirror" });
      for (const k of c.kv.keys()) if (k !== "parent") throw new ArtError(`line ${r.line}: joint has no "${k}="`);
      if (par && !has(par) && !has(par + "_l")) throw new ArtError(`line ${r.line}: there is no joint "${par}" yet`, { hint: "parents come first", suggestions: suggest(par, joints.map((j) => j.name)) });
      if (!par && joints.length && !(joints[0].name === name)) throw new ArtError(`line ${r.line}: ${name} needs parent=`, { hint: `only the first joint (${joints[0].name}) stands on its own` });
      const pair = !!par && !has(par);
      if (c.pos.includes("mirror") || pair) {
        if (!joints.length) throw new ArtError(`line ${r.line}: the first joint carries everything and can't be mirrored`);
        for (const s of [1, -1] as const) put({ name: name + (s > 0 ? "_l" : "_r"), p: [p[0], p[1], s * p[2]], parent: pair ? par + (s > 0 ? "_l" : "_r") : par, side: s }, r.line);
      } else put({ name, p, ...(par ? { parent: par } : {}), side: 0 }, r.line);
    } else if (word === "part") {
      const name = r.text.split(/\s+/)[1]?.toLowerCase(); if (!name) throw new ArtError(`line ${r.line}: part needs a name`);
      cur = { name, lines: [] }; const i = parts.findIndex((p) => p.name === name); if (i < 0) parts.push(cur); else parts[i] = cur;
    } else {
      if (!isSculptLine(r.text)) throw new ArtError(`line ${r.line}: "${r.text.slice(0, 48)}" is not a sculpt line`, { hint: LINE });
      if (!cur) { cur = { name: "body", lines: [] }; const i = parts.findIndex((p) => p.name === "body"); if (i < 0) parts.push(cur); else parts[i] = cur; }
      cur.lines.push({ text: r.text, line: r.line });
    }
  }
  if (!joints.length) joints.push({ name: "root", p: [0, 0, 0], side: 0 });
  return { joints, parts: parts.filter((p) => p.lines.length) };
}

function jointsNamed(s: Sculpt, n: string): SJoint[] {
  const k = n.toLowerCase(), q = s.joints.filter((j) => j.name === k || j.name === k + "_l" || j.name === k + "_r");
  if (!q.length) throw new ArtError(`there is no joint "${n}"`, { suggestions: suggest(k, s.joints.map((j) => j.name)), hint: `joints: ${s.joints.map((j) => j.name).join(", ")}` });
  return q.some((j) => j.name === k) ? q.filter((j) => j.name === k) : q;
}

/** JOINT=SWING, JOINT=(swing,out,twist), JOINT.move=, JOINT.to=, yaw=, pitch=, from= */
export function parseSPose(c: Command, words: string[], s: Sculpt, all: Record<string, SPose>, start?: SPose): SPose | null {
  if (!words.length && !c.kv.size) return null;
  const from = c.kv.get("from")?.toLowerCase();
  if (from && from !== "rest" && !all[from]) throw new ArtError(`there is no pose "${from}"`, { suggestions: Object.keys(all) });
  const p: SPose = structuredClone(from && from !== "rest" ? all[from] : start ?? stillPose());
  for (const [k, v] of c.kv) {
    if (k === "from") continue;
    if (k === "yaw" || k === "pitch") { const q = Number(v); if (!Number.isFinite(q)) throw new ArtError(`${k} must be a number, got "${v}"`); p[k] = q; continue; }
    for (const j of jointsNamed(s, k)) p.rot[j.name] = vec(v, k, true);
  }
  for (const w of words) {
    const m = /^([a-z_][a-z0-9_]*)\.(move|to)=(.+)$/i.exec(w);
    if (!m) throw new ArtError(`"${w}" is not a pose setting`, { hint: "JOINT=SWING or JOINT=(swing,out,twist), JOINT.move=(x,y,z), JOINT.to=(x,y,z), yaw=, pitch=" });
    const v = vec(m[3], w); for (const j of jointsNamed(s, m[1])) { const q: V3 = [v[0], v[1], j.side < 0 && !/_r$/i.test(m[1]) ? -v[2] : v[2]]; if (m[2].toLowerCase() === "move") p.move[j.name] = q; else { const up = s.joints.find((k) => k.name === j.parent); if (!up?.parent) throw new ArtError(`${j.name}.to needs two joints above it (hip, knee, foot)`); p.to[j.name] = q; } }
  }
  return p;
}

/** The pose with left and right exchanged: the second half of a walk is the first one mirrored. */
export function swapSides(s: Sculpt, p: SPose): SPose {
  const o = structuredClone(p), other = (n: string) => (n.endsWith("_l") ? n.slice(0, -2) + "_r" : n.endsWith("_r") ? n.slice(0, -2) + "_l" : n), paired = new Set(s.joints.filter((j) => j.side).map((j) => j.name));
  const go = (m: Record<string, V3>, f: (v: V3, pair: boolean) => V3) => Object.fromEntries(Object.entries(m).map(([k, v]) => (paired.has(k) ? [other(k), f(v, true)] : [k, f(v, false)])));
  o.rot = go(p.rot, (v, pair) => (pair ? v : [v[0], -v[1], -v[2]])); o.move = go(p.move, (v) => [v[0], v[1], -v[2]]); o.to = go(p.to, (v) => [v[0], v[1], -v[2]]); return o;
}

export function parseSAnim(c: Command, s: Sculpt, poses: Record<string, SPose>, old?: SAnim): SAnim {
  const num = (v: string | undefined, d: number, what: string, lo: number, hi: number) => { const q = v === undefined ? d : Number(v); if (!(q >= lo && q <= hi)) throw new ArtError(`${what} must be a number from ${lo} to ${hi}, got "${v}"`); return q; };
  const mode = (c.kv.get("mode") ?? old?.mode ?? "loop") as SAnim["mode"];
  if (!["loop", "once", "pingpong"].includes(mode)) throw new ArtError(`mode must be loop, once or pingpong, not "${mode}"`);
  const a: SAnim = { frames: Math.round(num(c.kv.get("frames"), old?.frames ?? 8, "frames", 2, 64)), fps: num(c.kv.get("fps"), old?.fps ?? 10, "fps", 1, 50), mode, keys: [], waves: [] };
  for (const r of c.rows ?? []) {
    const w = toCommand(tokenize(r.text), r.line, r.text);
    if (w.verb === "spin") { a.spin = num(w.pos[0], 360, "spin", -3600, 3600); continue; }
    if (w.verb === "lag") throw new ArtError(`line ${r.line}: a sculpt has no lag line`, { hint: "wave [joints] ... lag=0.1 swings each joint a bit later than the one before" });
    if (w.verb === "wave") {
      for (const k of w.kv.keys()) if (!["amp", "move", "lag", "cycles", "phase"].includes(k)) throw new ArtError(`line ${r.line}: wave has no "${k}="`, { hint: "it takes amp, move, lag, cycles, phase" });
      const js = splitList(w.pos[0] ?? "").map((q) => q.trim()).filter(Boolean); if (!js.length) throw new ArtError(`line ${r.line}: wave needs [joints]`);
      const cycles = num(w.kv.get("cycles"), 1, "cycles", 0, 32); if (mode === "loop" && cycles % 1) throw new ArtError(`line ${r.line}: in a loop cycles must be a whole number, or the end doesn't meet the start`);
      const base = { amp: w.kv.has("amp") ? vec(w.kv.get("amp")!, "amp", true) : w.kv.has("move") ? ([0, 0, 0] as V3) : ([6, 0, 0] as V3), ...(w.kv.has("move") ? { move: vec(w.kv.get("move")!, "move") } : {}), lag: num(w.kv.get("lag"), 0.1, "lag", -1, 1), cycles, phase: num(w.kv.get("phase"), 0, "phase", -1, 1) };
      const lists = js.map((j) => jointsNamed(s, j)), waves: SWave[] = lists.some((l) => l.length > 1) ? [0, 1].map((k) => ({ ...base, joints: lists.map((l) => (l[k] ?? l[0]).name) })) : [{ ...base, joints: lists.map((l) => l[0].name) }];
      a.waves.push(...waves); continue;
    }
    const f = Number(w.verb);
    if (!Number.isInteger(f) || f < 0 || f >= a.frames) throw new ArtError(`line ${r.line}: a key starts with its frame, 0 to ${a.frames - 1}; got "${w.verb}"`, { hint: "FRAME POSE [swap] [JOINT=... ...], wave [joints] ..., or spin 360" });
    if (a.keys.some((k) => k.f === f)) throw new ArtError(`line ${r.line}: frame ${f} has two keys`);
    const ease = w.kv.get("ease"); w.kv.delete("ease"); if (ease && !["snap", "linear", "smooth"].includes(ease)) throw new ArtError(`line ${r.line}: ease must be snap, linear or smooth`);
    const swap = w.pos.includes("swap"); w.pos = w.pos.filter((q) => q !== "swap");
    const name = w.pos[0] && !w.pos[0].includes("=") ? w.pos.shift()!.toLowerCase() : "rest"; let p = name === "rest" ? stillPose() : poses[name];
    if (!p) throw new ArtError(`line ${r.line}: there is no pose "${name}"`, { suggestions: Object.keys(poses), hint: `poses: rest, ${Object.keys(poses).join(", ") || "(none yet)"}` });
    if (swap) p = swapSides(s, p);
    a.keys.push({ f, pose: parseSPose(w, w.pos, s, poses, p) ?? p, ...(ease && ease !== "smooth" ? { ease: ease as "snap" | "linear" } : {}) });
  }
  a.keys.sort((x, y) => x.f - y.f); return a;
}
