// From an idea to the game in one step: `ai-game-toolkit init` looks at the project, writes down where art
// lives and what the engine wants, and tells AI tools how to reach the server; `ai-game-toolkit build` turns
// every source in the art folder into the files that engine reads, again only when it changed.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, watch, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { ArtError } from "./core/errors.js";
import { adviceFor } from "./perception/creature.js";
import { bodiesOf, Body, twins } from "./perception/design.js";
import { bundle, BundleOptions, isTarget, Target, TARGETS } from "./render/targets.js";
import { lineupSheet } from "./render/views.js";
import { render } from "./core/render.js";
import { Session } from "./session.js";

/** What the package, its command and its server are called. Up to v0.65 it was "artsystem": that command, the config file and the names of the runtime files are still so, for projects that use them. */
export const NAME = "ai-game-toolkit";
export const CONFIG = "artsystem.json";
export type Options = Omit<BundleOptions, "dir" | "name">;
/** artsystem.json. Folders are relative to it; `files` changes options for single sources by name. */
export interface Config extends Options { art: string; out: string; files?: Record<string, Options> }

const read = (p: string) => { try { return readFileSync(p, "utf8"); } catch { return ""; } };
/** What the folder is, from the files that engines put there. */
export function detect(dir: string): { target: Target; out: string; why: string } {
  const has = (f: string) => existsSync(join(dir, f)), names = existsSync(dir) ? readdirSync(dir) : [];
  if (has("project.godot")) return { target: "godot", out: "art_out", why: "project.godot" };
  if (has("Assets") && has("ProjectSettings")) return { target: "unity", out: "Assets/Art", why: "Assets and ProjectSettings" };
  const yyp = names.find((n) => n.endsWith(".yyp")); if (yyp) return { target: "gamemaker", out: "art_out", why: yyp };
  const gradle = names.filter((n) => /\.gradle(\.kts)?$|^gradle\.properties$/.test(n)).find((n) => /minecraft|fabric|neoforge/i.test(read(join(dir, n)))); if (gradle || has("pack.mcmeta")) return { target: "minecraft", out: "art_out", why: gradle ?? "pack.mcmeta" };
  const pkg = read(join(dir, "package.json")); if (/"phaser"\s*:/.test(pkg)) return { target: "aseprite", out: has("public") ? "public/art" : "assets/art", why: "phaser in package.json" }; if (/"(pixi\.js|@pixi\/[\w-]+)"\s*:/.test(pkg)) return { target: "pixi", out: has("public") ? "public/art" : "assets/art", why: "pixi.js in package.json" };
  if (has("main.lua") || has("conf.lua")) return { target: "aseprite", out: "assets/art", why: "LÖVE" }; if (/\bbevy\b/.test(read(join(dir, "Cargo.toml")))) return { target: "json", out: "assets/art", why: "bevy in Cargo.toml" };
  if (names.some((n) => /\.(tmx|tiled-project)$/.test(n))) return { target: "tiled", out: "art_out", why: "a Tiled project" };
  if (has("index.html") || pkg) return { target: "web", out: has("public") ? "public/art" : "assets/art", why: has("index.html") ? "index.html" : "package.json" };
  return { target: "json", out: "art_out", why: "no engine recognized" };
}
/** The nearest artsystem.json upward, checked. */
export function config(from = "."): { dir: string; cfg: Config } | null {
  for (let d = resolve(from); ; d = dirname(d)) {
    const p = join(d, CONFIG); if (existsSync(p)) {
      let c: Config; try { c = JSON.parse(readFileSync(p, "utf8")); } catch (e) { throw new ArtError(`${p} is not valid JSON: ${(e as Error).message}`); }
      for (const o of [c, ...Object.values(c.files ?? {})]) if (o.target !== undefined && !isTarget(o.target)) throw new ArtError(`${p}: there is no target "${o.target}"`, { suggestions: Object.keys(TARGETS) });
      if (typeof c.art !== "string" || typeof c.out !== "string") throw new ArtError(`${p} needs "art" and "out" (folders)`); return { dir: d, cfg: c };
    }
    if (dirname(d) === d) return null;
  }
}

const CLI = () => fileURLToPath(new URL("./cli.js", import.meta.url));
/** How to start the server from a project: by name when it is installed there, else by path. */
export const serverEntry = (dir: string) => (existsSync(join(dir, "node_modules", NAME)) ? { command: "npx", args: [NAME, "mcp"] } : { command: "node", args: [CLI(), "mcp"] });
export const CLIENTS: Record<string, { file: string; key: string }> = { claude: { file: ".mcp.json", key: "mcpServers" }, cursor: { file: ".cursor/mcp.json", key: "mcpServers" }, vscode: { file: ".vscode/mcp.json", key: "servers" }, gemini: { file: ".gemini/settings.json", key: "mcpServers" } };

const GUIDE = (c: Config) => `# Art in this project

Sources live in this folder, one per picture: \`NAME.art\` (ArtScript) or \`NAME.art.json\` (a saved
project). \`ai-game-toolkit build\` turns them into ${c.target} files in \`${c.out}/\`. Never edit files there by hand.

With the \`ai-game-toolkit\` MCP server:

0. \`help design\` before every creature, character or set, and \`lineup\` to see what exists already. Write the idea
   down (\`spec idea= shape= focus= values=\`). A new creature gets a new skeleton and stance, never a recolored old one.
1. \`help\` for the subject at hand: \`sculpt\` (creatures), \`small\` (items, tiles), \`motion\`, \`fx\`.
2. \`project_new\`, then \`apply\` with \`view=...\`: draw, look at the returned picture, correct. \`view kind=read\` judges the design: large shapes first.
3. \`critique\`, and \`view kind=anim\` for everything that moves (frames=4 for a quick look).
4. \`project_save path=${c.art}/NAME.art.json\`. Saving here also builds the game's files.

Without it: write \`${c.art}/NAME.art\`, then \`ai-game-toolkit run ${c.art}/NAME.art --view zoom:look.png\` and \`ai-game-toolkit build\`;
\`ai-game-toolkit help design\`, \`--view read:look.png\` and \`ai-game-toolkit lineup\` show the same as above.
Both print advice on what still looks unfinished although nothing failed. Read it before you call a picture done.
`;
export function init(dir: string, o: Options & { art?: string; out?: string; clients?: string[] } = {}): string {
  const root = resolve(dir); mkdirSync(root, { recursive: true }); const f = detect(root), say: string[] = [], at = join(root, CONFIG); if (o.target && !isTarget(o.target)) throw new ArtError(`there is no target "${o.target}"`, { suggestions: Object.keys(TARGETS) });
  for (const k of o.clients ?? []) if (!Object.hasOwn(CLIENTS, k)) throw new ArtError(`unknown client "${k}"`, { suggestions: Object.keys(CLIENTS) });
  let cfg: Config; if (existsSync(at)) { cfg = config(root)!.cfg; say.push(`${CONFIG} exists and stays as it is (${cfg.target ?? "json"} → ${cfg.out}/)`); }
  else { cfg = { art: o.art ?? "art", out: o.out ?? f.out, target: o.target ?? f.target, scale: o.scale ?? 1, maps: !!o.maps, rig: !!o.rig }; writeFileSync(at, JSON.stringify(cfg, null, 2) + "\n"); say.push(`${CONFIG}: ${cfg.target} files go to ${cfg.out}/ (${o.target ? "as asked" : f.why})`); }
  const art = join(root, cfg.art), guide = join(art, "AGENTS.md"); mkdirSync(art, { recursive: true }); if (!existsSync(guide)) { writeFileSync(guide, GUIDE(cfg)); say.push(`${cfg.art}/AGENTS.md: how to make art here, for any AI agent`); }
  if (cfg.target === "godot" && !existsSync(join(art, ".gdignore"))) writeFileSync(join(art, ".gdignore"), ""); // Godot leaves the sources alone
  for (const k of o.clients ?? ["claude"]) {
    const c = CLIENTS[k], p = join(root, c.file); let j: Record<string, any> = {}; if (existsSync(p)) try { j = JSON.parse(readFileSync(p, "utf8")); } catch { say.push(`${c.file} has comments or errors in it, so it was left alone; add under "${c.key}": "${NAME}": ${JSON.stringify(serverEntry(root))}`); continue; }
    const known = [NAME, "artsystem"].find((n) => j[c.key]?.[n]); if (known) { say.push(`${c.file} already knows ${known}`); continue; } j[c.key] = { ...j[c.key], [NAME]: serverEntry(root) }; mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(j, null, 2) + "\n"); say.push(`${c.file}: the ${NAME} MCP server (restart the AI tool to load it)`);
  }
  return `${say.join("\n")}\nnext: make ${cfg.art}/NAME.art or ask the AI to; ai-game-toolkit build [--watch]`;
}

const SOURCE = /\.art(\.json)?$/i, nameOf = (f: string) => basename(f).replace(SOURCE, "");
function sources(dir: string): string[] { return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith(".")).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : SOURCE.test(e.name) ? [join(dir, e.name)] : [])).sort() : []; }
export interface Job { file: string; dir: string; name: string; opt: Options }
export interface Built { file: string; ok: boolean; text: string; files: string[]; fresh?: boolean; /** what still looks unfinished; nothing failed */ advice?: string[]; /** the bodies in it, to compare with those of other sources */ bodies?: Body[]; variant?: string }
/** One source to the files of its target. A script with a failed line builds nothing: half a creature in the game is worse than yesterday's. */
export function buildOne(j: Job): Built {
  try {
    let warn: string[] = [], s: Session; if (/\.json$/i.test(j.file)) s = Session.open(j.file);
    else { s = new Session(); const r = s.apply(readFileSync(j.file, "utf8"), { label: j.file }); if (r.failed) return { file: j.file, ok: false, text: r.text, files: [] }; warn = r.advice.filter((t) => ![...s.doc.nodes.values()].some((n) => n.props.sculpt && (t.startsWith(`${n.name}: `) || t.startsWith(`${n.name} `)))); }
    const b = bundle(s.doc, { ...j.opt, dir: j.dir, name: j.name }); return { file: j.file, ok: true, ...b, advice: [...adviceFor(s.doc), ...warn], bodies: bodiesOf(s.doc).map((q) => ({ ...q, name: q.name === j.name ? q.name : `${j.name}/${q.name}` })), variant: s.doc.spec.variant_of as string | undefined };
  } catch (e) { return { file: j.file, ok: false, text: e instanceof ArtError ? e.format() : `internal error: ${(e as Error).stack ?? e}`, files: [] }; }
}
export const adviceText = (l?: string[]) => (l?.length ? `\n     works, but still looks unfinished:${l.map((t) => `\n     - ${t}`).join("")}` : "");
const MAN = ".artsystem-build.json";
/** Build everything that changed. only = one source (path or name). */
export async function build(from = ".", o: { only?: string; force?: boolean } & Options = {}): Promise<{ ok: boolean; text: string; built: Built[] }> {
  const at = config(from); if (!at) throw new ArtError(`no ${CONFIG} here or above`, { hint: "ai-game-toolkit init" });
  const { dir, cfg } = at, art = resolve(dir, cfg.art), out = resolve(dir, cfg.out), { only, force, ...over } = o; let all = sources(art); const seen = new Map<string, string>();
  for (const f of all) { const k = relative(art, f).replace(SOURCE, ""); if (seen.has(k)) throw new ArtError(`${relative(dir, seen.get(k)!)} and ${relative(dir, f)} would write the same files`, { hint: "keep one of them" }); seen.set(k, f); }
  if (only) { all = all.filter((f) => resolve(only) === f || nameOf(f) === only); if (!all.length) throw new ArtError(`"${only}" is not a source in ${cfg.art}/`, { suggestions: sources(art).map(nameOf) }); }
  if (!all.length) return { ok: true, text: `no .art or .art.json in ${cfg.art}/ yet`, built: [] };
  let man: Record<string, { hash: string; files: string[]; advice?: string[]; bodies?: Body[]; variant?: string }> = {}; try { man = JSON.parse(read(join(out, MAN)) || "{}"); } catch { /* build it all */ }
  const code = statSync(fileURLToPath(import.meta.url)).mtimeMs, jobs: (Job & { hash: string; key: string })[] = [], built: Built[] = [];
  for (const file of all) {
    const key = relative(art, file).split(sep).join("/"), { art: _a, out: _o, files, ...base } = cfg, opt: Options = { ...base, ...files?.[nameOf(file)], ...over }, text = readFileSync(file, "utf8"), h = createHash("sha1").update(text + JSON.stringify(opt) + code);
    for (const m of text.matchAll(/\bfile=(?:"([^"]+)"|(\S+))/g)) h.update(read(m[1] ?? m[2])); const hash = h.digest("hex");
    if (!force && man[key]?.hash === hash && man[key].files.every((f) => existsSync(join(out, f)))) { built.push({ file, ok: true, text: "unchanged", advice: man[key].advice ?? [], files: man[key].files.map((f) => join(out, f)), fresh: true }); continue; }
    jobs.push({ file, dir: dirname(join(out, key)), name: nameOf(file), opt, hash, key });
  }
  // several pictures at once, one thread each
  const queue = [...jobs], done = (j: (typeof jobs)[number], b: Built) => { built.push(b); if (b.ok) man[j.key] = { hash: j.hash, files: b.files.map((f) => relative(out, f)), advice: b.advice, bodies: b.bodies, variant: b.variant }; };
  if (jobs.length < 2) for (const j of jobs) done(j, buildOne(j));
  else await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(1, availableParallelism())) }, async () => { for (let j = queue.shift(); j; j = queue.shift()) { const job = j; done(job, await new Promise<Built>((ok) => { const w = new Worker(new URL("./build-worker.js", import.meta.url), { workerData: { file: job.file, dir: job.dir, name: job.name, opt: job.opt } }); w.once("message", ok); w.once("error", (e) => ok({ file: job.file, ok: false, text: String(e), files: [] })); w.once("exit", (c) => c && ok({ file: job.file, ok: false, text: `worker ended with ${c}`, files: [] })); })); } }));
  if (jobs.length) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, MAN), JSON.stringify(man, null, 1)); }
  // one body in several files: only the project as a whole can show it
  const there = new Set(sources(art).map((f) => relative(art, f).split(sep).join("/"))), same = twins(Object.keys(man).filter((k) => there.has(k)).sort().flatMap((k) => (man[k].bodies ?? []).map((body) => ({ body, variant: man[k].variant, file: k }))));
  for (const b of built) for (const q of man[relative(art, b.file).split(sep).join("/")]?.bodies ?? []) if (same.has(q.name)) b.advice = [`${q.name}: ${same.get(q.name)}`, ...(b.advice ?? [])];
  built.sort((a, b) => (a.file < b.file ? -1 : 1)); const bad = built.filter((b) => !b.ok).length, kept = built.filter((b) => b.fresh).length;
  return { ok: !bad, built, text: [...built.filter((b) => !b.fresh).map((b) => `${b.ok ? "ok  " : "FAIL"} ${relative(dir, b.file)}: ${b.text.split(`${out}${sep}`).join("")}${adviceText(b.advice)}`), ...built.filter((b) => b.fresh && b.advice?.length).map((b) => `     ${relative(dir, b.file)}: unchanged, ${b.advice!.length} points of advice still open (--force shows them)`), `${built.length - bad - kept} built, ${kept} unchanged, ${bad} failed → ${cfg.out}/`].join("\n") };
}
/** All creatures and characters of a project side by side, in color and in black. all = every picture, not only sculpts. */
export function lineup(from = ".", o: { only?: string[]; all?: boolean } = {}): { png: Buffer; text: string } {
  const at = config(from); if (!at) throw new ArtError(`no ${CONFIG} here or above`, { hint: "ai-game-toolkit init, or view kind=read for one picture" }); const art = resolve(at.dir, at.cfg.art), files = sources(art).filter((f) => !o.only?.length || o.only.includes(nameOf(f))), items: Parameters<typeof lineupSheet>[0] = [], bodies: { body: Body; variant?: string }[] = [];
  for (const f of files) { let d; try { if (/\.json$/i.test(f)) d = Session.open(f).doc; else { const s = new Session(); if (s.apply(readFileSync(f, "utf8"), { label: f }).failed) continue; d = s.doc; } } catch { continue; } const B = bodiesOf(d); if (!B.length && !o.all && !o.only?.length) continue;
    const c = render(d).canvas, lut = d.palette.lut(), W = d.canvas.w, H = d.canvas.h, rgba = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) if (c.data[i]) rgba.set(lut.subarray(c.data[i] * 4, c.data[i] * 4 + 4), i * 4); items.push({ name: nameOf(f), w: W, h: H, rgba }); for (const b of B) bodies.push({ body: { ...b, name: b.name === nameOf(f) ? b.name : `${nameOf(f)}/${b.name}` }, variant: d.spec.variant_of as string | undefined }); }
  if (!items.length) throw new ArtError(`no creatures in ${at.cfg.art}/ yet`, { hint: "project_save NAME.art.json there first; all=true takes every picture" });
  const same = [...twins(bodies)].map(([k, t]) => `${k}: ${t}`); return { png: lineupSheet(items).png, text: `${items.length} pictures. Cover the colored row: does every black shape still have its own name? Do sizes, stances and outlines differ as much as the creatures should?${same.length ? `\n${same.join("\n")}` : ""}` };
}
/** Build now and after every save until stopped. */
export async function watchBuild(from: string, say: (t: string) => void, o: Options = {}): Promise<never> {
  const at = config(from); if (!at) throw new ArtError(`no ${CONFIG} here or above`, { hint: "ai-game-toolkit init" }); const art = resolve(at.dir, at.cfg.art); mkdirSync(art, { recursive: true });
  let busy = false, again = false, timer: NodeJS.Timeout | undefined; const go = async () => { if (busy) { again = true; return; } busy = true; try { say((await build(from, o)).text); } catch (e) { say(e instanceof ArtError ? e.format() : String(e)); } busy = false; if (again) { again = false; void go(); } };
  watch(art, { recursive: true }, (_, f) => { if (f && !SOURCE.test(String(f))) return; clearTimeout(timer); timer = setTimeout(go, 120); }); watch(join(at.dir, CONFIG), () => { clearTimeout(timer); timer = setTimeout(go, 120); });
  await go(); say(`watching ${at.cfg.art}/ (Ctrl+C stops)`); return new Promise(() => {});
}
/** A project saved into the art folder goes straight into the game; anywhere else nothing happens. */
export async function builtBySave(path: string): Promise<string> {
  const p = resolve(path), at = SOURCE.test(p) ? config(dirname(p)) : null; if (!at || !(p + sep).startsWith(resolve(at.dir, at.cfg.art) + sep)) return ""; const r = await build(at.dir, { only: p }); return `\n${r.text}`;
}
