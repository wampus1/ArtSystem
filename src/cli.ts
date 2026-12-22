#!/usr/bin/env node
// CLI: run ArtScript files, inspect and export. Mirrors the MCP tools so anything an agent did
// can be reproduced from a script.
//
//   artsystem run sprite.art [--open p.art.json] [--save p.art.json] [--png out.png] [--scale 4]
//                 [--view zoom:out.png ...] [--describe] [--lint] [--critique] [--inspect NODE]
//   artsystem help [topic]

import { readFileSync, writeFileSync } from "node:fs";
import { Session } from "./session.js";
import { describe } from "./perception/describe.js";
import { lint, formatFindings } from "./perception/lint.js";
import { critique } from "./perception/critique.js";
import { inspectRegion, regionFor } from "./perception/grid.js";
import { view, VIEW_KINDS, ViewKind } from "./render/views.js";
import { helpText } from "./script/help.js";
import { ArtError } from "./core/errors.js";

function main(argv: string[]) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "help" || cmd === "--help") { console.log(cmd === "help" ? helpText(rest[0]) : USAGE); return 0; }
  if (cmd !== "run") { console.error(`unknown command "${cmd}"\n${USAGE}`); return 2; }
  const opts = { scripts: [] as string[], views: [] as [ViewKind, string][], flags: new Set<string>(), kv: new Map<string, string>() };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--view") {
      const [k, out] = (rest[++i] ?? "").split(":");
      if (!(VIEW_KINDS as readonly string[]).includes(k) || !out) throw new ArtError(`--view expects KIND:FILE with KIND in ${VIEW_KINDS.join("|")}`);
      opts.views.push([k as ViewKind, out]);
    } else if (["--open", "--save", "--png", "--scale", "--inspect", "--budget", "--anim", "--gif"].includes(a)) opts.kv.set(a, rest[++i]);
    else if (a.startsWith("--")) opts.flags.add(a);
    else opts.scripts.push(a);
  }
  const s = opts.kv.has("--open") ? Session.open(opts.kv.get("--open")!) : new Session();
  let failed = 0;
  for (const f of opts.scripts) {
    const r = s.apply(readFileSync(f, "utf8"), { label: f });
    console.log(`== ${f}\n${r.text}`);
    failed += r.failed;
  }
  if (opts.flags.has("--describe")) console.log(`== describe\n${describe(s.doc)}`);
  if (opts.kv.has("--inspect")) console.log(`== inspect ${opts.kv.get("--inspect")}\n${inspectRegion(s.doc, regionFor(s.doc, { node: opts.kv.get("--inspect"), pad: 1 }))}`);
  if (opts.flags.has("--lint")) console.log(`== lint\n${formatFindings(lint(s.doc, { waived: s.waivedSet() }), false)}`);
  if (opts.flags.has("--critique")) console.log(`== critique\n${critique(s.doc, s.waivedSet())}`);
  for (const [k, out] of opts.views) {
    const v = view(s.doc, { kind: k, budget: opts.kv.has("--budget") ? Number(opts.kv.get("--budget")) : undefined, anim: opts.kv.get("--anim") });
    writeFileSync(out, v.png);
    console.log(`== view ${k} → ${out} (${v.width}x${v.height}, ~${v.tokens} tokens)`);
  }
  if (opts.kv.has("--png")) { writeFileSync(opts.kv.get("--png")!, s.exportPNG(Number(opts.kv.get("--scale") ?? 1))); console.log(`== exported ${opts.kv.get("--png")}`); }
  if (opts.kv.has("--gif")) console.log(`== ${s.exportFiles(opts.kv.get("--gif")!, { anim: opts.kv.get("--anim"), scale: Number(opts.kv.get("--scale") ?? 1) })}`);
  if (opts.kv.has("--save")) console.log(`== ${s.save(opts.kv.get("--save")!)}`);
  return failed ? 1 : 0;
}

const USAGE = `usage:
  artsystem run FILE.art... [--open P.art.json] [--save P.art.json] [--png OUT.png] [--scale N]
                [--view KIND:OUT.png]... [--budget TOKENS] [--describe] [--lint] [--critique] [--inspect NODE]
                [--anim NAME] [--gif OUT.gif]
  artsystem help [verb|conventions|lint]
view kinds: ${VIEW_KINDS.join(", ")}`;

try { process.exitCode = main(process.argv.slice(2)); }
catch (e) { console.error(e instanceof ArtError ? `error: ${e.format()}` : e); process.exitCode = 2; }
