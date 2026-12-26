// describe: the scene as text. Tree with kinds, boxes, colors, relations, visibility and edit
// counts, plus composition statistics computed from the composited canvas.

import { Anim, readRig } from "../core/rig.js";
import { readSculpt, solveJoints, stillPose } from "../core/sculpt.js";
import { ArtDocument, ArtNode, ROOT, Placement } from "../core/document.js";
import { render, Rendered, opaqueCount, visibleCounts } from "../core/render.js";

export interface DescribeOptions { depth?: number; node?: string; /** max children listed per group (default 40; 200 with node=) */ maxChildren?: number }

function placementText(p: Placement | null, n: ArtNode): string {
  if (n.kind === "mirror") return `mirror of ${n.props.source} across ${n.props.across ?? "canvas center"}${n.props.axis === "horizontal" ? " (top↔bottom)" : ""}`;
  if (!p) return n.kind === "group" ? "" : (n.props.points || n.props.from) ? "absolute points" : "unplaced";
  switch (p.mode) {
    case "at": return `at ${p.at}`;
    case "anchor": return `${p.pin} at ${p.target}`;
    case "rel": return `${p.dir.replace("_", " ")} ${p.ref}${p.gap === "0" ? " (touching)" : ` gap ${p.gap}`}${p.align !== "center" ? ` align ${p.align}` : ""}`;
    case "inside": return `inside ${p.ref}${p.fx === 0.5 && p.fy === 0.5 ? " centered" : ` at (${p.fx},${p.fy})`}`;
    case "on": return `${p.embed ? "embedded in" : "standing on"} ${p.ref}${p.fx !== 0.5 ? ` at ${p.fx}` : ""}`;
  }
}

export function describe(doc: ArtDocument, opt: DescribeOptions = {}): string {
  const r = render(doc);
  const { w, h } = doc.canvas;
  const lines: string[] = [];
  const vc = visibleCounts(r);
  const visible = { get: (id: number) => vc[id] };
  const hist = new Uint8Array(256), cd = r.canvas.data;
  for (let i = 0; i < cd.length; i++) hist[cd[i]] = 1;
  const used = { size: hist.reduce((a, v, i) => a + (i && v ? 1 : 0), 0) };
  const nodeCount = doc.nodes.size - 1;
  lines.push(`canvas ${w}x${h} ${doc.canvas.mode} · palette ${doc.palette.size} colors (${used.size} in use) · ${nodeCount} nodes`);
  if (doc.spec.subject) lines.push(`spec: ${doc.spec.subject}${doc.spec.light ? ` · light ${doc.spec.light}` : ""}${doc.spec.palette_max ? ` · max ${doc.spec.palette_max} colors` : ""}`);

  const maxDepth = opt.depth ?? 99;
  const start = opt.node ? doc.find(opt.node) : ROOT;
  const label = (id: number): string => {
    const n = doc.get(id);
    const b = r.layout.boxes.get(id);
    const parts: string[] = [];
    parts.push(`${n.name} ${n.kind}`);
    if (b) parts.push(n.kind === "group" ? `box (${b.x},${b.y}) ${b.w}x${b.h}` : `${b.w}x${b.h} at (${b.x},${b.y})`);
    else parts.push("UNRESOLVED");
    const colors = ["fill", "stroke", "color"].filter((k) => n.props[k]).map((k) => `${k}=${n.props[k]}`);
    if (colors.length) parts.push(colors.join(" "));
    if (n.kind === "sprite") parts.push(n.props.legend.replace(/#=\S+ ?/, "").replace(/:(matte|flat)\b/g, "") + ` · light ${n.props.light}${n.props.rig ? ` · rigged: ${readRig(n.props)!.parts.length} parts` : ""}`);
    const pt = placementText(n.place, n);
    if (pt) parts.push(pt);
    if (n.props.offset) parts.push(`offset ${n.props.offset}`);
    const fx = n.effects.map((e) => (e.type === "outline" ? `outline ${e.mode} ${e.color}` : e.type === "aa" ? `aa ${e.edges}${e.against ? ` against ${e.against}` : ""}` : e.type === "gradient" ? `gradient from ${e.from}${e.dither ? " dithered" : ""}${e.ease ? ` ease ${e.ease}` : ""}` : e.type === "texture" ? `texture ${e.kind} scale ${e.scale}` : e.type === "reflect" ? `reflects ${e.source} (${e.style})` : e.type === "glow" ? `glow from ${e.source} r${e.radius}` : e.type === "wrap" ? `wrap ${e.color} rows ${e.rows[0]}..${e.rows[1]}` : e.type === "contact" ? `${e.style} where it meets ${e.on}` : e.type === "glass" ? `glass level ${e.level} ${e.color}` : e.type === "marks" ? `marks ${e.glyph} density ${e.density} zone ${e.zone}${e.tufts ? " tufts" : ""}` : e.type === "figure" ? `figure (light ${e.light}, depth steps of ${e.unit}px, contact ${e.contact})` : e.type === "patch" ? `patch ${e.rows[0]?.length ?? 0}x${e.rows.length} at +(${e.at[0]},${e.at[1]}) stage ${e.stage}` : `shade ${e.form ?? "dome"} ${e.light}${e.form === "flat" ? "" : ` ${e.style}`}${e.dither ? " dither" : ""}`));
    if (fx.length) parts.push(`[${fx.join("; ")}]`);
    if (n.overlay.size) parts.push(`${n.overlay.size} manual px`);
    if (n.hidden) parts.push("HIDDEN");
    else if (n.kind !== "group") {
      const l = r.nodes.get(id);
      const drawn = l ? opaqueCount(l) : 0;
      const vis = visible.get(id) ?? 0;
      if (drawn && vis < drawn) parts.push(vis === 0 ? "NOT VISIBLE (covered)" : `${Math.round((100 * vis) / drawn)}% visible`);
    }
    const err = r.errors.find((e) => e.node === id);
    if (err) parts.push(`ERROR: ${err.msg}`);
    for (const wn of r.warnings.filter((x) => x.node === id)) parts.push(`note: ${wn.msg}`);
    if (n.note) parts.push(`"${n.note}"`);
    return parts.join(" · ");
  };
  const emit = (id: number, prefix: string, connector: string, depth: number) => {
    lines.push(prefix + connector + label(id));
    const kids = doc.get(id).children;
    if (!kids.length) return;
    const childPrefix = prefix + (connector === "" ? "" : connector === "└─ " ? "   " : "│  ");
    if (depth >= maxDepth) { lines.push(`${childPrefix}└─ … ${kids.length} children (raise depth to see)`); return; }
    const max = opt.maxChildren ?? (opt.node ? 200 : 40);
    const shown = kids.length > max ? kids.slice(0, max) : kids;
    shown.forEach((c, i) => emit(c, childPrefix, i === kids.length - 1 ? "└─ " : "├─ ", depth + 1));
    if (shown.length < kids.length) lines.push(`${childPrefix}└─ … ${kids.length - shown.length} more children (describe node=${doc.path(id) || "NAME"} to list them)`);
  };
  if (start === ROOT) doc.root().children.forEach((c) => emit(c, "", "", 0));
  else emit(start, "", "", 0);
  if (start !== ROOT && doc.get(start).kind === "sprite") {
    const n = doc.get(start), rig = readRig(n.props);
    const sc = readSculpt(n.props);
    if (sc) {
      const f = (p: number[]) => `(${p.map((v) => +v.toFixed(1)).join(",")})`;
      lines.push(`sculpt ${sc.w}x${sc.h}, yaw ${sc.yaw}, pitch ${sc.pitch}, face ${sc.right ? "right" : "left"}, scale ${sc.scale}`, "joints: " + sc.joints.map((j) => `${j.name} ${f(j.loc ?? j.p)}${j.in ? ` in ${j.in}` : ""}${j.parent ? ` parent=${j.parent}` : ""}`).join(" · "));
      lines.push(`poses: ${["rest", ...Object.keys(JSON.parse(n.props.poses ?? "{}"))].join(", ")} · animations: ${Object.keys(JSON.parse(n.props.anims ?? "{}")).join(", ") || "none"}`, `parts (change one with: sculpt ${n.name} add=true / part NAME / its lines / end):`);
      const real = solveJoints(sc, stillPose()).at, off = new Set(sc.hidden ?? []), tell = (home: string | undefined, pad: string) => { for (const p of sc.parts) { if (p.in !== home) continue; const j = p.piece === p.name ? sc.joints.find((q) => q.name === p.piece) : undefined, put = p.loc && p.in ? { p: p.loc.v, d: p.loc.deg } : j ? { p: j.p, d: j.turned ?? 0 } : undefined, w = j && p.rule ? ` at=${f(real.get(j.name)!.p)}` : "", at = put ? ` at=${f(put.p)}${put.d ? ` turn=${put.d}` : ""}` : "", word = p.group ? "group" : "part"; lines.push(`${pad}${p.rule ? `${!p.in ? p.rule.text : p.rule.text.replace(/^(\s*\w+\s+\S+)/, `$1 in=${p.in}`)}    (now${w})` : `${word} ${p.name}${p.in ? ` in=${p.in}` : ""}${at}`}${off.has(p.name) ? "    (hidden)" : ""}`, ...p.lines.filter((l) => !l.made).map((l) => pad + "  " + (l.src ?? l.text))); if (p.group) tell(p.name, pad + "  "); } }; tell(undefined, "  ");
    } else if (rig) {
      lines.push("bones: " + rig.bones.map((b) => `${b.name} (${b.x0},${b.y0}) (${b.x1},${b.y1})${b.parent ? ` parent=${b.parent}` : ""}`).join(" · "));
      lines.push(`poses: ${["rest", ...Object.keys(JSON.parse(n.props.poses ?? "{}"))].join(", ")} · animations: ${Object.entries<Anim>(JSON.parse(n.props.anims ?? "{}")).map(([k, a]) => `${k} (${a.frames} frames, ${a.fps} fps, ${a.mode})`).join(", ") || "none"}`);
      lines.push(`parts (redraw one with: sprite ${n.name} add=true / part NAME / its lines / end):`);
      for (const p of rig.parts) lines.push(`  part ${p.name} bones=[${p.bones.join(",")}] z=${p.z}${p.depth ? ` depth=${p.depth}` : ""}${p.off ? " off" : ""}`, ...p.lines.map((l) => "    " + l.text));
    } else if (n.props.src) lines.push(`drawn with these lines (add more with sprite ${n.name} add=true; give them to parts of a rig by letter or number: part NAME bones=... take=[...]):`, ...(JSON.parse(n.props.src) as { text: string }[]).map((l, i) => `  ${String(i + 1).padStart(2)} ${l.text}`));
    if (!rig && !sc) lines.push(`map (edit and send it back as: sprite ${n.name} / rows / end; letters keep their materials):`, ...n.props.rows.split("/").map((r) => "  " + r));
  }
  lines.push(composition(doc, r));
  return lines.join("\n");
}

export function composition(doc: ArtDocument, r: Rendered): string {
  const { w, h } = doc.canvas, d = r.canvas.data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0, sx = 0, sy = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!d[y * w + x]) continue;
    n++; sx += x; sy += y;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (!n) return "composition: canvas is empty";
  const cx = sx / n + 0.5, cy = sy / n + 0.5;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  // silhouette left-right symmetry around the content's own center
  let match = 0, tot = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const mx = x0 + x1 - x;
    const a = d[y * w + x] !== 0, b = d[y * w + mx] !== 0;
    if (a || b) { tot++; if (a === b) match++; }
  }
  const sym = tot ? match / tot : 1;
  const balanceX = cx - w / 2, balanceY = cy - h / 2;
  const desc = (v: number, size: number, neg: string, pos: string) => (Math.abs(v) < size * 0.06 ? "centered" : `${v < 0 ? neg : pos} by ${Math.abs(v).toFixed(1)}px`);
  return [
    `composition: content (${x0},${y0})-(${x1},${y1}) ${bw}x${bh} · ${n} px = ${Math.round((100 * n) / (w * h))}% of canvas, ${Math.round((100 * n) / (bw * bh))}% of its box`,
    `  mass center (${cx.toFixed(1)},${cy.toFixed(1)}): horizontally ${desc(balanceX, w, "left", "right")}, vertically ${desc(balanceY, h, "high", "low")}`,
    `  margins L${x0} R${w - 1 - x1} T${y0} B${h - 1 - y1} · silhouette L/R symmetry ${(sym * 100).toFixed(0)}%`,
  ].join("\n");
}
