// The folder of a game: what it holds, what a browser needs of it, and how it becomes a page anyone can open.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, Server } from "node:http";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ArtError } from "../core/errors.js";
import { build, config, init } from "../workflow.js";

export const RUNTIME = fileURLToPath(new URL("../../../runtime/", import.meta.url));
export const runtime = (f: string): Promise<any> => import(new URL(`../../../runtime/${f}`, import.meta.url).href);
const three = () => { try { return dirname(dirname(createRequire(import.meta.url).resolve("three"))); } catch { throw new ArtError("the package three is not installed", { hint: "npm install in the folder of artsystem" }); } };
const read = (f: string) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };

export interface Assets { models: Record<string, any>; plans: Record<string, any>; files: Record<string, string>; tune: Record<string, number>; bytes: Record<string, number> }
export interface Site { dir: string; models: string; assets: Assets; notes: string[] }

/** The folder of the game: the one named, or the nearest above that has a game.js. */
export function gameDir(from = "."): string { for (let d = resolve(from); ; d = dirname(d)) { if (existsSync(join(d, "game.js"))) return d; if (dirname(d) === d) throw new ArtError(`there is no game.js in ${resolve(from)} or above`, { hint: "game_new path=FOLDER makes an empty game" }); } }
function walk(dir: string, want: (f: string) => boolean): string[] { return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith(".") && e.name !== "node_modules").flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), want) : want(e.name) ? [join(dir, e.name)] : [])).sort() : []; }
export const sources = (dir: string, out?: string) => walk(dir, (n) => /\.m?js$/.test(n)).filter((f) => !relative(dir, f).startsWith(`web${sep}`) && !(out && f.startsWith(out + sep)));

const known = new Map<string, { at: number; size: number; facts: any }>();
/** Facts about all models and plans; art sources that changed are built first. */
export async function site(from = ".", { make = true } = {}): Promise<Site> {
  const dir = gameDir(from), notes: string[] = [], at = config(dir), own = at && !relative(dir, at.dir).startsWith("..") ? at : null; let models = join(dir, "models");
  if (own) { models = resolve(own.dir, own.cfg.out); if (make) { const r = await build(own.dir); const made = r.built.filter((b) => !b.fresh); if (made.length) notes.push(`built ${made.filter((b) => b.ok).map((b) => basename(b.file).replace(/\.art(\.json)?$/, "")).join(", ") || "nothing"}`); for (const b of r.built) if (!b.ok) notes.push(`ART NOT BUILT ${relative(dir, b.file)}: ${b.text}`); } }
  const { digest } = await runtime("engine/glb.js"), assets: Assets = { models: {}, plans: {}, files: {}, tune: {}, bytes: {} };
  for (const f of walk(models, (n) => /\.(glb|json)$/.test(n))) {
    const s = statSync(f), rel = relative(models, f).split(sep).join("/"); if (f.endsWith(".json")) { if (basename(f).startsWith(".")) continue; let j: any; try { j = JSON.parse(read(f)); } catch { continue; } if (Array.isArray(j.rooms) && Array.isArray(j.things) && Array.isArray(j.doors)) assets.plans[basename(f).replace(/(\.plan)?\.json$/, "")] = j; continue; }
    const name = basename(f, ".glb"); let k = known.get(f); if (!k || k.at !== s.mtimeMs || k.size !== s.size) { try { k = { at: s.mtimeMs, size: s.size, facts: digest(readFileSync(f)) }; known.set(f, k); } catch (e) { notes.push(`${rel}: ${(e as Error).message}`); continue; } }
    assets.files[name] = rel; assets.bytes[name] = s.size; assets.models[name] = k.facts;
  }
  for (const n of Object.keys(assets.models)) { const m = /^(.+)_lod([12])$/.exec(n); if (m && assets.models[m[1]]) { const o = assets.models[m[1]]; o.lods = Math.max(o.lods ?? 0, Number(m[2])); delete assets.models[n]; } }
  const t = join(dir, "tune.json"); if (existsSync(t)) try { assets.tune = JSON.parse(read(t)); } catch (e) { throw new ArtError(`tune.json is not valid JSON: ${(e as Error).message}`); }
  return { dir, models, assets, notes };
}

export const page = (title: string, look = "{}") => `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title.replace(/[<&]/g, "")}</title>
<script type="importmap">{"imports":{"three":"./three/build/three.module.js","three/addons/":"./three/examples/jsm/"}}</script>
<script type="module">
const q = new URLSearchParams(location.search);
try {
  const [{ start }, game, assets] = await Promise.all([import("./engine/engine/page.js"), import("./game.js"), fetch("./assets.json").then((r) => r.json())]);
  await start({ main: game.default, assets, look: { ...${look}, ...game.look }, seed: Number(q.get("seed")) || 1, level: q.get("level"), tool: q.has("tool") });
} catch (e) { document.body.append(Object.assign(document.createElement("pre"), { textContent: String(e.stack ?? e), style: "color:#f88;padding:1em" })); (window.engine ??= {}).error = String(e.stack ?? e); }
</script>
`;
const TYPES: Record<string, string> = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".html": "text/html", ".css": "text/css", ".glb": "model/gltf-binary", ".png": "image/png", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const THREE_FILES = ["build/three.module.js", "build/three.core.js", "examples/jsm/loaders/GLTFLoader.js", "examples/jsm/utils/BufferGeometryUtils.js", "examples/jsm/utils/SkeletonUtils.js"];
/** The game on this computer only. Every request reads the files as they are now. */
export async function serve(from: string, port = 0): Promise<{ url: string; server: Server; close: () => void }> {
  const dir = gameDir(from), T = three(); let now = await site(dir); const inside = (root: string, p: string) => { const f = resolve(root, "." + sep + p); return f === resolve(root) || f.startsWith(resolve(root) + sep) ? f : null; };
  const server = createServer(async (q, a) => { try {
    const p = decodeURIComponent((q.url ?? "/").split("?")[0]).slice(1), host = q.headers.host ?? ""; if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) { a.writeHead(403).end(); return; } const send = (type: string, body: string | Buffer) => a.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(body); if (p === "") { now = await site(dir); const own = join(dir, "index.html"); send("text/html", existsSync(own) ? readFileSync(own) : page(basename(dir))); return; } if (p === "assets.json") { send("application/json", JSON.stringify(now.assets)); return; } if (p === "favicon.ico" || p.split("/").some((s) => s.startsWith("."))) { a.writeHead(404).end(); return; }
    const [head, ...rest] = p.split("/"), f = head === "engine" ? inside(RUNTIME, rest.join("/")) : head === "three" ? inside(T, rest.join("/")) : head === "models" ? inside(now.models, rest.join("/")) : inside(dir, p); if (!f || !existsSync(f) || !statSync(f).isFile()) { a.writeHead(404).end(`not there: ${p}`); return; } send(TYPES[extname(f)] ?? "application/octet-stream", readFileSync(f));
  } catch (e) { a.writeHead(500).end(String((e as Error).message)); } });
  const { attach } = await import(pathToFileURL(join(RUNTIME, "engine/relay.js")).href), hub = attach(server, { local: true }); await new Promise<void>((ok, no) => { server.once("error", no); server.listen(port, "127.0.0.1", ok); }); return { url: `http://127.0.0.1:${(server.address() as any).port}/`, server, close: () => { hub.close(); server.closeAllConnections?.(); server.close(); } };
}

/** Builds the game and hands it out to everyone who can reach this machine, for playing together. */
export async function host(from: string, port = 8080, most = 8): Promise<{ port: number; close: () => void }> { const dir = gameDir(from), to = join(dir, "web"); await pack(dir, to); const { host: run } = await import(pathToFileURL(join(RUNTIME, "engine/relay.js")).href); return run(to, { port, most }); }

/** The game as a folder of plain files that any web server can hand out. Models that no source speaks of stay out. */
export async function pack(from = ".", out?: string): Promise<string> {
  const s = await site(from), to = resolve(out ?? join(s.dir, "web")), T = three(); if (existsSync(to) && readdirSync(to).length && !existsSync(join(to, "assets.json"))) throw new ArtError(`${to} holds other things`, { hint: "name an empty folder" }); if (existsSync(join(to, "assets.json")) && to !== s.dir) rmSync(to, { recursive: true }); mkdirSync(to, { recursive: true });
  const js = sources(s.dir, s.models).filter((f) => !relative(s.dir, f).startsWith("tests")), text = js.map(read).join("\n") + JSON.stringify(s.assets.plans), used = (n: string) => new RegExp(`(?<![\\w-])${n.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")}(?![\\w-])`).test(text), keep = Object.keys(s.assets.models).filter(used), left = Object.keys(s.assets.models).filter((n) => !used(n));
  const copy = (a: string, b: string) => { mkdirSync(dirname(b), { recursive: true }); cpSync(a, b); }; for (const f of js) copy(f, join(to, relative(s.dir, f))); for (const f of THREE_FILES) copy(join(T, f), join(to, "three", f)); for (const f of ["artsystem-fire.js", "artsystem-ink.js", "artsystem-pixels.js", "artsystem-solid.js", ...readdirSync(join(RUNTIME, "engine")).filter((f) => !["marks.js", "brain.js", "brute.js", "guest.js", "sight.js"].includes(f)).map((f) => `engine/${f}`)]) copy(join(RUNTIME, f), join(to, "engine", f));
  const files: Record<string, string> = {}; for (const [n, f] of Object.entries(s.assets.files)) if (keep.includes(n.replace(/_lod[12]$/, ""))) { files[n] = f; copy(join(s.models, f), join(to, "models", f)); } for (const m of text.matchAll(/["'`]([\w./-]+\.(?:ogg|mp3|wav|png|css))["'`]/g)) { const f = join(s.dir, m[1]); if (f.startsWith(s.dir + sep) && existsSync(f)) copy(f, join(to, m[1])); }
  writeFileSync(join(to, "assets.json"), JSON.stringify({ ...s.assets, models: Object.fromEntries(keep.map((k) => [k, s.assets.models[k]])), files, bytes: undefined })); const own = join(s.dir, "index.html"); if (existsSync(own)) copy(own, join(to, "index.html")); else writeFileSync(join(to, "index.html"), page(basename(s.dir))); writeFileSync(join(to, "server.mjs"), `// Several people in one game: node server.mjs [PORT] [MOST]\nimport { host } from "./engine/engine/relay.js";\nawait host(import.meta.dirname, { port: Number(process.argv[2] ?? process.env.PORT ?? 8080), most: Number(process.argv[3] ?? 8) });\n`);
  const size = walk(to, () => true).reduce((a, f) => a + statSync(f).size, 0); return `${relative(process.cwd(), to) || to}: ${(size / 1e6).toFixed(1)} MB, ${keep.length} models${left.length ? `; left out, since no source names them: ${left.slice(0, 12).join(", ")}${left.length > 12 ? ` and ${left.length - 12} more` : ""}` : ""}. Any web server can hand it out (a browser does not run it from the disk directly). For several people in one game: node ${relative(process.cwd(), to) || "."}/server.mjs PORT`;
}

const GUIDE = `# This game

Made for an AI to build, with the engine of AI Game Toolkit. \`help engine\` of the \`ai-game-toolkit\` MCP server says how everything works
(without the server: \`npx ai-game-toolkit help engine\`, and \`npx ai-game-toolkit game play|look|check|solve|brute|playtest|lag|tune|build\`).

- \`game.js\`: the game. \`export default (game) => { ... }\`. Split it into more files as it grows; import them by \`./NAME.js\`.
- \`art/\`: sources of the models, made with AI Game Toolkit. They become \`models/NAME.glb\` by themselves before every play, look and check.
  Never edit files in \`models/\`.
- \`tests/*.play\`: scripts that play the game. \`game_check\` runs them all. Each thing that has to work gets one.
- \`tune.json\`: values that \`game_tune\` has set over those in the code.

Work in small rounds: change → \`game_play\` (does it do what it should?) → \`game_look\` (does it look right?) → \`game_check\` → \`game_lag\`
when much was added.

A new game goes through eight stages, each with a gate that a tool can show. \`help "engine process"\` has them, and the list to copy into
\`DESIGN.md\` here. Read \`DESIGN.md\` at the start of every session. Before its stage begins read the page: \`help "engine design"\`,
\`"engine level"\`, \`"engine feel"\`, \`"engine art"\`, \`"engine polish"\`. No models before the course can be played from start to end.
`;
/** An empty game: nothing in it looks or plays like anything yet. */
export function create(path: string, clients?: string[]): string {
  const dir = resolve(path); if (existsSync(join(dir, "game.js"))) throw new ArtError(`${dir} holds a game already`, { hint: "game_look shows it" }); mkdirSync(join(dir, "tests"), { recursive: true }); const put = (f: string, t: string) => { if (!existsSync(join(dir, f))) writeFileSync(join(dir, f), t); };
  put("game.js", `// The game. help engine says what \`game\` can do.\nexport default (game) => {\n  game.ground({ size: [40, 40] });\n  game.player({ at: [0, 0], view: "first" });\n};\n`); put("package.json", JSON.stringify({ name: basename(dir).toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "game", private: true, type: "module" }, null, 2) + "\n"); put("AGENTS.md", GUIDE); put("tests/start.play", "# the game starts and one can walk\ndo state.at = { ...player.pos }\nhold forward 1\nif dist(state.at) < 1\n  hold back 1\nend\nif dist(state.at) < 1\n  hold right 1\nend\nif dist(state.at) < 1\n  hold left 1\nend\nexpect dist(state.at) > 1\n"); put("artsystem.json", JSON.stringify({ art: "art", out: "models", target: "glb", pixels: true }, null, 2) + "\n"); init(dir, clients ? { clients } : {});
  return `${dir}: game.js (a bare ground and a player), tests/start.play, art/ for sources of models, AGENTS.md\nnext: help "engine process": what the game is comes before what is written`;
}
