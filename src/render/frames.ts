// Frames of an animation: the document is rendered once per frame with its rigged sprites posed, so
// outlines, scene effects and everything else stay exactly what they are in the still picture.

import { writeFileSync } from "node:fs";
import { ArtDocument, ArtNode } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { render } from "../core/render.js";
import { Anim, playOrder, poseAt, posed, readRig } from "../core/rig.js";
import { readSculpt, SAnim, sculptAt } from "../core/sculpt.js";
import { prepare, sculptProps } from "../core/sculptnode.js";
import { breathe, followJoints, fxNodes, setFx } from "../core/fxnode.js";
import { Tween, tweened, WHOLE } from "../core/tween.js";
import { evalPoint } from "../core/expr.js";
import { readFx } from "../core/fx.js";
import { encodeIndexed } from "./png.js";
import { encodeGIF } from "./gif.js";

export interface Frames { name: string; anim: Anim; w: number; h: number; frames: Uint8Array[]; docs: ArtDocument[]; nodes: string[]; /** the number of each frame given: not all of them in a quick look */ index: number[] }

const anims = (n: ArtNode): Record<string, Anim> => (n.props.anims ? JSON.parse(n.props.anims) : {});

/** Names of all animations in the picture; effects alone loop as "loop". */
export function animNames(doc: ArtDocument, node?: string): string[] {
  const only = node ? doc.find(node) : null, l = [...doc.nodes.values()].filter((n) => !n.hidden && (only === null || n.id === only)), own = [...new Set(l.filter((n) => !n.props.fx).flatMap((n) => Object.keys(anims(n))))];
  return own.length ? own : l.some((n) => n.props.fx) ? ["loop"] : [];
}
/** All sprites that have an animation of this name move together (a rider and a horse); effects burn along. */
export function frames(doc: ArtDocument, name?: string, node?: string, some?: number): Frames {
  const all = animNames(doc, node); if (!all.length) throw new ArtError("there is no animation yet", { hint: "anim SPRITE NAME frames=8 ... end (help motion), or fx NAME fire ... (help fx)" });
  if (!name && all.length > 1) throw new ArtError(`which animation? ${all.join(", ")}`, { hint: "give anim=NAME" });
  const want = (name ?? all[0]).toLowerCase(); if (!all.includes(want)) throw new ArtError(`there is no animation "${want}"`, { suggestions: all });
  const only = node ? doc.find(node) : null, who = [...doc.nodes.values()].filter((n) => !n.hidden && !n.props.fx && (only === null || n.id === only) && anims(n)[want]), fx = fxNodes(doc);
  const lead = [...who, ...(who.length ? [] : fx)].map((n) => anims(n)[who.length ? want : "loop"]).sort((a, b) => b.frames - a.frames)[0];
  const own = (a: Anim, f: number) => { const order = playOrder(a); return a === lead || a.frames === lead.frames ? f : a.mode === "once" ? Math.min(f, a.frames - 1) : order[f % order.length]; };
  const index = some && some < lead.frames ? Array.from({ length: Math.max(1, Math.floor(some)) }, (_, k) => Math.floor((k * lead.frames) / Math.max(1, Math.floor(some)))) : Array.from({ length: lead.frames }, (_, f) => f);
  prepare(doc, who.filter((n) => n.props.sculpt).flatMap((n) => { const s = readSculpt(n.props)!, a = anims(n)[want]; return index.map((f) => ({ props: n.props, model: s, pose: sculptAt(s, a as unknown as SAnim, own(a, f)) })); }));
  const docs = index.map((f) => {
    const d = doc.clone(), times = new Map<string, [number, number]>();
    for (const n of who) {
      const a = anims(n)[want], m = d.nodes.get(n.id)!, at = own(a, f);
      if (m.props.sculpt) { const s = readSculpt(m.props)!; m.props = sculptProps(d, m.props, sculptAt(s, a as unknown as SAnim, at), s).props; }
      else if (m.props.rig) m.props = posed(m.props, poseAt(readRig(m.props)!, a, at));
      const go = tweened([...(a.tweens ?? []), ...((a as unknown as SAnim).drives ?? [])].filter((q): q is Tween => "k" in q && q.k === "tween" && q.joints[0] === WHOLE), at).get(WHOLE)?.move;
      if (go) { const was = m.props.offset ? evalPoint(m.props.offset, () => 0) : [0, 0]; m.props = { ...m.props, offset: `(${Math.round(was[0] + go[0])},${Math.round(was[1] + go[1])})` }; }
    }
    for (const n of fx) {
      const a = anims(n).loop, q = readFx(n.props)!; let t: number | null, young = 0, old = 1;
      if (a.mode === "once") { const at = ((f - (q.start ?? 0)) / lead.fps) * a.fps; t = at < 0 || at >= a.frames ? null : at / a.frames; }
      else { const turns = Math.max(1, Math.round((lead.frames / lead.fps) * (a.fps / a.frames))); t = ((f / lead.frames) * turns) % 1;
        // begun at start=, turned off at stop=: a stream reaches out first, and its rest flies on after
        const life = lead.frames / turns / q.speed, from = q.start, to = q.stop; if (who.length && (from !== undefined || to !== undefined)) { if (from !== undefined) old = f < from ? 0 : Math.min(1, (f - from + 1) / life); if (to !== undefined && f >= to) young = (f - to + 1) / life; if (old <= 0 || young >= Math.min(1, old + 1e-9) || ((q.kind === "bolt" || q.kind === "fall") && young > 0)) t = null; } } // whole turns, so that both loops close together
      times.set(n.name, [t ?? 1, t === null ? 0 : Math.max(0, old - young)]); setFx(d.nodes.get(n.id)!, t, young, old);
    }
    followJoints(d); if (fx.length) breathe(d, times);
    d.touch();
    return d;
  });
  const bg = doc.canvas.bg !== "transparent" ? doc.palette.resolve(doc.canvas.bg) : 0;
  return { index, name: want, anim: lead, w: doc.canvas.w, h: doc.canvas.h, docs, nodes: [...who, ...fx].map((n) => n.name), frames: docs.map((d) => { const c = render(d).canvas.data; return bg ? c.map((v) => v || bg) : c.slice(); }) };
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
