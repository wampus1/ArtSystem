// Session: one open document plus its history. Every `apply` is a transaction:
//  * non-atomic (default): each line stands alone; failed lines are reported with line numbers
//    and later lines that depend on a failed definition say so;
//  * atomic: any failure rolls the whole batch back;
//  * dry_run: executes on a copy and reports what would happen.
// Receipts are short by design: what changed, what failed, new warnings, and the lint delta.

import { exportAnim } from "./render/frames.js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ArtDocument, ROOT } from "./core/document.js";
import { ArtError } from "./core/errors.js";
import { render } from "./core/render.js";
import { parseScript, Command } from "./script/parse.js";
import { runCommand, ExecCtx, REGISTRY } from "./script/commands.js";
import { lint, Finding } from "./perception/lint.js";
import { expectLines } from "./perception/expect.js";
import { encodeIndexed } from "./render/png.js";

export interface ApplyOptions { atomic?: boolean; dryRun?: boolean; label?: string; verbose?: boolean }
export interface Receipt { ok: boolean; tx: number | null; text: string; failed: number; /** what still looks unfinished although every line worked, one entry per point: show it on success too */ advice: string[] }

interface HistoryEntry { tx: number; label: string; before: ArtDocument; script: string }

const CREATORS = new Set(["shape", "sprite", "sculpt", "portrait", "fx", "copy", "feature", "make", "pixels", "group", "mirror", "import"]);

export class Session {
  doc = new ArtDocument();
  history: HistoryEntry[] = [];
  checkpoints = new Map<string, { tx: number; doc: ArtDocument; note: string }>();
  waived = new Map<string, string>();
  tx = 0;
  maxHistory = 200;

  apply(script: string, opt: ApplyOptions = {}): Receipt {
    const parsed = parseScript(script);
    const before = this.doc.clone();
    const orig = this.doc; // its lint cache seeds an incremental lint of the result
    const lintBefore = countLint(lint(this.doc, { waived: this.waivedSet() }));
    const renderBefore = render(this.doc);
    const errBefore = new Set(renderBefore.errors.map((e) => `${e.node}:${e.msg}`));
    const work = opt.dryRun || opt.atomic ? this.doc.clone() : this.doc;
    const ctx: ExecCtx = { doc: work, parent: ROOT, changed: new Set(), created: [], pixels: 0, info: [], warnings: [] };
    const failures: string[] = parsed.errors.map((e) => `line ${e.line}: ${e.format()}`);
    const failedDefs = new Map<string, number>(), follow = new Map<string, { at: number; lines: number[] }>(); // what only fails because an earlier line did: one line for all of it
    let ran = 0;

    const exec = (cmds: Command[], parent: number) => {
      for (const c of cmds) {
        ctx.parent = parent;
        try {
          runCommand(ctx, c);
          ran++;
          if (c.verb === "group" && c.children) {
            const gid = (c as Command & { _groupId?: number })._groupId!;
            exec(c.children, gid);
          }
        } catch (e) {
          let msg = e instanceof ArtError ? e.format() : `internal error: ${(e as Error).message}`;
          const m = /no node named "([^"]+)"/.exec(msg);
          if (m) { const leaf = m[1].split(".")[0]; if (failedDefs.has(leaf)) { let f = follow.get(leaf); if (!f) { follow.set(leaf, (f = { at: failures.length, lines: [] })); failures.push(""); } f.lines.push(c.line); if (CREATORS.has(c.verb) && c.pos[0]) failedDefs.set(c.pos[0], c.line); continue; } }
          failures.push(`line ${c.line}: ${c.src.length > 70 ? c.src.slice(0, 67) + "..." : c.src}\n    → ${msg}`);
          if (CREATORS.has(c.verb) && c.pos[0]) failedDefs.set(c.pos[0], c.line);
          if (c.verb === "group" && c.children?.length) failures.push(`    (skipped ${c.children.length} commands inside group "${c.pos[0]}")`);
        }
      }
    };
    exec(parsed.commands, ROOT);
    for (const [name, f] of follow) failures[f.at] = `line${f.lines.length > 1 ? "s" : ""} ${f.lines.slice(0, 8).join(", ")}${f.lines.length > 8 ? ` and ${f.lines.length - 8} more` : ""}: left out, "${name}" is missing: its definition on line ${failedDefs.get(name)} failed. Put that right first`;

    const aborted = opt.atomic && failures.length > 0;
    const commit = !opt.dryRun && !aborted && ran > 0;
    if (commit) {
      if (opt.atomic) this.doc = work;
      this.tx++;
      this.history.push({ tx: this.tx, label: opt.label ?? summarize(script), before, script });
      if (this.history.length > this.maxHistory) this.history.shift();
    } else if (!opt.dryRun && !opt.atomic && ran === 0) {
      // nothing ran: make sure no partial state lingers
      this.doc = before;
    }

    // ---- receipt
    const lines: string[] = [];
    const head = opt.dryRun ? "dry run" : aborted ? "ROLLED BACK (atomic)" : commit ? `ok tx=${this.tx}` : "nothing applied";
    const changedNames = [...ctx.changed].filter((id) => work.nodes.has(id)).map((id) => work.path(id));
    const bits = [`${ran}/${ran + failures.filter((f) => f.startsWith("line")).length} commands ok`];
    if (ctx.created.length) bits.push(`created ${abbrev(ctx.created)}`);
    const modified = changedNames.filter((n) => !ctx.created.includes(n));
    if (modified.length) bits.push(`changed ${abbrev(modified)}`);
    if (ctx.pixels) bits.push(`${ctx.pixels} px edited`);
    lines.push(`${head} · ${bits.join(" · ")}`);
    for (const f of failures) lines.push(`FAILED ${f}`);
    for (const i of ctx.info) lines.push(i);
    for (const w of ctx.warnings) lines.push(`warn ${w}`);
    const rAfter = render(work);
    const newErr = rAfter.errors.filter((e) => !errBefore.has(`${e.node}:${e.msg}`));
    for (const e of newErr.slice(0, 6)) lines.push(`error ${work.path(e.node)}: ${e.msg}`);
    for (const w of rAfter.warnings.filter((w) => ctx.changed.has(w.node)).slice(0, 6)) lines.push(`note ${work.path(w.node)}: ${w.msg}`);
    if (!aborted) for (const m of silentEffects(work, orig === work ? before : orig)) lines.push(m);
    if (!aborted) {
      const after = countLint(lint(work, { waived: this.waivedSet(), base: orig }));
      lines.push(lintDelta(lintBefore, after)); lines.push(...expectLines(work));
    }
    if (aborted) this.doc = before;
    return { ok: failures.length === 0, tx: commit ? this.tx : null, text: lines.join("\n"), failed: failures.length, advice: [...(ctx.advice ?? [])].flatMap(([n, l]) => l.map((t) => `${n}: ${t}`)).concat(ctx.warnings) };
  }

  waivedSet(): Set<string> { return new Set(this.waived.keys()); }

  undo(steps = 1): string {
    if (!this.history.length) return "nothing to undo";
    let h: HistoryEntry | undefined;
    for (let i = 0; i < steps && this.history.length; i++) h = this.history.pop();
    this.doc = h!.before;
    this.doc.touch();
    return `undid to before tx=${h!.tx} ("${h!.label}")`;
  }

  checkpoint(name: string, note = ""): string {
    this.checkpoints.set(name, { tx: this.tx, doc: this.doc.clone(), note });
    return `checkpoint "${name}" saved at tx=${this.tx}${note ? ` — ${note}` : ""}`;
  }

  revert(name: string): string {
    const c = this.checkpoints.get(name);
    if (!c) throw new ArtError(`no checkpoint "${name}"`, { hint: `checkpoints: ${[...this.checkpoints.keys()].join(", ") || "none"}` });
    this.history.push({ tx: ++this.tx, label: `revert to ${name}`, before: this.doc.clone(), script: "" });
    this.doc = c.doc.clone();
    this.doc.touch();
    return `reverted to checkpoint "${name}" (from tx=${c.tx}); the revert itself can be undone`;
  }

  historyText(limit = 15): string {
    const lines = this.history.slice(-limit).map((h) => `tx=${h.tx} ${h.label}`);
    const cps = [...this.checkpoints].map(([n, c]) => `checkpoint ${n} @tx=${c.tx}${c.note ? ` — ${c.note}` : ""}`);
    return [...lines, ...cps].join("\n") || "no history yet";
  }

  /** Text diff between a checkpoint (or the previous tx) and now. */
  diff(against?: string): { text: string; before: ArtDocument } {
    const before = against ? this.checkpoints.get(against)?.doc : this.history[this.history.length - 1]?.before;
    if (!before) throw new ArtError(against ? `no checkpoint "${against}"` : "no previous transaction to compare with");
    const byId = (d: ArtDocument) => new Map([...d.nodes].filter(([id]) => id !== ROOT));
    const A = byId(before), B = byId(this.doc);
    const added = [...B.keys()].filter((k) => !A.has(k)).map((k) => this.doc.path(k));
    const removed = [...A.keys()].filter((k) => !B.has(k)).map((k) => before.path(k));
    const changed: string[] = [];
    for (const [k, n] of B) {
      const o = A.get(k);
      if (!o) continue;
      const what: string[] = [];
      if (JSON.stringify(o.props) !== JSON.stringify(n.props)) what.push("props");
      if (JSON.stringify(o.place) !== JSON.stringify(n.place)) what.push("placement");
      if (JSON.stringify(o.effects) !== JSON.stringify(n.effects)) what.push("effects");
      if (!o.overlay.equals(n.overlay)) what.push(`edits ${o.overlay.size}→${n.overlay.size}`);
      if (JSON.stringify(o.children) !== JSON.stringify(n.children)) what.push("order/children");
      if (what.length) changed.push(`${this.doc.path(k)} (${what.join(", ")})`);
    }
    const ra = render(before), rb = render(this.doc);
    let px = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    const W = this.doc.canvas.w;
    if (ra.canvas.w === rb.canvas.w && ra.canvas.h === rb.canvas.h) {
      for (let i = 0; i < rb.canvas.data.length; i++) if (ra.canvas.data[i] !== rb.canvas.data[i]) {
        px++; const x = i % W, y = (i - x) / W;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
    const lines = [`diff vs ${against ? `checkpoint "${against}"` : "previous transaction"}: ${px} pixels changed${px ? ` within (${x0},${y0})-(${x1},${y1})` : ""}`];
    if (added.length) lines.push(`added: ${added.join(", ")}`);
    if (removed.length) lines.push(`removed: ${removed.join(", ")}`);
    if (changed.length) lines.push(`changed: ${changed.join("; ")}`);
    if (JSON.stringify(before.palette.toJSON()) !== JSON.stringify(this.doc.palette.toJSON())) lines.push("palette changed");
    return { text: lines.join("\n"), before };
  }

  applyFixes(ids: string[] | "all", rules?: string[]): Receipt {
    const fs = lint(this.doc, { waived: this.waivedSet(), rules });
    const chosen = fs.filter((f) => f.fix && (ids === "all" ? f.severity !== "info" : ids.includes(f.id))); // "all" never touches info findings (often deliberate AA/highlights)
    const missing = ids === "all" ? [] : ids.filter((i) => !fs.some((f) => f.id === i && f.fix));
    if (!chosen.length) return { ok: false, tx: null, advice: [], failed: 0, text: `no fixable findings matched${missing.length ? `: ${missing.join(", ")}` : ""}` };
    const r = this.apply(chosen.map((f) => f.fix).join("\n"), { label: `apply ${chosen.length} lint fixes` });
    return { ...r, text: `applied ${chosen.length} fixes (${chosen.map((f) => f.id).join(", ")})${missing.length ? `\nnot found/not fixable: ${missing.join(", ")}` : ""}\n${r.text}` };
  }

  // ---------- persistence & export

  save(path: string): string {
    const j = {
      ...this.doc.toJSON(),
      checkpoints: Object.fromEntries([...this.checkpoints].map(([k, c]) => [k, { tx: c.tx, note: c.note, doc: c.doc.toJSON() }])),
      waived: Object.fromEntries(this.waived),
    };
    writeFileSync(path, JSON.stringify(j));
    return `saved ${path}`;
  }

  static open(path: string): Session {
    const j = JSON.parse(readFileSync(path, "utf8"));
    const s = new Session();
    s.doc = ArtDocument.fromJSON(j);
    for (const [k, c] of Object.entries<any>(j.checkpoints ?? {})) s.checkpoints.set(k, { tx: c.tx, note: c.note, doc: ArtDocument.fromJSON(c.doc) });
    for (const [k, v] of Object.entries<string>(j.waived ?? {})) s.waived.set(k, v);
    return s;
  }

  exportPNG(scale = 1): Buffer { return this.png(render(this.doc).canvas.data, this.doc.canvas.w, this.doc.canvas.h, scale, true); }

  private png(src: Uint8Array, w: number, h: number, scale: number, withBg: boolean): Buffer {
    const s = Math.max(1, Math.min(32, Math.floor(scale)));
    let data = src;
    if (withBg && this.doc.canvas.bg !== "transparent") {
      const bg = this.doc.palette.resolve(this.doc.canvas.bg);
      data = data.map((v) => v || bg);
    }
    if (s === 1) return encodeIndexed(w, h, data, this.doc.palette.lut());
    const out = new Uint8Array(w * s * h * s);
    for (let y = 0; y < h * s; y++) for (let x = 0; x < w * s; x++) out[y * w * s + x] = data[Math.floor(y / s) * w + Math.floor(x / s)];
    return encodeIndexed(w * s, h * s, out, this.doc.palette.lut());
  }

  /** Write the whole canvas, one node on its own, or every cell of a sprite sheet. */
  exportFiles(path: string, o: { scale?: number; node?: string; cells?: string; anim?: string } = {}): string {
    if (o.anim || /\.gif$/i.test(path)) {
      if (o.cells) throw new ArtError("export: cells= and anim= don't go together");
      if (dirname(path) !== ".") mkdirSync(dirname(path), { recursive: true });
      return exportAnim(this.doc, path, o.anim, o.node, o.scale ?? 1);
    }
    const file = /\.png$/i.test(path) ? path : `${path}.png`, scale = o.scale ?? 1, r = render(this.doc);
    if (o.node && o.cells) throw new ArtError("export: give node= or cells=, not both");
    if (dirname(file) !== ".") mkdirSync(dirname(file), { recursive: true });
    if (o.node) {
      const l = r.nodes.get(this.doc.find(o.node))?.raster;
      let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
      if (l) for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) if (l.data[y * l.w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (!l || x1 < 0) throw new ArtError(`"${o.node}" draws no pixels to export`);
      const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = l.data[(y + y0) * l.w + x + x0];
      writeFileSync(file, this.png(d, w, h, scale, false));
      return `wrote ${file} (${o.node} alone, ${w * scale}x${h * scale})`;
    }
    const { w: W, h: H } = this.doc.canvas;
    if (o.cells) {
      const m = /^(\d+)(?:x(\d+))?$/i.exec(o.cells);
      if (!m) throw new ArtError(`cells must look like 16x16, not "${o.cells}"`);
      const cw = +m[1], ch = +(m[2] ?? m[1]);
      if (!cw || !ch || W % cw || H % ch) throw new ArtError(`a ${W}x${H} canvas can't be cut into ${cw}x${ch} cells`, { hint: "the canvas must be a whole number of cells" });
      const names: string[] = [];
      for (let k = 0; k < (W / cw) * (H / ch); k++) {
        const X = (k % (W / cw)) * cw, Y = Math.floor(k / (W / cw)) * ch, d = new Uint8Array(cw * ch);
        for (let y = 0; y < ch; y++) d.set(r.canvas.data.subarray((Y + y) * W + X, (Y + y) * W + X + cw), y * cw);
        if (!d.some((v) => v)) continue;
        const f = file.replace(/\.png$/i, `-${k}.png`);
        writeFileSync(f, this.png(d, cw, ch, scale, true)); names.push(f);
      }
      return `wrote ${names.length} cells of ${cw * scale}x${ch * scale}: ${names.length > 6 ? `${names[0]} ... ${names[names.length - 1]}` : names.join(", ")}`;
    }
    writeFileSync(file, this.exportPNG(scale));
    return `wrote ${file} (${W * scale}x${H * scale})`;
  }
}

const WHY: Record<string, string> = {
  aa: "it softens steps between two colors that have an in-between tone; for the outside edge give against=BACKGROUND_COLOR",
  shade: "only ramp colors can be shaded (palette ramp), and forms under 48 px or 1 px thick stay flat; for small art use a sprite map",
  texture: "only ramp colors can be textured; a hand-painted (set/grid) area is left alone", marks: "the form may be too small for the marks: try size=1, density=1 or zone=even",
  glow: "the source may be too far away (radius=) or this node may not have a ramp color", gradient: "only ramp colors can take a gradient (palette ramp)",
  wrap: "rows= counts from the top of the node", contact: "the node may not touch the ground node", reflect: "the source must be above the line and inside this node's columns",
  outline: "it may be covered by other nodes or lie outside the canvas", figure: "a figure lights the parts inside a group that have ramp colors", glass: "the node needs a ramp color as fill (the liquid)", patch: "its cells may equal what is already there",
};

/** Effects added by this script that change no pixel at all: say so, and why it may be. Only checked
 *  on small canvases, where a render costs next to nothing. */
function silentEffects(doc: ArtDocument, before: ArtDocument): string[] {
  if (doc.canvas.w * doc.canvas.h > 128 * 128) return [];
  const fresh: [number, number][] = [];
  for (const n of doc.nodes.values()) if (!n.hidden) n.effects.forEach((e, i) => { if (!before.nodes.get(n.id)?.effects.some((x) => JSON.stringify(x) === JSON.stringify(e))) fresh.push([n.id, i]); });
  if (fresh.length > 12) return [];
  const now = render(doc).canvas.data, out: string[] = [];
  for (const [id, i] of fresh) {
    const e = doc.get(id).effects[i];
    if (e.type === "shade" && e.form === "flat") continue; // flat means: do nothing
    const c = doc.clone();
    c.get(id).effects = c.get(id).effects.filter((_, k) => k !== i);
    c.touch();
    const d = render(c).canvas.data;
    let same = true;
    for (let k = 0; k < d.length && same; k++) if (d[k] !== now[k]) same = false;
    if (same) out.push(`note: ${e.type} on ${doc.path(id)} changes no pixel${WHY[e.type] ? ` — ${WHY[e.type]}` : ""}`);
  }
  return out;
}

function countLint(fs: Finding[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const f of fs) if (f.severity !== "info") m.set(f.rule, (m.get(f.rule) ?? 0) + 1);
  return m;
}

function lintDelta(a: Map<string, number>, b: Map<string, number>): string {
  const total = [...b.values()].reduce((x, y) => x + y, 0);
  const deltas: string[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const d = (b.get(k) ?? 0) - (a.get(k) ?? 0);
    if (d) deltas.push(`${d > 0 ? "+" : ""}${d} ${k}`);
  }
  return `lint: ${total} open${deltas.length ? ` (${deltas.join(", ")})` : ""}`;
}

function abbrev(names: string[], max = 8): string {
  return names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} +${names.length - max} more`;
}

function summarize(script: string): string {
  const first = script.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const verbs = [...new Set(first.map((l) => l.split(/\s+/)[0]).filter((v) => REGISTRY.has(v)))];
  return `${first.length} lines: ${verbs.join(", ")}`;
}
