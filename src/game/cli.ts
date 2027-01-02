// ai-game-toolkit game ...: the same tools as over MCP, for those who work in a shell.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ArtError, suggest } from "../core/errors.js";
import * as G from "./tools.js";

const VERBS = ["new", "play", "look", "check", "solve", "brute", "playtest", "lag", "tune", "serve", "host", "build"], KEYS = ["script", "test", "seed", "level", "out", "show", "at", "yaw", "pitch", "around", "size", "secs", "only", "port", "set", "sweep", "measure", "seeds", "most", "width", "height", "client", "focus", "of", "moves", "goal", "same", "deep", "never", "best", "without", "long", "cores", "who", "do", "expect", "felt", "took", "session", "keep"], FLAGS = ["no-marks", "no-picture", "anew", "begin", "end"];
const num = (k: string, v?: string) => { if (v === undefined) return undefined; const n = Number(v); if (v.trim() === "" || !Number.isFinite(n)) throw new ArtError(`--${k} needs a number, not "${v}"`); return n; }, nums = (k: string, v: string) => v.split(",").map((q) => num(k, q)!);
const pair = (k: string, v: string): [string, string] => { const i = v.indexOf("="); if (i < 1) throw new ArtError(`--${k} NAME=VALUE`); return [v.slice(0, i), v.slice(i + 1)]; };

export async function gameCli(argv: string[]): Promise<number | undefined> {
  const [verb, ...rest] = argv; if (!VERBS.includes(verb)) throw new ArtError(verb ? `there is no "game ${verb}"` : "game what?", { suggestions: verb ? suggest(verb, VERBS) : VERBS, hint: "ai-game-toolkit help engine" });
  const pos: string[] = [], o = new Map<string, string[]>(); for (let i = 0; i < rest.length; i++) { const a = rest[i]; if (!a.startsWith("--")) { pos.push(a); continue; } const [k] = a.slice(2).split("=", 1); if (FLAGS.includes(k)) { o.set(k, ["true"]); continue; } if (!KEYS.includes(k)) throw new ArtError(`unknown option ${a}`, { suggestions: suggest(k, [...KEYS, ...FLAGS]).map((q) => `--${q}`) }); const v = a.includes("=") ? a.slice(a.indexOf("=") + 1) : rest[++i]; if (v === undefined) throw new ArtError(`--${k} needs a value`); o.set(k, [...(o.get(k) ?? []), v]); }
  const s = (k: string) => o.get(k)?.at(-1), n = (k: string) => num(k, s(k)); const file = pos.find((p) => p === "-" || p.endsWith(".play")), path = pos.find((p) => p !== file) ?? "."; const script = file ? readFileSync(file === "-" ? 0 : file, "utf8") : (s("script")?.includes("\n") ? s("script") : s("script")?.replace(/\s*;\s*/g, "\n")), base = { path, script, test: s("test"), seed: n("seed"), level: s("level"), most: n("most"), width: n("width"), height: n("height"), marks: !o.has("no-marks") };
  if (verb === "new") { if (!pos.length) throw new ArtError("game new DIR"); const c = s("client"); console.log(G.create(pos[0], c ? (c === "none" ? [] : c.split(",")) : [])); return 0; }
  if (verb === "host") { const r = await G.host(resolve(path), n("port") ?? 8080, n("most") ?? 8); void r; console.log("(Ctrl+C ends it)"); return undefined; }
  if (verb === "serve") { const r = await G.serve(resolve(path), n("port") ?? 0); console.log(`${r.url}   (Ctrl+C ends it; reload the page to see a change)`); return undefined; }
  let r: G.Out; try {
    if (verb === "play") r = await G.play(base); else if (verb === "look") { const a = s("around"); r = await G.look({ ...base, show: s("show"), at: s("at") ? nums("at", s("at")!) : undefined, yaw: n("yaw"), pitch: n("pitch"), around: a && /^-?[\d.]+,/.test(a) ? nums("around", a) : a, size: n("size"), focus: s("focus"), of: s("of"), secs: n("secs") }); }
    else if (verb === "solve") r = await G.solve({ path, seed: base.seed, level: base.level, script, secs: n("secs"), deep: n("deep"), goal: s("goal"), same: s("same"), moves: (o.get("moves") ?? []).flatMap((q) => q.split(/\s*\|\|\s*/)) });
    else if (verb === "brute") r = await G.brute({ path, seed: base.seed, level: base.level, script, test: base.test, secs: n("secs"), goal: s("goal"), never: o.get("never"), best: s("best"), without: o.get("without"), long: n("long"), cores: n("cores"), keep: o.has("keep"), anew: o.has("anew") });
    else if (verb === "playtest") r = await G.playtest({ ...base, who: s("who"), do: s("do"), goal: s("goal"), expect: s("expect"), felt: s("felt"), took: s("took"), session: s("session"), begin: o.has("begin"), end: o.has("end"), keep: s("keep"), picture: !o.has("no-picture") });
    else if (verb === "check") r = await G.check({ path, seed: base.seed, secs: n("secs"), only: s("only") }); else if (verb === "lag") r = await G.lag({ ...base, secs: n("secs"), picture: !o.has("no-picture") });
    else if (verb === "build") r = await G.web({ path, out: s("out") }); else r = await G.tune({ ...base, set: o.has("set") ? Object.fromEntries(o.get("set")!.map((q) => { const [k, v] = pair("set", q); return [k, v === "null" ? null : num("set", v)!]; })) : undefined, sweep: o.has("sweep") ? Object.fromEntries(o.get("sweep")!.map((q) => { const [k, v] = pair("sweep", q); return [k, nums("sweep", v)]; })) : undefined, measure: o.get("measure"), seeds: n("seeds") });
  } finally { G.closeBrowser(); }
  console.log(r.text); if (r.shots?.length) { const dir = s("out") ?? "."; mkdirSync(dir, { recursive: true }); for (const q of r.shots) { if (q.text) console.log(q.text); const f = join(dir, `${q.name.replace(/[^\w.-]+/g, "_")}.png`); writeFileSync(f, q.png); console.log(f); } } return r.ok ? 0 : 1;
}
