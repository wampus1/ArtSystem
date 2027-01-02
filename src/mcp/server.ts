#!/usr/bin/env node
// AI Game Toolkit MCP server (stdio). One open project per server process.
// Tool count is deliberately small; breadth lives in ArtScript (sent through `apply`).

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { realpathSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Session } from "../session.js";
import { ArtError } from "../core/errors.js";
import { describe } from "../perception/describe.js";
import { inspectRegion, regionFor } from "../perception/grid.js";
import { measure, MEASURES } from "../perception/measure.js";
import { analyze, formatStats, formatCompare } from "../perception/analyze.js";
import { lint, formatFindings } from "../perception/lint.js";
import { critique } from "../perception/critique.js";
import { view, VIEW_KINDS } from "../render/views.js";
import { helpText } from "../script/help.js";
import { lesson, lessonNames } from "../render/lessons.js";
import { bundle, TARGETS } from "../render/targets.js";
import { build, builtBySave, init, lineup } from "../workflow.js";

const INSTRUCTIONS = `AI Game Toolkit is made for you (an LLM): pixel art, 3D models with skeletons and clips, and a 3D engine for whole games that you write, play, see and measure as text. It has no templates: subject, silhouette, proportions, palette and style are yours to decide from the brief.
THE LOOP, for everything you draw (help loop has a worked round). You are good at saying what a thing should be, poor at seeing that it is not. So say it first and let the engine measure:
   1. SAY    spec idea="..." focus=PART, then 3 to 6 lines of expect: expect hat wider than head by 1.2 · expect hair darker than face by 0.15 · expect lamp lightest. No drawing yet.
   2. BLOCK  the big masses only, by relation (above=, on=, joints), never by guessed coordinates. measure what=layout gives every size and place in pixels and words.
   3. LOOK   view kind=review (or apply ... view=review): the worst things, numbered on the picture, each with a place and a repair. The receipt says which expectations fail.
   4. CHANGE ONE THING: number 1, then look again. If the same point stays through two looks, build that part another way. Three rounds are normal; one is a draft.
   Unsure about light, bounce, build, anchor (where a thing sits), growth (leaves, moss), form, texture, material, overlap, sizes, placement, color, folds, lines or values? help "lesson NAME" shows right and wrong side by side.
BEFORE ANY CREATURE, CHARACTER, BOSS OR SET: read help design. In short:
   1. spec idea="one sentence: what makes it this one" shape="round|square|pointed + why" focus="where one looks first" values="what is dark, middle, light".
   2. Big shapes only: one leading mass, unequal sizes, a lean or hunch, head and weapon clear of the body. view kind=read: if the black shape does not say what it is, change the build, not the details.
   3. Build it like its material: stone from rock, ice from crystal, machines from box bevel= / disc, flesh from limb and ball. Never stone out of muscles with cracks on it.
      In a sculpt never guess where a surface is: (JOINT@front+up30,R) is a place ON the skin, (A:B:0.4) one between two joints. muscle and groove make flesh of tubes; what grows is never a ball: foliage, cover (moss, grass, hang), roots, and ragged=N for borders; view kind=form shows it in clay, before color.
   4. Three value groups, few hues, one accent at the focus. Detail last, at the focus, calm areas between.
   5. A second creature gets a NEW skeleton, stance and proportions. One body in other colors with other horns is a failure; the tools compare and say so (lineup).
   Then judge it with view kind=read, name its weakest part and rebuild that, two or three rounds, before you call it done.
SMALL ART (8-48 px: items, characters, monsters, tiles): read help small, then draw a material map. You write the silhouette in letters, the engine lights each form, separates parts and adds the outline:
   canvas 16 / sprite NAME a=#hex b=#hex:metal e=#hex! / rows of letters / end → view kind=sprite → send the map again to improve it. Tiles: spec tileable=true, texture X kind=... or a map with outline=none, view kind=tile. Variants: copy NEW OLD cell=(1,0) recolor=[old=new].
   CREATURES AND CHARACTERS from 24 to 96 px: read help sculpt. You place joints, masses and limbs in space (x forward, y up, z its left); the engine turns the body to any angle, foreshortens, covers, lights and shadows it, and the result is an ordinary sprite that can be posed and animated. It avoids what goes wrong in drawn figures: flat side views, feet on one line, limbs glued to the body. Bodies are not tubes with dots for eyes: LETTER body, flesh, hand, eye and mold know bone and muscle (help anatomy). Never stack balls: LETTER hull (PLACE,UP,DOWN,WIDE) ... is one skin over cross-sections, for heads, trunks, horns, flaps (help space), and measure what=profile shows side and front as text with a ruler: the numbers in it are those a hull takes. view kind=sculpt (six sides), kind=read (far, black, three values, squint), measure what=creature (against 1104 creatures drawn by people).
   FACES FOR DIALOGS, CHARACTER CARDS, AVATARS (head and shoulders): read help portrait, then portrait NAME ... end. Never build a face from ovals and outlines. One portrait gives every mood (mood=, view kind=moods) and talking and blinking frames on export.
   HATS, CLOTHES, ARMOR, BAGS, TOOLS, BOTTLES from 24 px: read help items. Never closed balls and discs: LETTER lathe profile=[(radius,height),...] turns one line into a hollow thing with brim, lining, trim, band and opening; LETTER panel shape=[...] cuts flaps, buckles, blades; strap lies on what is under it; on small people LETTER wear (hip) (chest) arc= span= paints vests, aprons, sashes without bulk (help npc). Surfaces :knit :weave :straw :leather :quilt :rib.
   BUILDINGS, VEHICLES, MACHINES, ROOMS, DIORAMAS, SETS OF ICONS: read help places. Build them as geometry: LETTER wall (build=stone|brick|boards.., real holes= for doors and windows), stairs, column, curtain, cushion, roof with thick=; furniture as pieces (part NAME at= turn=, like= to reuse); light sun falls in by the windows and lamps throw shadows; do not type coordinates for things that belong together: name walls and openings (name=, sixth word in holes=) and say the relation (part bed below=WINDOW, against=WALL, on=TABLE; curtain on=WINDOW, beams on=HOUSE.front, fence on=GROUND, light sun through=WINDOW to=BED.top), the engine finds the numbers; view kind=plan shows floor and walls straight on with rulers, measure what=place says what floats, sticks out or blocks. LETTER roof, window, door, dial, wheel, tiles are drawn on whole pixels, row=N by=(x,y,z) repeats any line exactly; veil = thin skin with light behind it; measure what=set compares a set of icons.
   INTERIORS one walks through (3D games, rooms with furniture): read help interiors. plan NAME / room, door, window, thing, put ... / end places your own sculpts by relation (against=WALL, around=TABLE n=4, on=, corner=), keeps doors free, walks through as the player and lists what to repair; view kind=room shows it furnished from inside; export target=plan writes all places for the game. Never lay out rooms in raw coordinates.
   PIECES THAT DON'T HOLD: read help join. The engine closes small gaps itself and says so; for NOT JOINED add join=NAME or reach to that line, never guess a move. COMES APART names a piece that tears off in a clip: join=JOINT.
   A thing that is made of things is a GROUP (help groups): group desk against=WALL, its parts, then group lamp in=desk on=top. Furniture with what lies on it, a creature's armor piece by piece, a chest and its lid: each can then be moved, copied (like=), posed, tweened, hidden, or taken out as a sculpt of its own (sculpt NEW from=X group=NAME).
   Objects of 48-96 px and flat graphic styles: read help 64x64 and draw the sprite with path/limb/line instead of rows. Silhouette with gaps first, limbs that start inside the body, far limbs -3, :planes for hard things, then a few hand-placed shadows (-1 path ...).
   Lost where something is? measure what=space (parts, distances, what is at a pixel, what hides or floats). People: help sculpt, PEOPLE. Colored light: light key|fill|rim|lamp in the sculpt block.
   MOTION: key poses for the body, tween [NAME] turn=|move=|size= start= for= ease=back_out|bounce|... for one thing on its own clock (lids, coins, pickups, panels; any picture: tween whole move=(dx,dy)), and rules in the anim block (help motion, read LIKE AN ANIMATOR first; measure what=motion shows the timing): step plants feet, spring gives tails and ropes weight, turn/drive/slide move machines, lamp lights the body; fx makes fire, breath, smoke, sparks, lightning, rain (help fx) and can hang on a joint.
   Animating a DRAWN sprite: read help rig before drawing. A rigged creature is drawn in parts (bone / part lines), each one complete, also where another part covers it; then pose and anim, view kind=rig and kind=anim, export anim=NAME.
   24-48 px: read help 32x32 too. One letter per body part, depth (h=#hex+1), surfaces (c=#hex:folds, :fur, :scales, :metal:slab), then edit NAME c=... or sprite NAME row=N to refine in place.
BIGGER PICTURES: work semantically, not by coordinates:
1. Brief → spec: apply \`spec subject="..." palette_max=16 light=top_left parts=[...]\`.
2. Palette: \`palette ramp NAME base=#hex steps=4\` (dark→light, step 0 darkest; hue-shifted 16°/step by default) and \`palette color outline #hex\`.
3. Pick ONE scene style first: \`style preset=flat|cel|rendered\` (tones per material, texture chunkiness, projection). Every effect takes its defaults from it, so objects match; \`measure what=style\` / critique flag objects rendered outside it.
   Block in with named shapes and relations (anchor=, above=, inside=, mirror). The engine rasterizes them pixel-perfectly.
   Organic and symmetric shapes — don't write outlines as coordinates: \`make NAME tree|pine|bush|rock|cloud size=WxH\` generators; \`lathe profile=[(y,halfwidth)...]\` for towers/bottles/vases; \`sweep points=[...] width=[...]\` for trunks/limbs/tails; \`sketch rows=["..##..",...]\` for any silhouette; \`edge=crag|scallop|rough|smooth\` on any area shape; \`carve=[...]\` / \`clip=\` to cut and mask; \`wrap X rows=A..B color=\` for bands.
   Depth: stand things ON others (\`on=GROUND at=0.3\`, or \`embedded=GROUND\` to sink a house into rock); order with \`layer=sky|far|mid|near|fore\` and \`behind=\`/\`in_front_of=\`; \`contact X on=SEA color=foam\` for foam/shadows; \`reflect SEA source=scene\` reflects everything correctly occluded. \`measure what=silhouette a=X\` describes a shape in words.
4. Render each MATERIAL its own way — never one shader for everything (it reads as plastic, and critique flags it):
   round soft forms: \`shade X form=dome\` · towers/trunks/masts/limbs: \`shade X form=cylinder\` · walls, sails, signs, backdrops: flat fills (\`shade X form=flat\` opts a part out of its group's shading)
   material lives in TEXTURE, built from clusters: \`texture X kind=rock|foliage|bricks|planks|shingles|waves|craters|grain|grass|stars\` (rock and foliage replace shading)
   skies/water/ground: \`gradient X from=bottom ease=1.4 wave=3\` (clean bands whose boundaries wander like streaks — straight equal bands read as a poster, dither turns into specks); big cloud masses with \`make cloudbank\`; light: \`glow BACKDROP source=LAMP\` (mode=area with a hidden shape for beams); water: \`reflect SEA source=OBJ\` (style=column for moon/sun); \`outline GROUP mode=selective\`; \`aa GROUP\`.
   glass vessels: \`shade X form=dome\` then \`glass X level=0.6 color=DARK shine=WHITE\` (empty dark neck, meniscus, bubbles, specular, reflected light)
   colored light: \`glow SKY source=HIDDEN_SHAPE mode=area color=aurora.2 fade=top\` (aurora, colored lanterns) — light tints what is there instead of painting over it
   depth and mood: \`haze far amount=0.45 color=sky.3\` (far layers fade toward the horizon); \`palette grade color=#ffa060 amount=0.15 except=[outline]\` after the ramps (one light color unifies every material)
   creatures and organic bodies: \`shape body blobs parts=[(x,y,r),(x,y,rx,ry)...] blend=6\` melts circles into one form (no at= → canvas coordinates); limbs/tails/necks as sweeps; wings as polygons with finger lines; separate outlined groups for limbs that must read against the body
   scene light (one per scene, after building): \`light sun1 sun dir=right elevation=low color=sun.1 ground=[desert] backlit=1\` (rims on the lit edges, long cast shadows, backlit faces darker) or \`light lamp point source=candle.flame radius=100 color=flame.1\` (rims toward a lamp/candle). It is what makes objects belong to one lit place.
   Share ramps across materials (one long ramp for sky+sea with steps=LO..HI ranges); lint near_duplicate_colors tells you when two ramps overlap.
5. Fine detail, coarse to fine — small parts are pixel DECISIONS, not small geometry:
   faces and small parts: \`feature NAME eye|nose|beak|mouth|brow|cheek|claws|sparkle|flower|rivet style= size=N at=(cx,cy) [pair=(x,y)] [look=] [facing=] [color=]\` inside the creature's group. Below ~8 px never draw an eye, pupil, beak or nose as an ellipse/rect: the rasterizer decides those pixels badly (critique flags it). Features put the glint toward the light, keep the pupil off the ring, mirror pairs, read the skin under them, and survive style cleanup.
   one light over a whole creature: give parts \`depth=\` (near limbs +1..2, far limbs −1, the torso 0; \`decal=true\` for markings like a bib or belly, \`relief=membrane\` for wings, \`relief=flat\`), then \`figure GROUP light=top_left\` instead of shading each part: the head shadows the chest, far limbs recede a step, overlaps get contact lines.
   surface detail: \`marks NODE glyph=fur|feather|scale|spot|crack|stipple|stripe density= size= flow= zone=terminator\` scatters marks Poisson-style (never stamp a row of identical marks: critique flags it); \`tufts=true\` notches fur on the shadow side; \`color=\` for absolute marks (flowers on grass).
   small props: \`make NAME sheep size=WxH\` draws the read set for its size (blob + head + legs when tiny; fleece, eye, far legs at mid size; wool curls when big).
   Refine pixels: inspect_region → edit the grid text → apply \`grid ... end\` (or \`set (x,y)=key\`). \`patch NODE at=(x,y)\` rows with relative cells (\`-1 +1 _ .\`) shift what is under them, so a patch follows recolors and moves. inspect_region diff=true stars what changed since your last look. Edits stick to their node and are never overwritten by effects.
6. Check with view kind=review after every change (the loop above); describe / lint / critique give the same as text. Other views for gestalt (actual, silhouette, value). Fix lint warnings or waive them with a reason; info findings are usually deliberate (AA, highlights, dither).
7. Learn from references: \`import ref file=some.png\` loads existing art (upscaling undone, palette extracted into ramps); \`analyze node=mine against=ref\` compares craft statistics and says where yours departs.
8. Big canvases (up to 4096²): view kind=overview, inspect_region format=blocks, measure what=hotspots to find where to look; then zoom into regions.
   3D GAMES (first person too): a sculpt also leaves as a model with skeleton, clips, lamps and collision: view kind=mesh, then export target=glb (help 3d). With pixels=true the game draws the world itself as pixel art that keeps still on walls: view kind=pixels (it puts the flat sprite beside the model), help pixels3d; the light on it is that of the sprite, help ink. Building the game around the models: help game3d first (what is solid comes from the models, fire that moves, the checks before it is done).
   WHOLE 3D GAMES: there is an engine made for you: help engine, and before a new game help "engine process": eight stages with a tool and a gate each. When a stage begins read its page: help "engine design" (rules, choice, teaching), "engine level" (beats, plain boxes, walking it), "engine feel", "engine art", "engine polish". Level before art, always. game_new, then write game.js in small steps: game_play plays it by script and says what happened (lines  metrics,  pace,  feedback  measure the player, the pace and what answers each act), game_look shows it, game_check finds what is broken, floating, stuck or missing, game_brute lets a neural network play it over and over to break it and win it, game_playtest shows it as somebody meets it who does not know it, game_lag says what is slow and where, game_tune turns values and compares plays. Models made here build themselves into it.
   GAME PROJECTS: setup once, then project_save into the art folder also builds the files of the engine; or export target=godot|unity|aseprite|pixi|... (help export). apply with view=KIND draws and shows in one call.
9. checkpoint before risky changes; revert or undo freely.
Call help (no topic) for the command list, help conventions for coordinate/color rules.`;

/** The engine is loaded when it is first asked for. */
const game = () => import("../game/tools.js"), served = new Map<string, string>();
const session = { s: new Session(), /** changes since the last picture */ blind: 0 };

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }] as Content[], isError });

function guard<A>(fn: (a: A) => ReturnType<typeof text> | Promise<ReturnType<typeof text>>) {
  return async (a: A) => {
    try { return await fn(a); }
    catch (e) { return text(e instanceof ArtError ? `error: ${e.format()}` : `internal error: ${(e as Error).stack ?? e}`, true); }
  };
}

export function createServer(): McpServer {
  const server = new McpServer({ name: "ai-game-toolkit", version: "0.68.0" }, { instructions: INSTRUCTIONS });

  server.registerTool("help", {
    description: `ArtScript reference. No topic: command list. Topics: 'loop' (how to work: read it first), 'lesson NAME' (right and wrong side by side as a picture: ${lessonNames().join(", ")}), a command verb (shape, grid, ...), 'small' (how to make items, characters, monsters and tiles at 8-48 px), '32x32' (what changes at 24-48 px: forms, depth, surfaces), '64x64' (drawing sprites with contours and limbs instead of rows, 32-96 px), 'items' (hats, clothes, armor, bags, tools: hollow, sewn, trimmed), 'sculpt' (creatures built in space: any angle, poses, animation), 'rig' (drawn parts on bones, poses and animation), 'motion' (rules: planted feet, springs, gears, lamps), 'fx' (fire, smoke, lightning), 'export' (engines, project setup), 'materials' (ready-made ramps and finishes), 'conventions' (coordinates, colors, placement), 'lint' (rules).`,
    inputSchema: { topic: z.string().optional() },
  }, guard(({ topic }) => {
    const m = /^lessons?\b[\s:]*(.*)$/i.exec(topic?.trim() ?? ""); if (!m) return text(helpText(topic)); if (!m[1]) return text(helpText("lessons")); const l = lesson(m[1]);
    return { content: [{ type: "image" as const, data: l.png.toString("base64"), mimeType: "image/png" }, { type: "text" as const, text: l.text }] as Content[], isError: false };
  }));

  server.registerTool("project_new", {
    description: "Start a fresh, empty project (discards the current one unless saved). Optionally set the canvas size.",
    inputSchema: { width: z.number().int().min(1).max(4096).optional(), height: z.number().int().min(1).max(4096).optional() },
  }, guard(({ width, height }) => {
    session.s = new Session();
    if (width && height) session.s.apply(`canvas pixel ${width}x${height}`, { label: "new canvas" });
    return text(`new project · canvas ${session.s.doc.canvas.w}x${session.s.doc.canvas.h}`);
  }));

  server.registerTool("project_open", { description: "Open a saved project file (.art.json).", inputSchema: { path: z.string() } },
    guard(({ path }) => { session.s = Session.open(path); return text(`opened ${path}\n${describe(session.s.doc, { depth: 1 })}`); }));

  server.registerTool("project_save", { description: "Save the project (document, checkpoints, waivers) to a .art.json file. Saved into the art folder of a project set up with `setup`, it is also built for that project's engine.", inputSchema: { path: z.string() } },
    guard(async ({ path }) => text(session.s.save(path) + (await builtBySave(path)))));

  server.registerTool("apply", {
    description: "Run ArtScript (one command per line; group/grid blocks end with `end`). Returns a short receipt: what changed, failed lines with reasons, new warnings, lint delta. Non-atomic by default (good lines apply, failed lines are listed so you can resend just those). atomic=true rolls back on any failure; dry_run=true previews without changing anything. view=KIND also returns the picture afterwards (kinds as in the view tool; anim=NAME for kind anim): draw and look in one call.",
    inputSchema: { script: z.string(), atomic: z.boolean().optional(), dry_run: z.boolean().optional(), label: z.string().optional(), view: z.enum(VIEW_KINDS).optional(), node: z.string().optional(), anim: z.string().optional(), frames: z.number().int().min(1).max(64).optional(), budget: z.number().int().min(200).max(4000).optional() },
  }, guard(({ script, atomic, dry_run, label, view: kind, node, anim, frames, budget }) => {
    const r = session.s.apply(script, { atomic, dryRun: dry_run, label });
    if (r.tx !== null) session.blind++; const blind = !kind && session.blind >= 3; if (blind) r.text += `\n${session.blind} changes without looking: view kind=review shows what they did (or apply with view=review)`;
    const out = text(r.text, r.failed > 0 && r.tx === null); if (!kind || out.isError || dry_run) return out; session.blind = 0;
    try { const d = session.s.doc, v = view(d, { kind, node, anim, frames, budget, region: node ? regionFor(d, { node }) : undefined, before: kind === "diff" ? session.s.diff().before : undefined }); out.content.push({ type: "image", data: v.png.toString("base64"), mimeType: "image/png" }, { type: "text", text: `${kind} ${v.width}x${v.height} · ${v.note}` }); }
    catch (e) { out.content.push({ type: "text", text: `no view: ${e instanceof ArtError ? e.format() : e}` }); } // the script is applied all the same
    return out;
  }));

  server.registerTool("describe", {
    description: "The scene as text: node tree with kinds, boxes, colors, placement relations, effects, edit counts, visibility; plus composition stats (content bounds, coverage, mass center, margins, symmetry). Start here to orient.",
    inputSchema: { node: z.string().optional(), depth: z.number().int().min(0).optional() },
  }, guard(({ node, depth }) => text(describe(session.s.doc, { node, depth }))));

  server.registerTool("inspect_region", {
    description: "Exact pixels as text. format=keyed (default): space-separated palette keys with y: row labels and an x ruler — edit it and paste back inside `grid ... end`. format=rle: run-length rows for big flat areas. format=owners: which node owns each pixel (where edits will be stored). format=blocks: lossy minimap of a big area (each cell = most common color of a block, labels in canvas coordinates) — use it to navigate canvases larger than 32x32. Give node (with optional pad) or x0,y0,x1,y1 (inclusive). Max 1024 cells unless force=true. diff=true marks cells changed since your last look at the same region with * — check every detail edit this way: features of 1-3 px are invisible in a scaled-down image.",
    inputSchema: {
      node: z.string().optional(), pad: z.number().int().min(0).max(8).optional(),
      x0: z.number().int().optional(), y0: z.number().int().optional(), x1: z.number().int().optional(), y1: z.number().int().optional(),
      format: z.enum(["keyed", "rle", "owners", "blocks"]).optional(), force: z.boolean().optional(),
      block: z.number().int().min(1).max(256).optional(), diff: z.boolean().optional(),
    },
  }, guard((a) => text(inspectRegion(session.s.doc, regionFor(session.s.doc, a), a.format ?? "keyed", a.force, { block: a.block, diff: a.diff }))));

  server.registerTool("measure", {
    description: "Precise facts: place (a room or building: plan from above, heights in meters beside the door, collisions, blocked doors), pixel (x,y → color, owner, edited?), bbox (a), gap (a,b: touching/overlap/distance), symmetry (a optional, axis), colors (a optional: histogram with lightness), contrast (a,b: nodes or palette colors; value/hue contrast verdict), hotspots (canvas tiles ranked by open lint warnings, with the inspect call to look closer — use on big canvases), silhouette (a: size, fill, symmetry, lean, bumps, thin parts, top profile — in words), style (per-object tones/detail/value range vs the scene and the style profile, with outliers: the 2D-bridge-next-to-3D-tree check), layout (every part: size, share, place, next to what; START HERE when sizes or positions are in question; works on any art), creature (a: stance, outline, light range and surface structure next to 1104 creatures drawn by people, with advice; for creatures only).",
    inputSchema: {
      what: z.enum(MEASURES), a: z.string().optional(), b: z.string().optional(),
      x: z.number().int().optional(), y: z.number().int().optional(), axis: z.enum(["vertical", "horizontal"]).optional(),
    },
  }, guard((a) => text(measure(session.s.doc, a.what, a))));

  server.registerTool("analyze", {
    description: "Pixel-level craft statistics for a node or the whole canvas: cluster sizes and share of 1-2px clusters, orphan/doubles/jaggies rates, outline coverage and colors, AA usage, value range/levels, hue shift per ramp step and warm-light consistency, pure black/white, dither and 1px banding. With against=NODE (e.g. a reference imported with `import ref file=... `), prints both side by side with plain-language flags where your work departs from the reference.",
    inputSchema: { node: z.string().optional(), against: z.string().optional() },
  }, guard(({ node, against }) => {
    const a = analyze(session.s.doc, { node });
    if (!against) return text(formatStats(a, node ?? "canvas"));
    return text(formatCompare(a, analyze(session.s.doc, { node: against }), node ?? "canvas", against));
  }));

  server.registerTool("lint", {
    description: "Run pixel-art lint rules (orphan pixels, doubles, jaggies, banding, pillow shading, mixels, pure black, color budget, near-duplicate colors, ramp contrast, layout, off-canvas, hidden parts, slivers), calibrated on professional pixel art: hand-placed pixels that read as AA/highlights and consistent stepped contours are info, not warnings. Each finding has a stable id and often a fix. waive=[{id, reason}] accepts a finding deliberately (e.g. a sparkle pixel).",
    inputSchema: {
      rules: z.array(z.string()).optional(), show_info: z.boolean().optional(),
      waive: z.array(z.object({ id: z.string(), reason: z.string() })).optional(),
    },
  }, guard(({ rules, show_info, waive }) => {
    for (const w of waive ?? []) session.s.waived.set(w.id, w.reason);
    const fs = lint(session.s.doc, { rules, waived: session.s.waivedSet() });
    return text((waive?.length ? `waived ${waive.length}\n` : "") + formatFindings(fs, !!show_info));
  }));

  server.registerTool("apply_fixes", {
    description: "Apply the suggested fixes of lint findings by id (or all=true for every fixable finding, optionally limited to rules). Recorded as one transaction (undo-able).",
    inputSchema: { ids: z.array(z.string()).optional(), all: z.boolean().optional(), rules: z.array(z.string()).optional() },
  }, guard(({ ids, all, rules }) => !all && !ids?.length && !rules?.length ? text("give ids=[...] from lint, or all=true for every fixable finding", true) : text(session.s.applyFixes(all || !ids?.length ? "all" : ids, rules).text)));

  server.registerTool("critique", {
    description: "Check the artwork against its spec (size, parts present and visible, light consistency, color budget) and all lint rules. Returns a ranked to-do list plus composition stats. Use before declaring a piece finished.",
    inputSchema: {},
  }, guard(() => text(critique(session.s.doc, session.s.waivedSet()))));

  server.registerTool("view", {
    description: "Render an image built for model vision, within a token budget (default 1200). kinds: sprite (for small art: pixels, 1x-3x, dark/mid/light backgrounds, silhouette and values in one image; the default up to 64x64, possible up to 96x96), zoom (gridlines + coordinate labels), overview (whole canvas downsampled by block-mode, labels in canvas coordinates: the way to see big canvases), actual (1x/2x/4x as players see it), mesh (a sculpt as the 3D model that target=glb writes: all sides, triangles, what a player sees, what it costs), review (THE ONE FOR WORKING: the worst faults numbered on the picture, each with place and repair, what was solved since the last look, plus 1x, values and mirrored; up to 512 px), read (judge a design: 1x, black shape, three values, squint; use it after every large change), silhouette (shape readability), value (grayscale lightness), palette_map (each cell labeled with its key), parts (which node owns what), diff (before/after/changed vs a checkpoint or the previous transaction), tile (3x3 seam check), rig (bones over a rigged sprite and each part alone, hidden areas included), sculpt (a sculpted creature from six sides with its joints), plan (a room or building as an architect draws it: floor from above, each wall straight on, rulers, names, what hangs or stands wrong; use it before you judge the slanted picture), anim (every frame of an animation plus all on top of each other; anim=NAME; frames=4 draws only four of them, much faster for large creatures). Prefer text tools for exact pixels; use views for gestalt.",
    inputSchema: {
      kind: z.enum(VIEW_KINDS).optional(), node: z.string().optional(), pad: z.number().int().min(0).max(8).optional(),
      x0: z.number().int().optional(), y0: z.number().int().optional(), x1: z.number().int().optional(), y1: z.number().int().optional(),
      budget: z.number().int().min(200).max(4000).optional(), against: z.string().optional(), grid: z.boolean().optional(), anim: z.string().optional(), frames: z.number().int().min(1).max(64).optional(),
    },
  }, guard((a) => {
    const s = session.s; session.blind = 0;
    const region = a.node || a.x0 !== undefined ? regionFor(s.doc, a) : undefined;
    const kind = a.kind ?? (Math.max(region ? region.x1 - region.x0 : s.doc.canvas.w - 1, region ? region.y1 - region.y0 : s.doc.canvas.h - 1) < 64 ? "sprite" : "overview");
    const before = kind === "diff" ? s.diff(a.against).before : undefined;
    const v = view(s.doc, { kind, region, budget: a.budget, before, grid: a.grid, anim: a.anim, frames: a.frames, node: a.node });
    return { content: [{ type: "image" as const, data: v.png.toString("base64"), mimeType: "image/png" }, { type: "text" as const, text: `${kind} ${v.width}x${v.height} (~${v.tokens} tokens) · ${v.note}` }] as Content[], isError: false };
  }));

  server.registerTool("lineup", {
    description: "All creatures and characters saved in the project's art folder side by side on one ground line, in color and as black shapes, with a warning for every pair that is one body in two colors. Look at it before designing the next one and after saving it. only=[names] picks some, all=true takes every picture.",
    inputSchema: { dir: z.string().optional(), only: z.array(z.string()).optional(), all: z.boolean().optional() },
  }, guard((a) => { const r = lineup(a.dir ?? ".", a); return { content: [{ type: "image" as const, data: r.png.toString("base64"), mimeType: "image/png" }, { type: "text" as const, text: r.text }] as Content[], isError: false }; }));

  server.registerTool("diff", {
    description: "Text diff vs a checkpoint (against=NAME) or the previous transaction: pixels changed and where, nodes added/removed/changed.",
    inputSchema: { against: z.string().optional() },
  }, guard(({ against }) => text(session.s.diff(against).text)));

  server.registerTool("checkpoint", { description: "Save a named snapshot (with an optional note on what you're trying) to compare or revert to later.", inputSchema: { name: z.string(), note: z.string().optional() } },
    guard(({ name, note }) => text(session.s.checkpoint(name, note))));
  server.registerTool("revert", { description: "Restore a named checkpoint (undo-able).", inputSchema: { name: z.string() } },
    guard(({ name }) => text(session.s.revert(name))));
  server.registerTool("undo", { description: "Undo the last N transactions.", inputSchema: { steps: z.number().int().min(1).optional() } },
    guard(({ steps }) => text(session.s.undo(steps ?? 1))));
  server.registerTool("history", { description: "Recent transactions and checkpoints (with notes).", inputSchema: {} },
    guard(() => text(session.s.historyText())));
  server.registerTool("palette", { description: "List palette ramps and colors with their grid keys and hex values.", inputSchema: {} },
    guard(() => text(session.s.doc.palette.describe())));

  server.registerTool("export", {
    description: `Write the artwork as an indexed PNG (exact palette, transparent background unless canvas bg is set). scale = integer nearest-neighbor upscale. node=NAME writes only that node (alone, cropped to its pixels). cells=16x16 cuts a sheet into one file per non-empty cell (PATH-0.png, PATH-1.png, ... row by row). anim=NAME writes an animation: PATH.gif plays, PATH.png is a sheet of all frames with a PATH.json that describes it. target= writes ALL animations and poses as the files an engine reads (PATH = folder/NAME): ${Object.entries(TARGETS).map(([k, v]) => `${k} (${v})`).join("; ")}. With target: maps=true adds a normal map and a glow map, rig=true a cut-out rig of every sculpt for motion computed by the game, dirs=4 (or 8, or down,left,...) every animation facing every way: walk_down, walk_left, walk_right, walk_up. target=glb makes a 3D model for first person and other 3D games: height= metres, texel= fineness, tris= limit, lod= lighter files for far away, collision=false (else the model says what of it is solid), split=true (every group a node), pixels=true (adds the runtime that draws the 3D world as steady pixel art: help pixels3d), ink=true (only the shader that lights the model like its sprite: help ink); look first with view kind=mesh (help 3d).`,
    inputSchema: { target: z.string().optional(), height: z.number().positive().optional(), density: z.number().positive().optional(), texel: z.number().min(0.25).max(4).optional(), tris: z.number().int().min(12).optional(), lod: z.number().int().min(0).max(4).optional(), collision: z.boolean().optional(), split: z.boolean().optional(), stepped: z.boolean().optional(), pixels: z.boolean().optional(), ink: z.boolean().optional(), light: z.enum(["soft", "baked"]).optional(), dirs: z.string().optional(), maps: z.boolean().optional(), rig: z.boolean().optional(), path: z.string(), scale: z.number().int().min(1).max(32).optional(), node: z.string().optional(), cells: z.string().optional(), anim: z.string().optional() },
  }, guard((a) => { const out = ((a) => a.target ? text(bundle(session.s.doc, { ...a, dir: dirname(a.path), name: basename(a.path).replace(/\.(png|json|gif|tres|glb)$/i, "") }).text) : a.maps || a.rig || a.dirs ? text("maps, rig and dirs need target= (target=json fits any program)", true) : text(session.s.exportFiles(a.path, a)))(a); if (session.blind && !out.isError) { const t = out.content.find((c) => c.type === "text"); if (t && t.type === "text") t.text += "\nnobody has looked at the last change: view kind=review before you call this finished"; } return out; }));

  server.registerTool("setup", {
    description: "Prepare a game or app project once: recognizes its engine and writes artsystem.json (where sources live, where files go, which target) and the art folder. After that, project_save into the art folder also builds the engine's files.",
    inputSchema: { dir: z.string().optional(), target: z.string().optional(), art: z.string().optional(), out: z.string().optional(), scale: z.number().int().min(1).max(16).optional(), maps: z.boolean().optional(), rig: z.boolean().optional() },
  }, guard((a) => text(init(a.dir ?? ".", { ...a, clients: [] }))));

  server.registerTool("build", {
    description: "Build every source of the art folder (.art, .art.json) for the project's engine, only what changed. only=NAME builds one, force=true everything.",
    inputSchema: { dir: z.string().optional(), only: z.string().optional(), force: z.boolean().optional() },
  }, guard(async (a) => { const r = await build(a.dir ?? ".", { only: a.only, force: a.force }); return text(r.text, !r.ok); }));

  // whole games: help engine
  const shown = (r: { ok: boolean; text: string; shots?: { name: string; png: Buffer; text?: string }[] }) => ({ content: [...(r.shots ?? []).slice(0, 12).flatMap((q) => [{ type: "text" as const, text: q.text ? `${q.name}\n${q.text}` : q.name }, { type: "image" as const, data: q.png.toString("base64"), mimeType: "image/png" }]), { type: "text" as const, text: `${r.text}${(r.shots?.length ?? 0) > 12 ? "\nonly the first 12 pictures are shown" : ""}` }] as Content[], isError: false });
  const where = { path: z.string().optional().describe("folder of the game; usual: here"), seed: z.number().int().optional(), level: z.string().optional() }, play = { script: z.string().optional(), test: z.string().optional().describe("NAME of tests/NAME.play") };
  server.registerTool("game_new", {
    description: "Make a 3D game: an empty folder for the built-in engine (game.js, tests, art sources that build themselves). Read help \"engine process\" first, it leads from the request to the finished game; help engine says how to write, play, see, measure and tune a game without hands or eyes.",
    inputSchema: { path: z.string() },
  }, guard(async (a) => text((await game()).create(a.path, []))));
  server.registerTool("game_play", {
    description: "Play the game by script and read what happened, in under a second and without a browser. One line, one step: go NAME | use NAME | press jump | hold forward 2 | wait until EXPR | answer 1 | expect EXPR | see | map | explore 40 | set state.X = 1 | click NAME | drag A to B | graph EXPR (a value over time) | map of EXPR | metrics (what the player's body can do, and what to build for it) | pace (how much happens when, quiet stretches) | feedback (which acts are answered by sound, motion, picture, words) | film 0.5 ... film end (moments of a play in one picture) | shot NAME (a picture of that moment, plain and marked; the first four are marked). help \"engine play\". Without a script: what the player sees and a map.",
    inputSchema: { ...where, ...play, most: z.number().positive().optional().describe("seconds of the game at most (1200)"), marks: z.boolean().optional().describe("false: pictures without their marked version"), width: z.number().int().min(160).max(1920).optional(), height: z.number().int().min(120).max(1080).optional() },
  }, guard(async (a) => shown(await (await game()).play(a))));
  server.registerTool("game_look", {
    description: "See the game. show=picture (what the player sees, or from at=[x,z] yaw= pitch=), above (from above; around= size=), models (every kind side by side with its size; focus= for some), map (letters: solid, reachable, where things are; from the side in a side view), words. script= or test= first plays to a moment, secs= stops the play at that second. Every picture comes twice: as it is, and marked: each thing outlined, numbered and named, distances on the ground, and a list that says for each number what it is, how far, where in the picture, how much is hidden. map and words need no browser.",
    inputSchema: { ...where, show: z.enum(["picture", "above", "models", "map", "words"]).optional(), script: z.string().optional(), test: z.string().optional().describe("name of a file in tests/"), secs: z.number().positive().optional().describe("with script or test: the second to stop at"), at: z.array(z.number()).min(2).max(3).optional(), yaw: z.number().optional().describe("0 south, 90 east, 180 north"), pitch: z.number().min(-90).max(90).optional(), around: z.union([z.string(), z.array(z.number())]).optional(), size: z.number().positive().optional(), marks: z.boolean().optional().describe("false leaves the marked version out"), of: z.string().optional().describe("map of any value over the ground as digits: an expression with x and z, such as height(x, z), depth([x, z]), lit([x, z]), dist([x, z], \"NAME\")"), focus: z.string().optional().describe("NAME of a thing: the marked version names its parts instead"), width: z.number().int().min(160).max(1920).optional(), height: z.number().int().min(120).max(1080).optional() },
  }, guard(async (a) => shown(await (await game()).look(a))));
  server.registerTool("game_solve", {
    description: "Can it be won, how short, and where is one lost for good? Tries every order of the given moves in the real game, without a browser: the shortest way (ready as a test), how many ways, dead ends, moves that are never of use, or the proof that it is impossible. For puzzles, turns, routes, anything with steps. moves=[\"go KIND*\", \"use NAME\", \"press ACTION; wait 1\"]: each a line or more of a script; KIND* stands for every thing of that kind. goal=EXPRESSION (usual: won). same=EXPRESSION says what tells two situations apart (usual: places, states, doors, data, game.state).",
    inputSchema: { ...where, moves: z.array(z.string()).min(1), goal: z.string().optional(), same: z.string().optional(), script: z.string().optional().describe("played before the first move"), secs: z.number().min(1).max(300).optional(), deep: z.number().int().min(1).max(200).optional().describe("moves in a row at most (40)") },
  }, guard(async (a) => shown(await (await game()).solve(a))));
  server.registerTool("game_brute", {
    description: "A neural network plays the real game over and over on all processors, learns from it, and reports what it broke and how it won, each find shortened to a test that repeats it: errors, endless loops, broken rules, places one is stuck in, the quickest way, what one can win without, what never happened, how much is won by chance. Needs no script. never=[EXPR] what must not happen (most useful), best=EXPR a number that should rise (for games of reactions), goal=EXPR (usual: won), without=[KIND]. What it learned stays in .brute/ and the next call goes on. help \"engine brute\"",
    inputSchema: { ...where, secs: z.number().min(5).max(1800).optional().describe("how long it plays (60)"), goal: z.string().optional(), never: z.array(z.string()).optional(), best: z.string().optional(), without: z.array(z.string()).optional(), script: play.script, test: play.test, long: z.number().positive().optional().describe("seconds of the game in one play at most (600)"), keep: z.boolean().optional().describe("write its tests into tests/"), anew: z.boolean().optional().describe("forget what it learned"), cores: z.number().int().min(1).max(64).optional() },
  }, guard(async (a) => shown(await (await game()).brute(a))));
  server.registerTool("game_playtest", {
    description: "The game as a person meets it. With test= or script=: words gone before they could be read, keys nobody was told, things walked past unnoticed, hits nobody could see coming, and how many practised, usual and new players get through the same play with human reactions and aim. With begin=true: you play it yourself step by step and get only what the screen gives (things have numbers, no names): do=\"walk to #2; use\" goal=\"what you want now\" expect=\"what you think will happen\" felt=\"how the last step was\"; end=true says where the game was unclear. Best done by an assistant that has not seen the code. help \"engine playtest\"",
    inputSchema: { ...where, ...play, who: z.enum(["practised", "usual", "new"]).optional(), begin: z.boolean().optional(), do: z.string().optional(), goal: z.string().optional(), expect: z.string().optional(), felt: z.string().optional().describe("about the step before"), took: z.string().optional().describe("what you take things for: 3 = a lamp, 4 = a guard"), end: z.boolean().optional(), keep: z.string().optional().describe("NAME: keeps the visit as tests/NAME.play"), session: z.string().optional(), picture: z.boolean().optional(), most: z.number().positive().optional(), width: z.number().int().min(160).max(1920).optional(), height: z.number().int().min(120).max(1080).optional() },
  }, guard(async (a) => shown(await (await game()).playtest({ ...a, hold: true }))));
  server.registerTool("game_check", {
    description: "Everything that is wrong with the game: errors, names that don't exist, models that are missing, things that float, sink, overlap or can't be reached, people who get stuck, events nobody hears, chance that isn't repeatable; a player that tries everything; all tests of tests/; and under NOT FINISHED what a player would miss: acts that nothing answers, ends that no test reaches, no sound, plain forms. Call it after every step.",
    inputSchema: { path: where.path, seed: where.seed, secs: z.number().min(1).max(600).optional().describe("how long to explore (45)"), only: z.string().optional().describe("one test") },
  }, guard(async (a) => shown(await (await game()).check(a))));
  server.registerTool("game_lag", {
    description: "What makes the game slow and where: milliseconds by whose code, parts of the map, slowest moments, triangles and draw calls by kind, the slowest views and what each kind costs in them, and what to change first. picture=false measures only the code (seconds instead of about a minute).",
    inputSchema: { ...where, ...play, secs: z.number().min(1).max(300).optional(), picture: z.boolean().optional() },
  }, guard(async (a) => shown(await (await game()).lag(a))));
  server.registerTool("game_tune", {
    description: "The values the game has named with game.tune: list them, set={NAME:V} writes them, sweep={NAME:[V,V]} measure=[EXPR] plays every combination seeds= times and gives a table. help \"engine tune\"",
    inputSchema: { path: where.path, level: where.level, ...play, set: z.record(z.string(), z.number().nullable()).optional(), sweep: z.record(z.string(), z.array(z.number()).min(1)).optional(), measure: z.array(z.string()).optional(), seeds: z.number().int().min(1).max(50).optional(), most: z.number().positive().optional() },
  }, guard(async (a) => shown(await (await game()).tune(a))));
  server.registerTool("game_build", {
    description: "Hand the game to people. as=folder writes web/, plain files for any web server; as=link serves it from this computer and gives the address (it follows the files: reload to see a change).",
    inputSchema: { path: where.path, as: z.enum(["folder", "link"]).optional(), out: z.string().optional(), port: z.number().int().min(0).max(65535).optional() },
  }, guard(async (a) => { const G = await game(); if (a.as !== "link") return shown(await G.web(a)); const dir = resolve(a.path ?? "."), old = served.get(dir); if (old) return text(`${old} (running already)`); const s = await G.serve(dir, a.port); served.set(dir, s.url); s.server.unref(); return text(`${s.url}\nruns as long as this server`); }));

  return server;
}

export async function serve(): Promise<void> { await createServer().connect(new StdioServerTransport()); process.stdin.once("end", () => { void game().then((g) => { g.letGo(); g.closeBrowser(); }); }); }

// started through a link (npx, node_modules/.bin) argv[1] is the link's name: compare real files
const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) await serve();
