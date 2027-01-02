#!/usr/bin/env node
// CLI: run ArtScript files, inspect and export. Mirrors the MCP tools so anything an agent did
// can be reproduced from a script.
//
//   ai-game-toolkit run sprite.art [--open p.art.json] [--save p.art.json] [--png out.png] [--scale 4]
//                 [--view zoom:out.png ...] [--describe] [--lint] [--critique] [--inspect NODE]
//   ai-game-toolkit help [topic]

import { readFileSync, writeFileSync } from "node:fs";
import { Session } from "./session.js";
import { describe } from "./perception/describe.js";
import { lint, formatFindings } from "./perception/lint.js";
import { critique } from "./perception/critique.js";
import { inspectRegion, regionFor } from "./perception/grid.js";
import { view, VIEW_KINDS, ViewKind } from "./render/views.js";
import { helpText } from "./script/help.js";
import { lesson } from "./render/lessons.js";
import { ArtError } from "./core/errors.js";
import { TARGETS } from "./render/targets.js";

async function main(argv: string[]) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "help" || cmd === "--help") { console.log(cmd === "help" ? helpText(rest.join(" ") || undefined) : USAGE); return 0; }
  if (cmd === "lesson") { const l = lesson(rest[0] ?? ""); if (rest[1]) writeFileSync(rest[1], l.png); console.log(l.text); return 0; }
  if (cmd === "mcp") { await (await import("./mcp/server.js")).serve(); return undefined; } // lives as long as its input
  if (cmd === "game") return (await import("./game/cli.js")).gameCli(rest);
  if (cmd === "init" || cmd === "build" || cmd === "export" || cmd === "lineup") {
    const pos: string[] = [], o: Record<string, string | boolean> = {}, flags = ["ink", "maps", "rig", "watch", "force", "json", "strict", "collision", "split", "stepped", "pixels"], keys = ["height", "density", "texel", "tris", "lod", "light", "max", "target", "scale", "art", "out", "client", "only", "node", "dirs"];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i], k = a.replace(/^--/, "").split("=")[0]; if (!a.startsWith("--")) pos.push(a); else if (k === "no-collision") o.collision = "no"; else if (flags.includes(k)) o[k] = !/=(false|no|off|0)$/.test(a) || (k === "collision" ? "no" : false);
      else if (keys.includes(k)) { const v = a.includes("=") ? a.slice(a.indexOf("=") + 1) : rest[++i]; if (v === undefined) throw new ArtError(`--${k} needs a value`); o[k] = v; } else throw new ArtError(`unknown option ${a}`, { suggestions: [...flags, ...keys].map((q) => `--${q}`) });
    }
    const scale = o.scale !== undefined ? Number(o.scale) : undefined; if (scale !== undefined && !(scale >= 1 && scale <= 16)) throw new ArtError("--scale is a whole number from 1 to 16");
    const opt = { ...(o.target ? { target: String(o.target) } : {}), ...(scale ? { scale } : {}), ...(o.ink ? { ink: true } : {}), ...(o.maps ? { maps: true } : {}), ...(o.rig ? { rig: true } : {}), ...(o.node ? { node: String(o.node) } : {}), ...(o.dirs ? { dirs: String(o.dirs) } : {}), ...Object.fromEntries(["collision", "split", "stepped", "pixels"].filter((k) => o[k]).map((k) => [k, o[k] !== "no"])), ...Object.fromEntries(["height", "density", "texel", "tris", "lod", "max"].filter((k) => o[k] !== undefined).map((k) => { const v = Number(o[k]); if (!(v > 0 && v < 1e7)) throw new ArtError(`--${k} is a number above 0`); return [k, v]; })), ...(o.light ? { light: o.light as "soft" | "baked" } : {}) }, w = await import("./workflow.js");
    if (cmd === "init") { console.log(w.init(pos[0] ?? ".", { ...opt, ...(o.art ? { art: String(o.art) } : {}), ...(o.out ? { out: String(o.out) } : {}), ...(o.client ? { clients: o.client === "none" ? [] : o.client === "all" ? Object.keys(w.CLIENTS) : String(o.client).split(",") } : {}) })); return 0; }
    if (cmd === "export") { if (!pos.length) throw new ArtError("export needs a source", { hint: "ai-game-toolkit export FILE.art --target T --out FOLDER" }); let bad = 0; for (const f of pos) { const r = w.buildOne({ file: f, dir: String(o.out ?? "."), name: f.split(/[\\/]/).pop()!.replace(/\.art(\.json)?$/i, ""), opt }); console.log(o.json ? JSON.stringify(r) : r.text + w.adviceText(r.advice)); if (!r.ok || (o.strict && r.advice?.length)) bad++; } return bad ? 1 : 0; }
    if (cmd === "lineup") { const r = w.lineup(pos[0] ?? "."), f = String(o.out ?? "lineup.png"); (await import("node:fs")).writeFileSync(f, r.png); console.log(`${f}: ${r.text}`); return 0; }
    if (o.watch) return w.watchBuild(pos[0] ?? ".", (t) => console.log(t), opt);
    const r = await w.build(pos[0] ?? ".", { ...opt, only: o.only as string | undefined, force: !!o.force }); console.log(o.json ? JSON.stringify(r) : r.text); return r.ok && !(o.strict && r.built.some((b) => b.advice?.length)) ? 0 : 1;
  }
  if (cmd !== "run") { console.error(`unknown command "${cmd}"\n${USAGE}`); return 2; }
  const opts = { scripts: [] as string[], views: [] as [ViewKind, string][], flags: new Set<string>(), kv: new Map<string, string>() };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--view") {
      const [k, out] = (rest[++i] ?? "").split(":");
      if (!(VIEW_KINDS as readonly string[]).includes(k) || !out) throw new ArtError(`--view expects KIND:FILE with KIND in ${VIEW_KINDS.join("|")}`);
      opts.views.push([k as ViewKind, out]);
    } else if (["--open", "--save", "--png", "--scale", "--inspect", "--budget", "--anim", "--gif", "--frames"].includes(a)) opts.kv.set(a, rest[++i]);
    else if (a.startsWith("--")) opts.flags.add(a);
    else opts.scripts.push(a);
  }
  const s = opts.kv.has("--open") ? Session.open(opts.kv.get("--open")!) : new Session();
  let failed = 0;
  for (const f of opts.scripts) {
    const r = s.apply(readFileSync(f === "-" ? 0 : f, "utf8"), { label: f });
    console.log(`== ${f}\n${r.text}`);
    failed += r.failed;
  }
  if (opts.flags.has("--describe")) console.log(`== describe\n${describe(s.doc)}`);
  if (opts.kv.has("--inspect")) console.log(`== inspect ${opts.kv.get("--inspect")}\n${inspectRegion(s.doc, regionFor(s.doc, { node: opts.kv.get("--inspect"), pad: 1 }))}`);
  if (opts.flags.has("--lint")) console.log(`== lint\n${formatFindings(lint(s.doc, { waived: s.waivedSet() }), false)}`);
  if (opts.flags.has("--critique")) console.log(`== critique\n${critique(s.doc, s.waivedSet())}`);
  for (const [k, out] of opts.views) {
    const v = view(s.doc, { kind: k, budget: opts.kv.has("--budget") ? Number(opts.kv.get("--budget")) : undefined, anim: opts.kv.get("--anim"), frames: opts.kv.has("--frames") ? Number(opts.kv.get("--frames")) : undefined });
    writeFileSync(out, v.png);
    console.log(`== view ${k} → ${out} (${v.width}x${v.height}, ~${v.tokens} tokens)`);
  }
  if (opts.kv.has("--png")) { writeFileSync(opts.kv.get("--png")!, s.exportPNG(Number(opts.kv.get("--scale") ?? 1))); console.log(`== exported ${opts.kv.get("--png")}`); }
  if (opts.kv.has("--gif")) console.log(`== ${s.exportFiles(opts.kv.get("--gif")!, { anim: opts.kv.get("--anim"), scale: Number(opts.kv.get("--scale") ?? 1) })}`);
  if (opts.kv.has("--save")) console.log(`== ${s.save(opts.kv.get("--save")!)}`);
  return failed ? 1 : 0;
}

const USAGE = `usage:
  ai-game-toolkit init [DIR] [--target T] [--maps] [--rig] [--client claude|cursor|vscode|gemini|all|none]
                prepare a project: finds its engine, writes artsystem.json, the art folder and the MCP entry
  ai-game-toolkit build [DIR] [--watch] [--only NAME] [--force] [--json] [--strict]
                art folder → files for the engine, only what changed. Prints what still looks unfinished
                (advice in --json); --strict turns that into exit code 1
  ai-game-toolkit lineup [DIR] [--out OUT.png]
                all creatures side by side, in color and in black; names pairs that are one body in two colors
  ai-game-toolkit export FILE.art --target T [--out FOLDER] [--scale N] [--maps] [--rig] [--dirs 4]
                one picture, no project needed
  ai-game-toolkit export FILE.art --target glb [--out FOLDER] [--height METRES] [--texel N] [--tris N] [--lod N]
                [--no-collision | --collision] [--maps] [--split] [--stepped] [--light baked] [--pixels] [--ink]     for 3D games: help 3d
  ai-game-toolkit game new DIR | play | look | check | solve | brute | playtest | lag | tune | serve | build      a whole 3D game: help engine
                play|look|lag [DIR] [SCRIPT.play|-] [--script "a; b"] [--test NAME] [--seed N] [--level NAME] [--out PICTURES_DIR]
                look [--show picture|above|map|words] [--of EXPR] [--secs N] [--at x,z] [--yaw D] [--pitch D] [--around x,z|NAME] [--size M] [--focus NAME] [--no-marks]
                check [--secs N] [--only TEST]   lag [--secs N] [--no-picture]   serve [--port N]   build [--out web]
                solve --moves "A || B" [--goal EXPR] [--same EXPR] [--secs N] [--deep N]
                tune [--set NAME=V]... [--sweep NAME=1,2,3]... [--measure EXPR]... [--seeds N]
  ai-game-toolkit mcp the server for AI tools
  ai-game-toolkit run FILE.art|-... [--open P.art.json] [--save P.art.json] [--png OUT.png] [--scale N]
                [--view KIND:OUT.png]... [--budget TOKENS] [--describe] [--lint] [--critique] [--inspect NODE]
                [--anim NAME] [--frames N] [--gif OUT.gif]     --frames 4 = a quick look at 4 frames
  ai-game-toolkit help [loop|lessons|verb|conventions|lint]
  ai-game-toolkit lesson NAME [out.png]      right and wrong side by side
targets: ${Object.keys(TARGETS).join(", ")}
view kinds: ${VIEW_KINDS.join(", ")}`;

try { process.exitCode = await main(process.argv.slice(2)); }
catch (e) { console.error(e instanceof ArtError ? `error: ${e.format()}` : e); process.exitCode = 2; }
