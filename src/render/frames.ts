// Frames of an animation: the document is rendered once per frame with its rigged sprites posed, so
// outlines, scene effects and everything else stay exactly what they are in the still picture.

import { writeFileSync } from "node:fs";
import { ArtDocument, ArtNode } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { render } from "../core/render.js";
import { Anim, playOrder, poseAt, posed, readRig } from "../core/rig.js";
import { readSculpt, SAnim, sculptAt } from "../core/sculpt.js";
import { sculptProps } from "../core/sculptnode.js";
import { encodeIndexed } from "./png.js";
import { encodeGIF } from "./gif.js";

export interface Frames { name: string; anim: Anim; w: number; h: number; frames: Uint8Array[]; docs: ArtDocument[]; nodes: string[] }

const anims = (n: ArtNode): Record<string, Anim> => (n.props.anims ? JSON.parse(n.props.anims) : {});

/** All sprites that have an animation of this name move together (a rider and a horse). */
export function frames(doc: ArtDocument, name?: string, node?: string): Frames {
  const only = node ? doc.find(node) : null;
  const rigs = [...doc.nodes.values()].filter((n) => n.kind === "sprite" && (n.props.rig || n.props.sculpt) && !n.hidden && (only === null || n.id === only));
  const all = [...new Set(rigs.flatMap((n) => Object.keys(anims(n))))];
  if (!all.length) throw new ArtError("there is no animation yet", { hint: "anim SPRITE NAME frames=8 ... end (help rig)" });
  if (!name && all.length > 1) throw new ArtError(`which animation? ${all.join(", ")}`, { hint: "give anim=NAME" });
  const want = (name ?? all[0]).toLowerCase(), who = rigs.filter((n) => anims(n)[want]);
  if (!who.length) throw new ArtError(`there is no animation "${want}"`, { suggestions: all });
  const lead = who.map((n) => anims(n)[want]).sort((a, b) => b.frames - a.frames)[0];
  const docs = Array.from({ length: lead.frames }, (_, f) => {
    const d = doc.clone();
    for (const n of who) {
      const a = anims(n)[want], m = d.nodes.get(n.id)!, order = playOrder(a);
      const own = a === lead || a.frames === lead.frames ? f : a.mode === "once" ? Math.min(f, a.frames - 1) : order[f % order.length];
      if (m.props.sculpt) { const s = readSculpt(m.props)!; m.props = sculptProps(d, m.props, sculptAt(s, a as unknown as SAnim, own), s).props; }
      else m.props = posed(m.props, poseAt(readRig(m.props)!, a, own));
    }
    d.touch();
    return d;
  });
  const bg = doc.canvas.bg !== "transparent" ? doc.palette.resolve(doc.canvas.bg) : 0;
  return { name: want, anim: lead, w: doc.canvas.w, h: doc.canvas.h, docs, nodes: who.map((n) => n.name), frames: docs.map((d) => { const c = render(d).canvas.data; return bg ? c.map((v) => v || bg) : c.slice(); }) };
}

const enlarge = (d: Uint8Array, w: number, h: number, s: number) => { if (s === 1) return d; const o = new Uint8Array(w * s * h * s); for (let y = 0; y < h * s; y++) for (let x = 0; x < w * s; x++) o[y * w * s + x] = d[((y / s) | 0) * w + ((x / s) | 0)]; return o; };

/** FILE.gif plays; FILE.png is a sheet with its frames described in FILE.json. */
export function exportAnim(doc: ArtDocument, file: string, name: string | undefined, node: string | undefined, scale: number): string {
  const f = frames(doc, name, node), s = Math.max(1, Math.min(32, Math.floor(scale))), W = f.w * s, H = f.h * s, order = playOrder(f.anim), lut = doc.palette.lut();
  if (/\.gif$/i.test(file)) {
    const delay = Math.max(2, Math.round(100 / f.anim.fps));
    writeFileSync(file, encodeGIF(W, H, order.map((i) => enlarge(f.frames[i], f.w, f.h, s)), lut, delay, f.anim.mode !== "once"));
    return `wrote ${file} (${f.name}: ${order.length} frames, ${W}x${H}, ${f.anim.fps} fps)`;
  }
  const png = /\.png$/i.test(file) ? file : `${file}.png`, n = f.frames.length, cols = Math.max(1, Math.min(n, Math.floor(4096 / W) || 1)), rows = Math.ceil(n / cols), out = new Uint8Array(W * cols * H * rows);
  f.frames.forEach((d, k) => { const e = enlarge(d, f.w, f.h, s), X = (k % cols) * W, Y = Math.floor(k / cols) * H; for (let y = 0; y < H; y++) out.set(e.subarray(y * W, (y + 1) * W), (Y + y) * W * cols + X); });
  writeFileSync(png, encodeIndexed(W * cols, H * rows, out, lut));
  const json = png.replace(/\.png$/i, ".json");
  writeFileSync(json, JSON.stringify({ image: png.split("/").pop(), animation: f.name, fps: f.anim.fps, mode: f.anim.mode, frameWidth: W, frameHeight: H, play: order, frames: f.frames.map((_, k) => ({ x: (k % cols) * W, y: Math.floor(k / cols) * H, w: W, h: H })) }, null, 1));
  return `wrote ${png} (${f.name}: ${n} frames of ${W}x${H}, ${cols} per row) and ${json}`;
}
