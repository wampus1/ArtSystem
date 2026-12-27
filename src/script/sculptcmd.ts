// The text side of sculpts: block lines, poses and animations as numbers. The commands themselves
// are in commands.ts.

import { ArtError, suggest } from "../core/errors.js";
import { about, chainsOf, isSculptLine, sculptAt, Sculpt, SAnim, SJoint, SLight, SPart, SPose, SWave, stillPose, V3 } from "../core/sculpt.js";
import { PLACED } from "../core/relate.js";
import { carrier, copyGroup, dropped, inside, ordered, resolve } from "../core/group.js";
import { easeOf, frameRef, LAMP, parseTween, Tween } from "../core/tween.js";
import { RELATIVE, relativeJoint } from "../core/anchor.js";
import { At, Drive, groundSpeed } from "../core/motion.js";
import { lightDir } from "../core/effects.js";
import { splitList } from "../core/layout.js";
import { Command, toCommand, tokenize } from "./parse.js";

const LINE = "sculpt lines: joint NAME (x,y,z) [parent=] [mirror] · part NAME at=(x,y,z) turn= like= or against= on= below= beside= before= (a piece; help places) · group NAME [in=GROUP] [at=.. or a relation] [like=GROUP] and part NAME in=GROUP (help groups) · drop NAME · chain NAME (x,y,z) (x,y,z) ... n=6 parent= [ring=N] [mirror] · part NAME · light key|fill|rim|lamp color= · LETTER limb|ball|box|disc|sheet|spikes|digits|coat|shell|fan|branch|wing|blade|cloth|hand|foot|torso|arm|leg|head|hair|flesh|body|eye|bone|ribs|mold|muscle|groove|ridge|foliage|cover|roots|paw|ear|window|door|vent|wheel|dial|tiles|roof|wall|stairs|column|curtain|cushion|beams|fence|rock|crystal|rubble|crack|dot|line (points)";
function vec(v: string, what: string, one = false): V3 {
  const q = v.replace(/[()]/g, "").split(",").map((t) => (t.trim() ? Number(t) : NaN));
  if (q.some(Number.isNaN) || (q.length !== 3 && !(one && q.length === 1))) throw new ArtError(`${what} must be ${one ? "one number or " : ""}(a,b,c), got "${v}"`);
  return [q[0], q[1] ?? 0, q[2] ?? 0];
}

/** Joints and parts of a block; with `old`, parts and joints of the same name are replaced, the rest stays. */
export function parseModel(rows: { text: string; line: number }[], old?: Sculpt | null): { joints: SJoint[]; parts: SPart[]; lights?: SLight[] } {
  let lights: SLight[] = old?.lights ? [...old.lights] : []; const lit = new Set<string>();
  const joints: SJoint[] = old ? old.joints.map((j) => ({ ...j, ...(j.loc ? { p: [...j.loc] as V3 } : {}) })) : [], parts: SPart[] = old ? old.parts.map((p) => ({ ...p })) : [];
  let cur: SPart | null = null, open: string | undefined, block = false; const now = new Map<string, string | undefined>(); const fresh = new Set<string>();
  const put = (j: SJoint, line: number) => { const i = joints.findIndex((k) => k.name === j.name); if (i < 0) joints.push(j); else if (fresh.has(j.name)) throw new ArtError(`line ${line}: joint ${j.name} is given twice`); else joints[i] = j; fresh.add(j.name); };
  /** The placed group that joints of the open group are measured from. */
  const base = () => { const i = open ? parts.findIndex((p) => p.name === open) : -1; if (i < 0) return undefined; const c = parts[i].piece === open ? i : carrier(parts, i); return c < 0 ? undefined : parts[c].name; };
  const home = (p: V3, s: number): Partial<SJoint> => (open && joints.length ? { in: open, loc: [p[0], p[1], s < 0 ? -p[2] : p[2]] } : {});
  for (let r of [...rows.filter((q) => !/^\s*light\b/i.test(q.text)), ...rows.filter((q) => /^\s*light\b/i.test(q.text))]) { // lights last: they may hang on any joint
    const word = r.text.split(/\s/)[0].toLowerCase();
    if (word === "joint") {
      const c = toCommand(tokenize(r.text), r.line, r.text), name = (c.pos[0] ?? "").toLowerCase();
      if (!/^[a-z_][a-z0-9_]*$/.test(name) || (!c.pos[1]?.startsWith("(") && !RELATIVE.some((k) => c.kv.has(k)))) throw new ArtError(`line ${r.line}: a joint is: joint NAME (x,y,z) [parent=JOINT] [mirror], or joint NAME parent=JOINT down=N forward=N out=N, or joint NAME parent=JOINT between=A,B at=0.5`);
      const par = c.kv.get("parent")?.toLowerCase() ?? (joints[0]?.name === name ? undefined : base()), has = (n: string) => joints.some((j) => j.name === n), spot = (n: string): V3 | null => n === base() ? [0, 0, 0] : (joints.find((j) => j.name === n) ?? joints.find((j) => j.name === `${n}_l`))?.p ?? null, said = !c.pos[1]?.startsWith("(");
      for (const w of c.pos.slice(said ? 1 : 2)) if (w !== "mirror") throw new ArtError(`line ${r.line}: unknown word "${w}"`, { hint: "the only flag is mirror" });
      for (const k of c.kv.keys()) if (k !== "parent" && !RELATIVE.includes(k)) throw new ArtError(`line ${r.line}: joint has no "${k}="`);
      if (par && !has(par) && !has(par + "_l")) throw new ArtError(`line ${r.line}: there is no joint "${par}" yet`, { hint: "parents come first", suggestions: suggest(par, joints.map((j) => j.name)) });
      if (!par && joints.length && !(joints[0].name === name)) throw new ArtError(`line ${r.line}: ${name} needs parent=`, { hint: `only the first joint (${joints[0].name}) stands on its own` });
      if (!said && RELATIVE.some((k) => c.kv.has(k))) throw new ArtError(`line ${r.line}: give either (x,y,z) or a place said from other joints, not both`);
      const p = said ? relativeJoint(c.kv, par ? spot(par) : null, spot, `line ${r.line}: `) : vec(c.pos[1], `line ${r.line}: the place of ${name}`);
      const pair = !!par && !has(par);
      if (c.pos.includes("mirror") || pair) {
        if (!joints.length) throw new ArtError(`line ${r.line}: the first joint carries everything and can't be mirrored`);
        for (const s of [1, -1] as const) put({ name: name + (s > 0 ? "_l" : "_r"), p: [p[0], p[1], s * p[2]], parent: pair ? par + (s > 0 ? "_l" : "_r") : par, side: s, ...home(p, s) }, r.line);
      } else put({ name, p, ...(par ? { parent: par } : {}), side: 0, ...home(p, 0) }, r.line);
    } else if (word === "chain") {
      const c = toCommand(tokenize(r.text), r.line, r.text), name = (c.pos[0] ?? "").toLowerCase(), pts = c.pos.slice(1).filter((w) => w !== "mirror"), at = `line ${r.line}: `;
      if (!/^[a-z][a-z_]*$/.test(name) || pts.length < 2) throw new ArtError(`${at}a chain is: chain NAME (x,y,z) (x,y,z) ... n=6 parent=JOINT [mirror] [ring=N]`, { hint: "NAME in letters only: its joints are NAME1, NAME2 ... from the root to the tip" });
      for (const k of c.kv.keys()) if (!["n", "parent", "ring", "arc", "vary", "axis", "stagger"].includes(k)) throw new ArtError(`${at}chain has no "${k}="`, { hint: "n, parent, ring, arc, vary, axis, stagger" });
      const num = (k: string, d: number, lo: number, hi: number) => { const q = Number(c.kv.get(k) ?? d); if (!(q >= lo && q <= hi)) throw new ArtError(`${at}${k} must be a number from ${lo} to ${hi}`); return q; };
      const n = Math.round(num("n", Math.max(4, pts.length), 2, 16)), ring = Math.round(num("ring", 1, 1, 16)), arc = num("arc", 360, 1, 360), vary = num("vary", 0, 0, 1), stagger = num("stagger", 0, 0, 40), par = c.kv.get("parent")?.toLowerCase() ?? base() ?? joints[0]?.name, up0 = joints.find((j) => j.name === par), up = up0 && par === base() ? { ...up0, p: [0, 0, 0] as V3 } : up0, mirror = c.pos.includes("mirror");
      if (!up) throw new ArtError(par ? `${at}there is no joint "${par}" yet` : `${at}a chain needs a joint before it that carries it`, { suggestions: suggest(par ?? "", joints.map((j) => j.name)) });
      if (ring > 1 && mirror) throw new ArtError(`${at}ring already goes all around; leave out mirror`);
      const axis = c.kv.get("axis") ?? "y"; if (!/^[xyz]$/.test(axis)) throw new ArtError(`${at}axis is x, y or z`);
      const path = along(pts.map((p) => vec(p, `${at}a point of ${name}`)), n), rnd = (i: number, k: number) => { const q = Math.sin((r.text.length + 1) * 12.9898 + i * 78.233 + k * 37.719) * 43758.5453; return (q - Math.floor(q)) * 2 - 1; };
      for (let i = joints.length - 1; i >= 0; i--) if (joints[i].name.replace(/^(.*?)(_[a-z])?\d+(_[lr])?$/, "$1") === name && !fresh.has(joints[i].name)) joints.splice(i, 1); // a new chain replaces all of the old one
      for (let a = 0; a < ring; a++) {
        const deg = (arc >= 360 ? (360 * a) / ring : ring > 1 ? arc * (a / (ring - 1) - 0.5) : 0) + vary * rnd(a, 1) * (140 / ring), M = about(axis, deg), long = (1 + vary * 0.35 * rnd(a, 2)) * (stagger && a % 2 ? 0.87 : 1), lift = vary * 0.5 * rnd(a, 3), tag = ring > 1 ? `_${String.fromCharCode(97 + a)}` : "";
        path.forEach((q, i) => {
const d = [0, 1, 2].map((k) => q[k] - up.p[k]), d0 = [0, 1, 2].map((k) => path[0][k] - up.p[k]), v = d.map((u, k) => d0[k] + (u - d0[k]) * long * (k === 1 && axis === "y" ? 1 + lift : 1));
          const off = ring > 1 ? stagger * (a % 2 ? -1 : 0.6) * Math.min(1, i / 2) : 0, ax = "xyz".indexOf(axis); // every second arm goes behind and ends shorter, so that no two tips meet
          const p: V3 = ring > 1 ? ([0, 1, 2].map((k) => up.p[k] + M[0][k] * v[0] + M[1][k] * v[1] + M[2][k] * v[2] + (k === ax ? off : 0)) as V3) : q, nm = `${name}${tag}${i + 1}`, before = i ? `${name}${tag}${i}` : up.name;
          if (mirror) for (const s of [1, -1] as const) put({ name: nm + (s > 0 ? "_l" : "_r"), p: [p[0], p[1], s * p[2]], parent: i ? before + (s > 0 ? "_l" : "_r") : before, side: s, ...home(p, s) }, r.line);
          else put({ name: nm, p, parent: before, side: 0, ...home(p, 0), ...(ring > 1 && deg ? { az: deg, ...(axis !== "y" ? { axis } : {}) } : {}), ...(stagger && ring > 1 && a % 2 ? { back: true } : {}) }, r.line);
        });
      }
    } else if (word === "light") {
      const c = toCommand(tokenize(r.text), r.line, r.text), kind = (c.pos[0] ?? "").toLowerCase(), say = "light key|fill|rim|lamp|sun color=COLOR · key and rim: from=DIRECTION or (x,y,z) · lamp: at=JOINT|(x,y,z)|(JOINT,dx,dy,dz) reach=N · sun: from=(x,y,z) or through=WINDOW to=NAME.top beam=0..1, comes into a room by its openings · power=N · light none";
      if (kind === "none") { lights = []; continue; } if (!["key", "fill", "rim", "lamp", "sun"].includes(kind)) throw new ArtError(`line ${r.line}: there is no light "${kind}"`, { hint: say });
      for (const k of c.kv.keys()) if (!["color", "from", "at", "reach", "power", "beam", "through", "to"].includes(k)) throw new ArtError(`line ${r.line}: light has no "${k}="`, { hint: say });
      if (!lit.has(kind)) { lit.add(kind); lights = lights.filter((q) => q.kind !== kind); } else if (kind === "key" || kind === "fill") throw new ArtError(`line ${r.line}: there is one ${kind} light`, { hint: "more colors: light rim, light lamp" });
      const num = (k: string, d: number, hi: number) => { const v = Number(c.kv.get(k) ?? d); if (!(v >= 0 && v <= hi)) throw new ArtError(`line ${r.line}: ${k} must be a number from 0 to ${hi}`); return v; }, from = c.kv.get("from"), color = c.kv.get("color");
      if (!color && kind !== "key") throw new ArtError(`line ${r.line}: a ${kind} light needs color=`, { hint: say });
      const dir: V3 | undefined = from ? (from.startsWith("(") ? vec(from, "from") : (([x, y]) => (kind === "rim" ? [x * 0.95, -y * 0.95, -0.3] : [x * 0.72, -y * 0.72, 0.55]) as V3)(lightDir(from))) : kind === "rim" ? [0.75, 0.6, -0.3] : kind === "sun" ? [-0.6, 0.7, 0.3] : undefined;
      let at: SLight["at"], rule: SLight["rule"]; const thr = c.kv.get("through"), to = c.kv.get("to"); if (thr || to) { if (kind !== "sun" || !thr || !to || from) throw new ArtError(`line ${r.line}: light sun color= through=WINDOW to=NAME.top: it comes in by that opening and lands there (in place of from=)`); rule = { line: r.line, through: thr, to }; } if (kind === "lamp") { const v = c.kv.get("at"); if (!v) throw new ArtError(`line ${r.line}: a lamp needs at=`, { hint: say }); const q = v.replace(/[()]/g, "").split(",").map((t) => t.trim()); if (/^[a-z_]\w*\./i.test(q[0])) { at = { v: [0, 0, 0] }; rule = { line: r.line, at: q.join(",") }; } else if (/^[a-z_]/i.test(q[0])) { const j = q[0].toLowerCase(); if (!joints.some((k) => k.name === j)) throw new ArtError(`line ${r.line}: there is no joint "${j}"`, { suggestions: suggest(j, joints.map((k) => k.name)) }); at = { joint: j, v: q.length > 1 ? vec(q.slice(1).join(","), "at") : [0, 0, 0] }; } else at = { v: vec(v, "at") }; }
      lights.push({ kind: kind as SLight["kind"], ...(color ? { color } : {}), ...(dir ? { dir } : {}), ...(at ? { at } : {}), power: num("power", 1, 3), reach: num("reach", 40, 400), ...(kind === "sun" ? { beam: num("beam", 0, 1) } : {}), ...(rule ? { rule } : {}) });
    } else if (word === "drop") {
      for (const n of r.text.trim().split(/[\s,]+/).slice(1)) { const q = resolve(parts, n), left = dropped(parts, joints, q.name); parts.splice(0, parts.length, ...left.parts); joints.splice(0, joints.length, ...left.joints); if (open && !parts.some((p) => p.name === open)) open = undefined; } cur = null;
    } else if (word === "group" && /^\s*group\s+(none|end)\s*$/i.test(r.text)) { open = undefined; cur = null;
    } else if (word === "part" || word === "group") {
      const G = word === "group"; if (G) block = true; const marks = { float: /\sfloat(?=\s|$)/i.test(r.text), pierce: /\spierce(?=\s|$)/i.test(r.text) }; if (marks.float || marks.pierce) r = { ...r, text: r.text.replace(/^(\s*\w+\s+\S+)(.*)$/, (_, a: string, b: string) => a + b.replace(/\s(float|pierce)(?=\s|$)/gi, "")) }; const mark = (p: SPart) => { for (const k of ["float", "pierce"] as const) if (marks[k]) p[k] = true; if (tied) p.join = tied[1]?.toLowerCase() ?? ""; }, tied = /\sjoin(?:=(\S+))?(?=\s|$)/i.exec(r.text); if (tied) r = { ...r, text: r.text.replace(tied[0], "") };
      const pc = /\b(in|at|turn|like|on|against|below|align|beside|before|along|gap|spot)=/.test(r.text) ? toCommand(tokenize(r.text), r.line, r.text) : null, name = r.text.trim().split(/\s+/)[1]?.toLowerCase(); if (!name) throw new ArtError(`line ${r.line}: ${word} needs a name`);
      const before = parts.find((p) => p.name === name), said0 = pc?.kv.get("in")?.toLowerCase(), home0 = said0 === "none" ? undefined : said0 ? resolve(parts, said0).name : G ? before?.in : open ?? before?.in;
      if (before && !!before.group !== G) throw new ArtError(`line ${r.line}: ${name} is already a ${before.group ? "group" : "part"}`, { hint: "every part and group has a name of its own" });
      if (now.has(name) && now.get(name) !== home0) throw new ArtError(`line ${r.line}: ${name} was just written${now.get(name) ? ` in ${now.get(name)}` : ""}: two parts can't have one name`, { hint: `call this one ${home0 ? `${home0}_` : ""}${name}` }); now.set(name, home0);
      if (G) { open = name; cur = null; const g: SPart = { ...(before ?? { name, lines: [] }), group: true, ...(home0 ? { in: home0 } : {}) }; mark(g); if (!home0) delete g.in; if (before) parts[parts.indexOf(before)] = g; else parts.push(g); if (!pc || [...pc.kv.keys()].every((k) => k === "in")) continue; }
      cur = G ? parts.find((p) => p.name === name)! : { name, lines: [], ...(home0 ? { in: home0 } : {}) }; mark(cur);
      if (pc && [...pc.kv.keys()].some((k) => k !== "in")) { // a piece: modeled around its own foot, then stood somewhere and turned
        for (const k of pc.kv.keys()) if (!["in", "at", "turn", "like", ...PLACED].includes(k)) throw new ArtError(`line ${r.line}: ${word} has no "${k}="`, { hint: "part NAME at=(x,y,z) [turn=DEGREES] [like=OTHER_PART], or said by what it stands at: on=, against=WALL[,WALL], below=WINDOW, beside=, before=, along=, spot=, gap= (help places)" });
        const said = PLACED.some((k) => pc.kv.has(k)); if (said && ![...PLACED.slice(0, 6), "at"].some((k) => pc.kv.has(k))) throw new ArtError(`line ${r.line}: ${[...pc.kv.keys()].join(", ")} need something to refer to: on=, against=, below=, beside= or before=`);
        const at = pc.kv.get("at"), like = pc.kv.get("like")?.toLowerCase(), deg = Number(pc.kv.get("turn") ?? 0); if (!at && !said && !before?.loc) throw new ArtError(`line ${r.line}: a placed ${word} needs at=(x,y,z), where its own (0,0,0) stands`); if (!Number.isFinite(deg)) throw new ArtError(`line ${r.line}: turn is in degrees`);
        if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new ArtError(`line ${r.line}: "${name}" can't be the name of a placed part`); if (!joints.length) put({ name: "root", p: [0, 0, 0], side: 0 }, r.line);
        const oldPiece = parts.find((p) => p.name === name)?.piece; if (joints.some((j) => j.name === name) && oldPiece !== name) throw new ArtError(`line ${r.line}: there is already a joint "${name}"`);
        const spot: V3 = said ? [0, 0, 0] : at ? vec(at, `line ${r.line}: at`) : before!.loc!.v; put({ name, p: spot, parent: joints[0].name === name ? undefined : joints[0].name, side: 0, ...(deg ? { turned: deg } : {}) }, r.line); cur.piece = name; if (said) { cur.rule = { text: r.text.trim().replace(/\s+(in|like)=\S+/gi, ""), line: r.line }; delete cur.loc; } else { cur.loc = { v: spot, deg }; delete cur.rule; }
        if (like && G) { const o = resolve(parts, like); if (!o.group) throw new ArtError(`line ${r.line}: ${like} is a part; a group copies a group`); if (o.name === name || inside(parts, o.name).some((i) => parts[i].name === name)) throw new ArtError(`line ${r.line}: ${name} lies inside ${like}`); for (const i of inside(parts, name).reverse()) { const left = dropped(parts, joints, parts[i].name); parts.splice(0, parts.length, ...left.parts); joints.splice(0, joints.length, ...left.joints); } const two = copyGroup(parts, joints, o.name, name, r.line); parts.push(...two.parts); joints.push(...two.joints); }
        else if (like) { const o = parts.find((p) => p.name === like); if (!o) throw new ArtError(`line ${r.line}: there is no part "${like}" before this one`, { suggestions: suggest(like, parts.map((p) => p.name)) }); cur.lines = o.lines.map((q) => ({ ...q })); }
      }
      if (G) { cur = null; continue; }
      const i = parts.findIndex((p) => p.name === name); if (i < 0) parts.push(cur); else parts[i] = cur;
    } else {
      if (!isSculptLine(r.text)) throw new ArtError(`line ${r.line}: "${r.text.slice(0, 48)}" is not a sculpt line`, { hint: LINE });
      if (!cur) { if (open && block) throw new ArtError(`line ${r.line}: a group holds parts, not lines: write \`part NAME\` before this line`); cur = { name: "body", lines: [] }; const i = parts.findIndex((p) => p.name === "body"); if (i < 0) parts.push(cur); else parts[i] = cur; }
      cur.lines.push({ text: r.text, line: r.line });
    }
  }
  if (!joints.length) joints.push({ name: "root", p: [0, 0, 0], side: 0 });
  const kept = parts.filter((p) => p.lines.length || (p.group && inside(parts, p.name).some((i) => parts[i].lines.length))), whole = ordered(kept, joints);
  return { joints: whole.joints, parts: whole.parts, ...(lights.length ? { lights } : {}) };
}

/** n points at even distances on a smooth curve through the given ones. */
function along(p: V3[], n: number): V3[] {
  const c: V3[] = []; for (let i = 0; i + 1 < p.length; i++) for (let k = 0; k < 16; k++) { const t = k / 16, a = p[Math.max(0, i - 1)], b = p[i], d = p[i + 1], e = p[Math.min(p.length - 1, i + 2)]; c.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t ** 3)) as V3); }
  c.push(p[p.length - 1]); const L = [0]; for (let i = 1; i < c.length; i++) L.push(L[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1], c[i][2] - c[i - 1][2]));
  return Array.from({ length: n }, (_, i) => { const w = (L[L.length - 1] * i) / (n - 1); let k = 1; while (k < c.length - 1 && L[k] < w) k++; const t = (w - L[k - 1]) / (L[k] - L[k - 1] || 1); return [0, 1, 2].map((j) => +(c[k - 1][j] + (c[k][j] - c[k - 1][j]) * t).toFixed(2)) as V3; });
}
/** NAME* is every joint of a chain, or of all chains of a ring: one list per chain and side. */
function starred(s: Sculpt, n: string): SJoint[][] {
  const by = (q: string) => s.joints.filter((j) => j.name === q)[0], L = chainsOf(s.joints, n.toLowerCase()).flatMap((c) => (by(c[0]) ? [c.map(by)] : [c.map((q) => by(q + "_l")), c.map((q) => by(q + "_r"))]));
  if (!L.length) throw new ArtError(`there is no chain "${n}"`, { hint: "chain NAME ... makes NAME1, NAME2 ...; NAME* means all of them" }); return L;
}
function jointsNamed(s: Sculpt, n: string): SJoint[] {
  if (n.includes("*")) return starred(s, n).flat();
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
    const m = /^([a-z_][a-z0-9_]*(?:\*(?:\d+|_[lr])?)?)\.(move|to)=(.+)$/i.exec(w);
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

/** The pose an animation passes through at a frame: "walk@3". What only springs and lamps did is left out. */
export function passing(s: Sculpt, all: Record<string, SAnim>, name: string, line: number): SPose | null {
  const r = frameRef(name); if (!r) return null; const a = all[r[0]]; if (!a) throw new ArtError(`line ${line}: there is no animation "${r[0]}"`, { suggestions: Object.keys(all) }); if (r[1] >= a.frames) throw new ArtError(`line ${line}: ${r[0]} has frames 0 to ${a.frames - 1}`); const p = structuredClone(sculptAt(s, a, r[1])); delete p.dir; delete p.lamps; delete p.light; return p;
}
export function parseSAnim(c: Command, s: Sculpt, poses: Record<string, SPose>, old?: SAnim, all: Record<string, SAnim> = {}): SAnim {
  const num = (v: string | undefined, d: number, what: string, lo: number, hi: number) => { const q = v === undefined ? d : Number(v); if (!(q >= lo && q <= hi)) throw new ArtError(`${what} must be a number from ${lo} to ${hi}, got "${v}"`); return q; };
  const mode = (c.kv.get("mode") ?? old?.mode ?? "loop") as SAnim["mode"];
  if (!["loop", "once", "pingpong"].includes(mode)) throw new ArtError(`mode must be loop, once or pingpong, not "${mode}"`);
  const a: SAnim = { frames: Math.round(num(c.kv.get("frames"), old?.frames ?? 8, "frames", 2, 64)), fps: num(c.kv.get("fps"), old?.fps ?? 10, "fps", 1, 50), mode, keys: [], waves: [] };
  const rules: Drive[] = [], tweens: Tween[] = [], held: [number, number][] = [];
  for (const r of c.rows ?? []) {
    const w = toCommand(tokenize(r.text), r.line, r.text);
    if (w.verb === "tween") { const l = parseTween(w, r.line, a.frames, a.fps, tweens, (q) => jointsNamed(s, q).map((j) => j.name), false); tweens.push(...l); rules.push(...l); continue; }
    if (RULES[w.verb]) { rules.push(...parseRule(w, r.line, s, mode, a.frames)); continue; }
    if (w.verb === "spin") { a.spin = num(w.pos[0], 360, "spin", -3600, 3600); continue; }
    if (w.verb === "lag") throw new ArtError(`line ${r.line}: a sculpt has no lag line`, { hint: "wave [joints] ... lag=0.1 swings each joint a bit later than the one before" });
    if (w.verb === "wave") {
      for (const k of w.kv.keys()) if (!["amp", "move", "lag", "cycles", "phase"].includes(k)) throw new ArtError(`line ${r.line}: wave has no "${k}="`, { hint: "it takes amp, move, lag, cycles, phase" });
      const js = splitList(w.pos[0] ?? "").map((q) => q.trim()).filter(Boolean); if (!js.length) throw new ArtError(`line ${r.line}: wave needs [joints]`);
      const cycles = num(w.kv.get("cycles"), 1, "cycles", 0, 32); if (mode === "loop" && cycles % 1) throw new ArtError(`line ${r.line}: in a loop cycles must be a whole number, or the end doesn't meet the start`);
      const base = { amp: w.kv.has("amp") ? vec(w.kv.get("amp")!, "amp", true) : w.kv.has("move") ? ([0, 0, 0] as V3) : ([6, 0, 0] as V3), ...(w.kv.has("move") ? { move: vec(w.kv.get("move")!, "move") } : {}), lag: num(w.kv.get("lag"), 0.1, "lag", -1, 1), cycles, phase: num(w.kv.get("phase"), 0, "phase", -1, 1) };
      if (js.some((j) => j.includes("*"))) { if (js.length > 1) throw new ArtError(`line ${r.line}: give NAME* alone in a wave`); const L = starred(s, js[0]); L.forEach((l, k) => a.waves.push({ ...base, joints: l.map((j) => j.name), phase: base.phase + (L.length > 2 ? ((k * 0.382) % 1) : 0) })); continue; } // the arms of a ring don't move in step
      const lists = js.map((j) => jointsNamed(s, j)), waves: SWave[] = lists.some((l) => l.length > 1) ? [0, 1].map((k) => ({ ...base, joints: lists.map((l) => (l[k] ?? l[0]).name) })) : [{ ...base, joints: lists.map((l) => l[0].name) }];
      a.waves.push(...waves); continue;
    }
    const f = Number(w.verb);
    if (!Number.isInteger(f) || f < 0 || f >= a.frames) throw new ArtError(`line ${r.line}: a key starts with its frame, 0 to ${a.frames - 1}; got "${w.verb}"`, { hint: `FRAME POSE [swap] [JOINT=... ...], wave [joints] ..., spin 360, or a motion rule: ${Object.keys(RULES).join(", ")} (help motion)` });
    if (a.keys.some((k) => k.f === f)) throw new ArtError(`line ${r.line}: frame ${f} has two keys`);
    const ease = w.kv.get("ease"); w.kv.delete("ease"); if (ease) easeOf(ease);
    const hold = w.kv.has("hold") ? num(w.kv.get("hold"), 0, `line ${r.line}: hold`, 1, a.frames - 1 - f) : 0; w.kv.delete("hold");
    const swap = w.pos.includes("swap"); w.pos = w.pos.filter((q) => q !== "swap");
    const name = w.pos[0] && !w.pos[0].includes("=") ? w.pos.shift()!.toLowerCase() : "rest"; let p = name === "rest" ? stillPose() : passing(s, all, name, r.line) ?? poses[name];
    if (!p) throw new ArtError(`line ${r.line}: there is no pose "${name}"`, { suggestions: Object.keys(poses), hint: `poses: rest, ${Object.keys(poses).join(", ") || "(none yet)"}` });
    if (swap) p = swapSides(s, p);
    a.keys.push({ f, pose: parseSPose(w, w.pos, s, poses, p) ?? p, ...(ease && ease !== "smooth" ? { ease } : {}) });
    if (hold) { const k = a.keys[a.keys.length - 1], end = f + Math.round(hold); if (a.keys.some((q) => q !== k && q.f > f && q.f <= end)) throw new ArtError(`line ${r.line}: hold=${hold} runs into the next key`); a.keys.push({ f: end, pose: k.pose, ...(k.ease ? { ease: k.ease } : {}) }); k.ease = "linear"; held.push([f, end]); }
  }
  if (tweens.some((d) => d.joints[0] === LAMP) && !rules.some((d) => d.k === "lamp")) throw new ArtError("tween lamp changes the lamp of this animation: give it a line `lamp at=JOINT reach=N` too");
  a.keys.sort((x, y) => x.f - y.f); for (const [p, q] of held) if (a.keys.some((k) => k.f > p && k.f < q)) throw new ArtError(`the key at frame ${p} is held until ${q}, but another key lies between`); if (rules.length) a.drives = rules; return a;
}

/** Motion rules and what each one takes. */
export const RULES: Record<string, { keys: string[]; say: string }> = {
  step: { keys: ["stride", "lift", "duty", "phase", "lag", "cycles", "dir"], say: "step [FOOT,FOOT] stride=N lift=N lag=0.5" },
  spring: { keys: ["stiff", "damp", "gravity", "pin", "floor"], say: "spring [JOINTS or NAME*] stiff=0..1 damp=0..1 gravity=N [pin=JOINT] [floor=Y]" },
  noise: { keys: ["amp", "move", "speed", "seed"], say: "noise [JOINTS] amp=(swing,out,twist) speed=N" },
  pulse: { keys: ["amp", "cycles", "lag", "phase"], say: "pulse [JOINTS] amp=0.06 or (x,y,z)" },
  delay: { keys: ["by"], say: "delay [CHEST,SHOULDER,ELBOW,HAND] by=0.5: each joint of the list does its keyed move that many frames later than the one before" },
  flex: { keys: ["by"], say: "flex [ELBOW,KNEE] by=0.2" },
  turn: { keys: ["turns", "axis", "phase"], say: "turn [JOINT] turns=N axis=z|x|y" },
  drive: { keys: ["from", "ratio", "axis"], say: "drive [JOINT] from=JOINT ratio=-0.5 axis=z" },
  aim: { keys: ["at", "along", "amount", "max"], say: "aim [JOINT] at=JOINT or (x,y,z) [along=(x,y,z)] [amount=1] [max=DEG]" },
  hold: { keys: ["at"], say: "hold [HAND] at=JOINT or (JOINT,dx,dy,dz)" },
  slide: { keys: ["along", "rod"], say: "slide [JOINT] along=(x,y,z) rod=JOINT" },
  lamp: { keys: ["at", "power", "reach", "flicker", "seed", "color"], say: "lamp at=JOINT or (x,y,z) reach=N power=1 [flicker=0..1] [color=COLOR]" },
  light: { keys: ["from", "to", "orbit", "flicker", "seed"], say: "light from=DIRECTION [to=DIRECTION] [orbit=360] [flicker=0..1]" },
};
function parseRule(w: Command, line: number, s: Sculpt, mode: string, frames: number): Drive[] {
  const k = w.verb, R = RULES[k], bad = (m: string): never => { throw new ArtError(`line ${line}: ${m}`, { hint: R.say }); };
  for (const q of w.kv.keys()) if (!R.keys.includes(q)) bad(`${k} has no "${q}="`);
  const num = (n: string, d: number, lo: number, hi: number) => { const v = Number(w.kv.get(n) ?? d); if (!(v >= lo && v <= hi)) bad(`${n} must be a number from ${lo} to ${hi}, got "${w.kv.get(n)}"`); return v; };
  const whole = (n: string, d: number, lo: number, hi: number) => { const v = num(n, d, lo, hi); if (mode === "loop" && v % 1) bad(`in a loop ${n} must be a whole number, or the end doesn't meet the start`); return v; };
  const v3 = (n: string, d: V3, one = false) => (w.kv.has(n) ? vec(w.kv.get(n)!, `line ${line}: ${n}`, one) : d), one = (n: string) => { const q = jointsNamed(s, w.kv.get(n) ?? bad(`${k} needs ${n}=`)); if (q.length !== 1) bad(`${n}= means one joint; "${w.kv.get(n)}" is ${q.map((j) => j.name).join(" and ")}`); return q[0].name; };
  const point = (): At => { const v = w.kv.get("at") ?? bad(`${k} needs at=`), q = v.replace(/[()]/g, "").split(",").map((x) => x.trim()); if (/^[a-z_]/i.test(q[0])) { const j = jointsNamed(s, q[0]); if (j.length !== 1) bad(`at= means one joint; "${q[0]}" is ${j.map((x) => x.name).join(" and ")}`); return { joint: j[0].name, v: q.length > 1 ? vec(q.slice(1).join(","), "at") : [0, 0, 0] }; } return { v: vec(v, `line ${line}: at`) }; };
  const words = w.pos.length ? (w.pos[0].startsWith("[") ? splitList(w.pos[0]) : w.pos).map((q) => q.trim()).filter(Boolean) : [];
  const joints = [...new Set(words.flatMap((q) => jointsNamed(s, q).map((j) => j.name)))], seed = num("seed", 1, 0, 9999), cyc = () => whole("cycles", 1, 1, 32);
  if (!joints.length && k !== "lamp" && k !== "light") bad(`${k} needs [joints]`);
  const J = (n: string) => s.joints.find((q) => q.name === n)!;
  if (k === "step") {
    for (const j of joints) if (!J(j).parent || !J(J(j).parent!).parent) bad(`${j} needs two joints above it (hip, knee, foot)`);
    const stride = num("stride", 0, 0.5, 200), legs = joints.map((j) => { let l = 0, q = J(j); for (let i = 0; i < 2; i++) { const u = J(q.parent!); l += Math.hypot(...q.p.map((v, n) => v - u.p[n])); q = u; } return l; });
    if (stride > 1.7 * Math.min(...legs)) bad(`stride=${stride} is more than these legs reach (${Math.min(...legs).toFixed(0)} px long from hip to foot)`);
    return [{ k, joints, stride, lift: num("lift", stride * 0.3, 0, 100), duty: num("duty", 0.6, 0.1, 0.95), phase: num("phase", 0, -1, 1), lag: num("lag", joints.length > 1 ? 1 / joints.length : 0, -1, 1), cycles: cyc(), dir: v3("dir", [1, 0, 0]) }];
  }
  if (k === "spring") { if (!joints.some((j) => s.joints.some((q) => q.parent === j))) bad("a spring needs a joint with another one after it: the bone between them swings");
    if (w.kv.has("pin")) { const p = one("pin"), end = J(joints[joints.length - 1]); if (p === end.name) bad("pin= is the OTHER thing the end is tied to, not the chain itself"); }
    const g = w.kv.get("gravity"), G: V3 = g === undefined ? [0, w.kv.has("pin") ? -0.5 : 0, 0] : g.startsWith("(") ? vec(g, "gravity") : [0, -num("gravity", 0, -10, 10), 0];
    return [{ k, joints, stiff: num("stiff", w.kv.has("pin") ? 0 : 0.4, 0, 1), damp: num("damp", 0.3, 0, 1), gravity: G, ...(w.kv.has("pin") ? { pin: one("pin") } : {}), ...(w.kv.has("floor") ? { floor: num("floor", 0, -200, 200) } : {}) }]; }
  if (k === "noise") return [{ k, joints, amp: v3("amp", w.kv.has("move") ? [0, 0, 0] : [4, 0, 0], true), ...(w.kv.has("move") ? { move: v3("move", [0, 0, 0]) } : {}), speed: num("speed", 2, 1, Math.max(1, Math.floor(frames / 3))), seed }];
  if (k === "pulse") { const a = w.kv.get("amp"), v = a?.startsWith("(") ? v3("amp", [0, 0, 0]) : ([1, 1, 1].map((q) => q * num("amp", 0.06, -0.9, 3)) as V3); return [{ k, joints, amp: v, cycles: cyc(), lag: num("lag", 0, -1, 1), phase: num("phase", 0, -1, 1) }]; }
  if (k === "delay") { const by = num("by", 0.5, 0.1, 8), pair = words.map((q) => jointsNamed(s, q)); return pair.some((q) => q.length > 1) ? [0, 1].map((i) => ({ k: "delay" as const, joints: pair.map((q) => (q[i] ?? q[0]).name), by })) : [{ k, joints, by }]; }
  if (k === "flex") return [{ k, joints, by: num("by", 0.2, -1, 1) }];
  const axis = w.kv.get("axis") ?? "z"; if (!/^[xyz]$/.test(axis)) bad("axis is x, y or z (z = the way a wheel turns in the side view)");
  if (k === "turn") return [{ k, joints, turns: whole("turns", 1, -32, 32), axis, phase: num("phase", 0, -1, 1) }];
  if (k === "drive") return [{ k, joints, from: one("from"), ratio: num("ratio", -1, -50, 50), axis }];
  if (k === "aim") return [{ k, joints, at: point(), ...(w.kv.has("along") ? { along: v3("along", [1, 0, 0]) } : {}), amount: num("amount", 1, 0, 1), max: num("max", 180, 1, 180) }];
  if (k === "hold") { for (const j of joints) if (!J(j).parent || !J(J(j).parent!).parent) bad(`${j} needs two joints above it (shoulder, elbow, hand); one bone alone: aim`); return [{ k, joints, at: point() }]; }
  if (k === "slide") return [{ k, joints, along: v3("along", [0, 1, 0]), rod: one("rod") }];
  if (k === "lamp") return [{ k, joints: [], at: point(), power: num("power", 1, 0, 3), reach: num("reach", 40, 2, 400), flicker: num("flicker", 0, 0, 1), seed, ...(w.kv.has("color") ? { color: w.kv.get("color")! } : {}) }];
  const way = (n: string, d: V3): V3 => { const v = w.kv.get(n); if (!v) return d; if (v.startsWith("(")) return vec(v, n); const [x, y] = lightDir(v); return [x * 0.72, -y * 0.72, 0.55]; }, from = way("from", [-0.51, 0.51, 0.55]);
  return [{ k: "light", joints: [], from, to: way("to", from), orbit: whole("orbit", 0, -3600, 3600), flicker: num("flicker", 0, 0, 1), seed }];
}
export const speedNote = (a: SAnim): string => { const v = groundSpeed(a); return v ? `; feet stand still when the game moves it ${v} px per second` : ""; };
