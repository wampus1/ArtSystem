// ArtScript parser. Line-oriented: one command per line, `verb positional... key=value...`.
// Blocks: `group NAME ... end` (nested commands) and `grid ... end` (raw pixel rows).
// Comments: `#` at line start or after whitespace followed by a space/EOL (so `#ff0000` is a color).
// Tokens never split inside (), [] or "", so expressions like canvas.bottom_center+(0, -2) are safe.

import { ArtError } from "../core/errors.js";

export interface Command {
  verb: string;
  pos: string[];
  kv: Map<string, string>;
  line: number; // 1-based
  src: string;
  rows?: { text: string; line: number }[]; // grid block
  children?: Command[]; // group block
}

export interface ParseResult { commands: Command[]; errors: ArtError[] }

function stripComment(line: string): string {
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') q = !q;
    if (c === "#" && !q && (i === 0 || /\s/.test(line[i - 1])) && (i + 1 >= line.length || /\s/.test(line[i + 1]))) return line.slice(0, i);
  }
  return line;
}

export function tokenize(line: string): string[] {
  const out: string[] = [];
  let cur = "", depth = 0, q = false;
  for (const c of line) {
    if (c === '"') { q = !q; cur += c; continue; }
    if (!q) {
      if (c === "(" || c === "[") depth++;
      if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
      if (/\s/.test(c) && depth === 0) { if (cur) out.push(cur); cur = ""; continue; }
    }
    cur += c;
  }
  if (q) throw new ArtError("unclosed quote");
  if (depth) throw new ArtError("unbalanced ( or [", { hint: "every ( needs a matching )" });
  if (cur) out.push(cur);
  return out;
}

export function unquote(s: string): string {
  return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s;
}

export function toCommand(tokens: string[], line: number, src: string): Command {
  const [verb, ...rest] = tokens;
  const pos: string[] = [], kv = new Map<string, string>();
  for (const t of rest) {
    const m = /^([a-z_][a-z0-9_]*(?:\*(?:\d+|_[lr])?)?)=(.*)$/s.exec(t);
    if (m) {
      if (kv.has(m[1])) throw new ArtError(`"${m[1]}=" given twice`);
      kv.set(m[1], m[2]);
    } else pos.push(t);
  }
  return { verb: verb.toLowerCase(), pos, kv, line, src };
}

export function parseScript(text: string): ParseResult {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const errors: ArtError[] = [];
  const top: Command[] = [];
  const stack: Command[] = []; // open group blocks
  let grid: Command | null = null;
  // in a sprite map "#" is a letter (the outline), so only "# words" lines are comments there
  const rowText = (raw: string) => (grid!.verb === "sprite" ? (/^\s*#\s+[^\s]{2,}/.test(raw) ? "" : raw) : stripComment(raw)).trim();

  const push = (c: Command) => (stack.length ? (stack[stack.length - 1].children ??= []).push(c) : top.push(c));

  for (let i = 0; i < lines.length; i++) {
    const ln = i + 1;
    const raw = lines[i];
    if (grid) {
      const t = rowText(raw);
      if (t === "end") { push(grid); grid = null; continue; }
      if (t) grid.rows!.push({ text: t, line: ln });
      continue;
    }
    const t = stripComment(raw).trim();
    if (!t) continue;
    let tokens: string[];
    try { tokens = tokenize(t); } catch (e) { errors.push(withLine(e, ln)); continue; }
    if (tokens[0] === "end") {
      if (!stack.length) { errors.push(new ArtError("`end` without an open group or grid", { line: ln })); continue; }
      const g = stack.pop()!;
      push(g);
      continue;
    }
    let cmd: Command;
    try { cmd = toCommand(tokens, ln, t); } catch (e) { errors.push(withLine(e, ln)); continue; }
    if (cmd.verb === "grid" || (cmd.verb === "patch" && cmd.pos.length < 2) || cmd.verb === "anim" || cmd.verb === "plan" || (cmd.verb === "sprite" && !cmd.kv.has("rows"))) { cmd.rows = []; grid = cmd; continue; }
    if (cmd.verb === "portrait") {
      const next = lines.slice(i + 1).map((q) => stripComment(q).trim()).find(Boolean) ?? "";
      if (/^end$|^\S\s+(face|eyes|brows|mouth|torso|hair|beard|lock|garment|panel|lathe|limb|ball|line|dot|rings)\b/i.test(next)) { cmd.rows = []; grid = cmd; continue; }
    }
    if (cmd.verb === "sculpt") { // without a block it only changes the view of a model that exists
      const next = lines.slice(i + 1).map((q) => stripComment(q).trim()).find(Boolean) ?? "";
      if (/^(joint|chain|part|light|group|drop|plan)\s|^end$|^\S\s+(cloth|hand|foot|torso|arm|leg|head|hair|rock|crystal|rubble|crack|limb|ball|box|disc|sheet|spikes|digits|coat|shell|fan|branch|wing|blade|dot|line)\b/i.test(next)) { cmd.rows = []; grid = cmd; continue; }
    }
    if (cmd.verb === "group" && !cmd.kv.has("children")) { cmd.children = []; stack.push(cmd); continue; }
    push(cmd);
  }
  if (grid) errors.push(new ArtError(`${grid.verb} block starting on line ${grid.line} has no \`end\``, { line: grid.line }));
  while (stack.length) {
    const g = stack.pop()!;
    errors.push(new ArtError(`group "${g.pos[0] ?? "?"}" opened on line ${g.line} has no \`end\``, { line: g.line, hint: "close every group block with a line containing only: end" }));
  }
  return { commands: top, errors };
}

function withLine(e: unknown, line: number): ArtError {
  if (e instanceof ArtError) { e.line = line; return e; }
  return new ArtError(String(e), { line });
}
