# ArtSystem: a drawing tool built for AI agents

**Status:** design draft v0.1 · **Date:** 2026-12-12

ArtSystem is a headless art engine for LLM agents to make professional pixel art and vector art. People can use it too, but every choice here is made for a model working through text tokens, tool calls and a weak visual sense. It is not a GUI with an API added on.

---

## 1. The problem: how LLMs actually fail at art

This design starts from the ways models fail today. Each failure leads to a design rule in §2.

### 1.1 Output: everything is a stream of tokens

| Failure | Why it happens | What it looks like |
|---|---|---|
| **Drifting row lengths in grids** | The tokenizer merges runs of repeated characters (`........` may be 1–3 tokens of unknown width). The model can't count characters it can't see one by one. | A 16×16 sprite with rows 15, 17 and 16 wide. Shapes shear sideways. |
| **Bad absolute coordinates** | Numbers are tokens too. The model has no spatial picture behind `M 132.4 87.9`; it predicts plausible digits. | Eyes off the face, limbs that don't meet, near-misses (101 vs 100). |
| **Bézier control points** | Control points are an indirect encoding: the curve never passes through them. Even humans struggle to write them by hand. | Lumpy curves, kinks, self-intersections. |
| **No look-ahead or erasing** | Generation is one-shot and left-to-right. One mistake early on (a wrong offset) spreads into everything after it. | The whole drawing shifted, or a symmetry that falls apart halfway. |
| **Recalled clichés** | Models have seen lots of public SVG, so they reproduce memorised templates instead of composing ([Autoregressive Mosaics](https://arxiv.org/pdf/2608.30751)). | The same generic icon style every time, whatever was asked. |
| **Long outputs cost context** | A 64×64 sprite is 4,096 cells. A detailed SVG can be thousands of path numbers. | Truncation, and the model loses track halfway through. |

Benchmarks agree. SVG benchmarks find **spatial layout, topology and geometric integrity** are the hardest dimensions for models ([SVGEval](https://arxiv.org/pdf/2608.01977), [SVGenius](https://arxiv.org/html/2506.03139v1)). Models also struggle to turn procedural geometry code into a spatial understanding ([GeoGramBench](https://arxiv.org/html/2505.17653v2)).

### 1.2 Input: models are nearly blind at fine detail

- **Vision works on patches, at low resolution.** Images are downscaled and cut into patches of roughly 14–32 px. A single art pixel at 1× is far smaller than a patch, so the model sees blur. When cell borders don't line up with patch borders, accuracy dips in regular, repeating ways ([patch-size paper](https://arxiv.org/pdf/2607.00174)).
- **Counting and locating are weak.** In "VLMs are blind", models could not reliably count the rows and columns of a grid; the average accuracy was 56% ([Rahmanzadehgervi et al.](https://arxiv.org/html/2407.06581v4)). Models fail to detect one subtly changed cell in a grid ([VLMs are Biased](https://arxiv.org/html/2505.23941v1)).
- **Text identity beats filled squares.** VLMs locate grid cells far better when the cells carry text symbols than when they are filled squares ([arXiv 2602.15950](https://www.arxiv.org/pdf/2602.15950)). **This is the most important finding for this design:** the model should read structured text about the art, and images should back that text up, not replace it.
- **Models get counts wrong in different directions.** One model family undercounts, another overcounts, another hallucinates templates. We can't rely on any one model's eyes.
- **Images cost tokens.** For Claude, an image costs about `w×h/750` tokens, and large images are downscaled anyway. Sending a full render on every step burns context quickly.

### 1.3 What models are good at

- Breaking a request into **named parts** and their **relationships** ("the hat sits on the head, its brim wider than the head").
- Writing **programs**: loops, symmetry, parameters, reuse.
- Applying **rules and checklists** when the rules are stated precisely ("no orphan pixels", "3–5 shades per ramp").
- Reading **structured feedback** (lint reports, measurements, diffs) and acting on it.
- Art-theory knowledge: colour theory, hue shifting, the rule of thirds, silhouette readability. They just can't check those things by eye.

**Thesis:** move the work from *spatial precision* (which the model is bad at) to *semantic structure, constraints and rules* (which it is good at). Then give it **perception tools that turn pixels back into text and numbers**.

---

## 2. Design principles

1. **Name things, don't point at them.** Every element is a named node in a scene graph (`hero.head.eye_l`). Edits refer to names, never to "the shape at 34,12".
2. **Relative before absolute.** Place things with constraints and anchors (`above`, `inside`, `align`, `mirror_of`, `touching`). A solver works out the coordinates. Absolute numbers are allowed but never required.
3. **Work at several levels, with clear hand-offs.** Composition boxes → shapes → pixels or nodes. The model blocks in at the coarse level and only goes down to single pixels for polish.
4. **The engine guarantees correctness.** Grid widths, closed paths, palette membership and pixel-perfect lines are guaranteed by the engine. The model can't produce a malformed artwork.
5. **Every view of the art is text first.** Each perception tool returns structured text. Images come as optional, purpose-made views (zoomed, labelled, cropped), never as the only feedback.
6. **Batch commands, short receipts.** One call can hold many operations. The reply is a short receipt (what changed, warnings, a summary of the diff), not the whole document.
7. **Deterministic and reversible.** The same commands always give the same output. Every change is a transaction with checkpoints, branches and diffs, so the model can try ideas cheaply and roll them back.
8. **Turn quality into rules a machine can check.** Pixel-art and vector best practice is written as lint rules with locations and suggested fixes, so the model can tell "good" from "bad" without trusting its eyes.
9. **Spend the context budget on purpose.** Responses are summarised by default with detail available on request, image sizes are chosen to fit a token budget, and outputs that grow without bound are paged.
10. **Error messages are written for a model to fix.** Every error says what was expected, what was received, the nearest valid name, and a corrected example.

---

## 3. Architecture

```
┌──────────────── LLM agent ────────────────┐
│ plans · writes ArtScript · reads reports  │
└───────────────┬───────────────────────────┘
                │ MCP tools (≈20)  /  CLI  /  library
┌───────────────▼───────────────────────────┐
│ Command layer: parse ArtScript, validate, │
│ transactions, checkpoints, branches       │
├───────────────────────────────────────────┤
│ Document model (source of truth)          │
│  scene graph · constraints · palettes ·   │
│  style tokens · pixel layers · frames ·   │
│  spec (goals)                             │
├──────────────┬────────────────────────────┤
│ Solver       │ Rasterizers                │
│ (layout and  │  pixel-perfect (pixel art) │
│ constraints) │  anti-aliased (vector)     │
├──────────────┴────────────────────────────┤
│ Perception: describe · measure · lint ·   │
│ views · diff · critique-vs-spec           │
├───────────────────────────────────────────┤
│ Export: PNG, SVG, sprite sheet, GIF,      │
│ Aseprite, tileset                         │
└───────────────────────────────────────────┘
```

- **Project file (`.art`, JSON).** The scene graph is the source of truth. Pixel layers are stored as palette-index arrays with RLE. Exports are generated outputs and are never edited.
- **Recommended stack.** A Rust core compiled to native and WASM, for deterministic rasterizing and fast linting over every pixel. A thin TypeScript MCP server on top, with resvg/tiny-skia for vector rendering. A web viewer for humans comes later and is out of scope for v1.
- **Three interfaces, one engine:** an MCP server for agents, a CLI for scripts and CI, and a library.

---

## 4. Document model

```
Document
├── canvas         {mode: pixel|vector, width, height, background}
├── spec           goals and constraints the critique checks against
├── palette        named ramps → swatches (pixel); style tokens (vector)
├── nodes (tree)   group | shape | path | pixel_layer | text | instance
│     each: id, name, role, z, constraints[], style, locked?, tags
├── components     reusable definitions (instanced, with overrides)
├── frames         animation timeline (pixel) / artboards (vector)
└── history        transactions, checkpoints, branches
```

### 4.1 Palettes are semantic, not hex

```
palette:
  skin:  ramp(base=#d9a066, steps=5, hue_shift=+12, light="warm")   # skin.0 … skin.4
  cloth: ramp(base=#3f5fa8, steps=4, hue_shift=-15)
  outline: #1b1325
```

- Pixels and fills point to `skin.2`, never a raw hex value. Recolouring, hue shifting and palette swaps then become one-line edits, and "too many colours" can't happen by accident.
- The ramp generator encodes artistic knowledge: hue shifting (shadows move toward cool or purple, highlights toward warm), even steps in perceived lightness (OKLCH), and minimum contrast between neighbouring steps.
- Ready-made palettes are included (PICO-8, Endesga-32, the NES subset and others) and can be locked.

### 4.2 Constraints

Placement can be:

| Kind | Example |
|---|---|
| Anchor | `head.anchor = body.top + (0, -1)` |
| Relational | `hat above head, touching` · `eye_r mirror_of eye_l across head.center_x` |
| Alignment and distribution | `align [a,b,c] center_y` · `distribute [buttons] horizontal gap=4` |
| Containment | `pupil inside eye margin>=1` |
| Size relations | `brim.width = head.width * 1.3` |
| Grid snap | `snap integer` (pixel) · `snap 0.5` (crisp 1-px vector strokes) |

The solver reports **conflicts in words** ("`pupil inside eye margin>=1` cannot hold: eye is 2 px wide, pupil is 1 px, required width 3"), not just "unsatisfiable".

---

## 5. Input design: ArtScript

Tool calls with deeply nested JSON are verbose and error-prone. Instead, most editing goes through **ArtScript**, a small line-based language sent through one `apply` tool. JSON tools exist for agents that prefer them, and both compile to the same operations.

Design goals for the language:
- **One operation per line.** A syntax error on line 14 doesn't throw away lines 1–13 (unless the batch is `atomic`).
- **Few keywords, consistent word order:** `verb target key=value…`.
- **Names over numbers.** Numbers are allowed but the language never needs them for relationships.
- **Fault tolerant.** Unambiguous typos are fixed with a warning (`skn.2 → skin.2`). Ambiguous ones fail with suggestions.

### 5.1 Vector example

```
canvas vector 256x256 bg=#f4efe6
palette tokens ink=#22223b accent=#e07a5f soft=#f2cc8f stroke=6 radius=12

shape  badge   circle  r=96 at=canvas.center fill=soft stroke=ink
shape  star    star    points=5 r_outer=48 r_inner=20 inside=badge center fill=accent
path   ribbon  through [badge.bottom_left+(-10,0), badge.bottom+(0,24), badge.bottom_right+(10,0)] smooth=0.6 stroke=ink width=stroke
text   label   "BEST" font=display size=28 below=star gap=8 align=center fill=ink
boolean cutout  badge minus ring(r=80) keep=badge
```

Curves are written as **points the curve passes through, plus a smoothness value** (Catmull-Rom/Hobby splines). Control points are never required. Hobby's algorithm in particular gives good-looking curves from a handful of points, which suits how models think: "the curve goes through here, here and here".

### 5.2 Pixel example: block in with shapes, then refine

```
canvas pixel 32x32 bg=transparent
palette use endesga32 limit=12
palette ramp skin base=#e4a672 steps=4 hue_shift=+10

group hero
  shape body   rect   w=10 h=12 anchor=canvas.bottom_center+(0,-2) fill=cloth.2
  shape head   ellipse w=10 h=9 above=body touching fill=skin.2
  shape eye_l  rect   w=1 h=2 inside=head at=(0.3,0.45) fill=outline
  mirror eye_r eye_l across=head.center_x
end
outline hero color=outline mode=outer-selective     # selective outline: darker ramp on lit side
shade   hero light=top_left ramps=auto style=cel bands=3
lint
```

The **pixel-perfect rasterizer** turns shapes into clean pixel art: lines without doubled pixels or L-shaped corners, consistent stair-step lengths ("clean jaggies"), and ellipses with symmetric steps. The model never draws a circle pixel by pixel.

### 5.3 Direct pixel editing: grid formats designed around tokenization

Some work has to happen at the pixel level: faces, small details, cleanup. Every grid format below is built to avoid the counting problem from §1.1:

**a) Keyed rows with ruler and row labels (default for reading and writing small regions):**
```
region hero.head x=11..20 y=4..12
      11 12 13 14 15 16 17 18 19 20
 4:   .  .  o  o  o  o  o  o  .  .
 5:   .  o  s2 s2 s2 s2 s2 s2 o  .
 6:   o  s2 s2 s3 s3 s2 s2 s2 s2 o
 ...
```
- Cells are **separated by spaces**, so every cell is its own token. Columns line up and there are no merged runs.
- Every row carries its **y label**, and a **column ruler** sits on top. The model reads coordinates; it doesn't count them.
- Short keys map to palette entries (`s2 = skin.2`, `o = outline`, `. = transparent`), and the legend is always included.
- Writes are **checked by length**: a row with the wrong number of cells is rejected with `row 6: expected 10 cells, got 11 (extra cell after column 17?)`. Nothing is half-applied.

**b) Run-length rows**, for large flat areas: `6: 3. 1o 4s2 1o 1.`. Counts are explicit numbers, which are more reliable than repeated characters.

**c) Sparse edits**, for touch-ups: `set (14,6)=s3 (15,6)=s3` or `set hero.head.local(3,2)=s3`. Coordinates can be local to a node, so moving the head doesn't break later edits.

**d) Stroke primitives in pixel space:** `line a->b`, `polyline`, `fill flood at=`, `dither pattern=bayer2 from=cloth.1 to=cloth.2 region=…`, `aa corner=…` (manual anti-aliasing at a chosen spot).

Grids larger than about 32×32 are never sent whole by default. The model asks for a region or a node.

---

## 6. Output design: perception and analysis

This is the core of the tool. The model can't look at its art the way a person does, so the engine gives it many **narrow, reliable senses**.

### 6.1 Receipts (on every edit)
```
ok  tx=41  ops=7  changed=[hero.head, hero.eye_l, hero.eye_r]  pixels±=38
warn  eye_r: mirrored 1 px off-centre because head width is even (10). Use w=9 or offset=0.5.
lint  +1 orphan_pixel at (22,9)    -2 jaggies fixed
```
Short by default. `verbose=true` gives the full detail.

### 6.2 `describe`: the scene in words and numbers
```
hero (group) bbox=(11,4)-(21,30) 11x27  colors=7
├─ head  ellipse 10x9 at (11,4)  fill=skin.2  above body, touching ✓
├─ eye_l rect 1x2 at (14,7)  inside head ✓
├─ eye_r rect 1x2 at (18,7)  mirror of eye_l ✓
└─ body  rect 10x12 at (11,16)  fill=cloth.2
composition: subject centre (16.0,17.0), canvas centre (16,16); occupies 34% of canvas; bottom-heavy
```

### 6.3 `measure`: precise facts on request
Distances, gaps, bounding boxes, overlap area, symmetry score per axis (with a list of mismatched pixels), colour usage histogram, contrast ratios between neighbouring regions, silhouette area, stroke-width variance, node count, spacing between path endpoints ("ribbon.end is 0.4 px from badge: almost touching, snap?").

### 6.4 `lint`: art direction turned into rules

**Pixel-art rules** (each has a severity, a location and a fix):

| Rule | Detects |
|---|---|
| `orphan_pixel` | single pixels that differ from all 8 neighbours (noise) |
| `doubles` | L-shaped corners or doubled pixels in 1-px lines |
| `jaggies` | uneven step lengths in lines and curves (2-1-3-1 instead of 3-2-1) |
| `banding` | neighbouring ramp bands running parallel at equal width |
| `pillow_shading` | shading that follows the outline inward instead of the light direction |
| `color_count` | more colours than the spec allows; near-duplicate swatches |
| `ramp_contrast` | neighbouring ramp steps too close in lightness to read apart |
| `outline_consistency` | mixed outline thickness or style |
| `light_consistency` | highlights that disagree with the declared light direction |
| `silhouette_readability` | silhouette not recognisable at 1× (compares filled-silhouette features against the spec) |
| `tile_seam` | edges that don't match when tiled (for tilesets) |
| `anim_jitter` | volume or pixel "boiling" between frames that shouldn't move |

**Vector rules:** open paths that should be closed, near-misses (gaps under 1 px, alignments off by under 1 px), too many nodes, stroke width breaking the token scale, off-palette colours, z-order hiding, sub-pixel blur on 1-px strokes, text too small for the target size, optical-centring hints (for example, a triangle in a circle needs an offset).

Lint results include a **fix script** the model can apply, inspect, or refuse:
```
orphan_pixel (22,9) s1 — suggest: set (22,9)=s2   [fix id=L3]
apply_fixes [L3, L7]
```

### 6.5 `view`: purpose-made images

When a picture really helps (overall gestalt, appeal, composition), the engine renders a view **built for model vision**:

| View | Purpose |
|---|---|
| `zoom` | nearest-neighbour upscaling so 1 art pixel ≥ 1 vision patch (≥ 16–32 screen px), with **gridlines and coordinate labels** on the edges |
| `actual_size` | the art at 1×, 2× and 4× side by side, as players will see it |
| `silhouette` | solid fill only, to test whether the shape reads |
| `value` | greyscale, to check light and dark structure |
| `palette_map` | each region labelled with its palette key (text on cells, which models read well) |
| `diff` | before and after, with changed pixels highlighted, plus a text list of changes |
| `onion` | animation frames overlaid with tints |
| `tile` | a 3×3 tiled preview |
| `context` | the sprite on sample backgrounds (light, dark, game scene) |
| `crop` | any node or region, auto-zoomed |

Every view takes a **token budget** (`budget=1200`), and the engine picks the scale and crop to fit it. Labels are drawn on, so the model sees text, not only blocks of colour.

### 6.6 `critique`: check against the spec
The document has a `spec` written at the start:
```
spec:
  subject: "knight sprite, idle, facing right"
  size: 32x32   palette_max: 16   light: top_left
  must_read_at: 1x                 style: "SNES-era, selective outline"
  parts: [helmet, plume, sword, shield, legs]
```
`critique` runs every lint rule plus spec checks: are all the parts present as nodes, are the colours within the budget, does the light agree with the spec, is the silhouette area and contrast within healthy ranges. It returns a **ranked to-do list** and does not judge taste.

An optional `second_look` mode packages the `actual_size` and `silhouette` views with targeted yes/no questions ("Is the sword visible as a separate shape from the body?"). This asks for focused visual judgement, which models handle better than open-ended "does this look good?".

---

## 7. Tool surface (MCP)

We keep the tool count small (about 20) because large tool menus make tool selection worse. Breadth lives inside ArtScript instead.

| Tool | Purpose |
|---|---|
| `project_new` / `project_open` / `project_save` | Manage project files |
| `spec_set` | Write or update the goals and constraints |
| `apply` | Run ArtScript (batch; `atomic`, `dry_run` flags) |
| `describe` | Scene tree, composition summary |
| `inspect_region` | Grid text for a region or node (format: keyed, rle, sparse) |
| `measure` | Specific measurements |
| `lint` | Run rules; returns findings and fix ids |
| `apply_fixes` | Apply chosen lint fixes |
| `critique` | Full check against the spec, as a ranked to-do list |
| `view` | Render a purpose-made image within a token budget |
| `diff` | Text and visual diff between checkpoints |
| `checkpoint` / `branch` / `revert` / `history` | Exploration and safety |
| `palette` | Generate, inspect or swap palettes and ramps |
| `component` | Define and instance reusable parts |
| `generate` | Procedural helpers: dither, shading from light, outlines, textures, patterns |
| `animate` | Frames, keyframes on named parts, timing |
| `reference_import` | Bring in a reference image: palette extraction, value map, edge or contour suggestions (to guide, never to trace output) |
| `export` | PNG, SVG, GIF, sprite sheet, tileset, .aseprite |
| `help` | ArtScript reference and examples for one verb (keeps the system prompt small) |

---

## 8. The intended agent workflow

The tool **nudges the workflow professional artists use** through stages. Each stage has default lints and views.

1. **Brief → spec.** `spec_set`. Before any drawing, the model writes the subject, size, palette budget, light direction and parts list.
2. **Thumbnail and composition.** Rough boxes with names. Check with `describe` and `view silhouette`. Cheap; branch 2–3 variants and compare.
3. **Block-in.** Shapes with constraints; the pixel-perfect rasterizer produces clean forms. Check with `lint` (structure rules only).
4. **Palette and value.** Generate ramps; check with `view value` and `ramp_contrast`.
5. **Shading.** Procedural first pass (`shade light=… style=…`), then targeted manual edits through `inspect_region` and `set`. Check `pillow_shading` and `light_consistency`.
6. **Polish.** Manual anti-aliasing, cleaning jaggies, clusters, small details. The full lint must be clean or each remaining finding justified.
7. **Critique and export.** `critique` against the spec, then `view actual_size` and `context`, then `export`.

Every stage ends with a checkpoint, so a bad idea costs one `revert`.

---

## 9. Context and token strategy

- **Summaries by default.** `describe` shows the top levels; `depth=` goes deeper.
- **Regions, never whole canvases.** Grid dumps above 1,024 cells need explicit confirmation or paging.
- **Stable names mean short references.** After the first turn, the model talks about `hero.head`, not coordinates.
- **Diff-based feedback.** After an edit, report only what changed.
- **Image budgets.** Every `view` declares its approximate token cost, and the engine rejects views that would downscale below 1 art pixel per vision patch, suggesting a crop instead.
- **Session memory in the project.** `history` holds the model's own notes for each checkpoint ("tried a darker plume: too low contrast"), so a long session or a new agent can pick up where things stopped.

---

## 10. Animation (pixel)

- Frames are views of the same scene graph with **per-frame overrides of named parts** (`frame 3: arm_r rotate=-20 about=shoulder`), not copied pixel buffers. Changes to the base flow to every frame.
- Rotating or deforming pixel art is done with a pixel-art-aware method (an RotSprite-style approach), then linted for orphans and jitter.
- `animate preview` returns an onion view plus a text summary per frame: displacement of each part, and volume change (to catch shrinking or growing that shouldn't happen).
- Timing is in named beats (`hold=2`, `ease=out`) and exports to GIF or a sprite sheet with JSON metadata.

---

## 11. Vector specifics

- **Style tokens** (`stroke`, `radius`, `ink`, `accent`) keep icon sets consistent. Lint flags any value outside the token scale.
- **Icon-grid mode:** keylines, live area, padding, and a 24/48 px pixel-snap preview to check crispness at small sizes.
- **Booleans and offsets** (`union`, `minus`, `intersect`, `offset`, `outline_stroke`) are operations kept in the history. They stay editable until baked.
- **Clean SVG export:** fewest nodes, merged paths with the same style, viewBox normalised, ids taken from node names, no editor clutter.
- **Optical corrections** are built-in helpers: overshoot for round shapes against flat ones, visual-centre alignment.

---

## 12. Evaluation plan

To show the tool helps, compare **raw generation** (the model writes SVG or grids directly) with **ArtSystem** on the same briefs:

- **Correctness:** rate of malformed output, constraint satisfaction, palette compliance (the engine should make all three near-perfect).
- **Quality:** lint findings per 1,000 px; human ratings of pass or fail on readability and appeal; pairwise preference.
- **Efficiency:** tool calls and tokens to reach a clean critique.
- **Robustness:** recovering from a forced error (a teammate's broken edit, a changed spec).
- **Suites:** sprites (16², 32², 64²), tilesets, 4-frame walk cycles, 24 px icon sets, spot illustrations, logo-style marks. Benchmarks such as [PixelBench](https://arxiv.org/pdf/2611.20628) and SVGEval give outside reference points.

---

## 13. Risks and open questions

- **Same look from rules.** Strict lints can push every piece toward one house style. Mitigation: rule profiles per style (`style=hd-index-painting` turns off `color_count` and so on), and every rule can be turned off with a stated reason.
- **Learning ArtScript.** A custom language costs prompt tokens. Mitigation: a tiny core grammar, `help verb`, and JSON as a fallback. Measure how often errors happen.
- **Too many procedural helpers.** Over-reliance on `shade` and `outline` may produce generic results. Mitigation: helpers produce a first pass that the polishing stage expects the model to edit, and lint can flag "untouched procedural output" in the spec's focal areas.
- **Reference images and copyright.** `reference_import` gives guidance (palette, values, proportions), not tracing or style copying of a specific artist's work.
- **Judging taste.** Appeal can't be fully linted. `second_look` and human review stay part of the loop.

---

## 14. Roadmap

| Phase | Scope |
|---|---|
| **v0.1** | Document model, ArtScript core, pixel canvas, palettes and ramps, pixel-perfect shapes, keyed and RLE grid I/O, `describe`, `inspect_region`, core pixel lints, `zoom` and `actual_size` views, PNG export, MCP server |
| **v0.2** | Constraints solver, components, checkpoints and branches, diff, `critique` with spec, shading, outline and dither generators |
| **v0.3** | Vector mode: through-point splines, booleans, style tokens, vector lints, SVG export |
| **v0.4** | Animation, sprite sheets, tilesets, `second_look`, evaluation harness |
| **v1.0** | Stable ArtScript spec, CLI and library, Aseprite interop, human web viewer |

---

## Prior art

Existing Aseprite MCP servers ([diivi/aseprite-mcp](https://github.com/diivi/aseprite-mcp), [rkdfx/aseprite-mcp](https://github.com/rkdfx/aseprite-mcp), [pixel-mcp](https://pkg.go.dev/github.com/willibrandon/pixel-mcp)) show that a model can drive a pixel editor through tools. They wrap a **human** editor's operations (draw pixel, fill, screenshot), so the model still depends on coordinates and screenshots. ArtSystem differs in its semantic scene graph, constraint placement, grid formats designed around tokenization, an engine that guarantees correctness, and a text-first perception layer.

## Sources

- Rahmanzadehgervi et al., *Vision language models are blind*: https://arxiv.org/html/2407.06581v4
- *Can VLMs see squares?* (text vs filled-cell grids): https://www.arxiv.org/pdf/2602.15950
- *Counting to Four is still a Chore for VLMs*: https://arxiv.org/pdf/2604.10039
- *Steal the Patch Size* (patch-grid periodic blindness): https://arxiv.org/pdf/2607.00174
- *Vision Language Models are Biased*: https://arxiv.org/html/2505.23941v1
- SVGEval: https://arxiv.org/pdf/2608.01977
- SVGenius: https://arxiv.org/html/2506.03139v1
- GeoGramBench: https://arxiv.org/html/2505.17653v2
- *Autoregressive Mosaics*: https://arxiv.org/pdf/2608.30751
- PixelBench: https://arxiv.org/pdf/2611.20628 · https://arxiv.org/pdf/2611.02540
- Pixel art as 8×8 matrices (GenBench 2024): https://aclanthology.org/2024.genbench-1.2.pdf
- Aseprite MCP servers: https://github.com/diivi/aseprite-mcp · https://github.com/rkdfx/aseprite-mcp
