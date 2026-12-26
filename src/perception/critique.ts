// critique: checks the document against its spec plus all lint rules, and returns a RANKED
// to-do list. It deliberately judges objective things (missing parts, color budget, light
// consistency, readability proxies), not taste.

import { styleOutliers, speckles } from "./style.js";
import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { rgbToOklab, oklabToOklch } from "../core/color.js";
import { checkExpect } from "./expect.js";
import { lint, Finding } from "./lint.js";
import { composition } from "./describe.js";
import { detailFindings } from "./detail.js";
import { cutSides, isSmall, sheetFindings, sheetSize, smallFindings } from "./small.js";

export function critique(doc: ArtDocument, waived?: Set<string>): string {
  const r = render(doc);
  const spec = doc.spec;
  const todo: { pri: number; text: string }[] = [];
  const ok: string[] = [];
  if (!spec.subject) todo.push({ pri: 2, text: 'no spec yet: record the brief first (spec subject="..." palette_max=N light=top_left parts=[...])' });
  if (spec.size) {
    const m = /^(\d+)x(\d+)$/.exec(String(spec.size));
    if (m && (+m[1] !== doc.canvas.w || +m[2] !== doc.canvas.h)) todo.push({ pri: 1, text: `canvas is ${doc.canvas.w}x${doc.canvas.h} but spec size is ${spec.size}` });
    else ok.push(`size ${spec.size}`);
  }
  { const ex = checkExpect(doc), no = ex.filter((e) => !e.ok); for (const e of no) todo.push({ pri: 1, text: `expected ${e.text}: ${e.is}` }); if (ex.length && !no.length) ok.push(`all ${ex.length} expectations hold`); }
  if (spec.parts?.length) {
    const missing = spec.parts.filter((p) => doc.tryFind(p) === null);
    const visible = new Set<number>();
    for (const o of r.owner) if (o) visible.add(o);
    const invisible = spec.parts.filter((p) => {
      const id = doc.tryFind(p);
      if (id === null) return false;
      const ids = [id, ...descendants(doc, id)];
      return !ids.some((i) => visible.has(i));
    });
    if (missing.length) todo.push({ pri: 1, text: `spec parts missing as nodes: ${missing.join(", ")}` });
    if (invisible.length) todo.push({ pri: 1, text: `spec parts present but not visible: ${invisible.join(", ")}` });
    if (!missing.length && !invisible.length) ok.push(`all ${spec.parts.length} parts present and visible`);
  }
  if (spec.light) {
    const wrong: string[] = [];
    for (const n of doc.nodes.values()) for (const e of n.effects) if ((e.type === "shade" || (e.type === "outline" && e.mode === "selective")) && e.light !== spec.light) wrong.push(`${doc.path(n.id)} (${e.type} light=${e.light})`);
    if (wrong.length) todo.push({ pri: 1, text: `light direction disagrees with spec (${spec.light}): ${wrong.join(", ")}` });
    else ok.push(`light ${spec.light} consistent across effects`);
  }
  // readability proxy: how much of the canvas is used, and is the silhouette too thin/fragmented
  const { w, h } = doc.canvas;
  let n = 0;
  for (const v of r.canvas.data) if (v) n++;
  const cov = n / (w * h);
  if (n && cov < 0.12) todo.push({ pri: 3, text: `subject covers only ${(cov * 100).toFixed(0)}% of the canvas; at ${spec.must_read_at ?? "1x"} it may read as tiny — scale up or crop the canvas` });
  const d = r.canvas.data;
  let edges: string[] = [];
  const rowHas = (y: number) => { for (let x = 0; x < w; x++) if (d[y * w + x]) return true; return false; };
  const colHas = (x: number) => { for (let y = 0; y < h; y++) if (d[y * w + x]) return true; return false; };
  if (n) { if (rowHas(0)) edges.push("top"); if (rowHas(h - 1)) edges.push("bottom"); if (colHas(0)) edges.push("left"); if (colHas(w - 1)) edges.push("right"); }
  // small art fills its canvas on purpose: only a part cut off without its outline is a problem
  const sheet = sheetSize(doc); // several pictures side by side: judge each cell, not the arrangement
  if (sheet) edges = [];
  else if (isSmall(doc)) edges = cutSides(doc, r);
  const scene = cov > 0.9; // a full illustration fills the frame on purpose
  if (edges.length && !spec.tileable && !scene) todo.push({ pri: 3, text: `content touches the canvas ${edges.join("/")} edge — it will look cropped; leave ≥1px margin (or set spec tileable=true for tiles)` });
  const comps = components(r.canvas.data, w, h);
  if (comps > 3 && !sheet) todo.push({ pri: 3, text: `${comps} separate pixel islands — a fragmented silhouette reads poorly at small sizes (check view silhouette)` });

  // rendering variety: one shader for every material reads as plastic. Pros choose per material:
  // planes for buildings and rock, cylinders for towers and limbs, clumps for foliage, nothing for
  // the moon or backdrops, and carry material in texture.
  const shadedBy = new Map<string, number>();
  let textured = 0, parts = 0;
  for (const nd of doc.nodes.values()) {
    if (nd.id === 0 || nd.kind === "group" || nd.hidden) continue;
    parts++;
    let how = "none";
    for (let a: typeof nd | undefined = nd; a && a.id !== 0; a = doc.nodes.get(a.parent)) {
      const sh = a.effects.find((e) => e.type === "shade");
      if (a.effects.some((e) => e.type === "texture")) { textured++; if (a === nd) { how = "texture"; break; } }
      if (sh && sh.type === "shade") { how = sh.form ?? "dome"; break; }
    }
    shadedBy.set(how, (shadedBy.get(how) ?? 0) + 1);
  }
  const dome = shadedBy.get("dome") ?? 0;
  if (!sheet && dome >= 4 && dome >= 0.6 * parts) todo.push({ pri: 1, text: `${dome} of ${parts} parts use the same dome shading: everything will look like soft plastic. Choose per material — shade form=cylinder (towers, trunks, masts), form=flat (walls, signs, sails, backdrops), texture kind=rock|foliage for rock and trees, and only dome for round soft forms` });
  if (!sheet && w * h >= 64 * 64 && n) {
    const st = analyzeFlat(r.canvas.data, w, h);
    if (st > 0.65) todo.push({ pri: 2, text: `${(st * 100).toFixed(0)}% of the picture is large flat single-color areas (professional scenes measured 44-60%): materials need texture — texture kind=bricks|planks|shingles|rock|foliage|waves|grain|grass on the ground and big objects, or break big areas with mid-size shapes (dunes, ridges, cloud masses). Keep skies as clean bands: dithered skies trade flatness for noise` });
    else ok.push(`texture coverage (${(st * 100).toFixed(0)}% large flat areas)`);
  }
  const outl = sheet ? [] : styleOutliers(doc);
  if (outl.length) todo.push({ pri: 1, text: `objects rendered outside the scene's style (mixed 2D/3D reads as amateur): ${outl.map((o) => `${o.name}: ${o.text}`).join(" | ")} — set one \`style preset=\` and let shading/texture follow it, or adjust these objects (measure what=style for the table)` });
  else if (doc.get(0).children.length >= 4) ok.push("objects rendered at a consistent level (style)");
  if (!sheet && !textured && parts >= 8 && w * h >= 64 * 64) todo.push({ pri: 2, text: "no part has a material texture: at this size, surfaces read as empty fills (try texture on the largest surfaces)" });

  // noise: pros keep most same-color clusters large (27-37% of clusters are ≤2px in the
  // references measured); dither seams, busy textures and glow rings push that to 70-85%
  if (!sheet && w * h >= 64 * 64 && n) {
    const sp = speckles(doc);
    if (sp.clusters >= 200 && sp.share > 0.55) todo.push({ pri: 2, text: `${(sp.share * 100).toFixed(0)}% of same-color clusters are 1-2 px specks (professional scenes measured 27-37%): the picture reads as noise. Biggest sources: ${sp.by.slice(0, 4).map((b) => `${b.name} (${b.tiny})`).join(", ")} — drop dither on gradients/shading, lower texture density, use fewer glow steps, prefer clean bands and big shapes` });
    else if (sp.clusters >= 200) ok.push(`clean clusters (${(sp.share * 100).toFixed(0)}% specks)`);
    const used = new Set<number>();
    for (const v of r.canvas.data) if (v) used.add(v);
    if (used.size > 26) todo.push({ pri: 2, text: `${used.size} colors on screen (professional scenes measured 6-18): share ramps between materials (e.g. one warm dark for wood shadow and rock shadow), cut ramps to 3-4 steps, and drop near-duplicates` });
  }
  const small = sheet ? sheetFindings(doc, r, sheet) : smallFindings(doc, r);
  todo.push(...small);
  if ((isSmall(doc) || sheet) && n && !small.length) ok.push(sheet ? "every cell holds on dark and light" : spec.tileable ? "no seams" : "parts separate; holds on dark and light");
  // detail: features, repetition, shading clusters, tangents, strokes (perception/detail.ts)
  const det = detailFindings(doc, r, !!sheet);
  for (const f of det) todo.push({ pri: f.pri, text: f.text });
  if (!det.length && [...doc.nodes.values()].some((x) => x.kind === "feature")) ok.push("features read (contrast, glints, pairs)");

  // hue drift: a ramp whose ends differ by more than ~70 degrees stops reading as one material
  // (meadow grass that turns teal in shadow, sand that turns pink)
  {
    const used = new Set<number>();
    for (const v of r.canvas.data) if (v) used.add(v);
    const drift: string[] = [];
    for (const [name, rp] of doc.palette.ramps) {
      const live = rp.indices.filter((i) => used.has(i) && !((isSmall(doc) || sheet) && doc.palette.lightnessTable()[i] < 0.42)); // the darks of small art double as lines: their hue is free
      if (live.length < 2) continue;
      const lch = live.map((i) => oklabToOklch(rgbToOklab(doc.palette.entry(i)!.rgb)));
      if (Math.min(...lch.map((q) => q.C)) < 0.04) continue;
      let span = Math.abs(lch[lch.length - 1].h - lch[0].h);
      if (span > 180) span = 360 - span;
      if (span > 70) drift.push(`${name} (${Math.round(span)}°)`);
    }
    if (drift.length) todo.push({ pri: 2, text: `ramps whose hue drifts too far across the steps you use: ${drift.join(", ")} — the darks stop reading as the same material; lower hue_shift (8-12) or use fewer steps` });
  }
  const findings = lint(doc, { waived });
  const by = new Map<string, Finding[]>();
  for (const f of findings) { if (f.severity === "info") continue; const l = by.get(f.rule) ?? []; l.push(f); by.set(f.rule, l); }
  for (const [rule, fs] of by) {
    const sev = fs[0].severity;
    if (sev === "info") continue;
    const pri = sev === "error" ? 0 : rule === "pillow_shading" || rule === "color_count" ? 1 : 2;
    const fixable = fs.filter((f) => f.fix).length;
    const where = fs.slice(0, 4).map((f) => (f.x !== undefined ? `(${f.x},${f.y})` : f.node ?? "")).join(" ");
    todo.push({ pri, text: `${fs.length}× ${rule}: ${fs[0].msg}${fs.length > 1 ? " …" : ""} [${where}${fs.length > 4 ? " …" : ""}]${fixable ? ` — ${fixable} auto-fixable (apply_fixes)` : ""}` });
  }
  todo.sort((a, b) => a.pri - b.pri);
  const label = ["BLOCKER", "HIGH", "MEDIUM", "LOW"];
  const lines = [`critique of "${spec.subject ?? "untitled"}" — ${todo.length ? `${todo.length} to-do` : "no issues found"}`];
  todo.forEach((t, i) => lines.push(`${i + 1}. [${label[t.pri]}] ${t.text}`));
  if (ok.length) lines.push(`ok: ${ok.join(" · ")}`);
  lines.push(composition(doc, r));
  lines.push(`not checked automatically: appeal, character, whether the pose/expression reads. Use ${isSmall(doc) || sheet ? "view kind=sprite" : "view actual + view silhouette"} and judge those yourself.`);
  return lines.join("\n");
}

function descendants(doc: ArtDocument, id: number): number[] {
  const out: number[] = [];
  const walk = (i: number) => { for (const c of doc.get(i).children) { out.push(c); walk(c); } };
  walk(id);
  return out;
}

function components(d: Uint8Array, w: number, h: number): number {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  let n = 0;
  for (let i = 0; i < d.length; i++) {
    if (!d[i] || seen[i]) continue;
    n++;
    stack.push(i); seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % w, y = (j - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const k = yy * w + xx;
        if (d[k] && !seen[k]) { seen[k] = 1; stack.push(k); }
      }
    }
  }
  return n;
}

/** Share of opaque pixels in 4-connected single-color areas of at least 400 px. */
function analyzeFlat(d: Uint8Array, w: number, h: number): number {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  let opaque = 0, flat = 0;
  for (let i = 0; i < d.length; i++) {
    if (!d[i]) continue;
    opaque++;
    if (seen[i]) continue;
    const c = d[i];
    const members: number[] = [];
    stack.push(i); seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      members.push(j);
      const x = j % w, y = (j - x) / w;
      if (x + 1 < w && !seen[j + 1] && d[j + 1] === c) { seen[j + 1] = 1; stack.push(j + 1); }
      if (x > 0 && !seen[j - 1] && d[j - 1] === c) { seen[j - 1] = 1; stack.push(j - 1); }
      if (y + 1 < h && !seen[j + w] && d[j + w] === c) { seen[j + w] = 1; stack.push(j + w); }
      if (y > 0 && !seen[j - w] && d[j - w] === c) { seen[j - w] = 1; stack.push(j - w); }
    }
    if (members.length >= 400) flat += members.length;
  }
  return opaque ? flat / opaque : 0;
}
