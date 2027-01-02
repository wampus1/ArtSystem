# AI Game Toolkit: design notes

Called ArtSystem up to v0.65. It began as a drawing tool for AI agents, which is what Part I describes; 3D models came with v0.45, the 3D engine with v0.56. The sections of Part II follow the versions.

**Status:** v0.1 implemented (pixel mode) · design draft for v0.2+ · **Date:** 2026-12-12

Part I is the research and the original design. Part II records how v0.1 was actually built, including decisions that changed and lessons from using it. Part III designs the next components in detail.

# Part I — Research and design

> ArtScript snippets in Part I are the original sketches. The implemented syntax is in [docs/artscript.md](docs/artscript.md), which is generated from the command registry.

AI Game Toolkit is a headless art engine for LLM agents to make professional pixel art and vector art. People can use it too, but every choice here is made for a model working through text tokens, tool calls and a weak visual sense. It is not a GUI with an API added on.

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
- **Stack (revised in v0.1, see §15).** The original plan was a Rust core with a TypeScript MCP layer. v0.1 is all TypeScript with no native dependencies. Every hot loop is a pure function over typed arrays, so it can move to Rust/WASM without API changes if profiling ever calls for it. A web viewer for humans is out of scope for v1.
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

> Superseded by the detailed design in §24.

- Frames are views of the same scene graph with **per-frame overrides of named parts** (`frame 3: arm_r rotate=-20 about=shoulder`), not copied pixel buffers. Changes to the base flow to every frame.
- Rotating or deforming pixel art is done with a pixel-art-aware method (an RotSprite-style approach), then linted for orphans and jitter.
- `animate preview` returns an onion view plus a text summary per frame: displacement of each part, and volume change (to catch shrinking or growing that shouldn't happen).
- Timing is in named beats (`hold=2`, `ease=out`) and exports to GIF or a sprite sheet with JSON metadata.

---

## 11. Vector specifics

> Superseded by the detailed design in §25.

- **Style tokens** (`stroke`, `radius`, `ink`, `accent`) keep icon sets consistent. Lint flags any value outside the token scale.
- **Icon-grid mode:** keylines, live area, padding, and a 24/48 px pixel-snap preview to check crispness at small sizes.
- **Booleans and offsets** (`union`, `minus`, `intersect`, `offset`, `outline_stroke`) are operations kept in the history. They stay editable until baked.
- **Clean SVG export:** fewest nodes, merged paths with the same style, viewBox normalised, ids taken from node names, no editor clutter.
- **Optical corrections** are built-in helpers: overshoot for round shapes against flat ones, visual-centre alignment.

---

## 12. Evaluation plan

To show the tool helps, compare **raw generation** (the model writes SVG or grids directly) with **AI Game Toolkit** on the same briefs:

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
| **v0.1 ✅** | Done: document model, ArtScript (21 commands), pixel canvas, OKLCH ramps, pixel-perfect shapes, relational layout, live mirrors, edit routing, shade and outline effects, keyed/RLE/owners grid I/O, `describe`, `measure`, 11 lint rules with fixes and waivers, `critique` against spec, 8 views, transactions, checkpoints, diff, PNG export, MCP server (19 tools), CLI, tests, benchmarks |
| **v0.2** | Constraint groups and solver (§20), components and variants (§21), dither and texture generators (§22), banding and AA (§23), branches |
| **v0.3** | Vector mode (§25): through-point splines, booleans, style tokens, vector lints, SVG export |
| **v0.4** | Animation (§24), sprite sheets, tilesets, `second_look` (§26), evaluation harness (§27) |
| **v1.0** | Stable ArtScript spec, CLI and library, Aseprite interop, human web viewer |

---

# Part II — v0.1 as built

## 15. Stack decision: TypeScript first

**Decision:** all TypeScript, with no native dependencies. The only runtime dependencies are `@modelcontextprotocol/sdk` and `zod`. The PNG encoder and bitmap font are written in-house.

**Why the plan changed:** the speed argument for Rust didn't hold up for this workload. Pixel art is small (16–256 px per side), and the real costs turned out to be *algorithmic*: re-rendering unchanged nodes and running lint twice per edit. Fixing those (§17) gave a ~9× gain that no change of language would have. Meanwhile, keeping one language lets the command registry drive the parser, help, docs and MCP schemas from one source.

**What keeps the option open:** every kernel in `src/core/raster.ts` and `effects.ts` is a pure function over `Uint8Array`/`Float32Array` with plain numeric arguments and no allocation in its inner loops, so any kernel can move to WASM without callers changing.

## 16. Core mechanics

### 16.1 Two coordinate spaces, chosen by context
- **Edge space** for boxes and placement: a node at `x=3, w=4` covers columns 3–6 and its `right` edge is 7. This makes `above=body touching` exact (head.bottom == body.top) and keeps `canvas.bottom_center` meaningful.
- **Pixel space** for stroke points and edits: `head.right` is the last pixel column and `head.center` is the center pixel (rounding toward the top-left for even sizes).

Mixing the two is the classic off-by-one trap. Making it depend on context (the expression evaluator receives an `inclusive` flag) means the model can write `from=hand.center` and get the pixel it means.

**Half pixels are reported, never hidden.** Centering a 9-wide node on a 32-wide canvas can't be exact. Layout shifts it toward the top-left and the receipt says so: `inside y lands on a half pixel… Change the size by 1 to center exactly.` Other fractional positions (`at=(0.3,0.5)`) round silently, because they aren't ambiguous.

### 16.2 Live relations
Geometry is stored as **unresolved expressions plus one placement relation per node** and resolved on every render by a depth-first, memoized resolver. A visiting-set turns reference cycles into an explicit path (`a → b → a`), with a hint that explains the most common cause (a child placed relative to its own group, whose box is the union of its children).

`move GROUP by=` doesn't add a transform. It shifts only the children that aren't placed relative to siblings, so internal relations keep holding and nothing is counted twice.

### 16.3 Edit routing and overlays (the core of the pixel workflow)
The model always edits in **canvas coordinates**, the same coordinates `inspect_region` prints. The engine routes each pixel to the node that **owns** it (the node responsible for the visible pixel) and stores it in that node's **overlay**, in node-local coordinates. Consequences:
- Edits travel with their node: move the hero and the hand-placed highlight moves too.
- Pixels with no owner go to an auto-created root `paint` layer. `in=NODE` forces a target.
- Ownership is tracked per pixel through compositing (`owner: Uint16Array`), and `inspect_region format=owners` shows it, so routing is never a mystery.

**The per-node pipeline is fixed:** base raster (shape, children or mirrored source) → shade → outline → **overlay**. Overlay pixels are also marked in a `lock` map that travels through compositing, and group-level effects skip locked pixels. That gives the guarantee in the docs: *effects never overwrite manual edits*. Without it, a group shade would re-shift the tone the model had just placed by hand.

Owner assignment follows "who wrote last": outline pixels belong to the node with the outline effect, so editing an outline pixel lands in that node's overlay, which is applied *after* the outline.

### 16.4 Palette identity
- Overlays store **indices** (stable). Node props store **full names** (`skin.2`), so keys may change without breaking anything.
- Keys are assigned once and **kept stable**. Adding `shadow` after `skin` doesn't turn `s2` into `sk2`, which would silently change the meaning of everything the model had written. Keys only need to be distinct (cells are whole tokens), not prefix-free. Assigned prefixes are saved with the project.
- Raw hex is refused, and the refusal names the nearest existing entry.
- **Ramps run dark→light, with the base above the middle** (`ceil((n-1)/2)`): shading uses more shadow steps than highlights.

### 16.5 Mirrors
`mirror` is a live node that flips its source's *final* raster (overlay included) across an axis stored as a doubled integer (`a2 = 2·axis`), so mirroring across a box's center is exact for odd and even widths alike. Editing the source changes both sides. Edits made on the mirror stay on the mirror, for deliberate asymmetry.

## 17. Performance architecture

Three layers of memoization, each keyed so it can't go stale:

| Layer | Key | Effect |
|---|---|---|
| Whole render | `doc.version` (bumped on every mutation) | repeated perception calls cost nothing |
| Per-node raster | content signature: kind, resolved box, props, effects, overlay hash, resolved points, children's signatures, mirror source signature, palette signature | an edit re-renders only that node, its ancestors and its mirrors |
| Lint | version + rules + waivers + spec | the receipt's "lint before" is the previous call's "lint after" |

Plus allocation-free fast paths in the hot lint rules: the orphan check only builds a neighbor histogram for actual orphans.

Measured with `npm run bench` (one container core):

| Canvas, parts | One-pixel edit, including receipt and lint delta | Before caching |
|---|---|---|
| 32², 10 | 0.65 ms | 2.4 ms |
| 128², 60 | 2.7 ms | 19.9 ms |
| 256², 120 | 11.8 ms | 97.3 ms |

Snapshots for undo and checkpoints are full document clones. That's cheap at these sizes, because the document is the scene graph plus sparse overlays, not pixel buffers.

## 18. Lessons from using it

Building the example sprites surfaced conflicts that shaped the design.

1. **Generated output must pass our own linter.** This is now a tested invariant (`test/invariants.test.ts`). Each violation found was a real bug:
   - *Selective outline vs. orphan lint.* Coloring each ring pixel from its neighbor's tone left speckles. Fix: one shade per material (the ramp's darkest step), only where the form is ≥2 px thick behind the edge, and smoothing of isolated lit/unlit flips.
   - *Shading quantization.* Thresholding Lambert values leaves single-pixel tone islands. Fix: an orphan-cleanup pass over the step map before colors are written.
   - *Concave outline corners.* Where parts meet, the outer ring forms an L ("doubles"). Fix: fill the corner with the adjacent interior color, which keeps the outline 8-connected, the way a pixel artist would. This pass must run **before** flip-smoothing, or it can strand a neighbor (an ordering bug the property test caught).
   - *Seams between separately shaded parts* of one material. Fix: a tone-orphan cleanup on the group composite.

   Result: all ~2,000 single-primitive configurations are clean on every rule. About 4% of random multi-part scenes still get findings, and on inspection those are genuine composition problems (slivers, lumpy junctions) that the model *should* hear about.
2. **Characters are made of several forms.** Shading a group as one silhouette put a diagonal crease across a rectangular torso. Group shading now defaults to `scope=parts`: each child is its own form under the same light.
3. **Lint rules need the right concept, not just a pattern.** "Doubles" first fired on shading-band edges. A stroke is a line *against other materials*: a pixel that touches another tone of its own ramp, even diagonally, belongs to a tone cluster. Requiring exactly two same-colored neighbors also missed real L-corners in diagonal strokes; the correct test is connectivity (removing the corner leaves the rest connected through its two arms).
4. **Report the cause, not the symptom.** Orphans at part boundaries were often a mostly hidden part showing as a 1-px strip. The new `sliver` rule names the node, so the model can hide or reorder it instead of patching pixels.
5. **Report shape and color separately.** `measure symmetry` reports silhouette symmetry and color symmetry apart, because directional light is *supposed* to break color symmetry.

## 19. ArtScript as built (summary)

21 commands in five groups: Document (`canvas`, `spec`, `note`), Palette (`palette use|color|ramp|set|remove|show`), Nodes (`shape`, `pixels`, `group…end`, `mirror`, `edit`, `move`, `delete`, `order`, `hide`, `show`), Pixels (`set`, `grid…end`, `draw`, `fill`, `clear`) and Effects (`outline`, `shade`). One registry holds each command's syntax, keys, flags and example. It drives key validation (unknown keys get suggestions), `help`, the generated `docs/artscript.md`, and transaction labels.

Behaviors that matter for models:
- **Non-atomic by default.** Good lines apply and failed lines are listed with line numbers and reasons, so the model resends only those. A later line that fails because an earlier definition failed says so: `no node named "hat2" (its definition on line 1 failed)`.
- `grid` accepts `inspect_region` output **verbatim**: labels and ruler are checked for consistency and then used as coordinates. Every row must match the first row's width, or nothing is written.
- `delete` refuses while other nodes reference the target and names them.

# Part III — Next components, designed

## 20. Constraint groups and an exact solver (v0.2)

**The gap today:** each node has exactly one placement relation, resolved in dependency order. That can't express "align these three", "space these evenly", "keep 1 px from the canvas edge", "same size as", or two simultaneous requirements on one node ("above the head *and* left-aligned with the brim").

**Design: two tiers.**
1. The *placement relation* stays as it is: the primary, always-satisfiable way to put a node somewhere.
2. Optional *constraints* adjust the result:

```
align [btn_a, btn_b, btn_c] center_y
distribute [btn_a, btn_b, btn_c] horizontal gap=even
same_size [eye_l, eye_r]
keep [hero] margin>=1 from=canvas
constrain hat.center_x == head.center_x
constrain sword.bottom <= hand.top + 1  strength=weak
```

**Solver choice: difference constraints.** Almost every layout constraint is of the form `xj − xi ≤ c` on integer positions: gaps, alignment, containment, margins, and equality as two inequalities. A system of difference constraints is solved *exactly* by single-source shortest paths (Bellman-Ford, O(V·E), trivial at sprite scale), and it is **infeasible exactly when the constraint graph has a negative cycle**. That cycle *is* the explanation. The receipt can translate it into words: `can't satisfy all of: "keep hero margin>=1" + "body anchored to canvas.bottom_center+(0,0)" (body would need y ≤ 30 and y ≥ 31)`. General LP solvers (Cassowary) are more powerful, but their failure messages aren't actionable by a model; this one's are.

- Variables: x, y for nodes that take part. Sizes stay in the expression layer and are evaluated first, so the system stays linear.
- Strengths: `required` (default) and `weak`. On infeasibility, weak constraints on the negative cycle are dropped one at a time and the drops are reported.
- Placement relations become *preferred values*: the solver minimizes total displacement from them and reports what moved: `constraint 'keep margin>=1' moved plume by (0,+1)`.
- `distribute gap=even` with leftover pixels says where the remainder went, the same way half-pixel centering is reported.

## 21. Components, instances and variants (v0.2)

**Use cases:** tilesets (16 grass variants that share a base), icon sets with a shared style, characters with outfit or palette swaps, repeated props.

```
component tree param leaf=leaf trunk=bark size=12x16
  shape trunk rect size=3x6 anchor=self.bottom_center fill=$trunk
  shape crown ellipse size=12x10 above=trunk gap=-1 fill=$leaf
  shade self light=top_left
end
instance oak of tree at=(4,10)
instance birch of tree at=(20,12) set trunk=birch_bark
variant tree_autumn of tree set leaf=autumn_leaf
```

- An instance is a live subtree: editing the component updates every instance. `describe` shows `oak: instance of tree (1 override, 3 manual px)`.
- **Overrides** come in three kinds: parameters, per-node props addressed by component-local path (`set crown.size=14x10`), and per-instance overlay edits (stored on the instance, keyed by component-local node path, so they survive changes to the component).
- `detach oak` bakes an instance into ordinary nodes.
- Instance pixels are owned by the *instance*, so the edit-routing rules (§16.3) carry over unchanged.
- Palette swaps are the cheapest variant: a component parameter that names a ramp.

## 22. Dither and texture generators (v0.2)

Pixel art strongly prefers *ordered*, intentional texture over random noise, and texture must survive our own linter (§18.1).

```
dither sky from=sky.1 to=sky.2 pattern=bayer4 direction=top width=6
texture wall kind=bricks size=6x3 mortar=stone.0 seed=3
texture grass kind=clusters density=0.15 min_cluster=2 tones=[grass.1,grass.3] seed=7
```

- **`dither`** is a live effect that runs after shade and before outline. It works only in the transition zone between two named tones (zone width given in pixels), and thresholds an ordered matrix (Bayer 2×2/4×4, checker, lines) against the position across the zone. Manual edits stay locked.
- **`texture`** places *clusters* (≥2 px, so orphans are impossible by construction) on a jittered grid from a seed, so it's deterministic and reproducible. Brick and plank textures are grid patterns with per-unit tone variation drawn from the ramp.
- **New lint `noisy_dither`:** a dithered zone narrower than 3 px, or a dither inside a form smaller than 8 px, reads as noise at 1×. **New lint `texture_competes`:** texture contrast (Δlightness) higher than the form's own light/shadow contrast, which flattens the form.

## 23. Banding and anti-aliasing (v0.2)

**Banding** (tone bands of equal width running parallel to the silhouette, a classic beginner mistake that is different from pillow shading):
1. Compute the distance-to-edge field for each form (already used by shading).
2. For each pair of adjacent tones k/k+1, collect the boundary pixels between them.
3. A boundary is *contour-parallel* if the variance of edge-distance along it is low (σ < 0.6) over a long run (≥ 8 px).
4. Banding is reported when two or more tone boundaries in the same form are contour-parallel with nearly equal spacing.

The suggested fix is concrete: widen the band nearest the light and break the boundary with 2-px clusters. This complements the existing `pillow_shading` rule, which is global (correlation); banding is local (band-width regularity).

**Anti-aliasing helper:** `aa NODE [against=COLOR]` places an intermediate tone at the ends of stair steps of length ≥ 2 along internal contours, only where the ramp provides an intermediate tone. On edges against transparency it does nothing unless `against=` names the background the sprite will sit on: the engine doesn't guess at an unknown background. A `missing_aa` info finding applies only to large sprites (≥ 64 px), where long shallow internal lines look jagged at 1×.

## 24. Animation (v0.4)

**Model:** frames are *poses*: named sets of overrides on the base scene, not copied pixel buffers. Changes to the base flow into every frame.

```
frame walk_1 duration=120
  pose leg_l rotate=-15 about=leg_l.top_center
  pose body offset=(0,1)
end
frame walk_2 duration=120 from=walk_1
  pose leg_l rotate=15 about=leg_l.top_center
end
anim walk frames=[walk_1, walk_2, walk_3, walk_4] loop=true
```

- **Per-frame edits:** while a frame is active, pixel edits are stored per (frame, node) and applied after that node's base overlay.
- **Rotating pixel art** uses an edge-preserving upscale (iterated Scale2x/EPX to 8×), rotation by nearest sample, then a mode downsample (RotSprite-style), which keeps outlines 1 px and avoids noise. It is limited to roughly ±45°, and the result is linted.
- **Text perception for motion:**
  - `describe frame=walk_2`: what differs from the previous frame (`leg_l rotated 30°, body +1 y, 14 px changed in (12,22)-(16,29)`).
  - `measure motion`: each part's centroid path across frames and its area per frame.
  - **New lints:** `anim_jitter` (pixels changing in parts with zero declared motion, i.e. "boiling"), `anim_volume` (a part's area changing more than 10% when it isn't marked squash/stretch), and `anim_pop` (a part appearing or disappearing for a single frame).
- **Views:** `onion` (previous frame tinted red, next tinted blue, current opaque), `strip` (frames side by side at 2× with names drawn on), and `motion` (centroid paths as labeled dots).
- **Export:** GIF (the indexed palette maps directly), and a sprite sheet PNG with JSON giving frame rects and durations.

## 25. Vector mode (v0.3)

The scene graph, names, placement relations, constraints, transactions and perception pipeline are all reused. What changes is geometry (continuous coordinates) and the rasterizer.

- **Kinds:** `rect radius=`, `ellipse`, `polygon`, `path through=[…] smooth=0..1 closed=`, `arc`, `text`, plus boolean group nodes (`union`, `subtract`, `intersect`) that stay editable until baked. Also `offset` and `outline_stroke`.
- **Curves without control points:** Hobby's algorithm turns points the curve passes *through* (plus optional tension or curl) into smooth Béziers. The model reasons "it passes here, here and here", and Béziers are only an export detail.
- **Style tokens:** `tokens stroke=2 radius=4 ink=#22223b accent=#e07a5f`. Props refer to tokens, and lint flags values off the token scale.
- **Rendering:** an in-house anti-aliased scanline rasterizer for previews (the same no-dependency approach as the PNG encoder), and clean SVG export: ids from node names, merged same-style paths, a normalized viewBox, and no editor clutter.
- **Perception additions:**
  - `measure nearmiss`: endpoints and edges within 1 unit of other geometry, with snap suggestions. These near-misses are the most common LLM vector error.
  - `view pixel_preview`: renders at 16/24/32/48 px with gridlines to check crispness.
  - Optical checks: the visual centroid against the geometric center for marks inside badges or circles.
- **Vector lints:** `open_path_fill`, `nearmiss`, `node_bloat` (more nodes than a 0.25-unit simplification needs), `off_token`, `subpixel_blur` (1-unit strokes on integer coordinates blur at 1×; they need half-unit offsets), `tiny_text`, `z_hidden`.

## 26. `second_look`: focused visual questions (v0.4)

Vision models are poor at counting and locating but reasonable at gestalt *when asked a specific question*. `second_look` packages one compact image (actual size plus silhouette, with optional crops) and **numbered yes/no questions generated from the spec**:

```
1. Is the sword visible as a separate shape from the body? (parts: sword, torso)
2. Does the figure read as facing right? (spec subject)
3. In the silhouette, can you tell what the subject is?
```

The model answers in its next `apply` with `note second_look "1 yes, 2 no: helmet visor reads as centered"`. The answers are recorded in history, so the piece carries a record of what was judged visually and when. Every question is binary and tied to a spec item, never an open-ended "is it good?".

## 27. Evaluation harness (v0.4)

- **Brief suite** (YAML): subject, size, palette budget, required parts, constraints. Each brief runs under (A) raw generation (grid text or SVG) and (B) AI Game Toolkit through MCP.
- **Metrics:** validity; lint findings per 1,000 px; critique blockers; tool calls and tokens to reach a clean critique; and human pairwise preference (collected later).
- **Deterministic replay:** every transaction stores its script, so recorded agent sessions replay exactly. They become regression tests for engine changes ("does the new shading make old pieces worse?").
- **Goodhart guardrail:** "lint clean" is necessary, not sufficient. Human ratings are tracked next to the lint metrics, so we don't optimize the tool, or the agents, toward pleasing the linter.

# Part IV — v0.2: high resolution, calibration and techniques

## 28. Calibrating against professional art

**Sources.** The pixel-art blogs and asset sites we wanted to compare against (Lospec, OpenGameArt, Saint11's tutorials, Pedro Medeiros's articles) were blocked by this environment's network. The references came from the one channel that was open, the package registries. The Arcade game library's PyPI wheel bundles art by Luis Zuno (ansimuz), whose license allows use, modification and redistribution, and Kenney assets (CC0). We measured these PNGs locally and did not commit them.

**Method.** Each reference is imported with `import … fit` (upscale detection, exact palette extraction) and then measured with `analyze` and `lint`. That puts our art and the references through the same code path, pixel for pixel.

| Metric | car (sprite) | cybercity fg | palms | buildings | knight (ours) | harbor (ours) |
|---|---|---|---|---|---|---|
| Colors | 14 | 18 | 7 | 7 | 12 | 34 |
| Pixels in 1–2 px clusters | 2.5% | 2.4% | 1.7% | 0.5% | 9.7% | 0.9% |
| Jaggies /1000 px | 0 | 0 | 0 | 0 | 0 | 0.02 |
| Orphans /1000 px (lint) | 1.5 | 2.3 | 1.3 | 0.3 | 0 | 0.9 |
| Doubles /1000 px (lint) | 1.4 | 2.9 | 0.3 | 0.4 | 2.6 | 0.02 |
| In-between tones at color borders | 42% | 41% | 40% | 34% | 40% | 25% |
| Hue shift per ramp step | 16.5° | 13.3° | 42.7° | 21.9° | 10.5° | 12.6° |
| Ramp steps lighter→warmer | 78% | 50% | 100% | 100% | 89% | 77% |
| Pure black/white pixels | 21% | 30% | 0% | — | 0% | 0% |

What the numbers taught us:

1. **Professionals never leave jaggies** (0 in every piece), so `jaggies` stays a warning with no tolerance.
2. **Orphans and doubles are not zero in pro work.** Before recalibration the references scored 1–10 orphans and 0.3–5 doubles per 1000 px. Inspection showed three deliberate patterns behind most of them:
   - dither dots
   - single AA or highlight pixels
   - the inner corners of 1:2 diagonal staircases

   v0.1 flagged all three. Now:
   - `orphan_pixel` exempts dither lattices when a dithered effect is present.
   - Locked single pixels that read as AA or highlights are reported as `info`.
   - `doubles` treats a corner with another candidate 2–3 px away (Chebyshev) as a staircase (`info`).
3. **About 40% of color borders carry an in-between tone** (AA or tonal transition). Our flat-shaded art was at about 25%, which motivated the `aa` effect.
4. **Hue shifting is universal but varied** (13–43° per step, mostly warmer toward the light). The `hue_shift` default went from 12 to 16, and the highlight chroma taper was halved (0.12 to 0.06 per step), since the references keep chroma nearly constant (+0.00 to +0.04).
5. **Pure black is a valid style.** Zuno's car uses 21% pure black. `pure_black` is therefore `info`, a style note rather than a warning.
6. **Small detail is sparse.** Only 0.5–2.9% of pixels sit in 1–2 px clusters. The knight's 9.7% is the price of a 32² sprite: nearly every feature is 1–2 px there.

`analyze against=ref.png` prints these comparisons as plain-language flags, so the model gets "your border transitions are 25% vs the reference's 41%: consider `aa`" instead of a number to interpret.

## 29. Techniques implemented

| Technique (pro practice) | Implementation | Known limits |
|---|---|---|
| Selective anti-aliasing | `aa NAME edges=inner\|outer\|both`. It finds notches (a step in an edge), skips 1:1 diagonals, never alters silhouette or outline pixels from inside, and picks the tone from the shared ramp's middle step, else the closest-lightness tone of the fill's ramp, else the nearest OKLab mix (ΔE < 0.09). | It cannot find inner notches on outlines without corners, such as an ellipse outline drawn as a stroke. |
| Stepped gradients with dithered transitions | `gradient NAME from=top dither=true steps=LO..HI`. A linear ramp with a 50% checker band at each boundary. | Linear only; no radial gradient yet. |
| Dithered shading | `shade … dither=true`. Where two tones meet over a wide form (`dmax ≥ 6`), they alternate in a checker within ±0.035 of the threshold. | Only the 50% checker; no ordered 25/75% patterns, because sparse Bayer dots produced hundreds of orphans in testing. |
| Large-form shading | An exact Euclidean distance transform (Felzenszwalb–Huttenlocher) replaces the chamfer distance. Blur radius scales with form size. Band thinning runs before the orphan cleanup. Forms under 48 px are skipped. | It is still a height-field approximation; no explicit planes. |
| Banding detection | `banding` lint: a strip of ≥ 6 pixels 1 px wide between a darker and a lighter tone of the same ramp. | Flags intentional lane stripes (86 on the highway reference). |
| Contact shadows, rim light, color reflection | Not implemented. Designed for v0.3 as effects driven by relations (`below=X touching`), because the relations already know which parts touch. | — |

## 30. Scaling to 4096²

| Layer | v0.1 | v0.2 |
|---|---|---|
| Manual pixels | `Map<string, number>` per node | Sparse 32×32 `Uint16` tiles, copy-on-write on clone; a stamp gives an O(1) signature; JSON switches to base64 tiles past 2048 edits |
| Group composite | rebuilt on any child change | memoized per group; the dirty rectangle is recomposited and cleaned up only inside a window |
| Lint | full pass per version | incremental: canvas, owner and lock diffs give a dirty rectangle. Orphans, doubles, jaggies and banding re-run in clipped windows (jaggies trace each chain to its canonical end, so results are exact). Falls back to a full pass when the dirty area exceeds 30% of the canvas. Tested for equality with a full pass over 60 scenes × 12 edits. |
| Distance field | chamfer 3-4 | exact EDT, O(n) |
| Perception | `zoom` and `actual` views | adds `overview` (integer block downsample with canvas-coordinate labels), `inspect format=blocks`, `measure hotspots` |

Result: a one-pixel edit at 2048² went from about 1.4 s to about 80 ms, including the receipt and the lint delta (full table in the README). Building a whole scene from scratch is still seconds at 2048², because every part is shaded and outlined. The next step there is a worker pool per top-level group.


# Part V — v0.3: materials, not one shader

## 31. What was wrong with the v0.2 harbor

User feedback on the v0.2 harbor was blunt: it "looks like a 2 year old made it", because everything is shaded and nothing is textured. Reading it pixel by pixel confirmed six failures. None of the statistics in §28 caught them:

1. **One shader for every material.** Trees, rocks, moon, sail and house were all dome-lit. Pros pick a form per material: planes for buildings and rock, a cylinder for a tower, clumps for foliage, and no form at all for the moon, which is lit face-on.
2. **No texture.** Smooth tone ramps stood in for material. There were no leaf clusters, facets, courses, shingles or wave strokes.
3. **Mechanical gradients.** The bands were equal width, with the same checker row at every boundary.
4. **No light logic.** The light sources didn't light anything, and nothing reflected in the water.
5. **No grounding.** Objects floated, with no waterlines, foam or contact.
6. **Primitive silhouettes.** Ellipse trees, a triangle island.

The lesson for the tool: the craft statistics from §28 (orphans, doubles, AA share, hue shift) measure *line and cluster hygiene*. They say nothing about *material*. A clean but textureless scene passes all of them.

## 32. What v0.3 adds

| Problem | Tool answer |
|---|---|
| One shader | `shade form=dome\|cylinder\|flat`. Parts with their own rendering are skipped by a group's per-part shading. `critique` flags scenes where ≥60% of parts share dome shading. |
| No texture | `texture kind=rock\|foliage\|bricks\|planks\|shingles\|waves\|craters\|grain\|grass\|stars`. Every kind is built from clusters (≥2 px features or lattices). Each works in ramp steps relative to the current tone and ends with a pass that removes single-pixel islands. |
| Mechanical gradients | `ease=` (band widths follow a power curve) and `dither=graded` (75/50/25% ordered transitions over half a band). |
| No light logic | `glow` (radial, or area-shaped by a hidden node) and `reflect` (mirror or column). Both read another node, and that node's key is part of the render cache key, so they stay live. |
| Primitive silhouettes | `blob` shapes; foliage rebuilds its silhouette from clumps. |
| Overbuilt palettes | (Practice, not code) one long ramp shared by sky, sea and distant shore through `steps=LO..HI`. `near_duplicate_colors` found five overlapping ramps in the first draft. |

**How the rock texture evolved.** Each version was checked by viewing the render:
- Voronoi facets with cracks on every edge read as cobblestones.
- Adding rims and cracks to every facet pair read as stained glass.
- What finally read as rock was large facets, one flat tone per facet from an outward normal plus a seeded tilt, and edges drawn *only where the light logic calls for them*: a lit ridge where a lit plane turns away from the light, a shadow crack under a lit ledge, and only occasional cracks inside a plane.

**How the foliage evolved.** Blending a clump's local lighting with the canopy's overall lighting merged neighboring clumps into diagonal streaks. Separation came from quantizing each clump's own lighting first, letting the canopy's position bias it by at most one step, and darkening the rim of each clump where it sits on the next one.

## 33. Measuring material

`analyze` adds two metrics, and `critique` uses the second:
- **Detail density:** the share of pixels that touch another opaque color.
- **Flat share:** the share of pixels in single-color areas of 400 px or more.

| | detail density | flat share |
|---|---|---|
| ansimuz car (sprite) | 50% | 49% |
| cybercity foreground | 65% | 44% |
| cybercity back buildings | 53% | 60% |
| highway layer | 44% | 52% |
| harbor v0.2 | 33% | 72% |
| harbor v0.3 | 53% | 52% |

Parallax background layers (palms 71% flat, buildings 91% flat) are flat on purpose: they sit behind detailed foregrounds. So the critique threshold (65% flat) applies to whole scenes, not to layers.

## 34. Remaining gaps

- The rock and foliage generators produce one convincing style each; there are no style presets (chunky vs fine, painterly vs graphic).
- Foam and contact shadows are still drawn by hand (lines in the example). A `contact` effect driven by `touching` relations is the natural next step.
- `reflect` mirrors about a horizontal line only, and doesn't do perspective foreshortening.
- The example still has 4 banding warnings (where the beam and glow edges meet gradient bands), 1 jaggy, 2 near-duplicate color pairs, and 1 off_canvas (the foreground rock deliberately runs off the bottom edge). They are listed by `lint` and left visible on purpose.

# Part VI — v0.4: organic shapes, depth and one consistent style

## 35. What was wrong with the v0.3 harbor

Feedback on v0.3 was that it is "much better", with four remaining issues. Each traces back to a missing capability, not to the example:

1. **Organic shapes.** An LLM writes outlines as coordinate lists, and organic outlines are where that fails. Every tree was an ellipse or a blob, and every rock a polygon.
2. **The lighthouse.** It was a tapered polygon with rectangle bands. Rasterizing the taper gave uneven steps, so the band ends stuck out past the tower edge, and the cylinder shading tried to curve the bands without the bands curving. The result was rogue pixels and a curve that read as a mistake.
3. **Layering.** Order was source order. Nothing knew that the cottage sits *in* the spit, that trees stand *on* the cliff behind the lighthouse, or that foam belongs under an object's actual foot. Reflections were per object and ignored what covered what.
4. **Inconsistent rendering.** Each effect picked its own number of tones and its own feature size. The tree came out with 4 tones and fine clumps, the rock with 4 tones of big planes, and the lighthouse with a 3-tone cylinder. Side by side, they read as three different games.

## 36. What v0.4 adds

| Problem | Tool answer |
|---|---|
| Organic shapes | Generators: `make NAME tree\|pine\|bush\|rock\|cloud`. They write ordinary ArtScript (a group of parts), so everything stays editable. New shape kinds: `sketch` (an ASCII mask, bilinear upscale plus blur and threshold) and `sweep` (Catmull-Rom spine stamped with interpolated widths). `edge=crag\|scallop\|rough\|smooth` carves inward only, from Voronoi cells, contour-spaced bumps, value noise or a blur. `carve=` and `clip=` combine shapes. |
| Rogue pixels | `lathe`: a symmetric profile, so each row is one solid span mirrored about the axis and the taper is regular by construction. `wrap` paints bands *through the silhouette mask*, so a band can never stick out. Contour cleanup runs on every organic mask: spurs out, notches filled, span lengths smoothed on rows then columns, and the original kept if the result loses over 20% of its area. Polygons get spur removal only. An optional per-object cleanup recolors isolated pixels to the majority of their neighbors, skipping hand edits and deliberate effects (stars, glow, reflections, dither). |
| Layering | Placement `on=` and `embedded=` reads the ground's **top surface** under the object's footprint. `on` uses the median top; `embedded` uses the lowest point, and rows below the surface plus `lip` are hidden. Both stay live through the render cache key. Order comes from `layer` rank, then relations (`behind`, `in_front_of`, and on/embedded grounds drawn first), then source order. Scene passes run on the root composite: `reflect source=scene` mirrors each object about its own waterline (inherited through `on=`), using only its *visible* pixels; `contact` draws foam in straight broken runs on the object's usual foot row, or a contact shadow; separation darkens a front object's edge where it meets a same-value object behind it. |
| Inconsistent rendering | `style preset=flat\|cel\|rendered` sets tones (2, 3 or 4), detail (a texture scale multiplier), leaf ticks, projection, default outline mode, cleanup and separation. Shading, cylinders and every texture clamp their steps to the style's tones. Textures without an explicit `scale=` scale with `detail`, and wraps curve only in three_quarter. |

## 37. Measuring consistency and silhouettes

`measure what=style` gives one row per root object, measured on the visible canvas:
- **tones:** steps of the object's main ramp, each with at least 4% of its pixels.
- **detail:** color changes per 100 neighbor pairs, counting *interior* pixels only. Outlines are excluded because they inflated small objects.
- **value range:** L, 5th to 95th percentile.
- **outline share:** the share of edge pixels in the object's darkest 15% of values.

Backdrops (layer sky or far, or objects over 30% of the canvas) are listed but not judged. An object is an outlier when:
- its tones exceed the style's tones by more than 1, or the scene median by 2 or more;
- its detail exceeds 1.6× the median, or falls below 0.45× the median (for objects of at least 300 px).

| | trees | cottage | boat | jetty | lighthouse | rock (headland) | median | outliers |
|---|---|---|---|---|---|---|---|---|
| harbor v0.3 | 36 | 41 | 28 | 27 | 16 | 13 | 16 | trees, cottage, boat, jetty |
| harbor v0.4 | 21 / 14 | 33 | 31 | 30 | 16 | 13 | 21 | none |

Value range was measured too but is not judged. Focal objects (the white lighthouse, the lit cottage, the boat's sail) are *meant* to carry the most contrast, and range flagged exactly those.

`measure what=silhouette a=X` describes a silhouette in words: bounds, fill ratio (>90% reads as boxy), mirror symmetry (>95% reads as stiff for natural objects), lean (centroid of the top half against the bottom half), bumps along a smoothed top edge, the number of 1 px thin pixels, and a 12-sample top profile.

Whole-scene statistics for v0.4's harbor: detail density 53%, flat share 55%, both inside the professional range of §33.

**How the generators evolved.** Each step was checked by viewing the render:
- **Pine.** A zig-zag lathe profile vanished under the foliage texture. Stacked overlapping triangle tiers with drooping tips read as a conifer.
- **Clouds.** A flat-bottomed blob with scallops read as a mountain range, and a sketch of overlapping disks blurred into one dome. Separate puff ellipses on a shared base, the tallest off-center, with dome shading over the whole cloud, finally read as cumulus. Per-puff shading drew dark crescents that read as scribbles.
- **Trees.** The trunk was a sweep entering the crown at 60% of its height, with a canopy sketch made from a noisy-rim ellipse with lumps.

## 38. v0.5: lighting, glass and noise, from a comparison with professional work

The v0.4 gallery was measured against professional pieces: crawl tiles and DawnLike potions, and ansimuz's Sunny Land forest. The comparison found tool-level causes, not only scene-level ones:

- **Specks.** Most 1–2 px clusters came from the backdrop: graded dither covered half of every gradient band, gradients dithered by default, and glow rings used a full checker. `speckles(doc)` counts them per object.
  - Dither is now opt-in and limited to a short seam at each boundary: `px = (f-k)/rate`, dithered while `px < seam`.
  - Glow uses a 2 px checker seam.
- **No light story.** Effects lit each object from `spec light`, but nothing tied objects to a light source in the scene. `doc.lights` is a list of scene lights applied on the root composite, before reflections, so reflections show the lit result.
  - **Rim test.** A pixel is rimmed when the pixel one step toward the light belongs to another object. An outline pixel passes the light one pixel inward. The step is `[dx,0]` for a low sun, `[dx,-1]` for a high one, and the direction to the source for a point light, with falloff over `radius`.
  - **Backlit.** Non-rim ramp pixels shift down `backlit` steps.
  - **Cast shadows.** Each object's columns project to `X + away·round(height·len)`, with `len` 1.8 for a low sun, 0.8 for mid and 0.3 for high, onto two rows of ground-owned pixels.
- **Glass as ceramic.** References draw glass as an empty dark neck, a liquid level, bubbles, a sharp highlight and a rim. The `glass` effect does this per row span of the node's own fill ramp, so `wrap` labels survive. It runs after shading and texture and before the outline.
- **Shapes.** Trees, mountains, cacti and cloud masses were the weakest silhouettes. These are now generators that write ordinary editable parts: `clip=` faces for value planes, sweeps for branches and arms, and `line` strata.

**What the remake still shows.**
- With dither gone and skies clean, large flat areas rose to 76–83% (references: 39–58%). The next step is mid-size shapes (cloud masses, ridges, grass tufts) rather than more texture noise.
- Rim lights on scalloped edges break into dots, so clouds are excluded from the scene light.
- The speck share for meadow and canyon (45–52%) comes mostly from grass and rock textures on large objects.

## 39. v0.6: when a fix makes things worse

v0.5's remakes measured better (fewer colors, half the specks) but some looked worse than v0.4. Measuring noise and color count rewarded removing things. What carried the picture went too: rock texture, sky luminosity, and form under backlight. Looking at zoomed crops side by side showed each regression and its cause:

- **Backlight flattened form.** Shifting everything not in the rim down a step is right only when the object has internal structure to keep.
  - The mesa generator had none: two flat planes.
  - The fix has two parts. The mesa gets its rock texture back. Top-facing pixels are exempt from backlight (`sky`), because the sky lights them.
  - Rim width now scales with object height: a 1 px rim vanishes on a 70 px butte.
- **Clean bands read as stripes.**
  - **Pro skies:** flat colors, but the boundaries are never straight lines across the whole canvas.
  - **The fix:** each boundary gets its own displacement, two sines with a per-boundary phase, quantized to whole pixels. Boundaries become long clean runs with steps, which adds no specks, and neighboring boundaries are not parallel.
- **Glass needs what is behind it.**
  - Node effects run before compositing, so a node cannot see behind itself. The glass effect therefore records the canvas positions of its empty interior on the node's layer (`Layered.glass`).
  - A scene pass then replaces each position still owned by the vessel with the topmost pixel of the earlier root objects, mixed toward the tint.
  - The node keeps its pixels until then, so group outlines don't trace the hole.
- **Light is not paint.**
  - The aurora as filled shapes covered the stars and sky. As a colored `glow` it changes what is already there, so the stars show through the curtain.
  - The fade uses each source column's own top and bottom, so rays fade along their length.
  - The 1 px checker between fade levels made specks on thin rays and was dropped.
- **Texture scale must follow part size.** The foliage texture is sized for a whole canopy, so on small clumps it produced one diagonal plane per clump.
  - Pros paint clumps as forms: a dark underside, a mid-tone and a lit cap, with lower clumps overlapping higher ones.
  - The generator now writes exactly that, as clipped ellipses, back to front.
  - Pockets placed symmetrically read as a pair of eyes, so pockets are asymmetric and open downward.
- **Hue drift.** A 72° hue span across a grass ramp turned shadowed grass teal. Critique now checks the span over the steps actually used.

**Creatures** needed one new primitive: a smooth union of circles. It is a signed-distance union with a polynomial smooth-min over parts, evaluated per pixel, and the box is derived from the parts. With it, chests, haunches, skulls, snouts and cheeks melt into single forms that dome shading treats as one body. What still needs a human eye:
- Overlapping wings. The near-wing outline against the far wing is a single pixel and easy to lose.
- Eyes, which decide whether a creature reads at all.

## 40. v0.7 design: fine detail

The tool now gets the big things right: composition, light, atmosphere, materials. Where the images still look amateur is at the scale of 1–6 pixels: eyes, noses, beaks, claws, marks, thin lines, the joint between two parts. A professional spends most of the time there. `docs/images/detail-failures.png` shows the evidence, at 6–8x:

| Detail | What is wrong | Cause |
|---|---|---|
| Fox eye | A dark 1×3 slit with no highlight. The scene file asked for a white highlight pixel, but the render shows fur | The cel style's cleanup pass treated the 1 px `eye_hi` node as an orphan pixel and recolored it. Nothing told the pass the pixel was intended. |
| Fox body | Light and dark patches shaped like amoebas, unrelated to anatomy. The head casts no shadow on the chest. The two front legs merge into one bar | `shade form=dome` lights each blob alone, as if it were one sphere. Nothing knows that the head is in front of the chest or the leg in front of the body. |
| Owl beak | A one-pixel orange zigzag | A tiny polygon was rasterized as geometry. At 2×3 px a shape is a handful of pixel choices, and geometry makes those choices at random. |
| Owl chest | Identical "v" marks on a regular grid | The marks are stamps with no variation, and they ignore the shape of the chest. |
| Wyvern eye and horn | A 2×1 yellow dash with no pupil; a flat ochre lump | Same as the beak. |
| Wyvern wing | Bones are thin lines with uneven steps and breaks; the membrane reads as stacked paper | The line rasterizer doesn't keep slopes consistent; the membrane has no form between the bones. |
| Sheep | A white blob with a black rectangle; no legs, ear or face | The prop has only one representation, whatever its size. Nobody decided which 6 pixels make a sheep read at 14 px. |
| Windmill sails | 2 px spars with inconsistent stair steps; no lattice | Same as the wyvern's bones. |

There are five causes behind these. All are about how detail is made, not missing effects:

1. **Detail is rasterized, not decided.** Below about 8 px a shape is a few pixel choices. Pros make each choice on purpose, from a small set of shapes they know. The tool runs continuous geometry through a rasterizer, so the choices are accidental.
2. **Global passes don't know what is intended.** Cleanup, outlines and shading treat a 1 px eye highlight the same as quantization noise. A detail has to survive every pass after it.
3. **Shading is per node, not per form.** Each blob is lit alone. A figure has volume: parts overlap, occlude each other and cast shadows. Contact lines where parts meet are what separate a leg from a body.
4. **Marks are stamped, not distributed.** Fur, feathers and scales should follow the form, vary in size and spacing, and gather at the terminator (where light turns to shadow).
5. **The AI can't see pixels.** An image scaled down for viewing hides 1 px features. The fox's highlight vanished and nobody noticed until a per-pixel owner probe. The AI writes coordinates blind and checks only the overall impression.

The designs below follow from these causes. They are ordered so that each phase is useful on its own.

### 40.1 Intent: a detail survives the pipeline (phase 1)

- **Tiny nodes are deliberate.** A node with 6 or fewer pixels is always treated as deliberate (the same protection stars and dither get), so cleanup can't touch it. The same goes for a node with `keep` set or one made by `feature` (40.3).
  - Today's `deliberateOwners` only checks node kind and effects. This one-line rule would have saved the fox's eye.
- **A detail layer.** The children of a node marked `detail=true` render after the parent's shading and outline. The parent's passes can't light, outline or clean them. Eyes, mouths, marks and patches go here by default.
- **Passes report what they change.** Cleanup, AA and outline record every pixel they recolor from a node of 20 pixels or fewer, and `render` reports it ("cleanup recolored 1 of 1 pixels of fox.eye_hi"). Silent loss of intended detail becomes a warning.

### 40.2 Seeing and touching pixels: `look` and `patch` (phase 1)

Language models read a grid of characters far more reliably than a 1–2 px feature in a scaled image. The tool should give the AI the picture as text at detail scale:

```
look 38,16,56,30            # region at 1x, one character per palette color
look fox.head owners        # the node's box; second grid shows which node owns each pixel
```

The output is a grid with a ruler every 5 pixels and a legend (`a=outline b=fur.1 c=fur.2 …`). `look … diff` marks pixels that changed since the last `look` of the same region. The output stays small: 40×40 is 1,600 characters.

`patch` is the matching edit: a hand-drawn pixel overlay stored on a node in node space, using colors relative to the ramp:

```
patch fox.head at=(43,19) stage=after_shade map="""
.oo.
ogpo
.pp.
"""  key={o:outline, p:outline, g:shine}
```

- **Relative keys:** `+1` and `-1` mean one ramp step lighter or darker than the pixel underneath. `=` keeps the pixel, `x` erases it, and `.` leaves it alone. A patch therefore survives lighting changes, regrading and recolors.
- **Anchoring:** a patch moves with its node. If the node is rescaled, the patch is flagged stale and not resampled.
- **Stages:** `stage=after_shade` (the default) or `after_outline`.

Patches are the escape hatch for the last 5%. Procedural tools come first; a patch fixes what they can't. That is how pros finish too: blocking and shading are systematic, and the final pass is hand-placed.

### 40.3 Feature templates: `feature` (phase 2)

Small features come from a library of hand-authored templates for each size, not from geometry. Each template pixel has a role, not a color:

```
feature eye on=fox.head at=(44,20) size=3 style=bead look=right
feature eye on=owl.head at=(22,24) size=5 style=round pair=(34,24)
feature beak on=owl.head at=(28,28) size=3 style=hooked
feature nose on=fox.head at=(54,24) size=2
```

An example template, a round eye of size 5 (looking right, light from top-left):

```
.ooo.      o  outline
oigpo      i  iris (a ramp step of iris=, default amber)
oippo      p  pupil (outline color or the iris ramp's darkest step)
oiiio      g  glint: the pupil's corner toward the light
.ooo.      w  sclera, in styles that have one
```

- **Roles to colors:** at render time each role resolves to a palette color: outline, a ramp step of the host or of `iris=`, the shine color.
  - The glint goes on the side toward the scene light. If there is no light, it goes on the side toward the `spec` light.
  - `look=` shifts the pupil within the template.
  - `pair=` draws the second eye. In a three-quarter view (inferred when the pair is horizontal and the head is turned, or set with `view=`) the far eye is one pixel narrower.
- **Library, first set:**
  - Faces: eye (bead, round, slit, sleepy, closed, angry), nose (pad, nostril), beak (hooked, cone, flat), mouth (line, smile, open, fang), inner ear.
  - Body: claw/toe group, horn (ridged), tooth, fur tuft, feather tip, scale.
  - Props: petal/flower (replacing the "+" flowers), leaf, flame, sparkle, rivet, crack, window pane, handle.
  - Sizes 1–8 px.
- **Authoring:** I write the templates by hand from the conventions pros use, each as an ASCII block in `src/features/`. Tests check each one: symmetric where it should be, no orphan pixels except the glint, the glint inside the pupil.
- **Features are nodes.** They can be moved, mirrored and deleted, they are deliberate (40.1), and they render on the detail layer.

### 40.4 Small-shape canon and pixel-perfect strokes (phase 1)

- **Canonical small shapes.** Any ellipse, circle or blob part under 16 px on an axis is drawn from a table of hand-tuned pixel circles and ellipses, not from the analytic test.
  - The table is built from run-length rules: arcs whose step runs change monotonically, such as 1-1-2-3 and never 1-2-1-3.
  - Polygons below the same size snap each edge to the nearest clean slope (1:1, 1:2, 1:3, 2:1, 3:1, horizontal, vertical) before filling.
- **Pixel-perfect strokes.** `line`, `curve` and `sweep` with a width of 2 or less use a stroke rasterizer:
  - Each segment is a repeated run pattern for its slope (2:1 is runs of 2, never 2-1-3).
  - No L-shaped corners (no doubles).
  - Curves are split where the slope class changes, so runs lengthen or shorten monotonically.
  - Tapers shorten runs instead of dropping random pixels.
  - Wing bones, sail spars, whiskers, branches and beak lines all use it.
- **Lint becomes a fix.** The existing `jaggies` and `doubles` lints already find these. For strokes and small shapes the fix becomes the default, and it is reported.

### 40.5 Figures with volume: `figure` (phase 3)

This is the largest change, and the one that fixes amoeba shading, merged legs and paper wings. Blobs and sweeps already have signed distances. A `figure` group turns them into one height field:

```
group fox figure light=top_left
  shape body blobs parts=[...] depth=0
  shape leg  sweep points=[...] depth=+3      # nearer the viewer
  shape leg_far sweep points=[...] depth=-2
  ...
end
```

1. **Height per part.** A blob part is an ellipsoid, height = r·√(1 − d²/r²). A sweep is a capsule along its spine. `depth` adds a z offset; by default depth follows drawing order.
2. **Union.** Where parts are within `blend` of each other, a smooth maximum joins them (chest into neck). Elsewhere a hard maximum keeps them separate (the near leg in front of the body).
3. **Light.** Normals come from the height field. Lambert lighting is quantized to ramp steps. The band boundaries then go through the contour regularizer and a minimum-cluster rule (no band island under 3 px). Shapes follow anatomy because they come from the real form.
4. **Occlusion.**
   - Crevices where two parts meet get one step darker: neck under the chin, armpit, where a leg joins the body.
   - A short march toward the light over the height field gives self-shadow: the head on the chest, an ear on the skull, the near wing on the body.
5. **Contact lines.** Where a nearer part overlaps a farther one (the height jumps by more than a threshold):
   - A 1 px line goes on the far part, in its darkest step.
   - It breaks on the lit side, a selective outline inside the figure.
   - This is what separates the fox's front legs.
6. **Membranes.** A `membrane` part between spines (wing bones) is a ruled surface, the lines between consecutive bones. It sags in the middle by `sag=`. It is lit like any other surface, so the folds come from light, not from stacked panels.

**Cost.** The height field is computed only inside the figure's box, at one sample per pixel. The shadow march is at most 12 steps, at half resolution. That is in line with the current dome shading, and much cheaper than glow.

### 40.6 Marks that follow form: `marks` (phase 4)

```
marks owl.chest glyph=feather_v density=0.5 flow=form jitter=0.4 zone=terminator
marks fox.body glyph=fur_stroke flow=(1,1) zone=shadow edge=tufts
```

- **Placement:** Poisson-disk sampling, so marks never sit on a lattice. Spacing, size and glyph variant are each jittered.
- **Orientation** follows a flow field: across the form (`flow=form`, from the height-field gradient), a fixed direction, or along a curve.
- **Zones:** density is modulated by light. Marks gather at the terminator, thin out in the highlight and merge into the shadow. This is the pros' "detail lives at the edge of light".
- **Colors** are relative to the ramp: a mark is one step darker than the pixel under it, so it follows the shading.
- **Edge tufts** (`edge=tufts`) break the silhouette with small fur or feather notches. They go on the shadow side, where pros put them.
- **Glyphs** come from the feature library (40.3), so a feather mark at 3 px is a decided shape too.

### 40.7 Level of detail for props (phase 4)

Each generator declares a read set for each size band: the minimum features that make the object read at that size.

| Generator | Under 16 px | 16–40 px | Over 40 px |
|---|---|---|---|
| sheep | Body blob, 4 legs of 1×2, head with ear pixel | Adds wool scallop edge and face | Adds wool marks |
| tree | Crown and trunk | Adds clumps | Adds pockets and branches |
| windmill | Sails as 2 lines | Adds lattice | Adds cloth shading |

`make sheep size=14` picks its band automatically. A sheep, bird, cow, cat, fish and person get generators with read sets, because they are the props scenes need most.

### 40.8 Detail critique (phases 2–4)

New perception checks. Each gives coordinates and a suggested command, so the AI can act on it:

- **Feature readability.** For each eye, nose or mouth feature or tagged node:
  - Contrast against the surroundings (OKLab ΔL ≥ 0.25).
  - Size of 2 px or more.
  - A glint on the side toward the light.
  - Pairs matching in size and height, or narrower on the far side in three-quarter view.
  - It would have caught the fox's eye.
- **Mechanical repetition.** Autocorrelation of mark positions and shapes inside a node flags lattices and identical stamps (the owl's chest).
- **Stroke quality.** A slope-consistency score for each stroke (the spars, the wing bones).
- **Amoeba clusters.** Shading clusters with a high perimeter²/area ratio and no texture or source to explain them (the fox's body).
- **Tangents.** Two contours running parallel and touching for more than 4 px (the fox's legs). Pros avoid these, because the eye can't tell which part is in front.
- **Squint test.** Downscale to ½ and ¼, find the strongest value contrast, and compare its position with `focus` (40.9). A failed squint test means the detail is in the wrong place.

### 40.9 Focus and detail budget (phase 4)

`focus at=(x,y) radius=r` (one or more) marks where the eye should go.

- Outside the focus, marks thin out, texture amplitude drops by a step, and small features may use one size smaller.
- The critique's squint test checks that the strongest contrast falls inside the focus.
- This is how pros spend pixels: a face gets ten times the decisions of a flank.

### 40.10 Workflow for the AI

The instructions in `src/mcp/server.ts` change to a coarse-to-fine protocol with a pixel review at each stage:

1. **Block:** silhouettes only; check at ¼ scale.
2. **Volume:** figure parts and depth; check the contact lines.
3. **Light:** scene light, haze and glow.
4. **Features:** `feature` for eyes, mouths and so on; `look` each one at 1x.
5. **Marks:** `marks`, then the critique for repetition and amoeba clusters.
6. **Polish:** `look` the focus region, `patch` what the procedures missed, and run a final `lint` and critique.

### Plan and acceptance

| Phase | Contents | Acceptance |
|---|---|---|
| 1 | Intent protection, `look`/`patch`, small-shape canon, pixel-perfect strokes | Fox highlight survives; `look` round-trips (grid → patch → same pixels); the windmill's spars and the wyvern's bones pass the slope check |
| 2 | Feature templates; readability critique | Every creature eye passes readability; the owl beak and wyvern eye are templates |
| 3 | `figure` volume model, occlusion, self-shadow, contact lines, membranes | The fox's legs separate, the head shadows the chest, the amoeba score drops; the wyvern's wing reads as a membrane |
| 4 | `marks`, read sets, `focus`, repetition and squint checks | The owl's chest passes the repetition check; a sheep at 14 px reads (legs, head, ear) |

After each phase, the five creatures and the meadow are remade and put side by side with the current versions at 8x crops. This sheet is the baseline.

**Risks:**
- **Templates carry one author's taste.** They are data, they can be overridden by `patch`, and later by user templates (`feature define`).
- **Patches can drift from their node** after big edits. They are anchored in node space and flagged stale on rescale, never resampled silently.
- **The figure model could replace too much.** It is opt-in through `group … figure`. Plain groups keep per-node shading, so scenes and props are unaffected.

### 40.11 What was built, and what was not (v0.7)

All four phases shipped. `docs/images/detail-before-after.png` shows v0.6 and v0.7 side by side at 6x: fox head, owl chest, frog eyes, wyvern head, and the meadow sheep.

| Design | As built | Differs from the design |
|---|---|---|
| 40.1 intent | Cleanup skips `feature` nodes, `keep=true` nodes and any node of 6 px or less. It warns when it recolors part of a node of 24 px or less. Lock bits are split: bit 1 means no effect recolors the pixel (patches, hand edits, features); bit 2 means only the style cleanup skips it, while shading and light still apply (marks). | No separate `intent=` key: being small or being a feature is the intent. |
| 40.2 look/patch | `inspect_region diff=true` stars the cells that changed since the last look at that region. `patch NODE at=(x,y)` rows take `_` (keep), `.` (erase), `±1..3` (relative to the pixel under the cell) and color keys, at `stage=shade` or `final`. | No `look` verb: `inspect_region` already gave the 1x grid. Patches are not flagged stale when their node is rescaled. |
| 40.3 features | 10 kinds and 30 styles, drawn as role grids (outline, pupil, glint, base ±1, under ±1, blush mix) and resolved against the palette and the pixels underneath. Glints go toward the light; a looking pupil keeps an iris margin; pairs mirror their inner side; three-quarter view narrows the far eye; at 3 px or less every eye falls back to a bead. | `feature define` (user templates) was not built. |
| 40.4 strokes | `ellipseMask` evens its arcs, and all 529 sizes from 2 to 24 pass the step test. Curves go through `cleanRuns`. Thin sweeps (≤3 px) use a stroke rasterizer whose widths change only at run ends. | There is no slope-score check, because strokes are now clean by construction. |
| 40.5 figure | Per-part height fields with `relief=round|flat|membrane`, one Lambert light, cast shadow marched over `depth×unit + z`, occlusion, contact lines open toward the light, and small-band merging. **Recession** was added after the first remake: parts behind the plane of the largest part sit a step darker all over. Without it, a far leg met the near leg's shadow side and the two merged. | Membranes are concave relief only. There is no translucency or light through the wing. |
| 40.6 marks | Poisson-disk placement with spacing ≈ (size+1.5)/√density, so density scales the count for any glyph size. Zone weights come from an inflated-height Lambert; flow is along, across or fixed, snapped to 8 directions. Fur strokes are commas, not straight scratches. Tufts are leaning triangles on the shadow side, never on the underside, where they read as drips. | — |
| 40.7 LOD | `make NAME sheep` with three read sets (under 16 px, 16–40 px, over 40 px). Below 24 px the legs are 1 px. | Only the sheep. Other props still have one representation. |
| 40.8 critique | Feature contrast, covered glints, pair mismatch, face parts drawn as geometry, stamped repetition (5 or more identical components with even spacing), and tangent parts. | Amoeba and squint checks were **not built**. Perimeter²/area misfired on legitimate terminator bands in tests, and `figure` removes the cause, since one light over a figure doesn't make per-blob amoebas. Squint waits on `focus`. |
| 40.9 focus | Not built. | Deferred: marks and features are placed by hand today, which is where focus would act. |

What the remakes showed:

- **Fox.** The eye is now a round iris with a glint, not a slit. The nose is a template. One light runs over the whole fox: the head shadows the chest, and the far leg and far ear recede. The first try made the body muddy, because the recession rule used the area-weighted median depth, and the head, tail and ears outvoted the torso. It now uses the depth of the largest part.
- **Owl.** The beak is symmetric, and the chevrons are scattered, not stamped. The first try lost half of every chevron: the cel cleanup treated 2 px marks as noise, which led to the second lock bit. A ring outline on large eyes read as goggles; `outline=iris` hides it.
- **Frog and wyvern.** Round irises with glints, a slit eye with a pupil, and nostrils. The wyvern wing uses `relief=membrane`, which is subtle at this size.
- **Wyvern claws.** The `claws` feature first drew outline-colored dots, which read as a rake; it now draws toes in the claw color with gaps. On a 3 px leg, toes hanging below the foot still get outlined one by one and turn to noise, so the wyvern keeps plain claw lines. Claws need a foot to sit on.
- **Meadow.** Sheep from the generator have attached heads and thin legs (v0.6 had a floating black square). Flowers are scattered `marks` dots, not a lattice of `+` signs. The first density was confetti; the spacing formula above fixed the scaling.

## 41. v0.8: small art

At 16×16 a rasterized ellipse or a blended effect decides pixels badly, and typing final colors per pixel makes the agent do the lighting by hand. A **sprite map** splits the work: the agent decides silhouette and parts (one letter per pixel), the engine decides tones.

- Same-letter areas are 8-connected forms. Each is lit from its own runs, with small inlays passed over so an eye does not break a face in two. The finish (matte, skin, metal, gem, glass, glow, flat) maps light to ramp steps. `!` cells are exact.
- Tile textures are computed on a torus, one period per tile. They apply to canvases up to 48 px and to nodes that fill one sheet cell.
- Forgiving input accepts a line only when it has one meaning, and always reports the reading. A failed line rolls back everything it added.
- **No starters.** Example sprites shown to a model pull its work toward them. Help teaches decisions (silhouette, value separation, outline choice) with abstract syntax only, and the map sources of the README pictures are not in the repository. The ready-made color ramps are optional and listed only in `help materials`.

## 42. v0.9: 32×32 and volume lighting

At 16×16 light can be derived from a form's row and column runs. At 32×32 those runs become visible as blocky bands. `core/volume.ts` solves ∇²z = −4 per form with z = 0 at the silhouette. For a disc √z is a hemisphere, so the normal (−∇z/2, √z) is exact there and finite at the edge everywhere. Distance fields, used by large figures, crease at every bend.

- Edges covered by a nearer form are open (no rounding), so a chest does not end at the arm in front of it. Depth comes from `+N/−N`; without it, what lies on a form is nearer and the upper form shades the lower.
- Light is quantized by finish into the steps the ramp really has above and below its base.
- Surfaces perturb the light before quantization, not the color after. Marks therefore gather at the terminator and stay off the lit middle.
- Sprites up to 20 px keep the v0.8 model (`shading=simple|volume` overrides).
- Limits: the silhouette is still entirely the agent's; no engine step repairs a weak one. Shape-built figures improved less than maps.

## 43. v0.10: drawn maps and 64×64

The v0.9 golem showed how it was built: limbs were tubes, the torso a cushion, every part ringed by a line. Lighting cannot fix that. Two causes, two answers.

- **Input.** A language model cannot count 4,000 cells, and at 900 it falls back on blocks. It can name the points a contour passes through. `core/mapdraw.ts` turns such lines into the letter map (Hermite splines with neighbor tangents, nonzero fill, tapered tubes, one-pixel strokes without doubled corners). The map stays the only stored form, so there is one lighting, one editor and one inspector.
- **Anatomy.** `soft` and `dent` forms take their normal from the host's height field plus their own, cast nothing and get no contact line. Between other parts of one material the farther part carries the line, two steps dark on the shadow side and one on the lit side.
- Forms with a half width of 5 px or more on long ramps use a band for each step; before, seven-step ramps showed three.
- `scale=2` resamples the map by weighted vote, with fixed letters kept as blocks.

## 44. v0.11: from inflated parts to a figure

v0.10 creatures still looked assembled. Measured against the public-domain Dungeon Crawl tiles: those fill 48-72% of the canvas (ours 85%), let trunk and limbs flow together, push far limbs almost to black and break the outline with claws and spikes. Ours lit every part as its own balloon.

- **Body light.** The union silhouette is solved as one height field. Its normal is added to each part's normal (0.75; metal 0.35), with a small loss of light below the upper third and 0.32-0.48 for negative depth.
- **Joints.** Inside a joint circle the boundary between two forms of one ramp is open, contact lines and cast shadows are off, and normals are diffused across it.
- **Planes.** Sites spread over the form take one normal each (70% plane, 30% round form). The pixel before a plane that turns away gets a ridge light.
- **Hand tones** are a second layer beside the letter map (`tones`), kept by `row=`, `add=` and `scale=`, dropped where new paint covers them. Lighting supplies the base; composition of shadow shapes is the agent's decision.
- **Construction checks** (`builtFindings`): ellipse fit of parts above 0.93, box fill above 78%, tone range across a border of one ramp below 0.07.

## 45. v0.12: rigs

**Why move the drawing.** Rotating a finished 32 px arm resamples it: broken contours, smeared details, highlights that turn with the limb. Since v0.10 a sprite is a list of contour lines, so a pose can transform their control points and run the normal pipeline again.

- **Parts** (`core/rig.ts`) are separate drawings with a stacking order. Hidden areas exist by construction. Each part is rasterized on a padded grid, so what leaves the canvas can be counted and reported.
- **Skinning.** A point belongs to the part's bones by inverse distance to the fourth power. A part snaps to whole pixels at its first joint. Features under 6 px are grouped, moved by whole pixels, and only resampled beyond 14 degrees.
- **Bones** hold an angle, a stretch along the bone, a shift, an absolute angle (`hold`) or a target for their tip (`to`, two-bone solution, `flip` for the other side). Animation interpolates targets, not only angles, so planted feet do not slide.
- **Lighting.** `lightVolume` gets every form complete (`WholeForm`), so its height field does not change when something passes in front. Textures and facet planes are laid out in the rest drawing and looked up through the inverse bone transform.
- **Steady tones.** A cell whose light lies within 0.12 of a tone border keeps its tone from the rest drawing. That lowers color changes on cells that keep their form from 30% to 27% per frame in the walk and from 19% to 17% in the roar; most of the rest is real movement.
- **Curves** between keys are monotone cubics (harmonic-mean tangents): they ease at extremes and never overshoot, which would push a foot into the ground.
- **Checks.** A joint must be covered by its part and by the part it hangs on. A part that ends where a nearer one begins, along 65% of their shared border, was drawn around it. Animations are checked for cut-off cells, missed targets and jumps of the outline.
- **Crowding:** more than 5.2 spots of 1-3 px per 100 px at up to 48 px. The sprites that looked messy had 6.1-6.8, the redrawn ones stay below the limit.
- **Cost:** 10-30 ms per frame at 40-92 px.
- Not covered: turning a figure to another view (that needs a second drawing), squash that keeps volume, and automatic walk cycles. The last is on purpose: no ready-made motion.

## 46. v0.13: from the drawing to the rig

**What went wrong.** Comparing v0.11 stills with v0.12 rigs showed two causes. The figures were drawn again as parts, and the redraw lost the face, the color areas and the silhouette. And one bone around an unchanged drawing altered up to 18% of its pixels, so the engine itself changed the look.

- **`take=`.** A sprite made of drawing lines keeps them (`src`). A rig assigns them to parts; tones placed by hand follow the letter they lie on, mirrored lines split into halves `7a` and `7b`, and lines left over are an error. The rest pose is compared with the drawing and the difference reported with its place.
- **Equal light.** Facet planes are cut in the rest drawing and carried by the part, joints inside a part work as in a flat sprite, and flesh between strokes depends on the size of the drawing instead of the room around it. With a single part the result is identical (tested). With several parts the dragon keeps its shapes, but 9% of its pixels take another tone, because a covered part is lit by its full form. Forcing the flat tones at rest would make that frame flash in every loop.
- **Joints.** On the side away from the light the edge of a muscle stays as a thin line; before, thigh and body melted together.
- **Turning.** `BONE.turn` shifts the control points by the height of the part's relief times the sine of the angle. The relief is zero at the silhouette, so the outline stays.
- **Steady tones.** The light of the whole body and the facet planes come from the rest drawing. Pixels that change color although their form stays: walk 21% per frame (was 27%), roar 16% (17%), archer 6% (7%). The creatures were redrawn too, so this is not the effect of the engine alone. Much of the rest is real movement.
- **Grass** from 48 px: patches of deeper grass with rows of blades, tufts gathered at their edges.

## 47. v0.14: where AI falls short, and building in space

**Method.** 642 monsters of Dungeon Crawl Stone Soup (32 px) and 462 units of The Battle for Wesnoth (30–110 px) were measured and compared with our own creatures. No reference image is in this repository, only percentiles in `src/perception/creature.ts`. Values are medians.

| | Crawl | Wesnoth | ours 32, v0.13 | ours 64, v0.13 | ours 64, v0.14 |
|---|---|---|---|---|---|
| sprites | 642 | 462 | 6 | 4 | 6 |
| foot spread / height | 0.06 | 0.12 | 0.02 | 0.01 | 0.09 |
| flat base / width | 0.41 | 0.21 | 0.56 | 0.71 | 0.28 |
| area / convex hull | 0.73 | 0.74 | 0.74 | 0.84 | 0.75 |
| lightness, p5 to p95 | 0.70 | 0.71 | 0.66 | 0.50 | 0.72 |
| local lightness range | 0.55 | 0.64 | 0.46 | 0.46 | 0.59 |
| neighbors without difference | 0.26 | 0.25 | 0.61 | 0.68 | 0.51 |
| area in flat patches | 0.19 | 0.06 | 0.67 | 0.51 | 0.28 |

The groups of ours are small and were made by the same author as the tool. The last three rows depend on style: both reference games are rich in detail, and flat styles exist. Stance, base and outline do not. The set for "AI pixel art" is our own earlier work; published observations about other systems (unreadable main shapes, flat fills, complex subjects turning into blobs of primitives) were read as search summaries only, since the pages could not be opened from here.

**Conclusion.** The errors share one cause: a turned, foreshortened body has to be *seen* to be drawn as contours. Placing a knee at (8, 13, −7) does not. So the author gives positions, and seeing is computed.

- **Model** (`sculpt.ts`). Tapered splines, ellipsoids, rounded boxes, thin fans and rows of cones as signed distances, joined smoothly within one letter and hard between letters. Shapes hang on joints, `mirror` doubles them.
- **Picture.** Orthographic rays, nine per pixel, at final resolution. A pixel takes the letter with most samples (thin things weigh more), never a mix of colors. The value is light, occlusion, cast shadow and bounce; metal, wet, glow, facets and surface patterns in coordinates that stick to the body.
- **Tones.** Five anchors (5, 20, 50, 84, 97%) map values to ramp steps: the author's color covers the middle, near black and near white stay rare. They are fixed in the rest pose, so tones don't jump between frames. `#hex` colors get a ramp of 5–7 wide steps.
- **Pixel work afterwards.** Lone steps join their surroundings, lone cells of a foreign letter go, what lies behind a jump in depth goes dark, decals snap to the skin and are hidden by depth.
- **Output** is an ordinary letter map with tones: recolor, edit, outline, copy, measure and export work unchanged. The model stays with it for new angles and poses.
- **Motion.** Forward kinematics with swing, out and twist; two-bone reach for hands and feet keeps the bend of the rest pose. Frames that leave the picture are reported.
- **Cost.** A 64 px creature takes 0.2–0.4 s, the dragon (about 150 primitives) 0.5–0.8 s.

**What did not work first.** Stretching the values evenly over the ramp looked like a small rendered image; the anchors fixed that. Random strands for fur read as noise and became overlapping tufts. Tilting normals at random made stone look soft; one normal per facet made it stone. A wing lit from one side flipped between black and white; thin sheets now let light through.

## 48. v0.15: large sculpts

**Finding.** Four bosses made with v0.14 in another project (about 80 px) shared their faults: 1 material on nearly all of the body, few forms, paired legs within a few pixels, side view, no surface that leaves the outline. Nothing in the answer mentioned any of it.

- **Coat.** Points are spread over each host shape (scattered for hair, staggered rows for plates) and planted on the joined surface; those under another form or another material are dropped. A tuft is a cone, a plate a flat ellipsoid. Both take most of their normal from the skin below, so the body keeps its large light, and get a tone of their own: hair lighter to the tip, plates a dark edge. Coats cast no long shadows, which keeps them fast and quiet.
- **Review.** Five checks on model and picture run with every `sculpt` from 24 px (three of them from 48 px), as information, never as an error. Thresholds are judgment, not measurement.
- **What did not work first.** Plates scattered and toned like hair read as blotches. Coats grew through armor until hidden roots were dropped by material.
- **Cost.** One to three and a half seconds per picture at 116–156 px.

## 49. v0.16: shapes for unusual bodies

**Finding.** Sheets from the same project (ten creatures, side view, five poses) needed antlers, a fan of tails, feathered wings and a star nose. Built from balls and limbs these cost dozens of coordinates and looked like balls and limbs. Armor built from its own balls sat beside the body instead of on it.

- **Shell.** max(area, body − thickness), with the body's parts joined softly, so metal spans small bumps. The trim is as wide on the skin as asked, also where the area cuts it at a slant.
- **Wing, blade, branch, digits** expand into simple forms that hang on the author's joints; nothing is posed separately. Feathers take their direction from the arm after the pose.
- **Chains and rings.** Arms of a ring curl in their own plane: the same angle lifts all of them. In a wave they are out of step.
- **Clear bodies.** The picture is cast twice, with and without them. Every color inside gets two mixtures with the clear one (38 and 62%) as real palette ramps, so pixels stay indexed and recoloring still works.
- **Side view.** Below 30° of yaw, limbs of the far side get 58% of their light.
- **Soft materials.** Every ramp used to be stretched to its lightest step, which made fur look wet. Hair, feathers, membranes and cloth now stop one step above their base color.
- **Closed wings.** Feathers spaced evenly along the arm leave gaps at the hand, where they turn. They are now spaced evenly along the outer edge, and their number follows from its length.
- **What did not work first.** Trim measured straight to the area's edge became wide blobs. Tines along the beam merged with it. Showing inner things in their own colors looked pasted on.

## 50. v0.17: motion rules, effects, output for engines

- **Rules, not clips.** A walk is not stored anywhere. `step` moves a foot target evenly back while it stands and the leg follows by two-bone IK, so ground speed can be told to the game. Every rule closes its loop; springs run several loops first and keep the last.
- **Rigid parts.** A `disc` is round across one axis. A slider finds its place on the rail from the crank, so the rod keeps its length.
- **Effects** write steps of one ramp per cell, never transparency. Things with an age show only between `young` and `old`, which lets a stream begin and end inside another animation.
- **Cut-out rigs, second attempt.** At first each piece was lit and outlined alone and sorted by mean depth. In Godot the lion fell apart into balls. Now the drawing order comes from which piece hides which in the finished sprite, visible pixels keep the finished sprite's tone, outlines exist only where the sprite has one or another piece covers them, and a piece of another material that pokes through gets an opening. Assembled at rest, the difference is 0 pixels, and a test holds it there.
- **Targets** share one collected sheet: all clips, one frame size, one pivot on the ground.
- **Builds** are incremental by content hash and run one thread per picture. A script with a failed line builds nothing. The frames of one animation are cast on all cores: a 13-frame dragon took 31 s instead of 75 on four, with the same pixels.

## 51. v0.18: a review from use

An AI that builds bosses with v0.14 wrote down where it struggled. Its points and what became of them:

- **Limbs.** `JOINT.to` solved the two bones above the foot. In a hind leg the thigh stayed where it was and knee and hock took everything, so they folded too far or straightened. Now the drawn bends relative to the line hip–foot are scaled by one factor (found by bisection on the distance), then the leg turns to its target. No bend changes its sign. A leg drawn straight has nothing to scale and falls back to two bones.
- **Shine.** Since v0.16 fur, feathers and cloth stop one step above their base. `:shineN` sets the limit for any material.
- **Side views.** The advice to turn the body was useless for games with a flat view. In a side view the review now names coinciding pairs and merging toes and says how to part them. The far side was already darkened in v0.16.
- **Coats.** Roots on bare forms are refused, and a tuft that would lie across one is shortened or left out.
- **Speed.** Each pixel now casts only against forms its line of sight can touch, and distances avoid `hypot`. 13 frames of the armored dragon: 31.9 s to 26.2 s on four cores; building the dragon with its poses 28.6 s to 16.9 s, the fox 5.0 s to 3.7 s, the lion 8.1 s to 7.6 s (one run each). A few dozen edge pixels per picture differ from v0.17.
- **Unread advice.** A tool that prints messages only on failure hid the review. It is now data (`Receipt.advice`, `adviceFor(doc)`), kept by `build` also for unchanged files.

## 52. v0.19: people, light, timing, place

- **Eyes.** Dots were found on the skin anew in every frame and rounded one by one, so pupil and eye took different steps and the pupil seemed to roll. Now they are found once at rest, carried by their joint, and dots that lie together are rounded as one group. The view also moves by whole pixels per joint. In a test head over 16 frames the pupil stood at 4 different places in its eye before, at 1 now.
- **Armor.** A shell was cut from the body in every pose, so a breath or a bent neighbor resized it. A shell whose points hang on one joint is now built once at rest and moved as a rigid piece; flesh of the same joint does not swell under it. Same test: the visible area varied by 48 px before, 23 now, and the rest is the arm that passes in front.
- **People.** The first king was made of tubes: sausage feet, a leaf for a sword, a cape of stripes. A person is judged harder than a monster, so the missing forms were built instead of more advice. A foot is three flowing limbs cut off by the plane of its sole. A sword has flat faces that take one tone each. Folds have uneven width and depth, start at nothing, fade where they would be narrower than a few pixels, and are never cut into with crease lines.
- **Colored light.** Key and fill grade each ramp once. Rim and lamps add a lit ramp per material and light; cells switch to it where that light dominates. Light that is added does not count when the levels of a picture are set, so a lamp brightens without darkening the rest. When the palette runs short, seldom used materials borrow the lit ramp of the nearest one.
- **Timing.** Smooth keys stopped at every key. They are now monotone cubic curves: at rest where a movement turns back, in flow where a key lies on the way. The motion review works on the paths of the joints in the picture. It uses rules from the animation literature as rough thresholds: it can miss a dull animation and object to a deliberate one.
- **Place.** Every cell knows its form and depth, so a pixel can be turned back into a point on a joint. That closes the loop between looking and writing coordinates.
- **Cost.** Cloth has hundreds of triangles: a 230x170 king takes about 4 s per picture, 1.5 s without cape and sash.

Read for the animation and anatomy guidance: [Pixelblog 17](https://www.slynyrd.com/blog/2019/5/21/pixelblog-17-human-anatomy), [49](https://www.slynyrd.com/blog/2024/3/25/pixelblog-49-realistic-human-anatomy) and [56](https://www.slynyrd.com/blog/2025/5/23/pixelblog-56-top-down-character-attack-animation), [the 12 principles in games](https://www.gamedeveloper.com/production/the-12-principles-of-animation-in-video-games), [Twelve basic principles](https://en.wikipedia.org/wiki/Twelve_basic_principles_of_animation), [Walk cycle](https://en.wikipedia.org/wiki/Walk_cycle).

## 53. v0.20: design before detail

Three sheets of bosses made by another AI showed the same faults whatever their subject: six golems on one skeleton, six serpents on another, stone and steel built from muscle balls with cracks drawn on, a weapon across the face, robes that tip over as rigid bells, bodies that go on under a ring of stones. The engine drew what it was told. What was missing came earlier: an idea, an outline, a construction, and someone who says that it is the last creature again.

- **Guidance** (`help design`, abstract on purpose: no coordinates, no bodies to copy). Its order is the one that tutorials and creature designers agree on: outline before inner detail, unequal sizes, one family of shapes, a motif that returns, value groups, contrast and detail at one focus with calm around it, checks in black, in gray and blurred. The tutorial sites themselves were out of reach from the build machine; the sources below were read as search extracts.
- **Plan as data**: `spec idea= shape= focus= values=`. The first model of 48 px or more without one gets a reminder; `view kind=read` repeats the plan next to the picture.
- **Flat faces** are one more kind of primitive: the maximum over a list of planes in the axes of the form. `rock` jitters directions on a sphere, scales them to the ellipsoid and pulls each plane in by 7 to 24%; `crystal` is a prism with a slanted tip; a box with `bevel` or `taper` gets its edges cut. They never melt into neighbors unless `blend=` says so. Where two faces meet and the upper one turns to the light, a pixel of light runs along the edge.
- **`crack`** becomes short lines, each on the joint that is nearest, with hash-driven turns and forks. It lies on the skin like any line.
- **Likeness** of two bodies: share of joints with a partner within 7% of the body's size, and overlap of the outlines on a 24x24 grid. The attack versions of four older creatures score 1.00 and 1.00 with their originals; the nearest pair of different creatures 0.35 and 0.63. The build manifest keeps the bodies, so one changed file is compared with all others.
- **Checks** look at the build, not at taste, and each names the form that solves it.

Sources: [Creative Bloq on creature design](https://www.creativebloq.com/features/15-tips-for-better-creature-design), [Pedro Medeiros, How to start making pixel art](https://medium.com/pixel-grimoire/how-to-start-making-pixel-art-4-f57f51dcfa02), [Slynyrd, Pixelblog 13: Rocks](https://slynyrd.com/blog/2019/1/22/pixelblog-13-rocks), [Readable game art](https://bugnet.io/blog/readable-game-art-why-clarity-beats-detail), [Why great monsters are recognizable at a glance](https://gametyrant.com/news/why-great-video-game-monsters-are-recognizable-at-a-glance), [Shape language in character design](https://rocketbrush.com/blog/shape-language-in-game-character-design-how-to-make-characters-readable-and-consistent), [The pixel art tutorial index on Pixel Joint](https://gwern.net/doc/www/pixeljoint.com/ddfba8b00ecdc232df4936b61575ca99d5aba345.html).

## 54. v0.21: people

Side by side with the human units of The Battle for Wesnoth (looked at, not copied), ours had small heads, faces of a few stray pixels, hair like a helmet, legs like pipes and one garment from neck to foot. The drawn ones have large heads and hands, a wide stance, three or four garments that part at a glance, and gaps between arm and body. Advice alone had not helped, because every author had to invent anatomy from balls and limbs each time.

- **`torso`, `arm`, `leg`, `head`, `hair`** expand to limbs, balls and dots, as `foot` and `hand` do, so light, poses and export need nothing new. Joints and radii come from the author, and so does the pose. The settings change build and features; there is no preset person, pose or gait.
- **Skirts** add a sleeve of cloth around each thigh, on the joint of the thigh, that melts into the bell on the hip. That is why no knee comes through in a stride.
- **Faces** scale by pixels, not by units: an eye is 1x2, 2x2 or 3x2 with the dark toward the nose. It may shine through a thin lock in front of it, as drawn sprites do. The eye behind the bridge of the nose is left out. Below 5 px of skull radius the eye moves toward the nose and the temple is kept free.
- **Skin** on these forms takes no glints. Older models keep theirs, so their pictures do not change.
- **Checks**: thresholds for spine, arms and head count are rules of thumb. A guard at attention is a post on purpose.
- **Contact** is measured at more points along a limb, and thin forms now connect others; before, a hammer head on a thin handle was reported as floating.

The tutorial sites were out of reach from the build machine and were read as search extracts: [Pixelblog 17](https://www.slynyrd.com/blog/2019/5/21/pixelblog-17-human-anatomy) (one stroke for the spine first), [Pixelblog 52](https://slynyrd.com/blog/2024/9/26/pixelblog-52-idle-fighting-stance), [So you want to be a pixel artist, chapter 8](https://web.cs.wpi.edu/~claypool/courses/frontiers-06/samples/pixel-artist/chapter8.htm) (eyes two pixels tall), [pixnote](https://pixnote.net/en/learn/character) (heads by canvas size), [Clip Studio on poses](https://tips.clip-studio.com/en-us/articles/6073) (counterpoise) and [on fabric](https://tips.clip-studio.com/en-us/articles/6809) (folds at belts and boot tops), [Tuts+](https://design.tutsplus.com/tutorials/how-to-make-pixel-characters--cms-26263) (hair in segments, only some shaded).

## 55. v0.22: joints

The people of v0.21 were still soft where parts meet. Enlarged next to drawn sprites the reason was plain: a drawn body is a set of units, each with its own light, parted by a dark line and narrow where it turns. Ours was one smooth union.

- **Two chains per limb** meet at the joint with little blending, so the bend keeps an inside corner. A small bar on the outer side is kneecap or elbow. Outside is the difference of the two bone directions; for a straight limb it is the front of a knee and the back of an elbow.
- **`sep`**: limbs never blend with each other, arms not with the trunk either. Where one crosses another part of the same material, the part behind loses one or two steps along the edge.
- **`crease`** lines darken what they cross instead of painting a color, only on their own material and only once per pixel. They carry folds, finger gaps, the armpit of a raised arm and the bend of a shoe, and leave out what would be smaller than about two pixels.
- **Shoes** of a leg are built of heel, instep and ball with a gap between the soles. A foot without a `leg` line keeps its old form, so older models do not change.
- Limits: outside and inside are found in the rest pose. A knee or elbow that a pose bends the other way keeps its point where it was.

## 56. v0.23: people of 24 to 40 px

Map characters made with v0.22 were weak although large people had improved. At this size every device that helps a large figure hurts: folds and cast shadows become specks, sampled eyes land unevenly, seven tones leave none that covers an area.

- **`tiny`**: a sculpt with a `head` whose radius times scale is under 6.4. The light turns to the viewer, cast shadows count half, brightness is averaged within one limb, tones stay within one step of the base color (one more for lines), and patches of fewer than three cells join their neighbor.
- **Placed, not sampled**: eyes, mouth, the line between arm and trunk, neck shade, soles, belts without holes, mirrored hair.
- **Directions** turn the model, never the picture, so light and the sword hand stay right.
- **Palette keys**: `c4656b` + step 0 was the key of one tone and also the name of the whole ramp `c4656b0`. Keys no longer take a prefix that reads as another group's name.
- Models without a `head` line are untouched. Limits: beards and hoods need their own forms; a face has no expression at this size; objects in the hand are not simplified.

## 57. v0.24: made things

Items drawn by a model with v0.23 were closed balls with lens-shaped brims and craters for openings. Three causes: no form had a wall and a hollow, nothing could draw along an edge, and the receipts answered with advice for creatures.

- **`src/core/made.ts`**: distance to a profile turned around an axis (wall, oval, curl, wave, lobes, gaps, bands) and to an extruded outline (holes, bend, puff, bevel, bow). `turnedSpot` and `panelSpot` give the place on the piece: along it, around it, distance to the nearest edge, position along that edge, inside or outside. Trims, stitches, seams, linings and the new surfaces are drawn from these, so they follow every bend. Bent forms scale their distance down to stay safe for ray casting.
- **`strap`** is a `shell` whose area is a line snapped to the skin.
- **Small scales** (under 0.62): no thread, trims of one pixel.
- **Light**: made things keep a floor in the shade (light comes back from all around a small object); ramps of their letters turn yellow toward brown. Letters of other forms keep their ramps, so older art is unchanged.
- **`src/perception/item.ts`** decides by joints, forms and name whether a sculpt is a thing, and gives advice for things instead of `reviewSculpt`.
- Limits: a lathe is stiff, so a long skirt or coat made with it does not follow the legs (use `limb folds=` or `cloth`). Patterns (stripes, checks, embroidery) must be built from panels and lines. A name such as `thing7` with only balls in it is still taken for a creature.

## 58. v0.25: small people, second pass

Worn things looked too big and details got lost. Causes: every solid piece adds a wall, a rim and an outline to a head ten pixels wide, and tones came from light sampled on the form, which at this size falls into blotches.

- **`src/core/smallfolk.ts`** replaces the tones after casting. Cells are grouped by role (hair, face, trunk, arm, hand, leg, shoe, thing), material and limb; each group is toned by position in its row and height, then by what hangs over it and what it touches. Colored lamps still add steps; a sculpt with its own key light keeps the sampled light.
- **`wear`** has no solid. At each hit the angle around the axis between two joints and the height along it decide the letter. Strips are never thinner than a pixel.
- **`fitted()`** reshapes a lathe on the head joint of a small person: radius `R(1 + 0.5 tanh)`, height above the skull likewise (wide crowns lower than pointed ones), rim raised over the eyes, trim and lining dropped unless it has an opening.
- Limits: faces have one expression; in a side view the arm hides most of the trunk, so patterns there are hardly seen; hats of balls and discs are not fitted, only commented on; under 24 px a drawn map is better.

## 59. v0.26: portraits

Portraits drawn from shapes failed in the same way every time: a disc on a pipe, seen dead-on, hair as a helmet, one diagonal shadow over everything, eyes and mouth like stickers. `sculpt` is made for whole bodies, so portraits have a renderer of their own.

- **`src/core/portrait.ts`**: the head is a signed distance field (cranium, face, jaw, cheekbones, brow, sockets, nose, mouth, ears) with settings for width, jaw, nose, age, childhood. One unit is 1/20 of the head, eyes at 0. Neck and shoulders follow head and body, which turn separately.
- **Layers**: garments are the body's surface moved outward, minus an outline for the neckline; panels are outlines laid on it; lathes turn around the head and can be cut open for the face.
- **Hair**: roots on rings around the crown. Each lock walks along the skull, is pushed away from the face, then falls and slides over the shoulders. Drawn as ribbons with a round top, a band of light and a dark edge.
- **Light**: one lamp, shadows searched on the depth of the picture (so hair, hats and collars all cast them), soft occlusion, optional rim. Tones use fixed thresholds, so they stay the same from mood to mood, then ragged borders and crumbs are removed.
- **Features** are drawn last on the pixel grid by column: lash line, white, iris, one glint, crease, lips, teeth. Moods are sums of a dozen movements that change both skull and features.
- **Appeal**: the first version lit the full anatomy and looked uncanny, children most of all. By default the light now sees a simplified head (`soft`), skin keeps three tones, the nose is a few pixels, lips are a line, the lower face is shorter, the eyes keep their natural size; the neck always stands in the shadow of the jaw. `real=` blends back.
- Limits: up to 80 degrees of yaw, humans and humanlike heads only (muzzles and beaks: `sculpt`), no hands. An 80x104 portrait takes one to three seconds; many moods with talk=true take minutes at large sizes.

## 60. v0.27: drawn, not rendered

Compared with hand-made portraits (packs on OpenGameArt at 64 to 128 px, tutorials by Slynyrd and on the Wesnoth wiki), v0.26 had no lines inside the outline, soft gradients on skin, hair as one textured lump and heads at half the frame.

- **Ink pass** (`castPortrait`, `inked`): after the tones are cleaned, a pixel becomes a contour when a neighbor of another form, another lame or the jaw lies in front of it. Contours take the lash color, lines within hair the lock's own dark tone. Faces get no automatic lines: the nose is drawn as a corner.
- **Tones**: skin has two, cloth two, hair three. Locks share the light of the whole mass; only the shine differs from lock to lock.
- **Fringe**: separate wide locks fanned from the parting, each with its own length and a long taper.
- **Order**: brows, lids and mouth are only ever set on skin, so whatever hangs in front stays in front. Long hair that is not combed back covers the ears. Locks are pulled in beside the head; `volume=` raises them less than before.
- **Metal** is banded by the angle to the lamp: bright, light, mid, dark core, reflected light; plate edges toward the lamp get one brighter pixel. Mail keeps three tones and dots.
- **Construction**: `lames=` displaces a surface in steps and numbers the bands (`part`), `ridge=` raises a crease.
- Limits: ends of short bobs are still round; long chins at strong pitch look flat.

## 61. v0.28: portrait detail, texture and shading

v0.27 swung from rendered to flat: two tones on skin and cloth, no grain. Beside hand-made portraits the missing parts were strands within each lock, planes of the face, folds, and texture that says what a thing is made of.

- **Strands**: each lock ribbon is divided across its width into cells a few pixels wide; a cell may carry a dark line that begins and ends along the lock. Roots are dark, the edge to the lamp lit, the shine broken per strand.
- **Face**: soft masks in head space, mirrored to the lamp side, add light on brow, cheekbone, nose bridge and chin and take it from sockets, nose side, lip and hollow cheek. `young=` halves them, `age=` deepens the hollows.
- **Folds** (`creases`): tapered strokes from armpit, shoulder and neck, dark with a lit side.
- **Contours** on skin and hair take that material's darkest tone rather than the line color; shaded edges get one step of reflected light.
- **Edge work**: `stitch=` and `rivets=` mark a band along the form's edge field, then pixels are chosen greedily at an even distance.
- Limits: ends of short bobs are still round; weave is grain, not a printed cloth pattern.

## 62. v0.29: the drawn style

Three rounds of better shading did not fix the look, because the shapes came from a lit 3D head: small features, generic contours, hair as a shell. The portraits studied (64 px and 128 px sets on OpenGameArt, 48 px RPG faces) are compositions of designed shapes.

- **`portraitdrawn.ts`** draws the head in 2D. The clothes, hats and armor still come from the solids of `portrait.ts`, cast without the head features; their depth decides per pixel what lies in front. Space, form language and moods are shared, so any portrait can switch style.
- **Contour**: a front and a three-quarter outline of 15 points each, blended by the sine of the yaw and always drawn turning right, then mirrored. jaw=, chin=, cheek=, young= move points.
- **Features** are evaluated at pixel centers with strokes never thinner than a pixel, so eyes stay crisp at any size. The eye: upper lash thicker toward the outside, white with the lid's shadow, iris dark above and light below, pupil, two lights.
- **Hair**: locks as tapered ribbons along nested arcs from the parting; a mass beneath closes gaps; later locks overlap earlier ones and draw a line on them. curl= packs rounds instead.
- **Lines** are one pixel on the thing behind, in the darkest tone of the thing in front.
- **`vividRamp`**: seven tones, base at 4; hue turns toward violet in shadow and yellow in light.
- Hats and other solids on the head turn by less than half the yaw, since a drawn face shifts its features less than a sphere would.
- Limits: beyond about 55 degrees the face is still a three-quarter view; there is no true profile. Pitch is suggested, not constructed.

**v0.29.1**: judged worse than v0.28 in use, so it is optional and `modeled` is the default again. Every head shares one contour and one eye, which removes the person; the large glassy eye dominates; hair reads as a cap. A style is not better for being cleaner.

## 63. v0.30: refining the modeled style

The user chose to keep the v0.28 look, so each fault got its own fix and the proportions stayed.

- Faces are lit by a copy of the lamp turned toward the side; from above, the terminator on an egg runs diagonally through the mouth.
- Hair ribbons narrow where their normal points sideways (a flat strand seen from its edge), and lower rows are cut shorter when len= is small. Long strands may leave the surface below the ear; before, they were projected back onto the underside of the jaw.
- The slope of the mouth from a small roll is dropped below 2.6 px: one stair step reads as a crooked mouth.
- Brows look for the first free height under a fringe.
- Curls (curl= from 0.4) keep their volume.

## 64. v0.31: sculpted faces

Painted features on a smooth head looked pasted on; real=1 had the anatomy, but with stiff proportions. Now the proportions of the plain head stay and the anatomy is laid on it as relief.

- `relief(x, y)` gives the height of the features in face coordinates and is subtracted from the distance field of the head, so outline, light and occlusion agree. Lids, lips, cheeks and folds take the mood as input.
- Broad light still comes from the simple egg (`soft`). The difference between the carved normal and the egg's, along the lamp, is added on top, weaker in small pictures. That keeps one quiet shadow and shows the form inside it.
- New skin ramps have 10 tones (base 6): whole steps are every second tone, and `fine` adds the half steps after cleanup. Ramps of older portraits with 6 tones keep working.
- Folds from smiling depend on age. Strong ones on a young face look like a muzzle.
- Hair on solids, in beards and under hats gets strands in angular cells around the head.

## 65. v0.32: carving the rest, and measuring it

What made portraits hard to author: nothing said whether a picture was noisy or which part caused it; hair was up to a hundred separate ribbons that no key could turn into a shape; folds were strokes painted at fixed places; texture was random specks.

- `hair.ts`: a field over the skull in coordinates (across, along the comb direction). `clumps` splits it into cells whose ends are points; height, tone and part all come from the same cell, so outline, grooves, shine and lines agree. The face is kept free by one jagged opening. Lines between clumps start at different distances from the crown; starting together they look like a pumpkin.
- Strands in front of the shoulder are indexed by x, not by angle around the head: with depth in the index, clumps break where the chest bulges.
- `cloth.ts`: folds as a height field; light added = slope toward the lamp, plus a dark line in the crease that runs out. `border` gives edges a thickness, `grain` places texture by the distance of a pixel's light to the next tone.
- `clusters.ts`: crumbs, size of areas, borders and runs, computed the same way for our portraits and for 63 drawn ones. It showed that calm areas were too small (skin half tones, mail), which was not seen by eye.
- Tried and dropped: more ribbons in larger sizes (still ribbons), short overlapping tiers (scales), packed rounds for loose curls (camouflage).
- Limits: our calm areas are still smaller than in most drawn portraits, because every material has four or more tones. Mail stays noisier than people draw it. The reference set is small and leans on a few artists. Folds have fixed origins; only `carve` puts one elsewhere.

## 66. v0.33: calm areas

Drawn portraits have as many separate patches as ours; the difference is that one or two of them are very large. Ours split skin into four tones of about 20% each, so no patch passed 4 to 7% of the figure (drawn: 7 to 44%).

- The base band of each material is wider; skin gets a half tone only where relief (`form`) is present. The typical area grew from 0.023 to 0.036 (drawn: 0.031 to 0.165), and the crumbs in mailed figures fell by 6 to 25%.
- The light on cloth is blurred within one piece before it is banded. Smoothing tones afterwards cannot repair a ragged threshold.
- Plain mail without any pattern read as felt, so calm parts keep every second row.
- Limits: still in the lower part of the drawn range. Hair is the busiest thing left, by design.

## 67. v0.34: hair that holds together

Seen beside drawn portraits, our hair fell into segments. Three causes, all in how a lock is indexed:

- Tiers: long hair and tails were cut at fixed lengths, so every lock ended at the ear and another began. Now there is one tier; a lock runs from root to tip and thins out.
- The index across the locks depended on depth. Where hair lies on a shoulder the depth changes downwards, which drew lines across. It now passes over smoothly to the distance from the middle, in the same direction of counting.
- The skull ended in a lip under the hair; hanging hair now blends over a longer distance.

Ears are drawn (contour, shaded hollow) wherever hair leaves them free. `measure what=portrait` reports the share of hair lines that run across: 0.11 to 0.17 before, 0.07 to 0.09 now for straight hanging hair. Combed-back and wavy hair is not judged, lines across are right there.

Tried and dropped: strands over the cheeks and forehead by default. They crossed the eyes and looked like cracks.

## 68. v0.35: small portraits

The verdict on 80 to 128 px portraits was that the tool is not good at that size. True: there every form must be right in anatomy and rendering. The same models at 48x48 already looked better without a change, so the work went there. What drawn 48 px faces do and ours did not:

- The head fills the frame. Default head= is 0.86 of the height up to 60 px.
- Few tones far apart. `smallRamp` picks them by share of the room down to L 0.19, so dark hair still has three tones and a line; evenly spaced steps ended in black.
- One shadow plane. Relief counts half, band borders are shifted, patches under about 13 px join their neighbor, half tones are off.
- Colored lines (`tinted`), one pixel wide: a pixel that only closes the corner of an L is removed.
- Bold locks: lock width x1.5 (tails x1.9, beards x1.7), no grooves, no cloth texture.

`isSmall(head)` (52 px and less) switches all of it. Larger portraits are unchanged.

## 69. v0.36: mixels on small people

Report: characters made by another AI look blocky, as if pixels had two sizes. The grid was clean; the shading was not. Tones filled rectangles of 2x2 and more beside lines 1 px wide. Two causes: a sculpt with its own key light skipped `toneSmall` for sampled light, and `toneSmall` itself cut columns and bands by thresholds.

- `toneSmall` now runs for every small person. Shade counts pixels from the dark edge, light from the lit edge with a width that swells and tapers; hats get crescents by the distance to the rim; folds and strands are single lines with their own start and lean.
- `unblock` takes a corner off any patch that still fills a rectangle of 2x2 to 4x4.
- `src/perception/mixels.ts`: `toneBlocks` (share of inner pixels in such patches) and `gridOf` (all color changes on a grid of 2 or more), used by the lint rule `mixels`. Measured share: reported sheet 3.7 %, v0.35 3.3 %, now 0.3 %; drawn sets 0.3 % and 0.6 %. The rule warns from two patches and 3 % on: about one in a hundred drawn people, 5 of 13 blocky frames tried.

## 70. v0.37: why another AI's portraits looked worse

Forty portraits made elsewhere with the same tool looked like one mannequin. Rebuilding them with a plain script gave the same picture, so the difference was not skill but what stayed unsaid: which settings carry a face, that hats need a material, that one looks and corrects. Defaults have to be good, because defaults are what gets used.

- **`src/core/portraitsmall.ts`** (heads up to 52 px). `relight` cuts each form's light by shares: 13 to 26 % light, 20 to 36 % shade on cloth, similar for face and hair, after a slight blur and a bias toward the lamp. Fixed thresholds had left hats flat or half black. `dress` adds thrown shadows, neckline edges, folds on shoulders and hoods, and material marks only inside a form.
- **`littleEye`** replaces the general eye on small heads: rows shared by both eyes, iris of two or three pixels, dark pupil under the lid, one glint. The old one rounded each column by itself, which gave drips, low lids and eyes of different height.
- **`personal`** fills open face settings from a hash of name and skin, stores and reports them.
- `eyes open=` was documented but refused by the parser (read as an outline).

## 71. v0.38: a loop built around how a model works

**Observation.** The same model makes better or worse pictures with the same tools, depending on how it works. Its habits: it states intent and relations well and guesses coordinates badly; it judges the picture it meant rather than the one it made; what it leaves open becomes average; after one pass it calls the work done. More rules in the help text do not cure this, they come at the wrong moment.

**What research says.** Showing a model its own render and asking for improvement helps little by itself; a step that verifies and names faults does (Render-in-the-Loop, IntroSVG). Numbered marks on an image improve how well a model refers to places in it (Set-of-Mark).

**Design.**
1. *Expectations* (`perception/expect.ts`): relations written before drawing, stored with the picture, measured on visible pixels after every change. A failure carries the number that would satisfy it. A part that is not drawn yet is waited for, not reported as a fault.
2. *Regions* (`perception/regions.ts`): one naming for nodes, letters of a map, parts of a sculpt, and face, eyes, hair, hat, clothes of a portrait, so all reports speak of the same things.
3. *Review* (`perception/review.ts`, `view kind=review`): at most five points, ordered by what matters, numbered on picture and in text, each with a repair in commands. A memory of the last look says what was solved and what stayed. Shapes of one ramp laid on each other are judged as one form, which is how pillow shading by hand is found. Limits come from 328 color areas of drawn sprites: pillow above 0.55 without a lamp, light more than 0.36 to the wrong side, over 66% shade. A trim in separate strips is not judged for light.
4. *Lessons* (`render/lessons.ts`): pairs of right and wrong, drawn by code from plain solids, as picture and as rows of tones. They teach a decision at the moment it comes up. No subject appears in them, for the reason given in section 1: a template would become every picture.
5. *Instructions*: the loop comes first and is short; the rest is reached by topic.

**Limits of this.** The review finds faults, not dullness; when nothing is measurable it says so and asks for the weakest part by eye. Whether another model works better with it has not been measured in a controlled comparison.

## 72. v0.39: positioning, sculpting, texturing, shading

**Positioning.** Work on scene layout by language models (Holodeck, LayoutVLM) finds the same thing: relations from the model are good, coordinates are not, so a solver should turn one into the other. `src/core/anchor.ts` does that for sculpts. `JOINT@front+up30` is resolved by a ray through the forms on the lines before it, at rest, and written back as an ordinary offset. The stored model therefore holds plain numbers, poses carry them like any other point, and nothing moves by itself when an earlier form is changed later.

**Sculpting.** Sculptors build large, middle and small forms in that order, and check them in grey. Models skip the middle: pipes and beads with details on them. `muscle` gives the middle forms a cheap line. A straight one across a bent leg stood off like a pole, so its middle is now put on the skin along the mean of the normals at both ends. `src/perception/forms.ts` measures the visible share of large, middle and small forms.

**Texturing.** The old `grain()` added noise to the light before it was rounded to steps, and averaged it over nine samples per pixel: scales, wood and knitting came out alike. `src/core/surface.ts` works after the averaging, on whole pixels, with two effects: it shifts the border between two tones, and it sets marks one step darker or lighter. Marks pass where light turns to shade, in patches elsewhere, never in deep shade; there only lighter ones stay, because dark ones ran together to black on small forms. Figures of 16 to 32 px keep the old way.

**Shading.** Bounce light is a small term on surfaces that face away from the lamp and nearly away from the viewer. It is left out on fur, cloth and small figures.

## 73. v0.40: growth

**Cause.** The flaws of the v0.39 beast were mostly not mistakes of the author. The kit had balls, tubes and a `leaves` surface, so a crown could only be an egg with a pattern on it. A surface changes tones inside a form. It can't change the outline, and the outline is what says "leaves".

**Method.** Tutorials agree on the order: masses with light and shade first, then one small bundle repeated in the direction the mass faces, and no lone pixels. `src/core/growth.ts` does that. A mass becomes a core and 4 to 8 unequal clumps. After shading, bundles tied to points of the form are stamped, dark ones first and lit ones over them. Their tone is that of the form under them, so the large light survives. As they hang on points of the form, they move with their joint and don't flicker.

**Covers** are paint with a ragged border plus stamps, so they can't stand off the body. `hang` paints nothing and only sets strands.

**`ragged`** is three-dimensional noise on the distance to a shape, bounded by N so that the ray march stays safe. A first version moved borders by less than a pixel at N=2. The new check for straight borders found that, not the eye.

**Checks** (`src/perception/forms.ts`): smooth forms with a `leaves` surface; lines larger than about 2 px in radius that show fewer than 5 pixels; borders between two materials, one of them grown, that stay within a pixel of a straight line for 16 px or 13% of the picture. The v0.39 beast is reported for eggs and border, the new one for neither.

**Open.** The hide still looks gridlike on the front leg, needles are very dark below, a small patch of moss can still read as a sticker, and strands of `drop` barely leave the crown. The beast renders in about 1.7 s, and creating it takes about 2.6 s.

## 74. v0.41: five projects

**Method.** A machine, a translucent animal, an interior, a set of icons and an isometric diorama: subjects the kit had not been made for. Each was built, judged, the obstacles written down, the tool changed and the picture built again.

**Built things** (`src/core/fittings.ts`). Windows, doors, vents, dials, wheels and tiles are not solids. They are laid out on whole pixels in the plane of a wall and sheared along it, so equal ones are equal cell for cell. `tiles` only shift the tones that are there, so the light on the wall survives. `row=` repeats any shape line. Colored light swaps material letters, so fittings have to be translated too, except window glass, which shows what is outside.

**Thin skin.** `veil` marks pixels that the scene mixes with what lies behind them, by tone: bright edges stay, the dim middle lets most through.

**Light in rooms.** Bands of a lamp on a wide flat wall were drawn circles. They now meet in a narrow checkered seam. Tones are spread by quantiles, so one bright lamp pushed everything else to the last step. On large flat faces that step is now kept for creases.

**Floors** (`src/core/floor.ts`). Rows get lower and joints converge toward `horizon=`, and both fade out where they would be finer than pixels.

**Sets** (`src/perception/set.ts`): size, camera, darkest and lightest tone, light side, and overlap of the outlines.

**Found on the way.** `glow` with strength 1, the default, shows only a few pixels at the center. Old scenes rely on that, so it stays, and the receipt says so. The light at a joint uses a rule of its own.

**Open.** The reflection under the tram is muddy and the lower edge of its street nearly black. The arms of the jellyfish still have stray warm pixels, and its GIF takes about 10 s for 12 frames. Curtains and small tools on the bench are coarse. A lathe profile with radius and height swapped is still accepted without a word. Roofs have no gutters, dormers or thickness of their own. `veil` pixels blend to the nearest palette color, so a poor palette gives a poor veil.

## 75. v0.42: places as geometry

**Why rooms were weak.** Creatures were solids under a light. Rooms were a few large boxes with fittings painted on, lamps cast no shadows, contact shade reached 5 px and cast shadows 34 px. Nothing told the wall from a drawing of a wall.

**Structures** (`src/core/structure.ts`). A wall is one distance function: rows and cells of blocks, each with its own size, depth and rounding, minus the openings, plus the stones around them. Four hundred bricks cost as much as one box. Joints also carry a tone, since a gap of one pixel is too small for light alone. A wall as thick as a storey has blocks on its ends too. A floor is worn smooth: seen flat, trenches between boards would turn it black.

**Light in places.** `place` is switched on by the new kinds, or by hand, so older models do not change. Lamps march a shadow ray, shade gathers up to 22 px away, and a grid of cells holds what is near, so long rays stay cheap. A sun ray counts only when it passes an opening of a wall. The ceiling and the walls that a cutaway leaves out therefore still keep light out. Blocks never fall to the tone of the joints between them.

**Pieces.** A placed part owns a joint that can be turned, and its lines are measured from there. `like=` copies the lines.

**Plan** (`src/perception/place.ts`). Boxes of the parts give the plan, collisions and blocked doorways. The door sets the scale; names such as chair, table and bed are compared with their heights in life. The first room was caught with a desk 1.34 m high.

**Open.** A room of 220 px takes about 5 to 8 s to render. With many materials the palette fills up, and several then share one lit ramp. Leaded or patterned glass, arches that stand free and curved walls do not exist. Thin things far from the viewer are still coarse. Without a door the scale is a guess from the wall height.

## 76. v0.43: places as relations

The v0.42 scenes had three visible faults: curtains 29 units beside their window, two of four fence posts off the grass, a rail 3.6 units past the wall. The causes were the same. Every number was typed without a link to the thing it depended on, the slanted view hides such errors, and the checks compared only the boxes of furniture.

- `core/relate.ts` works the relations out into plain lines before the engine sees them. What was said stays beside the result (`src` on a line, `rule` on a part or light), and every later change to the sculpt works everything out again. The renderer needed no change.
- Names resolve lazily with a check for circles, each thing in the frame of its own part, so relations also hold for turned pieces. Ground height comes from the real distance field, not from a box.
- `beams` works in the coordinates of one wall face: openings on that face shift posts, split rails and leave bays unbraced. `fence` walks outward at each angle until the ground ends, then steps back.
- The new checks were run against the old scenes first. They had to find the faults a person had named, and stay quiet on the scenes without them.
- `view kind=plan` renders true orthographic views of the floor and of each wall, with only what stands near that wall.
- Window light painted everything in one blue, because most materials borrowed the lit ramp of an unrelated one. Now a material borrows only from one of similar hue and otherwise keeps its own colors, brighter.

## 77. v0.44: groups, tweens, speed

**Groups** (`core/group.ts`). A group is a part without lines that others name with `in=`. With a place it owns a joint, and its members are measured from there. Joints hang on each other unturned, so a member's place is stored relative to the group and turning adds up in the skeleton. That is why relations, poses, springs, tweens and engine export needed no special case.

- What was said (`loc`, `rule`) stays beside the solved joint. Moving a group is restating its line, and everything inside is solved again.
- The size of a group comes from solving its members as if it stood at zero. A member that is being placed is left out of that size, so a vase can stand on the shelf it belongs to.
- Copies get names of their own (`desk2_lamp`), and paths (`desk2.lamp`) find them.
- Checks treat a placed group as one thing. A table top "floating" between its legs was a false alarm of the first version.

**Tweens** (`core/tween.ts`). They are one more motion rule, added to the pose after the keys and waves and before the springs, so a tail follows a tweened body. Turns and moves add up, sizes multiply. In a loop the sum of all tweens at the last frame has to equal the first, or be a whole turn.

**Slopes.** The height of the roof is read from the distance field, so flared eaves work. The front edge stands on the skin and the body goes in toward the ridge.

**Speed.** Most of the time went into evaluating distances.

- Forms are kept as flat number arrays, and each picture tile keeps only the forms that can matter there.
- Places march by slope instead of plain steps, with a step back where a thin beam would be missed. About 1 to 2.5% of their pixels changed, with no visible difference.
- Creatures keep the plain march, and their pixels are identical to v0.43.
- Bands of a picture are shared between threads that stay alive. One thread and four give the same picture.
- Plan and six-sided views are working drawings: one sample per pixel, no long shadows.

**Open.** With two real cores behind four virtual ones, threads gain little here. A group copied from another sculpt has to be written again. Nothing checks yet whether a moving door passes through its cabinet.

## 78. v0.45: from sculpt to 3D model

A sculpt was always a form in space, but it only left as flat pictures. For a first person game it has to leave as a mesh. The steps are in `src/mesh`:

1. **Two ways to triangles.** Hard forms (boxes, walls with openings, roofs, turned and cut forms, cloth) are built exactly, so a box is 12 triangles (`forms.ts`). Flesh that melts together has no surface of its own, so it is found in the distance field by dual contouring in sparse blocks, every point put on the skin (`net.ts`), and then thinned with quadric errors (`simplify.ts`). Faces inside something that moves with them are dropped. Two faces in one plane are set a hair apart.
2. **Even pixels.** The skin is cut into patches that lie flat within about 50 degrees, stand upright, and end where a texel ends, so there is one pixel size everywhere (`unwrap.ts`).
3. **Paint from the full model.** Every texel looks from the light mesh at the detailed sculpt and takes its letter, pattern, joint, stitch or eye, as a step of the author's ramp (`bake.ts`). By default it paints no light, only creases: the game lights it. What moves stiffly takes no contact shadow from what it only touches at rest. Details of whole pixels (pupils, rivets) are placed on whole texels, or they fall between two.
4. **Rig.** Joints become bones. Weights follow the nearest flesh, at most two joints away, and skins that only touch (a hand beside a thigh) come apart. Clips are the solved poses, so reach, plant and tweens are in them; keys on a straight line are left out.
5. **File.** A `.glb` with nearest filtering and mipmaps; loop and collision names for Godot.

Checked with: the glTF validator (no errors or warnings), Godot 4.3 (import, loops, skeleton, lamps, a character body that stands on the floor and is stopped by a table), three.js. Unreal, Unity and Blender were not at hand. Export takes 1 to 3 s for most creatures and rooms, up to about 5 s for a large diorama.

## 79. v0.46: 3D pixels

**The problem.** Draw a 3D scene in 240 rows and every step of the camera chooses all pixels anew: edges crawl, details flicker. Rounding the camera to whole pixels helps only views without perspective. Project Shadowglass keeps pixels still in a first person view; its method is not public. Texel splatting (Ebert 2026) and texel marching show one way: draw from a point that stands still, into a cube, then show the pixels of the cube as things in the world. The cube does not turn with the head, the point (the probe) moves only in steps. Both runtimes here were written from that idea, not from their code.

**One frame** (`runtime/artsystem-pixels.js`):

1. *Raw side.* One of six sides of the cube, N x N, with depth. N follows from the rows and the field of view, so a pixel of the cube is as large as a pixel of the picture.
2. *Resolve.* Once per pixel: light in steps of OKLab lightness, ordered dots only where two steps meet, a dark line where a neighbor lies more than 10% farther, the palette from a table of 32^3 entries. Next to the color it stores 1/depth and its slope. 1/depth is linear on a plane, so a tile made of it lies exactly in its wall and walls have no cracks. A slope that only one neighbor supports and that is steep is a jump, not a surface, and counts as none.
3. *Tiles.* Blocks of 16 x 16 pixels, all in one instanced draw call. Corners are worked out in the vertex shader from two texel reads.
4. *Fill* (replaced in v0.52, see 85). The plain meshes, a hair farther away, at their true depth. A fragment asks the cube: did the probe see this place? Then its tiles are responsible, also where they round an outline, and it is thrown away. Otherwise something hid it, and it is drawn, in three.js in the same tones. The first version gave tiles the nearer half of the depth range; then the ground behind a wolf shone through the parts of it that the probe could not see.

**What makes it cheap.** Standing and moving things have a layer each. Standing things: one side a frame. Moving things: only sides and tiles that their boxes touch, and boxes follow the bones. Tiles are culled as beams from the probe, from the nearest thing in them to infinity; how near that is comes from a tiny picture read back later. In Godot this and the boxes took one view from 1210 blocks to 213. Shadows are drawn once a frame (three.js).

**When the probe steps.** It goes when the eye is 0.62 cells away from it, so standing on a border does not flip. Sides of the next place are drawn one a frame, then its pixels take over in a fixed random order within 0.18 s.

**Godot** (`runtime/artsystem_pixels.gd`) needed other ways. A viewport hands out only its color, so the camera of a side is twice as wide, and its right half receives the depth in 24 bits. What Godot does to a color on the way (it differs from the plain sRGB curve in the compatibility renderer) would destroy such bits, so a ramp is drawn and measured once at the start. Lights and shadow casters are left out where the camera can't see their layer: lights are in both layers, and casters of the other layer are let in and folded away in the shader, except for the shadow. Fill is not in tones there.

**Checks.** Turning: 0.05% of the pixels change by more than 30 of 765 (plain full resolution 0.08%, plain 240 rows 1.60%). The cube is the same byte for byte while the head turns. Pictures were compared with plain renders in both engines, in a room with lamps and outdoors with a sun, shadows, a sky and moving creatures. No graphics card was at hand: times are from software renderers only.

## 80. v0.47: bodies, contacts, ways

**The complaint.** Seen as 3D models, creatures made by other AIs are tubes and balls with dots for eyes. Blades hang beside hilts, curtains run through beds, and houses stand too close to walk between.

**Bodies.** The old tools could make better bodies, but only from thirty lines of muscles placed by hand, so nobody did. The new forms (`src/core/anatomy.ts`) put the knowledge into one line and take it from the skeleton: which way a limb bends says where flexor, extensor, knee cap and heel tendon lie. No animal is stored anywhere, so a leg with three knees works like one with one.

**Resolution.** The first version had condyles, tendons, vertebrae and pectorals at every size. It looked right in a large smooth picture and like noise in the game. Now every form has a size in pixels below which it is left out, blends are wide, and the mesh view renders coarse. A preview that is finer than the game teaches an author to polish the wrong things.

**Eyes.** An eye is a hard ball (`apart`: the mesh never melts it into the head), so its edge stays clean and it can have a bone. Lids are balls cut by a plane through the axis of the eye, which gives open, tired, angry and sad with two numbers. Under four pixels the pupil is a pixel-snapped mark, and the iris takes most of the ball.

**Contacts** (`src/perception/contacts.ts`). Floating: forms closer than half a unit are joined, and a set of forms that holds no ground and is not the main body floats. A second test finds long pieces that end just short of a differently made piece in the same part, since a broken sword on a table does not float. Clipping: only between things (placed parts, groups, cloth), sampled in the real fields, with the smallest move that frees them tested against everything else. To keep the report short: one group is one thing, only spaces such as a room are looked into, `on=` is taken as intended, a receipt shows three.

**Ways** (`src/perception/ways.ts`). Distances between things raise false alarms by nature: a bed next to a chest is close and nobody cares. So the check asks what a gap is for. The floor is a height map with head room; the player's circle is moved over it; what it never touches falls into pockets. A pocket with one mouth is a nook. With two mouths it is a gap, and it is told only if the way around is long or missing. Gaps under a third of the player's width read as closed. Doors stand open for this, curtains give way.

**Checked** on 28 older models. Three designs had real gaps nobody had seen (a bow, a shield, a golem's arm). No clipping or passage alarm was false; one floating alarm was debatable, a night sky hung just behind a window (`part NAME float` settles it).

## 81. v0.48: a skin over sections

**The complaint.** The 3D view is too sharp, shading is wrong at the joints, feet are boxes from behind, everything is blobby.

**Why it was hard.** (1) The only organic forms were the ball and the round cone. A body of them has a groove at every meeting place, and a wider blend only makes a softer balloon. (2) The painted shadow reached 7 units into such grooves and was cut off at a fixed depth, so it became one flat dark band; it was also painted for the resting pose. (3) Studies of vision-language models find that they answer from the camera's view and fail when a scene has to be turned ([FlipSet](https://arxiv.org/html/2602.15892), [ViewSpatial-Bench](https://arxiv.org/abs/2505.21500)), while rounds of code, render and check help them ([3DCodeBench](https://huggingface.co/papers/2606.01057.md), [VIGA](https://arxiv.org/pdf/2601.11109v1)). Our forms asked for exactly what fails: imagining how volumes meet from behind.

**Hull** (`src/core/loft.ts`). Sections with up, down and half width along a line; between two of them everything is interpolated. Neighbors share the plane that halves their angle, so posed joints have no gap. A section is a mix of an ellipse and an octagon. The distance is that of the section's norm divided by its gradient, exact on the skin, good enough beyond it. `body` is one hull with its flank, rib cage and breast as sections; `flesh` one hull with the belly of the muscle at a third of each bone, and a bridge into the trunk.

**Profile** (`src/perception/profile.ts`). Two flat outlines with a ruler need no turning in the head, and their numbers are the input of the hull. Grooves are found on the forms: from between two masses it walks to where both skins meet, and compares their normals there with the blend.

**What is left out.** Raised ribs hung like drops at game size; they are hollows drawn on the skin now. Knuckle creases became dots. Ordered dots over flat skin read as dirt, so `dither` is 0 unless asked for.

## 82. v0.49: ink

**The complaint.** The 3D model does not look as good as the flat picture of the same sculpt.

**What differed**, seen side by side from the same angle. (1) The sprite sums its light and looks the result up in a ramp; the model multiplied an already shaded texture by generic light, so shadows turned grey and the ends of the ramps were never reached. (2) The sprite takes its normals from the forms, the model from the corners of a mesh with a twentieth of the detail: patches. (3) Cast shadow, bounce and the glint of each material were missing. (4) A sprite is always lit from the upper left of the viewer; a sun that stands still leaves every second view black. (5) No outline.

**Ink map** (`src/mesh/ink.ts`). Per texel: ramp, slope against the mesh, openness, what pattern and creases add, kind of surface. Below it one row of 64 colors per ramp, its levels set so that a creature uses its ramps from end to end; a room keeps plainer levels. All in one picture, since texture units and reads are what a pixel shader pays for. The formula stands in three places (TypeScript for previews, GLSL, Godot); a test compares their numbers.

**Follow.** The direction that shades the form is mixed from the sun and from the sprite's lamp turned to the viewer, 0.75 by default. Shadows that fall come from the sun alone. For a place it is 0, written into the map, since walls that change while the player walks look broken.

**Godot.** The Compatibility renderer reads EMISSION as shown color and adds every light with a shadow after the conversion to shown color, not before. The shader asks which lights cast shadows and adds in the matching space; without that greens came out a third too bright. Loops over lamps are the engine's: each lamp adds what it changes.

**Measured** (software rendering, five creatures, 960 x 540). three.js: 51 to 56 ms per frame before, 56 now; as 3D pixels 81 to 91 before, 84 to 90 now. Godot: 55 to 61 before, 58 now; as 3D pixels 222 to 240 before, 216 to 225 now. All within the noise. Building a model takes as long as in v0.48. Files: +65 %.

## 83. v0.50: what got lost

Another AI's crab, eagle, dragon and person looked good as sprites and poor as models. Rebuilt with sculpts of our own, the losses had causes:

- `welded()` turns a triangle after its normal, and a blade took that normal from the order of its corners, which is opposite on its two halves. One half was culled. Faces of a blade now get the side they lie on. `Sculpt.seen` tells the round model where the author stood, so that a blade which turns its flat side to the picture does so in 3D.
- Coats were texture only. A tuft that rises above the skin is now a leaf of two triangles. It carries the normal of the skin, not its own: with its own the fur was a noise of black and white.
- `visible()` took the feathers of a fan for bodies and cut holes into the row beside them. Fans no longer hide anything.
- A new kind in the ink map, thin (10): light from behind counts 0.6, and all of it starts at 0.28.
- Folds of cloth are drawn in the slopes twice as deep as they are.
- `src/render/lost.ts` compares the ramps of the sprite with those of the model pixel by pixel, after sliding one over the other. Below 55 % of its pixels a material counts as lost, above 70 % in the darkest color a side counts as black.

Cost: a creature without fur keeps its triangles, one with fur or feathers has up to a third more; time to build is up by up to a third for a bird, the same for others.

## 84. v0.51: the sprite sets the ramps

A guard made as a test looked like a toy beside a traveller drawn with v0.24. Two causes. The guard was limbs and balls, although the receipt had said so: the advice stood where it is easy to skip. And the model of the good traveller was flatter than its sprite: the darkest tenth of nearly every material was one step too light (spread of luminance 108 in the sprite, 75 in the model).

- `src/mesh/tune.ts` takes the steps each color group has in the sprite, and the light numbers the finished model has from the same place, and matches the two by rank. A flat face is a single light number and counts by the middle of its rank. Few pixels mean little trust: then the old levels weigh more. Cloth that is much brighter from other sides (the outside of a cape whose inside the sprite shows) keeps the old levels too. Spread is now 113. Costs 0.1 to 0.2 s per model.
- `tuck()` in model.ts: points of the body with a garment less than 2.6 units behind them have broken through. If their island does not go on beyond the garment, it moves under it, and its rim with it: a hem looks down, so it asks its neighbors where the garment is.
- `src/perception/person.ts` names what of a person is still tubes.

## 85. v0.52: a world that holds together

Another AI built a town with v0.51 and its player named four faults: walking through things, swords and capes and a dog's legs in the air, fires that stand still, and smooth models at arm's length and behind windows. None was carelessness alone; each time the system had left a gap that has to be filled by hand.

**Solid** (`src/mesh/solid.ts`, `runtime/artsystem-solid.js`). The surface of a model is put into cells of 3 to 12 cm, enclosed insides are filled (not those of rooms), the cells are gathered into few boxes, and each box shrinks to the form in it. Heights are finer than widths: with even cells a floor rose to the plinth around it, and four of thirteen doors were shut. Forms thinner than about 1.5 cm on average (volume by surface) are grass and stop nobody. Whoever moves with a moving joint gets boxes of its own on that joint; people and beasts are one post. A step costs about 4 us in a town of 59000 boxes. `check` is the other half: it looks for what is visible at the height of a body and not solid. It has to be used together with walking through the doors, since a world without any way through passes it, too.

**Joined** (`src/mesh/joined.ts`). `measure what=contacts` had passed the guard: his sword touched his arm, at rest. So the finished skin is looked at in up to 20 frames of all clips; only pieces that touch in all of them, at bones that move with each other, count as joined. What is loose by less than a tenth of the size is drawn up to the figure from its first joint; more is named. A cape is asked for its whole collar, since one corner on a shoulder plate counts as touching, and after it was moved it gives way to what lies under it, both sides alike. Feet under a robe are not loose: the hem covers them. The dog's legs were a fault of the exporter: skin is cut where two bones are far apart in the skeleton, so that a hand does not web to a thigh, and a knee that hangs on the ground point is far from its hip. Now joints that one limb runs through count as neighbors.

**Fire** (`runtime/artsystem-fire.js`, `artsystem_fire.gd`). The effects of `fx` were functions of time already, only no model took them along. They leave as rows of ramp steps in the extras of a node (Godot 4.3 does not keep extras: a small script beside the model). They are drawn as upright pictures, in the pixels of the sculpt, after the world and against its depth, because inside of the probes they would only move when a side is drawn anew. No half transparency, so no sorting: one draw call.

**Pixels everywhere.** What the probe did not see used to be the plain mesh. Now the scene is drawn once small from the eye, and a pass over the screen snaps each place to a pixel of a cube around the eye that does not turn, in the tones and lines of the rest. The probe steps finer near walls, and what moves is drawn from close by when it stands close. Frame times stayed the same in the game and in Godot.

## 86. v0.53: steady up close, slopes

**Pixels that stay put.** The pass for places the probe does not see cut its pixels around the eye, so they slid over the things with every step. Now it cuts them around a still point near the eye, which follows in steps as the probe does. A place on the screen gives a point in the world by its depth; seen from the still point that point lies in a pixel of the cube, and the middle of this pixel, brought back into the view, says what is drawn there. The depth there can differ, so it is asked twice. At the edge of a thing the nearer surface is tried first, and has the whole pixel if the pixel's middle lies on it. Measured on a flat wall with noise on it, moved by one pixel of the screen at a time: 1.4% (0.4 m away) to 11% (3 m) of the picture changed before, 0 now. A measurement with steps of whole pixels had shown no difference: the old grid moved along with it. The cost is a few percent of a frame in a software renderer.

**Slopes.** Boxes with slanted tops failed: wide boxes reach under both sides of a roof and stick out at their ends. So the planes are taken from the surface itself: the largest sloping triangle, all that lie in its plane, one fit, and few upright rectangles over them. They only carry feet. Where one lies, the boxes of the same thing under it are its stairs and do not count, also just before its foot, where the toes would meet them first. Walls and `move` know only boxes, so what is steeper than about 40 degrees stops a walker.

## 87. v0.54: why pieces came apart, and interiors

**Why the checks did not help.** About a hundred models made by another AI for a first person town were looked at again. Six causes: the check while drawing saw only the resting pose; any touch counted as a hold, even that of a limb that swings away; one touching corner was enough for a cape; false alarms (berries on leaves, feet under a robe) taught its author to skip the list; true faults came as slanted moves in numbers that had to be worked into the lines by hand, one remark among many; and the repair at export left out props and places.

**What changed** (`src/core/joins.ts`). A piece is held by what moves with it: joints at most two steps apart, and in the frames of the clips too. The engine closes what is small: straight ways first, a post, rope or chain that points at the loose piece goes on until its tip touches, a limb end never goes through what it carries, and a cloth is drawn up at its top only (0.54.1: slid as a whole, a cape let the hem of the tunic through). Pieces placed by a rule and lines whose other copies are held stay where they are. What rests on nothing is the loose one, also when it is the largest piece (a roof over its posts). Larger gaps are named and closed by a word (`join=NAME`, `reach`, `join=true`). On the town: every fault found, none left, no false alarm.

**Interiors** (`src/plan/plan.ts`). A plan keeps what its author wrote and is solved again at every use, so a table that grew pushes its chairs out. Walls are what lies within a wall's thickness of a room; the longest runs become one wall each. Without `at=` a thing takes the free place nearest to the middle of its wall, away from door leaves and, if it is higher than the sill, from windows. The surface of a sculpt is measured from above, so things are put on the free part of a table, not on the jug that stands there. The player's body is then flooded through the plan from the outer door: rooms, things and floor that can't be reached are named. The furnished view draws each model by its own shader with the eye moved into its space, and joins the pictures by depth.

**Not done.** One storey, right angles, no slanted walls or stairs between plans. The furnished view has no shadows from one thing on another.

## 88. v0.55: a cape is worn

A cape was a sheet between straight rows: its upper edge was a board against a round back, 2 to 4 units off it, fixed to one joint, and nothing kept the legs out. Now the sheet is solved on the body (`src/core/drape.ts`) in every pose. Each place of the seam goes on until it touches; what hangs below follows less and less, and is pushed outward where the body comes against it, softly, so a knee makes a tent and not a dent. This happens while the sculpt is built, so sprites, views and models agree.

**In a model** the sheet has 25 carriers of its own (five down, five across, close together at the seam), and each clip holds where they are in every frame. They take the place of the cape's joints for the skin; those stay for springs and poses. Measured on the finished mesh over all frames of two walking figures: the seam 0.5 to 0.8 units off the body, no point inside it.

**Left alone:** parts marked `float`, cloth held in a hand, cloth too far off to be worn, and cloth that goes over the body and down again (a towel on a shoulder), which has no seam to hang from. A game that turns the joints itself, outside the clips, does not get the cape solved again.

## 89. v0.56: a 3D engine for AIs

**The idea.** An engine for people is an editor: one looks, drags, presses play. An AI has none of that, but it reads and writes well and never tires of a check. So everything here is text in and text out, and pictures are one answer among others. The trial games of another AI (87) showed what goes wrong otherwise: collision typed by hand, effects forgotten, nobody walking through the door.

**Rules apart from picture.** `runtime/engine/engine.js` holds what decides anything (places, collision, ways, states, chance, time) and needs no screen. It steps 60 times a second and draws all chance from one seed, so Node plays the same game as the browser, a few hundred times faster than it is played. `view.js` only draws it; `play.js` plays it through the same input as keys and mouse, so what a script can't do a person can't do either.

**Seeing without eyes.** `see` gives what is in view, what can be used, what was said. `map` gives letters for solid, reachable, water and things. `explore` is a player that goes everywhere and uses everything. `check` compares the world with what is always wrong: things in the air or in each other, goals without a way, events nobody hears or sends, two plays of one seed that differ, models a stand-in replaces.

**Errors as help.** Every option is checked by name; a wrong one gets the nearest right ones, the line and the moment. Habits from other engines (`.position`, `.rotation`) are answered with the word used here. A game runs in a thread of its own, so an endless loop ends after ten seconds with the tick it happened in.

**What is slow.** `lag` puts a clock on each callback, on finding ways and on moving, and books it by kind, by 10 m square and by moment. In the browser it tries views from where most stands, then draws the slowest one again without each kind in turn: the difference is what that kind costs, whatever the card. The list at the end is ordered by gain.

**Making it fast.** Collision keeps a grid with numbers for keys and an own one for what moves. Ways are searched in slices with a budget per tick, squares are looked at once and forgotten only where something changed. Standing things are drawn by square, as instances; ground and models come in three grades. All paints share one material.

**Found on the way in the pixel renderer.** Sky in the corners of the probe's cube lay beyond the far plane and was cut away, which left a blank patch in some directions. A probe exactly above the corner of a large flat face met a clipping fault in a software renderer; it now stands a few millimetres off, and large faces are cut up.

**Not done.** No physics beyond falling, rolling and sliding along walls: nothing stacks, tips over or hangs on ropes. No play over a network. Sound is simple waves or files. The picture was measured only on a computer without a graphics card, so its real frame rate is not known. How a game feels in the hand no script can say.

## 90. v0.57: every screenshot twice

**The idea.** A picture tells an AI how something looks, but poorly what it is, how far away, or which of its own names it belongs to. So each picture comes a second time with that written on it. The plain one stays, because an overlay spoils any judgement of the look.

**How** (`runtime/engine/marks.js`). The scene is drawn once more into floating point pixels: a number instead of a color, and the place in the world. Standing things are drawn many at once, so the number is that of the first plus the instance; bones add their own when one thing is in focus. The ground is told apart by asking the game which paint lies there. From that one pass follow outlines, sizes, distances, the lines on the ground and what hides what, all exact to the pixel and without a second scene to keep in step. Materials and settings are put back afterwards; a test compares the next picture byte by byte.

**What gets a number.** Things with a name or a use always; the rest from a certain size on, and more than three of a kind share one. A room one stands in counts as a surface, or its tint would cover everything. Labels go inside a thing if there is room, else beside it with a line, never over one another or over words on the screen.

**Not exact.** How much of a thing is hidden is sampled at thirty points of its box, hence "about". Fire and smoke are not marked, only the thing they belong to.

## 91. v0.58: what three small games asked for

**The way.** Three games of different views were made with nothing but the tools and their help: one of jumping, one of defending a place, one of thinking. Every workaround, wrong guess and unhelpful answer was written down, then removed in the engine, then the games were finished with the new tools. They are not part of the repository, so that they lead nobody.

**What turned up only by finishing them.** Lifts that go to and fro stopped after one trip: a tween begun in the `then` of another was put into a list that was being replaced. Ways slipped through a thin locked gate: the search may shift a place off its grid to find narrow doorways, and two such places on either side of the gate counted as neighbours; now the middle between them is looked at as well.

**Jumping by script** (`runtime/engine/leap.js`). Each jump is tried out with the same steps the game makes, so a gap counts as passable exactly when it is. Places lie 25 cm apart, joined by steps and by jumps (standing or running, key held long or short). What moves is taken out of the world while searching. To board a lift, `go` waits and asks each few ticks whether a jump begun now would end on it, reading the lift's place in the future from its tween. It leaves the lift when a jump ends where the goal can be reached without that lift. Something that hangs over a gap is reached by a jump whose curve passes it.

**Shots** sweep their whole way in a tick against the solids, the ground, and a round body for what has life, and take the nearest. **Riding**: what moved in a tick is noted with its difference; whoever stood on top is moved by it, through the same collision as a step, so nobody is carried into a wall. **Bursts and beams** are instances of one box per paint, one draw call each; their places follow from time and a number, so they cost nothing in the rules of the game and are the same each time.

## 92. v0.59: rules that are not walking and hitting

**The way.** As in v0.58, but with games whose rule is unusual on purpose: loops of time, water led by digging, shade as the only safe ground, a ball that everything sticks to. All four can be won and lost by script. None of them is in the repository.

**What an AI runs into with such a game.** Not the drawing. (1) The part it needs does not exist, so it writes a poor one of its own: a water of blocks, a replay that drifts. (2) It cannot see whether a rule works: a picture shows a moment, a rule is a course. (3) It cannot know whether its puzzle has a solution. (4) An answer that is silently wrong costs more than any error. Everything below belongs to one of the four.

**Parts, not games.** Ground (`land.js` change), water (`fluid.js`, columns joined by pipes; no column gives more than it has, so the volume holds to 1e-6; only the wet box is reckoned, and it sleeps when level), tapes (`tape.js`, seven numbers a tick), quaternions for what turns freely (`spin.js`), one sun for picture and rules (`sun.js`). They know of each other: water flows into what was dug and around what moves, ways avoid what is deep, zones notice who follows a tape.

**A course made visible.** `graph` samples an expression and prints it as a line; `map of` prints one over the ground; `film` halves its rate whenever its twelve frames are full, so any length fits one picture.

**The solver plays.** It knows no rules of the game: it runs scripts from a fresh game, breadth first, and tells situations apart by a fingerprint of places, states and data. That works because a game is the same every time. The price: each try replays from the start, some forty a second in the one with the time loops, so it is for puzzles of tens of moves with few choices. When the time runs out it says that nothing is proved.

**Silent wrongs that were found.** Studs written after a garment were pushed under it by the rule that keeps a body inside its clothes; now what is small, separate and later stays on top. Water called itself calm while 7 cm out of level. `look --test` ignored the test.

## 93. v0.60: the rule behind the fix

**What was wrong.** Making games to find what is missing works, but the fix then has the shape of the game. A list of what v0.58 and v0.59 left behind: studs were saved if they were balls; light meant the sun; a tape knew a place and a clip because the past self needed no more; what runs was water; only open ground could be dug; jumping was planned only where the platform game was seen from; the zone for "all" listed walkers and, as a special case, who follows a tape; help searched the pages the last games had asked for.

**The way of working from here on.** (1) Say the fix without the noun of the game: not "a button on a hat" but "small, separate, written later, on something larger". (2) Ask for each word in it whether it has to be there. (3) Try it as a table: every kind of form on every kind of host, every view, every sort of mover, and not the case that asked for it. The table found what thinking had not: a detail that is hollow has no middle to start from; the boxes of forms lie in the axes of the model while distances are asked in those of the eye; a doorway cut into the wall of a map had no floor; the core threw away the tracks of all joints that carry nothing solid, so everything held in a moving hand hung beside it.

**Heaps.** The same pipes as for water, but a face only passes what is above the slope at which the stuff lies. Taken per axis, that makes pyramids; the slope has to be the real one, of both directions together, and then a poured heap is a cone. A little more is needed to start it than to keep it going, or it would creep for minutes and never sleep.

**Cutting.** Everything built is boxes, so a cut leaves up to six of them. The picture keeps a mesh per square and makes only those anew whose boxes are others.

**Tapes.** Thirteen numbers, written only when one of them is another than before. A tape of many is a list of such tapes on one clock; who is born later or goes earlier is known by the length of its own. 300 bouncing balls cost 0.2 ms a tick to write down, state and data included 0.3.

**Jumps in every direction.** Where the ways on foot do not lead, each square at an edge tries sixteen directions with the steps the game itself makes. Only then: whoever can walk is not slowed by it.

## 94. v0.61: the four limits

**Cuts.** A tool is a convex form with its planes. A solid box less such tools has no exact answer in boxes, so what is solid is halved again and again where the surface of the tool passes, down to a few centimetres, and what is whole is joined again. The picture does not use those boxes: each polygon is clipped by the planes of the tools, and the inside is the faces of the tools clipped by the model. A tool that ends flush with a wall would leave a skin of no thickness, so tools are larger by 0.6 mm. Cuts of a thing are kept in the rest space of the nearest joint and take part in its poses. The volumes of both ways are tested against the formula of the form.

**Several liquids.** The lighter sees the heavier one's surface as its bed; the heavier one feels the lighter as pressure. A thin layer on top spreads slowly, as it does in life.

**Rides.** Where a thing has been is noted, a quarter of a metre apart. The plan is a search over floors one can walk or jump about on and things that link them. The first version called everything within reach the floor one gets off at, the ground below the ledge included, and got off again where it had got on; a floor is what one can walk to and back from. To foresee a thing that is moved by code, its own log is searched for the last time it was here and went the same way.

**Tapes of the world.** Ground, blocks and maps as differences, timers and tweens as they stand. What runs is too large for each tick: it is written down every few ticks and run on from there, which gives the same result because all of it is deterministic.

**Found on the way.** Two walkers on one line pushed each other back every other tick. Their speed looked fine, so nobody took them for stuck. Now it counts what ground was gained.

## 95. v0.62: what the large engines have

Compared with Unity, Unreal and Godot, eleven things of broad use were missing. All but gamepad and touch (not wanted) are here now. What decided how each was built:

1. **Bodies** (`bodies.js`, `hull.js`, `joins.js`). Convex forms with contacts of up to four points, solved in small steps with what the last tick needed as the start. Resting ones sleep by islands. Everything is in the order of its number, so the same game gives the same fall.
2. **Limbs** (`limbs.js`). The core reckons the joints, not the picture: what is in a hand is where the hand is, for scripts and for saves. A limp body is the same solver with one body per limb.
3. **Panels, scenes, settings** (`ui.js`, `face.js`, `scene.js`) are data in the core and drawn by the page. A test presses what a person presses, and nothing in the core knows of a browser. A scene is a generator, because "then" and "at once" are what a language model writes without mistakes. Skipping runs each step to its end instead of breaking off.
4. **Effects** (`air.js`): the core counts, the picture draws one instanced mesh per paint. Smoke needed ink without outlines.
5. **Sound** (`sound.js`): side, distance and walls are a function of the core, so they can be tested without ears.
6. **Groups** (`groups.js`): one search for the middle; the rest keep places in a form and fall in behind where it is narrow.
7. **Caves** (`cave.js`). Ground stays one height per place, since that is what makes it fast and easy to write. A cave is a second pair of heights, floor and roof. Which floor counts follows from the height one is at, so `floor(x, z, y)` was the only question that had to change. Where the ground cuts through between the two it is open.
8. **Large worlds** (`regions.js`). A square is built by the same code each time, from a seed of its own. What is stored is only what differs from that. One square is built per tick, nearest first.
9. **Several players** (`seats.js`, `net.js`, `relay.js`). Lockstep, because the core gives the same game from the same presses: nothing has to be marked for sending, which is what goes wrong most in network code written by hand. State that belongs to one player sits in a seat, and one seat at a time sits in the game. That is why `game.who` in old code goes on working. The own player is shown where his keys will have brought him. Every second each machine sends five numbers; one that differs gets the first one's world. A relay without packages keeps the clock.

Found on the way: a save brought back `every` timers with all the turns they had missed and let `after` run twice; the lowest point of a very large ground could not be found; an arm stayed bent in the core after the last bend was taken back.

Measured, one core: eight boxes in a stack at rest about nothing; 100 walkers in a form 0.1 ms a tick; a flock of 200 0.5 ms; 60 people around one player 0.05 ms, around eight 0.12; foreseeing eight ticks 0.02; running at 12 m/s through a world of 2 km with 2400 things 0.09 in the middle, 14 ms the slowest tick; the first picture of 2 km of ground takes no longer than that of 200 m.

## 96. v0.63: three games, and what they asked for

Three small games were made with v0.62 (a dish on a joint that one's own weight tilts, a cave with a flock for a lamp, a puppet stage that plays the cards one lays). They are not in the repository; what stood in their way is mended for any game.

- **Floors that move have no map of ways.** `go`, `walkTo` and `explore` gave up on a loose, hanging or floating floor. They now go straight there and look where the floor is at every step. `toward WHAT for SECS` in scripts leans one way for a moment and never fails, so that a test can react as a hand does.
- **Caves ended at each other's walls.** Two caves now share one lattice, and where they overlap each takes the lower floor and the higher roof of both. A branch, a crossing and a hall made of several lines need nothing more. Who walks and what is drawn read the same numbers.
- **A flock knew the height of the ground, not that of the cave**, and made for its goal through rock. It keeps between floor and roof, and whoever has hit rock looks up a way as a walker would, one of them a tick.
- **What is looked at**: `game.sight` is the ray along the eyes with its yaw and pitch.
- **Panels**: one with nothing to say left an empty box and held the keys. One too high for the picture is drawn smaller, to six tenths, and scrolls only after that.
- **The first moment**: the clock starts when the models of a place have come (eight seconds at most). Before, one could fall off a ledge as somebody not yet to be seen.
- Textures inside of models were unpacked by fetching from memory, which pages with strict rules forbid; they are read as plain images now.
- A script given as a line broke at every ";" even inside a function; one with line breaks is now cut at those only.

## 97. v0.64: caves without a seam

A cave showed a line along both walls at the height of the chest, and here and there a triangle one could look through. Both came from how it was put together: a sheet for the floor, a sheet for the roof, a third for the ground around the mouth, each deciding for itself by the middle of a cell where it ends.

- **One skin.** `form` now draws the border between earth and air of one solid shape: the ground, less all hollows. It is cut out of a lattice cube by cube, with one table for all 256 cases that cuts a face the same way from both of its sides. Floor, wall, roof, rim, branches and mouths are the same surface with slopes that run on. The lattice lies along the cells of the ground, and the ground beside a mouth takes over the corners the skin has there (`L.seam`), so not even a hair's breadth is left.
- **The form of a hollow** is flat below with walls that rise steeply and an arch above, and both are upright where they meet. Before, the floor ran out level at the wall, which made the line. Feet, ways, bodies and rays read the same numbers.
- **Paint without a layout** (`wrap` of `inkMaterial`): a pattern is laid on from above and from both sides, and of the two that fit a slope the lighter texel wins. A change of side runs along the joints of the stones and not through them. Daylight fades along the way in, corner by corner, not in three steps.
- **Dug from above**, only the squares around the place are made anew, and none when there is no cave near.
- Who looks for a way keeps a hand's breadth from where the head would touch; what flies turns back where floor and roof run together, and was caught there before.
- One cave may lie right above another.
- **A second straight edge** came from the picture itself: of the cube of views around the eye one side was drawn anew per frame, so a lamp that moves stood at another place on each side. All sides in sight are drawn in one frame now, every few frames, for the same work on average.

Measured over nine unlike landscapes (bends, crossings, three that meet, one above the other, a hole in level ground, thin roofs, roofs broken from above, cells of 0.5 to 1.3 m): sides of triangles without a neighbor were 250 to 840 in each of the four tried before, now 0 in all, with corners equal to the last bit. Of 30 000 rays from inside, up to 304 met the back of a surface before, now none. A system of 150 m is made in about 0.2 s once; a change of the ground there costs about half of that. The skin has 2.4 times as many triangles as the sheets had. `test/caves.test.ts` holds it.

## 98. v0.65: the way from a request to a finished game

The help for the engine was a page of syntax for every part of it and one line on what a game is: "decide first what the player does over and over". It said what can be called, not in which order one works, when a step is done, or what a game lacks. An AI fills such a gap with the average, calls it done, and nothing contradicts.

**What was read.** On writing for models: exact steps where a mistake is costly and freedom where taste decides; the reason with the rule; what to do instead of what not to do; one word per thing; a list to copy for long work; "only go on when this holds, else back to step N"; pages that are read when their stage begins and not all at once (Anthropic's pages on skills, prompting, tools and context). On games made by agents: published tests of them report parts that work and games that cannot be completed, rules a player cannot see, and pictures that look right while the keys do nothing (GameCraft-Bench, CEGame-Bench, GameXpert-Bench, Play2Code; known here from their summaries, not from the papers). On levels, feel and access: beats before geometry, plain boxes before art, one new thing at a time without danger first, a tenth of a second for an answer, 4.5 to 1 for text.

**Six pages** (`src/script/help-making.ts`): `process` (eight stages, each with a gate; a list for `DESIGN.md`; signs of what goes wrong and what to do), `design`, `level`, `feel`, `art`, `polish`. Each step has what to do, the tool that does or measures it, "done when", and "else". Numbers are marked as values to start from. No genre, theme, look or example game stands in them. The syntax pages stay as they were, less some words that could not be checked.

**A condition needs something that measures it**, so three lines were added to the scripts and one list to the check:

- `metrics`: width, height, speeds and jump of the player there is, and what follows for doors, ways, ledges, gaps and cover. The test jumps the gaps it names.
- `pace`: how much happens when, what of it is new, the longest stretches without anything, and where they are.
- `feedback`: for each act of the player and each hit, whether sound, motion, picture or words answered within 0.1 s. `runtime/engine/felt.js` listens only when asked; otherwise it costs one comparison per call.
- `game_check` ends with NOT FINISHED: acts nothing answers, ends no test reaches, no sound, no word on the screen, kinds that are still plain forms. None of it counts as broken.
- `game_tune` says so when a sweep changes nothing: then the rule behind the value never matters.
- `game.freeze(secs)` holds the world for a few hundredths of a second. `game.pace` could not: it stretches ticks, and one tick at a twentieth of the speed is a third of a second.

**Tried** on the three games of v0.63 and on a small one made by following the pages. `feedback` found jumps and two buttons that nothing answered, `pace` a minute without an event, the sweep a choice that made no difference. Two places where the pages themselves led astray were repaired (`m.at` gives a list; a place made from something missing now says so).

`test/making.test.ts` holds the pages to it: no word from a list of those that cannot be checked, no recipe, a "done when" for every step, and every tool, call, page and view they name has to exist.

What it does not show: whether games made with these pages are better than those made without. That needs the same requests given to agents with both versions, and somebody who plays the results.

## 99. v0.67: what the large engines have as systems of their own

What Unity, Unreal and Godot offer was listed and compared with this engine. Their documentation could not be opened from here, so the list rests on what is generally known about them and on search summaries. Tools for people at a screen (editors, node graphs) were left out: here everything is text.

**Each system is a file of its own** in `runtime/engine/`, joined to the engine in one place at the end of `engine.js`. None is asked for anything while a game does not use it.

| file | what | how |
| --- | --- | --- |
| `drive.js` | vehicles, seats | A vehicle is one loose body. A wheel asks how far the ground is, bears its share as a spring and holds sideways as far as its grip goes. All wheels ask first and push afterwards; one after the other, the last would do the work of all |
| `moves.js` | what the player's body can do | goes through the same walls and floors as walking; what it does is a word, `e.how` |
| `lines.js` | roads, rails | centripetal curve over the ground; heights never swing above or below the places given |
| `fields.js` | forces | what sleeps is woken only when a field comes, goes or changes |
| `shatter.js`, `cut.js` | breaking | cells around points that lie closer together at the blow; the pieces add up to the thing (tested on six forms). The same blow gives the same pieces |
| `powers.js` | effects, pools, abilities | numbers are reckoned when read; pools follow from when they were last touched, so nothing is filled tick by tick |
| `wants.js` | who decides for himself | the highest score wins, with a small lead for what was begun; asked five times a second, not all in the same tick |
| `eyes.js` | cameras, colors | the most important one that counts has the picture |
| `windows.js`, `panes.js` | mirrors, screens, portals | the scene once more, drawn exactly into the frame, as coarse as the picture around it, two a picture at most |

**Measured** (one tick has 16.7 ms): 20 cars driving 0.77 ms, asleep 0.05; 300 things under 3 effects each 0.08; 100 minds with senses 0.07; 10 fields over 100 loose things 0.13; 100 things along a line 0.28; 156 pieces falling 1.4. The first break of a sculpted model of 24,000 triangles took 1.4 s with the cutter of v0.64 and takes about 0.09 s with one made for it; after that the pieces are there.

**Found by tests, not by looking**: pieces that overlapped and together were up to ten times the thing; a car that lost its speed when a save was loaded; a built road wound inside out.

`test/systems.test.ts` plays every system headless, and saves and loads in the middle of a ride.

## 100. v0.68: a network that plays, and eyes that do not know the code

Two questions no script of the maker answers: *what did I not think of?* and *what would somebody see who does not know it?*

### 100.1 `game_brute`

| file | what |
| --- | --- |
| `runtime/engine/brain.js` | the network: 112 inputs, layers of 64 and 32, three answers; about 4 µs for one option, 17 µs to learn from one |
| `runtime/engine/brute.js` | one who plays: lists the options there are, lets the network choose, watches the rules, shortens finds |
| `src/game/brute.ts` | the crew: one thread per processor, rounds, averaging, the report |

- **It judges options, not keys.** Each thing one can go to, use, aim at, answer or press now is described by the same 48 numbers, and the network says how good it is. So it fits a game it has never seen, whatever the number of its actions.
- **Three answers**: how near the goal that way, how much new it brings, whether the best plays did it here. The third one learns from whole plays that won, or lasted longest when none has.
- **Places reached are kept** as the lines that led there. Plays begin from rare ones and go on: what lies far in is not searched from the start each time. A short game is mostly played from the start.
- **One player's habits differ from the next one's**: some press much, some walk much, so that not all rounds look alike.
- **Every find is a script.** Lines are left out as long as the find stays, and it is played once more from a new game before it is reported.

Measured with the same seconds on two processors each, choosing by chance against choosing by the network:

| game | by chance | with the network |
| --- | --- | --- |
| platform course, 20 s | 6 of 21 plays won | 16 of 27; 9 of 9 at the end, other seeds included |
| mirror puzzle, 28 s | 7 of 52 | 7 of 53; 7 of 11 at the end |
| wave defence with `best=`, 50 s | score 16, never won | score 36, won 4 of 116; 0 of 15 at the end |

A game of five levels with long puzzles was played for two and a half minutes in all: it came into four of them and never won. Long games are best tested level by level (`level=`).

So finding is helped less than repeating, and games of quick aim stay hard for it: there the report calls a game hard that a person may find fair. Its words say so.

### 100.2 `game_playtest`

| file | what |
| --- | --- |
| `runtime/engine/sight.js` | what is in the picture, how large, how hidden, for how long; words against reading time; reaction times and aim |
| `runtime/engine/guest.js` | hands that know only numbers, keys and places in the picture |
| `src/game/playtest.ts` | the two reports, the visit and its notebook |

- **Seen is measured, not assumed**: size in the picture, lines of sight to three heights, fog, and time, weighted by movement and by nearness to the middle.
- **Hands**: reaction 0.22, 0.35 and 0.6 s, aim 1.5, 3 and 6 degrees off, 4, 3.3 and 2.5 words a second. They are usual figures, not measurements of players of a given game. A test game of waves is won by 11 of 12, 4 of 12 and 0 of 12 of them.
- **A visit is played anew from its lines at each step**, so it can be gone on with at any time, shown as a picture and kept as a test. The time it takes to read what has just appeared goes by in the game.
- **Knowledge from the code is pointed out** when a goal or expectation names a kind or level that was never shown. It can't be prevented: an agent that wrote the game still knows it. The help therefore says to hand the visit to one that has not read the code.
- It does not say whether a game is fun.

## 101. Remaining gaps

- A window seen in another window shows its last picture, not a new one, and sounds do not go through portals.
- A vehicle has no gears and no engine sound by itself, and its wheels do not sink into soft ground.
- Hands and feet do not reach for ledges and ladders by themselves: a model needs clips named climb and hang.
- Pieces of a broken thing are not kept in a save.

- What sticks to a ball or moves otherwise is drawn one by one. Some hundreds are fine, thousands are not.
- What runs has one surface per place: none under a bridge that has some on it, no pipes, no waves that break.
- At most 48 cuts to a thing. Who walks keeps an upright body when cut. What is solid follows a round cut in steps of a few centimetres.
- Each cave is one floor and one roof: no shaft with a ledge half way. The ground above can be dug, their own floor not. Near a mouth what is drawn is a little rounder than what is solid.
- A save does not hold timers set in the middle of play, nor a scene that runs. Of somebody who comes late nothing is lost up to ten minutes of play, since it is played through; later he gets a save.
- Several players were tried with four machines and 120 ms of delay on one computer, not over the real internet and not between different browsers. The clock does not wait: on a computer too slow for the game the world runs behind.
- Panels are drawn by the page, so a picture of them costs a browser; their words do not.
- Variables of the file are on no tape and in no save; what has to come back belongs in `game.state` or `data`.
- The solver replays from the start for each try. Saving and loading in between would be faster, but not all that a game keeps in its own variables is in a save.
- A pointer has one finger and no gestures; there is no touch.

- Rides need a course that was seen. A thing that never moves the same way twice is foreseen as if it kept its speed, and a jump can miss.

- When the still point follows, all close pixels are cut anew at once, about every 25 cm in the open and more often near walls; the probe fades there, this pass does not.
- Curved ground (a hump, an arched bridge) becomes a few flat planes or stays boxes. Sculpts drawn before v0.52 have to be exported again to become solid.
