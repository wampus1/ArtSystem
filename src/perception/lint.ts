// Pixel-art lint: best practice turned into machine-checkable rules with locations and fixes.
// All rules are O(W*H) (plus small per-chain work) over the composited canvas.
//
// Finding ids are deterministic ("orphan_pixel@22,9") so they can be referenced by apply_fixes
// and waived with a reason across turns.

import { ArtDocument } from "../core/document.js";
import { render, Rendered } from "../core/render.js";
import { deltaE, lightness } from "../core/color.js";
import { PaletteEntry } from "../core/palette.js";
import { distanceInside } from "../core/raster.js";
import { lightDir } from "../core/effects.js";

export type Severity = "error" | "warn" | "info";

export interface Finding {
  id: string;
  rule: string;
  severity: Severity;
  x?: number;
  y?: number;
  node?: string;
  msg: string;
  fix?: string; // ArtScript that resolves it
}

export const RULES: Record<string, string> = {
  layout: "a node failed to resolve (bad reference, cycle, missing size) or resolved with a warning",
  orphan_pixel: "a pixel whose color matches none of its 8 neighbors (noise); isolated dots on transparency are info only",
  doubles: "an L-shaped corner in a 1px line (the corner pixel is redundant and makes the line look thick)",
  jaggies: "uneven step lengths in a line or curve (e.g. 3-1-3), which read as bumps; steps should be constant or change gradually",
  pillow_shading: "shading that follows the outline inward instead of a light direction",
  color_count: "more colors in use than the spec allows",
  near_duplicate_colors: "two colors in use that are nearly indistinguishable; merge them",
  ramp_contrast: "adjacent steps of a ramp too close in lightness to read as separate tones",
  off_canvas: "a node extends beyond the canvas",
  hidden_part: "a node is drawn but fully covered by others",
  sliver: "a node is mostly covered and only a 1px-thin strip of it shows (reads as noise; hide it, move it, or reorder)",
};

const N8: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

export interface LintOptions { rules?: string[]; waived?: Set<string> }

const lintCache = new WeakMap<ArtDocument, { key: string; out: Finding[] }>();

export function lint(doc: ArtDocument, opt: LintOptions = {}): Finding[] {
  const key = `${doc.version}|${opt.rules?.join(",") ?? "*"}|${opt.waived ? [...opt.waived].sort().join(",") : ""}|${JSON.stringify(doc.spec)}`;
  const hit = lintCache.get(doc);
  if (hit && hit.key === key) return hit.out;
  const out = lintUncached(doc, opt);
  lintCache.set(doc, { key, out });
  return out;
}

function lintUncached(doc: ArtDocument, opt: LintOptions): Finding[] {
  const r = render(doc);
  const on = (rule: string) => !opt.rules || opt.rules.includes(rule);
  const out: Finding[] = [];
  const add = (f: Omit<Finding, "id"> & { id?: string }) => {
    const id = f.id ?? `${f.rule}@${f.x ?? ""},${f.y ?? ""}${f.node && f.x === undefined ? f.node : ""}`;
    if (opt.waived?.has(id)) return;
    out.push({ ...f, id });
  };
  if (on("layout")) {
    for (const e of r.errors) add({ rule: "layout", severity: "error", node: doc.path(e.node), msg: e.msg, id: `layout@${doc.path(e.node)}` });
    for (const w of r.warnings) add({ rule: "layout", severity: "info", node: doc.path(w.node), msg: w.msg, id: `layout_note@${doc.path(w.node)}:${hash(w.msg)}` });
  }
  if (on("orphan_pixel")) orphans(doc, r, add);
  if (on("doubles")) doubles(doc, r, add);
  if (on("jaggies")) jaggies(doc, r, add);
  if (on("pillow_shading")) pillow(doc, r, add);
  if (on("color_count") || on("near_duplicate_colors") || on("ramp_contrast")) colors(doc, r, add, on);
  if (on("off_canvas") || on("hidden_part") || on("sliver")) nodeChecks(doc, r, add, on);
  const rank: Record<Severity, number> = { error: 0, warn: 1, info: 2 };
  out.sort((a, b) => rank[a.severity] - rank[b.severity] || a.rule.localeCompare(b.rule) || (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));
  return out;
}

function hash(s: string): string {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36).slice(0, 5);
}

type Add = (f: Omit<Finding, "id"> & { id?: string }) => void;

function ownerPath(doc: ArtDocument, r: Rendered, x: number, y: number): string | undefined {
  const id = r.owner[y * doc.canvas.w + x];
  return id ? doc.path(id) : undefined;
}

function key(doc: ArtDocument, idx: number): string {
  return idx === 0 ? "." : doc.palette.entry(idx)?.key ?? `#${idx}`;
}

function orphans(doc: ArtDocument, r: Rendered, add: Add) {
  const { w, h } = doc.canvas, d = r.canvas.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = d[y * w + x];
    if (!c) continue;
    // fast path: any same-colored neighbor means not an orphan (no allocation)
    let same = false;
    for (let k = 0; k < 8 && !same; k++) {
      const xx = x + N8[k][0], yy = y + N8[k][1];
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && d[yy * w + xx] === c) same = true;
    }
    if (same) continue;
    let opaque = 0;
    const counts = new Map<number, number>();
    for (const [dx, dy] of N8) {
      const xx = x + dx, yy = y + dy;
      const v = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : d[yy * w + xx];
      if (v) { opaque++; counts.set(v, (counts.get(v) ?? 0) + 1); }
    }
    // deliberate single-pixel details: a node that is itself tiny (an eye, a stud)
    const oid = r.owner[y * w + x];
    if (oid) {
      const n = doc.get(oid);
      const b = r.layout.boxes.get(oid);
      if (n.kind !== "pixels" && b && b.w * b.h <= 4 && n.overlay.size === 0) continue;
      if (n.kind === "mirror") {
        const sb = r.layout.boxes.get(doc.tryFind(n.props.source) ?? -1);
        if (sb && sb.w * sb.h <= 4) continue;
      }
    }
    if (!opaque) { add({ rule: "orphan_pixel", severity: "info", x, y, node: ownerPath(doc, r, x, y), msg: `isolated ${key(doc, c)} pixel on transparency (fine if it's a sparkle/star)` }); continue; }
    let best = 0, bc = 0;
    for (const [v, n] of counts) if (n > bc) { bc = n; best = v; }
    add({ rule: "orphan_pixel", severity: "warn", x, y, node: ownerPath(doc, r, x, y), msg: `single ${key(doc, c)} pixel surrounded by other colors`, fix: `set (${x},${y})=${key(doc, best)}` });
  }
}

function doubles(doc: ArtDocument, r: Rendered, add: Add) {
  const { w, h } = doc.canvas, d = r.canvas.data;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  const arm = (x: number, y: number, dx: number, dy: number, c: number) => { let n = 0; while (at(x + dx * (n + 1), y + dy * (n + 1)) === c && n < 64) n++; return n; };
  const flagged = new Set<number>(); // one report per L: either pixel fixes it, fixing both breaks the line
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = d[y * w + x];
    if (!c) continue;
    // exactly two same-color 4-neighbors, perpendicular to each other
    const n4: [number, number][] = [];
    for (const v of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) if (at(x + v[0], y + v[1]) === c) n4.push(v);
    if (n4.length !== 2) continue;
    const [a, b] = n4;
    if (a[0] === -b[0] && a[1] === -b[1]) continue; // straight, not a corner
    // removing p must keep everything connected: other same-color diagonals must touch a or b
    let redundant = true;
    for (const [dx, dy] of N8) {
      if (dx === 0 || dy === 0) continue;
      if (at(x + dx, y + dy) !== c) continue;
      const touchA = Math.abs(dx - a[0]) + Math.abs(dy - a[1]) === 1, touchB = Math.abs(dx - b[0]) + Math.abs(dy - b[1]) === 1;
      if (!touchA && !touchB) { redundant = false; break; }
    }
    if (!redundant) continue;
    if (at(x + a[0] + b[0], y + a[1] + b[1]) === c) continue; // filled corner, not a line
    if (Math.min(arm(x, y, a[0], a[1], c), arm(x, y, b[0], b[1], c)) > 1) continue; // deliberate square corner
    const ramp = doc.palette.rampOf(c);
    if (ramp) {
      // a stroke is a line against OTHER materials; if this pixel touches another tone of its own
      // ramp (even diagonally) it is part of a shading cluster, whose shape isn't a "double"
      let bandEdge = false;
      for (const [dx, dy] of N8) { const v = at(x + dx, y + dy); if (v && v !== c && doc.palette.rampOf(v) === ramp) { bandEdge = true; break; } }
      if (bandEdge) continue;
    }
    const counts = new Map<number, number>();
    for (const [dx, dy] of N8) { const v = at(x + dx, y + dy); if (v !== c) counts.set(v, (counts.get(v) ?? 0) + 1); }
    let best = 0, bc = -1;
    for (const [v, n] of counts) if (n > bc) { bc = n; best = v; }
    if (flagged.has((y - 1) * w + x) || flagged.has(y * w + x - 1)) continue;
    flagged.add(y * w + x);
    add({ rule: "doubles", severity: "warn", x, y, node: ownerPath(doc, r, x, y), msg: `L-corner in a 1px ${key(doc, c)} line makes it look doubled`, fix: `set (${x},${y})=${key(doc, best)}` });
  }
}

/** Trace 1px chains per color and check run-length regularity on monotone stretches. */
function jaggies(doc: ArtDocument, r: Rendered, add: Add) {
  const { w, h } = doc.canvas, d = r.canvas.data;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  const deg = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = d[y * w + x];
    if (!c) continue;
    let n = 0;
    for (const [dx, dy] of N8) if (at(x + dx, y + dy) === c) n++;
    deg[y * w + x] = n;
  }
  const seen = new Uint8Array(w * h);
  const isLine = (i: number) => deg[i] >= 1 && deg[i] <= 2;
  const reported = new Set<string>();
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !isLine(start) || deg[start] !== 1) continue; // start from endpoints
    const c = d[start];
    const chain: [number, number][] = [];
    let cur = start, prev = -1;
    while (cur >= 0 && !seen[cur] && isLine(cur)) {
      seen[cur] = 1;
      const cx = cur % w, cy = (cur - cx) / w;
      chain.push([cx, cy]);
      let next = -1;
      // prefer 4-neighbors so we walk the line in order
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const xx = cx + dx, yy = cy + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (j !== prev && !seen[j] && d[j] === c) { next = j; break; }
      }
      prev = cur; cur = next;
    }
    if (chain.length < 6) continue;
    // split into stretches monotone in both axes
    let s = 0;
    while (s < chain.length - 1) {
      let sx = 0, sy = 0, e = s + 1;
      for (; e < chain.length; e++) {
        const dx = Math.sign(chain[e][0] - chain[e - 1][0]), dy = Math.sign(chain[e][1] - chain[e - 1][1]);
        if ((dx && sx && dx !== sx) || (dy && sy && dy !== sy)) break;
        if (dx) sx = dx; if (dy) sy = dy;
      }
      checkStretch(chain.slice(s, e));
      s = e - 1;
    }
  }
  function checkStretch(pts: [number, number][]) {
    if (pts.length < 6) return;
    const spanX = Math.abs(pts[pts.length - 1][0] - pts[0][0]), spanY = Math.abs(pts[pts.length - 1][1] - pts[0][1]);
    if (!spanX || !spanY) return; // straight horizontal/vertical
    const major = spanX >= spanY ? 0 : 1, minor = 1 - major;
    const runs: { len: number; at: [number, number] }[] = [];
    for (const p of pts) {
      const last = runs[runs.length - 1];
      if (last && last.at[minor] === p[minor]) last.len++;
      else runs.push({ len: 1, at: p });
    }
    if (runs.length < 4) return;
    for (let i = 1; i < runs.length - 1; i++) {
      // the end runs may be truncated (only ever longer in reality), so next to an end
      // only a dip is certain; a peak needs two complete neighbors
      const nearEnd = i === 1 || i === runs.length - 2;
      const a = runs[i - 1].len, b = runs[i].len, cc = runs[i + 1].len;
      const dip = b <= Math.min(a, cc) - 2, peak = b >= Math.max(a, cc) + 2;
      const bump = dip || (peak && !nearEnd);
      if (!bump) continue;
      const [x, y] = runs[i].at;
      const id = `jaggies@${x},${y}`;
      if (reported.has(id)) continue;
      reported.add(id);
      add({ rule: "jaggies", severity: "warn", x, y, node: ownerPath(doc, r, x, y), msg: `step lengths ${a}-${b}-${cc} along this line form a bump; aim for constant or gradually changing steps (e.g. 3-3-2-2-1)`, id });
    }
  }
}

/** Compare how tone correlates with distance-to-edge vs. with the light direction, per top-level form. */
function pillow(doc: ArtDocument, r: Rendered, add: Add) {
  const pal = doc.palette;
  const light = lightDir(String(doc.spec.light ?? "top_left"));
  for (const id of doc.root().children) {
    const l = r.nodes.get(id);
    if (!l || !l.raster.w) continue;
    const { w, h, data } = l.raster;
    const mask = new Uint8Array(w * h);
    let n = 0;
    for (let i = 0; i < mask.length; i++) if (data[i] && pal.rampOf(data[i])) { mask[i] = 1; n++; }
    if (n < 30) continue;
    const dist = distanceInside(mask, w, h);
    // per-ramp normalized step so mixed materials compare fairly
    const xs: number[] = [], ds: number[] = [], ps: number[] = [];
    let cx = 0, cy = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i]) { cx += i % w; cy += Math.floor(i / w); }
    cx /= n; cy /= n;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const e = pal.entry(data[i])!;
      const ramp = pal.rampOf(data[i])!;
      xs.push(e.step / Math.max(1, ramp.indices.length - 1));
      ds.push(Math.min(dist[i], 4));
      const px = (i % w) - cx, py = Math.floor(i / w) - cy;
      ps.push(-(px * light[0] + py * light[1])); // larger = closer to the light
    }
    const cd = corr(xs, ds), cp = corr(xs, ps);
    if (cd > 0.55 && Math.abs(cp) < 0.2) {
      add({ rule: "pillow_shading", severity: "warn", node: doc.path(id), msg: `tone follows distance from the edge (r=${cd.toFixed(2)}) but not the light direction (r=${cp.toFixed(2)}): pillow shading. Shade from one side (spec light=${doc.spec.light ?? "top_left"})`, fix: `shade ${doc.path(id)} light=${doc.spec.light ?? "top_left"}` });
    }
  }
}

function corr(a: number[], b: number[]): number {
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}

function colors(doc: ArtDocument, r: Rendered, add: Add, on: (r: string) => boolean) {
  const used = new Map<number, number>();
  for (const v of r.canvas.data) if (v) used.set(v, (used.get(v) ?? 0) + 1);
  const pal = doc.palette;
  const max = doc.spec.palette_max;
  if (on("color_count") && max && used.size > max) {
    const least = [...used].sort((a, b) => a[1] - b[1]).slice(0, used.size - max).map(([i, n]) => `${pal.entry(i)!.key}(${n}px)`);
    add({ rule: "color_count", severity: "warn", msg: `${used.size} colors in use; spec allows ${max}. Least used: ${least.join(", ")}`, id: "color_count" });
  }
  if (on("near_duplicate_colors")) {
    const ids = [...used.keys()];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = pal.entry(ids[i])!, b = pal.entry(ids[j])!;
      const de = deltaE(a.rgb, b.rgb);
      if (de < 0.035) add({ rule: "near_duplicate_colors", severity: "warn", msg: `${a.name} and ${b.name} are nearly identical (ΔE=${de.toFixed(3)}); use one`, id: `near_duplicate_colors@${a.name}~${b.name}` });
    }
  }
  if (on("ramp_contrast")) {
    for (const ramp of pal.ramps.values()) {
      if (!ramp.indices.some((i) => used.has(i))) continue;
      for (let s = 1; s < ramp.indices.length; s++) {
        const a = pal.entry(ramp.indices[s - 1])!, b = pal.entry(ramp.indices[s])!;
        const dl = Math.abs(lightnessOf(b) - lightnessOf(a));
        if (dl < 0.045) add({ rule: "ramp_contrast", severity: "warn", msg: `${a.name}→${b.name} lightness differs by only ${dl.toFixed(3)}; tones will merge (aim ≥ 0.06)`, id: `ramp_contrast@${a.name}` });
      }
    }
  }
}

const lightnessOf = (e: PaletteEntry) => lightness(e.rgb);

function nodeChecks(doc: ArtDocument, r: Rendered, add: Add, on: (r: string) => boolean) {
  const { w, h } = doc.canvas;
  const visible = new Map<number, number>();
  for (const o of r.owner) if (o) visible.set(o, (visible.get(o) ?? 0) + 1);
  for (const n of doc.nodes.values()) {
    if (n.id === 0 || n.hidden) continue;
    const b = r.layout.boxes.get(n.id);
    if (!b) continue;
    if (on("off_canvas") && n.kind !== "group" && n.name !== "paint" && (b.x < 0 || b.y < 0 || b.x + b.w > w || b.y + b.h > h)) {
      add({ rule: "off_canvas", severity: "warn", node: doc.path(n.id), msg: `box (${b.x},${b.y}) ${b.w}x${b.h} extends beyond the ${w}x${h} canvas`, id: `off_canvas@${doc.path(n.id)}` });
    }
    if (on("hidden_part") && n.kind !== "group" && n.name !== "paint") {
      const l = r.nodes.get(n.id);
      let drawn = 0;
      if (l) for (const v of l.raster.data) if (v) drawn++;
      const vis = visible.get(n.id) ?? 0;
      if (on("sliver") && vis > 0 && vis < drawn * 0.5) {
        // is every visible pixel on the edge of the visible region (no visible pixel with 4 visible neighbors)?
        let thick = false;
        const own = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && r.owner[y * w + x] === n.id;
        for (let y = 0; y < h && !thick; y++) for (let x = 0; x < w; x++) if (own(x, y) && own(x + 1, y) && own(x - 1, y) && own(x, y + 1) && own(x, y - 1)) { thick = true; break; }
        if (!thick) add({ rule: "sliver", severity: "warn", node: doc.path(n.id), msg: `only ${vis} of ${drawn} pixels show, as a thin strip — hide, move or reorder ${n.name}`, id: `sliver@${doc.path(n.id)}` });
      }
      if (drawn > 0 && !vis) add({ rule: "hidden_part", severity: "warn", node: doc.path(n.id), msg: `${drawn} pixels drawn but none visible (covered by later nodes); reorder with "order ${n.name} front"?`, id: `hidden_part@${doc.path(n.id)}` });
    }
  }
}

export function formatFindings(fs: Finding[], showInfo: boolean, limit = 40): string {
  const shown = fs.filter((f) => showInfo || f.severity !== "info");
  const counts = new Map<string, number>();
  for (const f of shown) counts.set(`${f.severity} ${f.rule}`, (counts.get(`${f.severity} ${f.rule}`) ?? 0) + 1);
  const head = shown.length ? `${shown.length} findings: ${[...counts].map(([k, n]) => `${n} ${k}`).join(", ")}` : "lint clean ✓";
  const lines = shown.slice(0, limit).map((f) => `${f.id} [${f.severity}]${f.node ? ` ${f.node}` : ""}: ${f.msg}${f.fix ? `  → fix: ${f.fix}` : ""}`);
  if (shown.length > limit) lines.push(`… ${shown.length - limit} more (filter with rules=[...])`);
  const info = fs.length - shown.length;
  if (info) lines.push(`(${info} info findings hidden; show_info=true to list)`);
  return [head, ...lines].join("\n");
}
