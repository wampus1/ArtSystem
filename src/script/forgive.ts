// Forgiving input. A model writes commands from memory, and nearly every slip has exactly one
// sensible meaning: `rect a ...` for `shape a rect ...`, `at=1,1` for `at=(1,1)`, `shade x dome`
// for `shade x form=dome`. This layer rewrites those into the canonical form before validation and
// reports how the line was read, so the next one is written right. Two rules keep it honest:
//   * a rewrite is only made when there is one meaning; everything else is an error that shows the
//     correct line;
//   * nothing is ever silently ignored: a leftover word is an error (it used to vanish).

import { ArtDocument, SHAPE_KINDS } from "../core/document.js";
import { ArtError, suggest } from "../core/errors.js";
import { FEATURE_KINDS, FEATURE_STYLES, FeatureKind } from "../core/features.js";
import { MARK_GLYPHS } from "../core/marks.js";
import { TEXTURE_KINDS } from "../core/texture.js";
import { MATERIALS } from "../core/materials.js";
import type { Command } from "./parse.js";

const LIGHTS = ["top_left", "top", "top_right", "left", "right", "bottom_left", "bottom", "bottom_right", "front"];
const SHAPES = SHAPE_KINDS.filter((k) => k !== "pixels") as string[];
const SHAPE_ALIAS: Record<string, string> = { circle: "ellipse", oval: "ellipse", square: "rect", rectangle: "rect", box: "rect", poly: "polygon" };
const VERB_ALIAS: Record<string, string> = { rm: "delete", remove: "delete", del: "delete", duplicate: "copy", clone: "copy", pixel: "set", paint: "set", erase: "clear", floodfill: "fill", bucket: "fill", stroke: "draw", generate: "make", create: "make", map: "sprite" };

/** Tools of the server that people also type as script commands. */
const TOOL_VERBS: Record<string, string> = {
  view: "view kind=actual", critique: "critique", undo: "undo", redo: "", export: "export path=out.png", lint: "lint", describe: "describe", inspect: "inspect_region", inspect_region: "inspect_region",
  measure: "measure", analyze: "analyze", checkpoint: "checkpoint name=...", revert: "revert name=...", history: "history", save: "project_save", open: "project_open", new: "project_new", diff: "diff", apply_fixes: "apply_fixes",
};

const KEY_ALIAS: Record<string, string[]> = {
  colour: ["color", "fill"], col: ["color", "fill"], c: ["color", "fill"], pos: ["at"], position: ["at"], xy: ["at"], point: ["at"], width: ["w"], height: ["h"], dim: ["size"], dimensions: ["size"],
  direction: ["light", "dir", "from"], pts: ["points"], type: ["kind", "glyph", "form", "style"], strength: ["amount"], intensity: ["strength", "amount"], bg: ["background"], background: ["bg"], count: ["density"], parent: ["in"], node: ["in"], palette: ["preset"],
};
const COLOR_KEYS = new Set(["fill", "stroke", "color", "pupil", "glint", "white", "outline", "center", "leaf", "wood", "stone", "shine", "against", "bg"]);
const POINT_KEYS = new Set(["at", "from", "to", "offset", "by", "pair"]);
const NUM = "-?\\d+(?:\\.\\d+)?", PAIR = new RegExp(`^${NUM},${NUM}$`);
const isPoint = (s: string) => /^\(.+,.+\)$/.test(s) || PAIR.test(s);
const paren = (s: string) => (s.startsWith("(") ? s : `(${s})`);

/** How many plain words each command takes, and what an extra word can only mean. */
const SLOTS: Record<string, { max: number; extra?: (w: string) => string | null }> = {
  outline: { max: 1, extra: (w) => (["outer", "inner", "selective", "tinted"].includes(w) ? "mode" : LIGHTS.includes(w) ? "light" : "color") },
  shade: { max: 1, extra: (w) => (["dome", "cylinder", "flat"].includes(w) ? "form" : ["cel", "soft"].includes(w) ? "style" : ["parts", "whole"].includes(w) ? "scope" : LIGHTS.includes(w) ? "light" : null) },
  texture: { max: 1, extra: (w) => ((TEXTURE_KINDS as readonly string[]).includes(w) ? "kind" : LIGHTS.includes(w) ? "light" : null) },
  marks: { max: 1, extra: (w) => ((MARK_GLYPHS as readonly string[]).includes(w) ? "glyph" : null) },
  gradient: { max: 1, extra: (w) => (LIGHTS.includes(w) ? "from" : null) },
  aa: { max: 1, extra: (w) => (["inner", "outer", "both"].includes(w) ? "edges" : null) },
  figure: { max: 1, extra: (w) => (LIGHTS.includes(w) ? "light" : null) },
  glass: { max: 1, extra: () => "color" },
  haze: { max: 1, extra: (w) => (/^[\d.]+$/.test(w) ? "amount" : "color") },
  wrap: { max: 1, extra: (w) => (/^\d+\.\.\d+$/.test(w) ? "rows" : "color") },
  contact: { max: 1, extra: (w) => (w === "foam" || w === "shadow" ? "style" : "on") },
  reflect: { max: 1 }, glow: { max: 1 }, light: { max: 2 },
  style: { max: 0, extra: () => "preset" }, spec: { max: 0 },
  canvas: { max: 2 }, shape: { max: 2 }, feature: { max: 2 }, pixels: { max: 1 }, import: { max: 1 }, group: { max: 1 }, make: { max: 2 }, mirror: { max: 2 }, copy: { max: 2 },
  edit: { max: 1 }, move: { max: 1 }, delete: { max: 99 }, hide: { max: 99 }, show: { max: 99 }, order: { max: 2 }, draw: { max: 1 }, fill: { max: 0 }, clear: { max: 1 }, grid: { max: 0 },
};
const CREATES = new Set(["shape", "feature", "sprite", "sculpt", "portrait", "pixels", "import", "group", "make", "mirror", "copy"]);

export interface Normal { cmd: Command; note: string | null; parent: number }

export function normalize(doc: ArtDocument, src: Command, parent: number, keysOf: (verb: string) => { keys: Record<string, string>; flags?: string[]; syntax: string } | undefined): Normal {
  const c: Command & { _groupId?: number } = { ...src, pos: [...src.pos], kv: new Map(src.kv) };
  let changed = false;
  const say = () => { changed = true; };
  const put = (k: string, v: string) => { if (!c.kv.has(k)) { c.kv.set(k, v); say(); return true; } return false; };

  // ---- the verb
  if (!keysOf(c.verb)) {
    const sh = SHAPES.includes(c.verb) ? c.verb : SHAPE_ALIAS[c.verb];
    if (sh) { c.verb = "shape"; c.pos.splice(1, 0, sh); say(); }
    else if ((FEATURE_KINDS as string[]).includes(c.verb)) { c.pos.splice(c.pos.length ? 1 : 0, 0, ...(c.pos.length ? [c.verb] : [c.verb, c.verb])); c.verb = "feature"; say(); }
    else if (c.verb === "ramp" || c.verb === "color") { c.pos.unshift(c.verb); c.verb = "palette"; say(); }
    else if (VERB_ALIAS[c.verb]) { c.verb = VERB_ALIAS[c.verb]; say(); }
    else if (TOOL_VERBS[c.verb] !== undefined) throw new ArtError(`"${c.verb}" is not a script command`, { hint: TOOL_VERBS[c.verb] ? `it is a separate tool of this server: call it directly (${TOOL_VERBS[c.verb]}), not inside apply` : "there is no redo; apply the script again" });
  }
  if (c.verb === "set" && c.kv.size && c.pos.length === 1 && !c.pos[0].startsWith("(") && !(c.kv.size === 1 && c.kv.has("in"))) { c.verb = "edit"; say(); } // set NAME size=...
  const def = keysOf(c.verb);
  if (!def) return { cmd: c, note: null, parent };

  // ---- key names
  for (const k of [...c.kv.keys()]) {
    if (k in def.keys || !KEY_ALIAS[k] || (k.length === 1 && (c.verb === "sprite" || c.verb === "sculpt" || c.verb === "portrait" || (c.verb === "edit" && nodeKind(doc, c.pos[0]) === "sprite")))) continue;
    const to = KEY_ALIAS[k].find((x) => x in def.keys && !c.kv.has(x));
    if (to) { c.kv.set(to, c.kv.get(k)!); c.kv.delete(k); say(); }
  }
  // ---- value punctuation
  for (const [k, v] of [...c.kv]) {
    if (POINT_KEYS.has(k) && PAIR.test(v)) { c.kv.set(k, `(${v})`); say(); }
    if (k === "points" && !v.startsWith("[")) { c.kv.set(k, `[${v}]`); say(); }
    if (k === "size") {
      const m = /^\(?(\d+)[,xX*×](\d+)\)?$/.exec(v);
      if (c.verb === "feature") { if (m) { c.kv.set(k, String(Math.max(+m[1], +m[2]))); say(); } }
      else if (m && v !== `${m[1]}x${m[2]}`) { c.kv.set(k, `${m[1]}x${m[2]}`); say(); }
      else if (/^\d+$/.test(v) && ["shape", "pixels", "make", "sprite", "sculpt", "portrait", "canvas", "edit"].includes(c.verb) && !(c.verb === "edit" && nodeKind(doc, c.pos[0]) === "feature")) { c.kv.set(k, `${v}x${v}`); say(); }
    }
  }

  // ---- words, command by command
  const P = c.pos;
  switch (c.verb) {
    case "canvas": {
      if (P[0] !== "pixel" && P[0] !== "vector") { P.unshift("pixel"); say(); }
      if (P.length < 2 && c.kv.has("size")) { P.push(c.kv.get("size")!); c.kv.delete("size"); say(); }
      if (P[1] && /^\d+$/.test(P[1])) { if (P[2] && /^\d+$/.test(P[2])) P.splice(1, 2, `${P[1]}x${P[2]}`); else P[1] = `${P[1]}x${P[1]}`; say(); }
      break;
    }
    case "palette": {
      const subs = ["use", "add", "color", "ramp", "set", "grade", "remove", "show"];
      if (!P.length && !c.kv.size) { P.push("show"); say(); }
      if (P[0] === "ramp" && P.length === 3 && P[2].startsWith("#") && !c.kv.has("base")) { c.kv.set("base", P[2]); P.pop(); say(); }
      if (P[0] && !subs.includes(P[0])) {
        if (P.length >= 2 && P[1].startsWith("#")) { // palette wood #8a5a34
          const single = P.length === 2 && /^(outline|ink|line|shine|eye|pupil|shadow)$/.test(P[0]);
          P.unshift(single ? "color" : "ramp");
          if (!single && P.length === 3) { c.kv.set("base", P[2]); P.pop(); }
          say();
        } else if (P.every((x) => MATERIALS[x])) { P.unshift("add"); say(); }
        else if (P.length === 1 && c.kv.has("base")) { P.unshift("ramp"); say(); }
      }
      break;
    }
    case "shape": {
      if (P.length >= 2) {
        const k = (x: string) => (SHAPES.includes(x) ? x : SHAPE_ALIAS[x]);
        if (!k(P[1]) && k(P[0])) { [P[0], P[1]] = [P[1], P[0]]; say(); }
        if (SHAPE_ALIAS[P[1]]) { P[1] = SHAPE_ALIAS[P[1]]; say(); }
      }
      if (P[2] && /^\d+x\d+$/.test(P[2]) && put("size", P[2])) P.splice(2, 1);
      strokeOrFill(c, P[1], say);
      break;
    }
    case "edit": strokeOrFill(c, nodeKind(doc, P[0]), say); break;
    case "feature": {
      const kinds = FEATURE_KINDS as string[];
      const styleOwner = (s: string) => { const o = kinds.filter((k) => (FEATURE_STYLES[k as FeatureKind] as readonly string[]).includes(s)); return o.length === 1 ? o[0] : null; };
      const byName = (n?: string) => kinds.find((k) => n && new RegExp(`(^|_)${k}s?\\d*(_|$)`).test(n.split(".").pop()!));
      if (P.length === 1) { const k = byName(P[0]) ?? (c.kv.has("style") ? styleOwner(c.kv.get("style")!) : null); if (k) { P.push(k); say(); } }
      else if (P[1] && !kinds.includes(P[1])) {
        const named = byName(P[0]), plural = P[1].replace(/s$/, "");
        if (kinds.includes(plural)) { P[1] = plural; say(); }
        else if (named && (FEATURE_STYLES[named as FeatureKind] as readonly string[]).includes(P[1])) { put("style", P[1]); P[1] = named; }
        else { const o = styleOwner(P[1]); if (o) { put("style", P[1]); P[1] = o; } }
      }
      if (P[2] && (FEATURE_STYLES[P[1] as FeatureKind] as readonly string[] | undefined)?.includes(P[2]) && put("style", P[2])) P.splice(2, 1);
      break;
    }
    case "move": {
      if (P[1] && isPoint(P[1]) && put("by", paren(P[1]))) P.splice(1, 1);
      else if (P.length === 3 && P.slice(1).every((x) => /^-?\d+$/.test(x)) && put("by", `(${P[1]},${P[2]})`)) P.splice(1, 2);
      break;
    }
    case "order": { const a: Record<string, string> = { top: "front", bottom: "back", up: "forward", down: "backward", behind: "back" }; if (a[P[1]]) { P[1] = a[P[1]]; say(); } break; }
    case "set": case "clear": {
      // points followed by a color, bare points, and rectangles (x0,y0)-(x1,y1)
      const RECT = /^\(?(-?\d+),(-?\d+)\)?(?:-|\.\.)\(?(-?\d+),(-?\d+)\)?(?:=(\S+))?$/;
      const looksLikePoints = P.some((x) => isPoint(x) || RECT.test(x));
      if (c.verb === "clear") {
        if (!looksLikePoints) break;
        c.verb = "set"; say();
        for (let i = 0; i < P.length; i++) P[i] += "=.";
      }
      const out: string[] = [];
      for (let i = 0; i < P.length; i++) {
        let t = P[i];
        const bare = /^(-?\d+,-?\d+)=(\S+)$/.exec(t);
        if (bare) { t = `(${bare[1]})=${bare[2]}`; say(); }
        if ((isPoint(t) || (RECT.test(t) && !t.includes("="))) && P[i + 1] && !P[i + 1].includes(",")) { t = `${RECT.test(t) ? t : paren(t)}=${P[++i]}`; say(); }
        const r = RECT.exec(t);
        if (r && r[5]) {
          const [x0, x1] = [+r[1], +r[3]].sort((a, b) => a - b), [y0, y1] = [+r[2], +r[4]].sort((a, b) => a - b);
          if ((x1 - x0 + 1) * (y1 - y0 + 1) > 65536) throw new ArtError("that rectangle is too large for set; use a shape");
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push(`(${x},${y})=${r[5]}`);
          continue; // rectangles are part of the syntax, not a slip
        }
        out.push(t);
      }
      c.pos = out;
      break;
    }
    case "draw": {
      const pts = P.slice(1).filter(isPoint), rest = P.slice(1).filter((x) => !isPoint(x));
      if (pts.length && !c.kv.has("points")) { c.kv.set("points", `[${pts.map(paren).join(",")}]`); say(); }
      if (c.kv.has("from") && c.kv.has("to") && !c.kv.has("points")) { c.kv.set("points", `[${c.kv.get("from")},${c.kv.get("to")}]`); c.kv.delete("from"); c.kv.delete("to"); say(); }
      if (rest.length === 1 && put("color", rest[0])) rest.pop();
      if (c.kv.has("fill") && !c.kv.has("color")) { c.kv.set("color", c.kv.get("fill")!); c.kv.delete("fill"); say(); }
      c.pos = [...P.slice(0, 1), ...rest];
      break;
    }
    case "fill": {
      const m = P[0] ? /^(\(.+\)|-?\d+,-?\d+)=(\S+)$/.exec(P[0]) : null;
      if (m) { put("at", paren(m[1])); put("color", m[2]); P.shift(); }
      else if (P[0] && isPoint(P[0]) && put("at", paren(P[0]))) P.shift();
      if (P.length === 1 && put("color", P[0])) P.pop();
      if (!c.kv.has("at") && c.kv.has("in") && c.kv.has("color")) throw new ArtError("fill floods from a pixel and needs at=(x,y)", { hint: `to change a shape's own color: edit ${c.kv.get("in")} fill=${c.kv.get("color")}` });
      break;
    }
    case "spec": for (const f of ["tileable"]) { const i = P.indexOf(f); if (i >= 0) { P.splice(i, 1); put(f, "true"); } } break;
    case "light": if (P.length === 1 && (P[0] === "sun" || P[0] === "point")) { P.push(P[0]); say(); } break;
    case "copy": case "mirror": { // copy b g.body (4,0)
      if (c.verb === "copy" && P[2] && isPoint(P[2]) && put("at", paren(P[2]))) P.splice(2, 1);
      break;
    }
  }

  // ---- leftover words
  const slot = SLOTS[c.verb];
  if (slot) {
    const flags = def.flags ?? [];
    for (let i = slot.max; i < c.pos.length;) {
      const w = c.pos[i];
      if (flags.includes(w) || w === "touching" || (w === "off" && i === slot.max)) { i++; continue; }
      if (isPoint(w) && "at" in def.keys && put("at", paren(w))) { c.pos.splice(i, 1); continue; }
      const k = slot.extra?.(w);
      if (k && k in def.keys && put(k, w)) { c.pos.splice(i, 1); continue; }
      const all = [...(def.flags ?? []), ...Object.keys(def.keys)];
      throw new ArtError(`${c.verb}: don't know what to do with "${w}"`, { suggestions: suggest(w, all).map((x) => x), hint: `write it as key=value; syntax: ${def.syntax.split(" | ")[0]}` });
    }
  }

  // ---- creating inside a group by path: shape hero.eye ... == group hero / shape eye ...
  let at = parent;
  if (CREATES.has(c.verb) && c.pos[0]?.includes(".")) {
    const segs = c.pos[0].split("."), leaf = segs.pop()!;
    let g: number | null = null;
    for (const s of segs) {
      const up: number = g ?? parent;
      const kid: number | undefined = doc.get(up).children.find((id) => doc.get(id).name === s);
      g = kid ?? (g === null ? doc.tryFind(s, undefined) : null);
      if (g === null) break;
    }
    if (g === null) throw new ArtError(`no group "${segs.join(".")}" to create "${leaf}" in`, { hint: `create it first: group ${segs.join(".")} … end` });
    if (doc.get(g).kind !== "group") throw new ArtError(`"${segs.join(".")}" is a ${doc.get(g).kind}, not a group, so nothing can be created inside it`, { hint: `create ${leaf} next to it (and clip=${segs[segs.length - 1]} to keep it within that shape)` });
    c.pos[0] = leaf; at = g;
  }

  const note = changed ? `line ${c.line} read as: ${text(c)}` : null;
  return { cmd: c, note, parent: at };
}

/** Rect-like shapes are filled, strokes are colored; people mix the two up. */
function strokeOrFill(c: Command, kind: string | undefined, say: () => void) {
  if (!kind) return;
  const stroke = kind === "line" || kind === "curve";
  if (kind === "feature" || kind === "sprite" || kind === "group" || kind === "mirror" || kind === "pixels") return;
  const [from, to] = stroke ? ["fill", "color"] : ["color", "fill"];
  if (c.kv.has(from) && !c.kv.has(to) && !(stroke && c.kv.has("stroke"))) { c.kv.set(to, c.kv.get(from)!); c.kv.delete(from); say(); }
}

function nodeKind(doc: ArtDocument, ref?: string): string | undefined {
  if (!ref) return undefined;
  try { const id = doc.tryFind(ref); return id === null ? undefined : doc.get(id).kind; } catch { return undefined; }
}

function text(c: Command): string {
  const s = [c.verb, ...c.pos, ...[...c.kv].map(([k, v]) => `${k}=${v}`)].join(" ");
  return s.length > 140 ? s.slice(0, 137) + "..." : s;
}

/** Material presets named by a color key are added to the palette on first use. */
export function presetColors(c: Command): string[] {
  const out: string[] = [];
  for (const [k, v] of c.kv) if (COLOR_KEYS.has(k)) { const g = v.split(".")[0]; if (MATERIALS[g]) out.push(v); }
  return out;
}
