import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { lint } from "../src/perception/lint.js";
import { inspectRegion, regionFor } from "../src/perception/grid.js";
import { view } from "../src/render/views.js";
import { describe } from "../src/perception/describe.js";
import { critique } from "../src/perception/critique.js";

const BASE = `canvas pixel 32x32
palette ramp skin base=#d9a066 steps=4
palette ramp cloth base=#3f5fa8 steps=4
palette color outline #1b1325
group hero
  shape body rect size=10x12 anchor=canvas.bottom_center+(0,-2) fill=cloth
  shape head ellipse size=10x9 above=body touching fill=skin
  shape eye_l rect size=1x2 inside=head at=(0.3,0.45) fill=outline
  mirror eye_r eye_l across=head
end`;

function fresh(extra = "") {
  const s = new Session();
  const r = s.apply(BASE + "\n" + extra);
  assert.equal(r.failed, 0, r.text);
  return s;
}

const px = (s: Session, x: number, y: number) => render(s.doc).canvas.data[y * s.doc.canvas.w + x];
const box = (s: Session, n: string) => render(s.doc).layout.boxes.get(s.doc.find(n))!;

test("layout: relations resolve to the expected boxes", () => {
  const s = fresh();
  assert.deepEqual(box(s, "body"), { x: 11, y: 18, w: 10, h: 12 });
  assert.deepEqual(box(s, "head"), { x: 11, y: 9, w: 10, h: 9 }); // touching: head bottom edge = body top edge
  const el = box(s, "eye_l"), er = box(s, "eye_r"), hd = box(s, "head");
  assert.equal(el.x - hd.x, hd.x + hd.w - (er.x + er.w)); // mirror is exactly symmetric within the head
});

test("layout: moving a reference moves its dependents", () => {
  const s = fresh();
  s.apply("edit body size=12x10");
  assert.equal(box(s, "head").y + box(s, "head").h, box(s, "body").y);
});

test("layout: reference cycles are reported clearly", () => {
  const s = fresh();
  const r = s.apply("shape a rect size=2x2 above=b fill=skin\nshape b rect size=2x2 above=a fill=skin");
  assert.match(r.text, /reference cycle/);
});

test("move on a group shifts it while keeping internal relations", () => {
  const s = fresh();
  const before = { ...box(s, "head") };
  s.apply("move hero by=(3,-1)");
  assert.deepEqual(box(s, "head"), { ...before, x: before.x + 3, y: before.y - 1 });
  assert.equal(box(s, "head").y + box(s, "head").h, box(s, "body").y);
});

test("pixel edits are stored on the owner and travel with it", () => {
  const s = fresh();
  const h = box(s, "head");
  const x = h.x + 5, y = h.y + 6;
  s.apply(`set (${x},${y})=outline`);
  const o = s.doc.palette.resolve("outline");
  assert.equal(px(s, x, y), o);
  assert.equal(s.doc.get(s.doc.find("head")).overlay.size, 1);
  s.apply("move hero by=(2,0)");
  assert.equal(px(s, x + 2, y), o);
});

test("manual edits are never overwritten by effects", () => {
  const s = fresh();
  const h = box(s, "head");
  const x = h.x + 2, y = h.y + 2; // top-left: shading would brighten this
  s.apply(`set (${x},${y})=skin.0`);
  s.apply("shade hero light=top_left\noutline hero color=outline");
  assert.equal(px(s, x, y), s.doc.palette.resolve("skin.0"));
});

test("grid: row length mismatch writes nothing; inspect output round-trips", () => {
  const s = fresh();
  const r = s.apply("grid at=(0,0)\n skin.1 skin.1\n skin.1\nend");
  assert.equal(r.failed, 1);
  assert.equal(px(s, 0, 0), 0);
  // round trip: inspect, change one cell, write back with labels + ruler
  const reg = regionFor(s.doc, { node: "head" });
  const text = inspectRegion(s.doc, reg).split("\n");
  const rows = text.slice(1, -1); // ruler + labeled rows
  const target = rows[3].split(/\s+/).filter(Boolean);
  target[2] = "o";
  rows[3] = target.join(" ");
  const r2 = s.apply(`grid\n${rows.join("\n")}\nend`);
  assert.equal(r2.failed, 0, r2.text);
  assert.equal(px(s, reg.x0 + 1, reg.y0 + 2), s.doc.palette.resolve("outline"));
});

test("grid: _ keeps existing pixels", () => {
  const s = fresh();
  const before = px(s, 12, 20);
  s.apply("grid at=(11,20)\n o _ o\nend");
  assert.equal(px(s, 12, 20), before);
  assert.equal(px(s, 11, 20), s.doc.palette.resolve("outline"));
});

test("lint: orphan pixel, doubles and jaggies are detected; fixes apply", () => {
  const s = fresh();
  s.apply("set (14,23)=skin.3");
  let fs = lint(s.doc);
  const orphan = fs.find((f) => f.rule === "orphan_pixel" && f.x === 14 && f.y === 23);
  assert.ok(orphan?.fix);
  s.applyFixes([orphan!.id]);
  assert.ok(!lint(s.doc).some((f) => f.id === orphan!.id));
  // an L-corner drawn by hand
  s.apply("palette color ink #000000\nset (2,2)=ink (3,2)=ink (3,3)=ink (4,3)=ink (5,3)=ink");
  fs = lint(s.doc);
  assert.ok(fs.some((f) => f.rule === "doubles" && f.x === 3 && f.y === 2), JSON.stringify(fs.map((f) => f.id)));
  // a bumpy line: runs 3-1-3-3
  s.apply("set (0,8)=ink (1,8)=ink (2,8)=ink (3,9)=ink (4,10)=ink (5,10)=ink (6,10)=ink (7,11)=ink (8,11)=ink (9,11)=ink (10,12)=ink (11,12)=ink (12,12)=ink");
  assert.ok(lint(s.doc).some((f) => f.rule === "jaggies"), JSON.stringify(lint(s.doc).map((f) => f.id)));
});

test("lint: color budget from spec", () => {
  const s = fresh("spec palette_max=2");
  assert.ok(lint(s.doc).some((f) => f.rule === "color_count"));
});

test("session: atomic rollback, dry run, undo, checkpoints", () => {
  const s = fresh();
  const v = JSON.stringify(s.doc.toJSON());
  const r = s.apply("shape ok rect size=2x2 at=(0,0) fill=skin\nshape bad rect size=2x2 fill=nope", { atomic: true });
  assert.match(r.text, /ROLLED BACK/);
  assert.equal(JSON.stringify(s.doc.toJSON()), v);
  s.apply("shape ok rect size=2x2 at=(0,0) fill=skin", { dryRun: true });
  assert.equal(s.doc.tryFind("ok"), null);
  s.checkpoint("base");
  s.apply("delete eye_r");
  assert.equal(s.doc.tryFind("eye_r"), null);
  s.undo();
  assert.notEqual(s.doc.tryFind("eye_r"), null);
  s.apply("delete eye_r");
  s.revert("base");
  assert.notEqual(s.doc.tryFind("eye_r"), null);
});

test("session: later lines that depend on a failed definition say so", () => {
  const s = fresh();
  const r = s.apply("shape hat rect size=0x3 fill=skin\nshape feather rect size=1x3 above=hat fill=skin");
  assert.match(r.text, /size 0x3/);
  const r2 = s.apply("shape hat2 rect size=3x3 fill=nonexistent\nedit hat2 fill=skin");
  assert.match(r2.text, /definition on line 1 failed/);
});

test("delete refuses when referenced", () => {
  const s = fresh();
  const r = s.apply("delete body");
  assert.match(r.text, /referenced by hero.head/);
});

test("save/open round-trips to an identical render", () => {
  const s = fresh("shade hero\noutline hero color=outline mode=selective\nset (16,22)=skin.0");
  const dir = mkdtempSync(join(tmpdir(), "art-"));
  const p = join(dir, "x.art.json");
  s.save(p);
  const t = Session.open(p);
  assert.deepEqual(render(t.doc).canvas.data, render(s.doc).canvas.data);
});

test("png export decodes to the right size and palette", () => {
  const s = fresh();
  const png = s.exportPNG(2);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 64);
  assert.equal(png.readUInt32BE(20), 64);
  const idat = png.indexOf("IDAT");
  const len = png.readUInt32BE(idat - 4);
  assert.equal(inflateSync(png.subarray(idat + 4, idat + 4 + len)).length, (64 + 1) * 64);
});

test("views respect the token budget", () => {
  const s = fresh();
  for (const kind of ["zoom", "value", "palette_map", "actual", "silhouette", "parts"] as const) {
    const v = view(s.doc, { kind, budget: 800 });
    assert.ok(v.tokens <= 800, `${kind} used ${v.tokens}`);
    assert.ok(v.width <= 1568 && v.height <= 1568);
  }
  assert.throws(() => view(s.doc, { kind: "palette_map", budget: 120 }), /can't be shown/);
});

test("describe and critique produce useful text", () => {
  const s = fresh('spec subject="hero" parts=[head,body,hat] light=top_left');
  const d = describe(s.doc);
  assert.match(d, /head ellipse · 10x9 at \(11,9\)/);
  assert.match(d, /above body \(touching\)/);
  const c = critique(s.doc);
  assert.match(c, /missing as nodes: hat/);
});
