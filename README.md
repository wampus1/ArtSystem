# ArtSystem

A pixel-art engine built for **LLM agents** (v0.1). The model works with *named parts, relationships and rules* rather than raw coordinates. It perceives its work mainly through *text* (scene descriptions, measurements, lint findings, exact pixel grids). Images are supporting evidence, purpose-built for model vision.

See [DESIGN.md](DESIGN.md) for the research and full design rationale, and [docs/artscript.md](docs/artscript.md) for the language reference.

<img src="examples/knight.png" width="256" alt="knight sprite"> <img src="examples/knight-zoom.png" width="256" alt="zoom view with coordinate labels">

*`examples/knight.art`: 21 lines of ArtScript (spec, palette, 10 named shapes with relations, shading, selective outline). The right image is the `zoom` view an agent sees: coordinate labels drawn as text, gridlines, and blue lines every 8 px.*

## Why

LLMs fail at pixel and vector art in predictable ways. Repeated characters merge into tokens, so grid rows drift in width. Coordinates are guessed, curves are lumpy, and vision models can't count cells or locate single pixels. ArtSystem moves work away from those weaknesses:

| Weakness | ArtSystem's answer |
|---|---|
| Can't place absolute coordinates reliably | Named nodes plus relations: `above=body touching`, `inside=head at=(0.3,0.5)`, `mirror eye_r eye_l across=head` |
| Grid rows drift (tokenizer merges `.....`) | Space-separated cells (one token each), `y:` row labels, a column ruler, and strict row-length validation |
| Can't see single pixels | Text-first perception: `describe`, `inspect_region`, `measure`, `lint`, `critique` |
| Malformed output | The engine guarantees correctness: pixel-perfect rasterizers, palette-only colors, transactions |
| Can't judge "good" by eye | Pixel-art best practice as lint rules with locations and auto-fixes |
| One early mistake spreads | Live relations (move one part, dependents follow), checkpoints, undo, dry runs |

## Quick start

```bash
npm install
```

```bash
npm run build
```

```bash
node dist/src/cli.js run examples/knight.art --describe --lint --critique --png out.png --scale 8 --view zoom:zoom.png
```

### Use from Claude Code (MCP)

```bash
claude mcp add artsystem -- node /absolute/path/to/ArtSystem/dist/src/mcp/server.js
```

The server exposes 19 tools: `help`, `apply`, `describe`, `inspect_region`, `measure`, `lint`, `apply_fixes`, `critique`, `view`, `diff`, `checkpoint`, `revert`, `undo`, `history`, `palette`, `export`, `project_new`, `project_open` and `project_save`. Most of the capability lives in ArtScript, sent through `apply`.

## A taste of the loop

Real output from `apply`, `inspect_region` and `lint`:

```
apply:
  canvas pixel 32x32
  palette ramp skin base=#d9a066 steps=4
  palette ramp cloth base=#3f5fa8 steps=4
  palette color outline #1b1325
  group hero
    shape body rect size=10x12 anchor=canvas.bottom_center+(0,-2) fill=cloth
    shape head ellipse size=10x9 above=body touching fill=skin
    shape eye_l rect size=1x2 inside=head at=(0.3,0.45) fill=outline
    mirror eye_r eye_l across=head
  end
  shade hero light=top_left
  outline hero color=outline mode=selective
→ ok tx=1 · 11/11 commands ok · created hero, hero.body, hero.head, hero.eye_l, hero.eye_r
  ramp skin: s0 s1 s2 s3 (dark→light)
  ...
  lint: 0 open

inspect_region node=head
→ region x=11..20 y=9..17 (10x9), format=keyed
      11 12 13 14 15 16 17 18 19 20
   9: .  s0 s0 s3 s2 s2 s2 s0 s0 .
  10: s0 s3 s2 s3 s2 s2 s2 s2 s1 o
  11: s0 s2 s3 s3 s2 s2 s2 s1 s1 o
  12: s3 s3 s3 o  s2 s2 o  s1 s1 s1
  13: s2 s2 s2 o  s2 s2 o  s1 s0 s0
  ...
  legend: s0=skin.0#91523a  s1=skin.1#b6784f  s2=skin.2#d9a066  s3=skin.3#f4cd90 ...

apply: set (14,13)=skin.3
→ ok tx=2 · 1/1 commands ok · changed hero.eye_l · 1 px edited
  lint: 1 open (+1 orphan_pixel)

lint
→ orphan_pixel@14,12 [warn] hero.eye_l: single o pixel surrounded by other colors  → fix: set (14,12)=s3
```

The edit went to `eye_l`, the node that owns that pixel. The live mirror `eye_r` updated with it, and lint caught the leftover single eye pixel.
Manual pixel edits are stored on the node that owns the pixel, so they move with that node. Effects never overwrite them.

## Layout

```
src/core/        color (OKLab ramps), palette, expressions, document, layout, raster kernels, effects, render, edit routing
src/script/      ArtScript parser, command registry (drives validation, help and docs), help
src/perception/  describe, grid inspection, measure, lint, critique
src/render/      PNG encoder, bitmap font, model-oriented views
src/mcp/         MCP server          src/cli.ts   CLI          src/session.ts   transactions and history
test/            node:test suites    bench/       benchmarks
```

```bash
npm test
```

```bash
npm run bench
```

```bash
npm run docs
```
