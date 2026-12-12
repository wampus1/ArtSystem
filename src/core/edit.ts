// Pixel edit routing. The model always edits in CANVAS coordinates (the same coordinates that
// inspect_region prints); the engine stores each edit on the node that owns that pixel, in
// node-local coordinates, so edits move with their node. Pixels owned by no node go to the
// auto-created root "paint" layer.
//
// One render is taken per command (not per pixel) for routing, then all writes are applied and
// the document version is bumped once.

import { ArtDocument, packOverlay } from "./document.js";
import { render, Rendered } from "./render.js";
import { ArtError } from "./errors.js";

export class PixelWriter {
  private r: Rendered;
  changed = new Set<number>();
  written = 0;
  skipped = 0;
  outOfBounds = 0;
  private paintId: number | null = null;

  constructor(private doc: ArtDocument, private forced: number | null = null) {
    this.r = render(doc);
    if (forced !== null && !this.r.layout.boxes.get(forced)) throw new ArtError(`${doc.path(forced)} has no resolved position, so pixels can't be attached to it`);
    if (forced !== null && doc.get(forced).kind === "group") throw new ArtError(`in= must name a shape or pixels node, not the group ${doc.path(forced)}`, { hint: "pixels are stored on leaf nodes; omit in= to route automatically" });
  }

  /** Current composited value at a canvas pixel (before this writer's edits). */
  read(x: number, y: number): number {
    const { w, h } = this.doc.canvas;
    return x < 0 || y < 0 || x >= w || y >= h ? 0 : this.r.canvas.data[y * w + x];
  }

  ownerAt(x: number, y: number): number {
    const { w } = this.doc.canvas;
    return this.r.owner[y * w + x];
  }

  write(x: number, y: number, color: number): void {
    const { w, h } = this.doc.canvas;
    if (x < 0 || y < 0 || x >= w || y >= h) { this.outOfBounds++; return; }
    let target = this.forced ?? this.r.owner[y * w + x];
    if (!target) {
      if (color === 0) { this.skipped++; return; } // erasing nothing
      if (this.paintId === null) this.paintId = this.doc.paintLayer().id;
      target = this.paintId;
    }
    const box = target === this.paintId ? { x: 0, y: 0 } : this.r.layout.boxes.get(target);
    if (!box) { this.skipped++; return; }
    this.doc.get(target).overlay.set(packOverlay(x - box.x, y - box.y), color);
    this.changed.add(target);
    this.written++;
  }

  commit() { if (this.written) this.doc.touch(); }
}
