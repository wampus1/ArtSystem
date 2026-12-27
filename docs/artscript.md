# ArtScript reference

_Generated from the command registry by `npm run docs`. Do not edit by hand._

## Conventions

```
- One command per line: verb positional... key=value... Near misses with one possible meaning are accepted and the receipt says how the line was read.
  (no spaces inside a value unless quoted or inside () or []).
- Comments start with "# " (a # followed by a space). #ff0000 is a color, not a comment.
- Nodes are referenced by NAME: a unique leaf name (head) or a dotted path (hero.head).
- Node properties in expressions: x y w h left right top bottom center_x center_y, and points
  top_left top_center top_right center_left center center_right bottom_left bottom_center bottom_right.
  The canvas is a node too: canvas.center, canvas.bottom_center, canvas.w ...
- Expressions: numbers, (x,y) points, + - * /, min() max() round() mid(a,b). Example: canvas.bottom_center+(0,-2), head.w*1.3
- Boxes use EDGE coordinates (right = x+w). Stroke points and pixel edits use PIXEL coordinates
  (head.right = the last pixel column of head; head.center = its center pixel).
- Colors are palette references, never raw hex: key (s2), name (skin.2), ramp (skin = base step),
  skin.darkest / skin.lightest. Ramps run dark→light: step 0 is the darkest. "." = transparent.
- Placement (pick one): at=(x,y) | anchor=POINT [pin=POINT] | above=/below=/left_of=/right_of=NODE [gap=N|touching] [align=start|center|end]
  | inside=NODE [at=(fx,fy) fractions] | center=NODE. Add offset=(dx,dy) to nudge.
- Pixel edits (set/grid/draw/fill) use canvas coordinates; each edit is stored on the node that owns the pixel and moves with it.
  set also takes a color after a point and rectangles: set (3,4) red.1 · set (0,0)-(3,1)=red.
  Manual edits are applied last: effects (shade/outline) never overwrite them.
- Grid rows: space-separated keys, one token per cell. "_" keeps the existing pixel. Rows may keep the "y:" labels and the
  column ruler that inspect_region prints, so its output can be edited and pasted back.
```

## Document

### `canvas`

Set the canvas mode and size (vector mode is planned for v0.3).

```
canvas pixel WxH [bg=COLOR|transparent]
```

| key | meaning |
|---|---|
| `size=` | WxH |
| `bg=` | background: transparent or a palette color (exports only) |

Example:

```
canvas pixel 32x32 bg=transparent
```

### `style`

Set the scene's rendering style so every object is drawn at the same level of rendering — the fix for a 2D bridge next to a 3D rock next to an even rounder tree. Effects take their defaults from it: shade and texture never use more than `tones` tones, texture feature sizes scale with `detail`, wraps curve only in three_quarter, outline's default mode follows `outline`. cleanup removes stray single pixels per object; separation darkens an object's edge where it overlaps something of nearly the same value. Pick the preset FIRST; `critique` then flags objects rendered outside it. With no keys, reports the current style.

```
style [preset=flat|cel|rendered] [tones=2..4] [detail=N] [projection=front|three_quarter] [outline=none|dark|selective] [leaf_ticks=true] [cleanup=true] [separation=true]
```

| key | meaning |
|---|---|
| `preset=` | flat (2 tones, chunky, outlined) \| cel (3 tones) \| rendered (4 tones, 3/4 view) |
| `tones=` | max tones per material 2..4 |
| `detail=` | texture feature-size multiplier (1 = default; bigger = chunkier) |
| `projection=` | front (flat-on faces) or three_quarter (bands curve around round forms) |
| `outline=` | none \| dark \| selective (default outline mode) |
| `leaf_ticks=` | true/false: single-pixel leaf highlights in foliage |
| `cleanup=` | true/false: automatic stray-pixel cleanup per object |
| `separation=` | true/false: edge darkening between overlapping same-value objects |

Example:

```
style preset=cel
style preset=flat detail=2
```

### `spec`

Record the brief and your plan (help design): idea, shape, focus, values; view kind=read holds the picture against them. critique checks subject, size, palette_max, light, style, parts=[a,b,...], must_read_at.

```
spec key=value ...
```

| key | meaning |
|---|---|
| `subject=` | what this is |
| `idea=` | one sentence: what makes it this one and no other |
| `shape=` | its family of shapes |
| `focus=` | the one place to look at first |
| `values=` | which area is dark, middle, light |
| `variant_of=` | NAME of the creature this is meant to be a recolor of |
| `size=` | WxH target |
| `palette_max=` | maximum colors used |
| `light=` | light direction |
| `style=` | style notes |
| `parts=` | [part, part, ...] node names that must exist |
| `must_read_at=` | e.g. 1x |
| `cell=` | WxH of one cell when the canvas is a sprite sheet (default 16x16) |
| `tileable=` | true for a tile: edges are checked for seams |
| `background=` | expected background (for contrast checks) |

Example:

```
spec subject="knight, idle, facing right" palette_max=16 light=top_left parts=[helmet,sword,shield]
```

### `plan`

An interior: rooms with doors and windows, and your own models in them, placed by relations instead of numbers. The engine finds the places, keeps doors and windows free, walks through as the player and names what is wrong. view kind=plan draws it, view kind=room shows it furnished from inside, export target=plan writes the places for the game. Read help interiors first. A plan with no lines (plan NAME, end) is dropped.

```
plan NAME [metre=UNITS] [wall=N] [high=N] [player=WxHxS]
  room NAME size=WIDTHxDEPTH [at=(x,z)] | beside=ROOM side=SIDE [shift=N]
  door NAME in=ROOM side=SIDE [at=N] [wide=N] [high=N] [swing=in|out|none] [hinge=left|right] [model=SCULPT]
  window NAME in=ROOM side=SIDE [at=N] [wide=N] [high=N] [sill=N]
  thing NAME model=SCULPT [high=N] | size=WIDTHxDEPTHxHEIGHT [round] [flat]
  put THING [as=NAME] in=ROOM against=SIDE|any | corner=SIDE,SIDE | at=(x,z) | around=NAME n=N | beside=NAME | before=NAME | on=NAME ...
end
```

| key | meaning |
|---|---|
| `metre=` | units in a metre (default 32); all numbers of a plan are units of your sculpts |
| `wall=` | how thick walls are (default 0.2 metres) |
| `high=` | how high the rooms are (default 2.7 metres) |
| `player=` | WIDTHxHEIGHT[xSTEP] of the player's body in units |

Example:

```
plan inside player=20x56x10
  room a size=150x120
  room b size=90x120 beside=a side=left
  door way in=a side=left
  door out in=a side=front
  thing t size=40x30x24
  thing s size=12x12x14
  put t in=a against=back
  put s around=t n=2 sides=[front]
end
```

### `expect`

Say what has to be true in the finished picture; it is measured on the pixels after every change and the receipt names what is not so. Write three to six of these BEFORE you draw: the relations that make the subject what it is, where one looks first, what is lightest. PART is a node, NODE/LETTER of a map or portrait, NODE/PART of a sculpt, or face, eyes, hair, hat, clothes of a portrait; the last word is enough when it is clear. Relations: wider, narrower, taller, shorter, larger, smaller, lighter, darker, above, below, left_of, right_of, inside, touches, apart, centered_on, level_with, same_size, visible, lightest, darkest, strongest, share, width, height, lit; "not" turns one round. by= is a factor for wider, narrower, taller, shorter, larger, smaller, same_size; pixels for above, below, left_of, right_of, apart, centered_on, level_with; lightness (0 to 1) for lighter, darker, lightest, darkest. share is percent of the drawing. lit: its light side faces the lamp.

```
expect PART RELATION [than PART] [by N]    ·    expect PART share|width|height LO..HI    ·    expect drop N    ·    expect clear
```

Example:

```
expect hat wider than head by 1.2
expect hair darker than face by 0.15
expect eyes share 2..6
expect lamp lightest
expect sword not touches face
```

### `note`

Attach a note to a node (shown in describe; useful memory across turns).

```
note NAME "text"
```

Example:

```
note hero.plume "tried darker red: too low contrast"
```

## Palette

### `palette`

Manage the semantic palette. Ramps are generated in OKLCH with hue shifting; index 0 is darkest. `palette add steel gold skin` adds ready-made 4-step material ramps (help materials). Giving an existing name again recolors it everywhere it is used. `palette grade` pulls every color's hue/chroma toward the scene's light (a warm sunset, a cold moon) so separately chosen ramps belong to one light — run it after defining the ramps.

```
palette add MATERIAL ... | palette use NAME | palette color NAME #hex [key=K] | palette ramp NAME base=#hex [steps=4] [hue_shift=16] [dl=0.12] [key=K] | palette ramp NAME #dark ... #light | palette set NAME #hex | palette grade color=#hex|C [amount=0.2] [except=[outline,...]] | palette remove NAME | palette show
```

| key | meaning |
|---|---|
| `colors=` | ramp: its steps written out, dark to light: [#hex,#hex,...] |
| `color=` | grade: the light color (#hex or a palette color) |
| `amount=` | grade: 0..0.8 how far hues move toward the light (default 0.2) |
| `except=` | grade: [groups] to leave as they are (outline, a lamp) |
| `base=` | base color of a ramp |
| `steps=` | number of ramp steps (2-12) |
| `hue_shift=` | degrees of hue rotation per step (lighter→warm, darker→cool); default 16, measured pro references use 13-43 |
| `dl=` | lightness change per step (OKLab L, default 0.12) |
| `key=` | explicit short key prefix for grids |
| `base_step=` | which step the base color sits at (default middle) |

Example:

```
palette ramp skin base=#d9a066 steps=4 hue_shift=10
palette color outline #1b1325
```

## Nodes

### `shape`

Create a shape node. KIND: rect, ellipse, blob, blobs, lathe, sweep, sketch, line, polygon, curve. Shapes rasterize pixel-perfect (symmetric ellipses, no doubled pixels in lines).

```
shape NAME KIND [size=WxH | w= h=] [fill=] [stroke=] [color=] [points=[...]] PLACEMENT
```

| key | meaning |
|---|---|
| `at=` | (x,y) top-left in canvas pixels; with inside=, fractional position (0..1, 0..1) within the free space |
| `anchor=` | point expression; the node's own `pin` point is placed there (e.g. canvas.bottom_center+(0,-2)) |
| `pin=` | which point of this node goes to anchor (top_left\|top_center\|top_right\|center_left\|center\|center_right\|bottom_left\|bottom_center\|bottom_right); defaults to the anchor's point name |
| `above=` | node name: place directly above it |
| `below=` | node name: place directly below it |
| `left_of=` | node name: place to its left |
| `right_of=` | node name: place to its right |
| `gap=` | pixels between this node and the above/below/left_of/right_of reference (default 0 = touching) |
| `align=` | start\|center\|end along the other axis for above/below/left_of/right_of (default center) |
| `inside=` | node name: place within it (use at=(fx,fy), default (0.5,0.5) = centered) |
| `center=` | node name: shorthand for inside=NODE at=(0.5,0.5) |
| `on=` | node name: stand on its top surface (the engine finds the surface under this node's footprint); at=fx (0..1) slides along it; sink=px |
| `embedded=` | node name: sit IN it — sunk to the lowest surface point under the footprint, the part below the surface hidden (houses on rock, posts in sand) |
| `sink=` | with on=/embedded=: extra pixels to sink into the surface (default on: 1, embedded: 1) |
| `offset=` | (dx,dy) extra shift applied after placement |
| `size=` | WxH, e.g. 10x8 (or use w= and h=) |
| `w=` | width (number or expression like head.w*1.3) |
| `h=` | height (number or expression) |
| `fill=` | palette color (key like s2, name like skin.2, ramp name for its base) |
| `stroke=` | palette color for a 1px inner border |
| `color=` | palette color for line/curve |
| `points=` | [(x,y), ...] for line/polygon/curve; node points allowed (hand.center) |
| `from=` | line start point |
| `to=` | line end point |
| `tension=` | curve tension 0..1 (0 = round, 1 = straight) |
| `closed=` | true to close a line into a loop |
| `seed=` | blob/edge: random seed (default from the name) |
| `lumps=` | blob: number of lumps on the upper rim (default 5) |
| `flat=` | blob: true cuts the bottom flat (clouds, mounds) |
| `profile=` | lathe: [(y,halfwidth), ...] from the top (y=0) down; symmetric with a regular taper, e.g. [(0,4),(36,7)] |
| `odd=` | lathe: true for an odd width (1px center column); default even |
| `smooth=` | lathe: true eases between profile points (bulges, bells) instead of straight tapers |
| `width=` | sweep: stroke width at each spine point, one value or [w1,w2,...] (tapers: [6,4,1]) |
| `rows=` | sketch: ["..##..", ".####.", ...] small ASCII silhouette (# filled, . empty), upscaled smoothly |
| `parts=` | blobs: [(x,y,r), (x,y,rx,ry), ...] circles/ellipses — in canvas pixels when the shape has no placement, else relative to its box — melted into one smooth form — creature bodies (chest + belly + haunch), heads (skull + snout + cheeks), mushrooms, slimes |
| `blend=` | blobs: how softly parts melt together, in px (default 3; 0 = plain union) |
| `scale=` | sketch: pixels per sketch cell (default 4) |
| `edge=` | carve an edge character: crag (angular rock), scallop (clouds, foliage), rough (worn, organic), smooth (rounded) |
| `edge_amount=` | edge: depth of the carving in px (default 2) |
| `edge_scale=` | edge: feature spacing in px (default 6) |
| `clean=` | contour cleanup: true (default for organic kinds), spurs (polygons: remove stray tip pixels), false |
| `carve=` | [node, ...] cut these nodes' silhouettes out of this shape (doorways, coves, bites) |
| `clip=` | node name: keep only the part of this shape inside that node's silhouette (windows, decals, stripes) |
| `layer=` | depth layer: sky \| far \| mid (default) \| near \| fore — drawing order across the scene |
| `behind=` | node name: always draw just behind it |
| `in_front_of=` | node name: always draw just in front of it |
| `lip=` | embedded: rows of overlap kept below the ground surface (default 1) |
| `note=` | free-text note stored on the node |
| `depth=` | inside a figure group: how far toward the viewer this part is, in steps (default 0; the near leg 2, the far leg -2, the head 1). Nearer parts cast shadow on farther ones and get a contact line along their edge |
| `decal=` | true: inside a figure, a marking on the part under it (shares its surface) rather than a form of its own; parts with clip= are decals automatically |
| `lit=` | false: a figure leaves this part's tones alone |
| `surface=` | inside a figure up to 48 px: how light behaves (matte, skin, metal, wet, gem, glass, glow) and what it is made of (folds, fur, feathers, scales, stone, cracks, wood, leaves, rough); both as wet:scales |
| `relief=` | inside a figure: round (default, inflated), slab (a plate with lit and shaded edges), flat (a plane: shields, signs), membrane (concave between its edges: wings, webbing) |
| `keep=` | true: the node's pixels are intended exactly as drawn; style cleanup never treats them as noise (automatic for nodes of 6 px or fewer) |

Flags: `touching`

Example:

```
shape head ellipse size=10x9 above=body touching fill=skin.2
shape sword line points=[(20,10),(26,4)] color=steel.3
```

### `feature`

Place a small feature drawn as pixel decisions, not geometry: eye (bead/round/slit/sclera/closed/sleepy/angry), nose (pad/nostrils/button), beak (hooked/cone/flat), mouth (line/smile/frown/open/fang/cat), brow (flat/angry/sad), cheek (blush), claws (short/long), sparkle (plus/star), flower (simple), rivet (round). at= is the feature's CENTER. Features draw on top of their group after it is shaded, read the pixels under them for relative tones (a sleepy lid is the skin a step darker, a blush mixes into the skin), put the eye glint on the side the light comes from, and are never cleaned away. Below ~8 px always use a feature instead of an ellipse or polygon.

```
feature NAME KIND [style=] size=N at=(x,y) [look=] [facing=left|right|front] [pair=(x,y)] [view=front|three_quarter] [color=]
```

| key | meaning |
|---|---|
| `style=` | the feature's style (see the summary); default eye=bead nose=pad beak=cone mouth=line |
| `size=` | size in px: an eye's width, a mouth's width, a beak's length (1..32; most features are 2..8) |
| `at=` | (x,y) the feature's CENTER in canvas pixels |
| `offset=` | (dx,dy) nudge |
| `look=` | where the pupil looks: center, left, right, up, down, up_left, up_right, down_left, down_right (default: the facing direction) |
| `facing=` | left\|right\|front: which way the head faces; side beaks and noses point that way (default front) |
| `view=` | front\|three_quarter: with pair=, the eye on the facing side is the far one and one pixel narrower |
| `pair=` | (x,y) center of the second of a pair (creates NAME2): eyes, brows, cheeks |
| `color=` | the feature's color: iris, beak, tongue, blush, petals, rivet (a ramp color; its neighbors give the light and dark sides) |
| `pupil=` | pupil color (default: outline) |
| `glint=` | glint color (default: shine / white / the lightest color) |
| `white=` | sclera and tooth color |
| `outline=` | outline color (default: the palette color named outline, else the darkest) |
| `center=` | flower center color |
| `light=` | where the light comes from (default: spec light, else top_left): the glint and lit side follow it |
| `note=` | free-text note |

Example:

```
feature eye eye style=round size=5 at=(44,20) pair=(52,20) color=amber look=right
feature beak beak style=hooked size=3 at=(48,26)
```

### `sprite`

THE tool for small art (8x8 to 64x64 items, characters, monsters, tiles): draw it as a map of MATERIALS, one letter per pixel, and the engine picks every tone. Each touching area of one letter is one form, lit as a rounded solid from the light; metal gets hard contrast, gems get facets, fire glows from inside, a form under another gets a shadow row, forms that would merge are separated, and an outline is added around the whole. Use two letters with the same color for two forms that touch (an arm over a body). MATERIAL is a palette ramp or color, a ramp step (cloth.1 = darker base), a #hex (makes a ramp around it), or a ready-made ramp (help materials). Add a finish to say how light behaves: b=#9fb0c4:metal (matte, skin, metal, wet, gem, glass, glow, flat), a surface for bigger forms (folds, fur, feathers, scales, stone, cracks, bricks, wood, leaves, rough), slab for flat plates, planes for faceted rock and armor, soft for a bulge that grows out of its neighbor, and +1/-1 for nearer/farther: c=#4a6a80:folds-1. Maps from 21 px up are lit as real volumes (help 32x32). Above about 32 px draw the map with contour lines instead of typing rows (help 64x64). A trailing ! means exactly this color, no lighting: eyes, shines, emblems (e=black.0! h=white.3!). # is the outline color for inner lines; . is empty. Leave 1 px free on every side for the outline (a 14x14 map in a 16x16 canvas); without a placement the sprite is centered. Running it again with the same name replaces the map.

```
sprite NAME [PLACEMENT] [mirror=even|odd] [light=top_left] [outline=dark|tinted|selective|none|COLOR] [row=N | add=true] [scale=2] LETTER=COLOR[:FINISH][:SURFACE][+DEPTH] ...
  ROW   (or drawing lines: LETTER path|poly|limb|oval|line|dot|spikes (x,y) ... [mirror] [on=LETTERS] [under]; -1 path ... places a shadow, +1 a light; join (x,y,r); stamp (x,y) + rows)
  ...
end
```

| key | meaning |
|---|---|
| `at=` | (x,y) top-left in canvas pixels; with inside=, fractional position (0..1, 0..1) within the free space |
| `anchor=` | point expression; the node's own `pin` point is placed there (e.g. canvas.bottom_center+(0,-2)) |
| `pin=` | which point of this node goes to anchor (top_left\|top_center\|top_right\|center_left\|center\|center_right\|bottom_left\|bottom_center\|bottom_right); defaults to the anchor's point name |
| `above=` | node name: place directly above it |
| `below=` | node name: place directly below it |
| `left_of=` | node name: place to its left |
| `right_of=` | node name: place to its right |
| `gap=` | pixels between this node and the above/below/left_of/right_of reference (default 0 = touching) |
| `align=` | start\|center\|end along the other axis for above/below/left_of/right_of (default center) |
| `inside=` | node name: place within it (use at=(fx,fy), default (0.5,0.5) = centered) |
| `center=` | node name: shorthand for inside=NODE at=(0.5,0.5) |
| `on=` | node name: stand on its top surface (the engine finds the surface under this node's footprint); at=fx (0..1) slides along it; sink=px |
| `embedded=` | node name: sit IN it — sunk to the lowest surface point under the footprint, the part below the surface hidden (houses on rock, posts in sand) |
| `sink=` | with on=/embedded=: extra pixels to sink into the surface (default on: 1, embedded: 1) |
| `offset=` | (dx,dy) extra shift applied after placement |
| `cell=` | (col,row): center it in that cell of a sprite sheet (16x16 cells, or spec cell=WxH) |
| `mirror=` | rows are the left half: even doubles the width (6 cells → 12), odd shares the middle column (6 → 11) |
| `light=` | light direction (default: spec light, else top_left) |
| `add=` | true: paint the drawing lines onto the sprite as it is, instead of starting over |
| `scale=` | 2 or 3: enlarge the map with smooth contours (write 32x32, get 64x64), then refine |
| `size=` | WxH of the map (drawing lines: default the whole canvas or cell) |
| `room=` | a rig: N or [left,top,right,bottom] pixels of space around the drawing for its poses; coordinates stay those of the drawing |
| `row=` | N: replace the rows from row N on (0 = top) and keep the rest of the drawing |
| `shading=` | auto (default): maps from 21 px up, or using surfaces, are lit as volumes; simple = the few-tone look of tiny sprites at any size; volume = force it |
| `outline=` | dark (default: palette color outline), tinted (each material's own darkest tone: softer), selective (dark, tinted on the lit side), none (tiles), or a color |
| `legend=` | [b=steel, e=black.0!] — the same as writing LETTER=MATERIAL on the line; needed for letters that are uppercase or symbols |
| `rows=` | the rows inline: ["..bb..", ...] instead of a block |
| `note=` | free-text note |

Flags: `touching`

Example:

```
sprite thing a=#8a5a9c b=#c8b060:metal x=#201828! mirror=even
  ..aa
  .aaa
  aaxa
  aaaa
  .bbb
end
```

### `sculpt`

Creatures and characters of 24 to 256 px, built in space and rendered as pixel art: say where hip, knee and wing tip ARE; the engine turns the body toward the viewer, foreshortens it, covers what is behind, lights it, darkens the creases and casts the shadow. x = forward (the nose), y = up (ground = 0), z = its own left; one unit is one pixel. The result is an ordinary sprite. A line `sculpt NAME yaw=70` without a block shows the same model from another side; add=true replaces the parts and joints you name and keeps the rest; pose and anim work on its joints. Read help sculpt first.

```
sculpt NAME [size=WxH] [yaw=35] [pitch=20] [face=left|right] [scale=1] [room=N] [shadow=COLOR|none] [ground=cut] [place=true] [player=WxH[xSTEP]] [join=true|small|false] [light=top_left] [outline=dark|tinted|selective|none|COLOR] [PLACEMENT] [hide=[NAMES]] [from=SCULPT group=NAME] [add=true] LETTER=COLOR[:FINISH][:SURFACE] ...
  group NAME [in=GROUP] [at=(x,y,z) turn=DEG | on= against= ...] [like=GROUP]   (help groups) · drop NAME
  joint NAME (x,y,z) [parent=JOINT] [mirror]   or   joint NAME parent=JOINT [down=N] [forward=N] [out=N] ... [between=A,B at=0..1]
  chain NAME (x,y,z) (x,y,z) ... n=N parent=JOINT [mirror] [ring=N axis=x|y|z arc=DEG vary=0..1 stagger=N]
  light key|fill|rim|lamp|sun color=COLOR [from=DIRECTION] [at=JOINT] [reach=N] [power=N] [beam=0..1] [through=WINDOW to=NAME.top]
  part NAME [at=(x,y,z) turn=DEG like=PART]   or placed by relation: [against=WALL[,WALL]] [below=WINDOW] [beside=PART.left] [before=PART] [on=THING spot=(FORWARD,LEFT)] [along=N%] [gap=N] (help places)
  LETTER curtain on=WINDOW | beams on=NAME.front,left posts=N rails=N brace=up | fence on=GROUND from=DEG to=DEG | stairs on=DOOR | box on=NAME.top | window on=NAME.front spot=(ALONG,UP) (hw,hh); name=WORD on any line
  LETTER limb (x,y,z,r) (JOINT,r) (JOINT,dx,dy,dz,r) ... | ball (x,y,z,r|rx,ry,rz) | box (x,y,z,hx,hy,hz) | roof (x,y,z,hx,HEIGHT,hz) form=gable|hip|shed thick=N gable=LETTER | wall|curtain|cushion|stairs (x,y,z,hx,hy,hz) build=stone|brick|boards holes=[(ALONG,BOTTOM,HALF_WIDTH,HEIGHT,FORM),..] | column (x,y,z,R,H) | window|door|vent|tiles (x,y,z,hw,hh) dir=(x,y,z) | dial|wheel (x,y,z,R,H) | any line: row=NxM by=(x,y,z) up=(x,y,z) skip=[..] | sheet (points) | lathe (JOINT) profile=[(r,h),...] | panel (JOINT) shape=[(a,b),...] | strap (points) | wear (JOINT) (JOINT) arc=A,B span=LOW,HIGH | spikes (x,y,z,length) ... | digits (x,y,z,r) n=4 len=4 claw=LETTER | coat [(x,y,z,r) ...] on=LETTERS len=4 w=1 step=3 form=hair|plate|bump | shell (x,y,z,rx,ry,rz) on=LETTERS thick=N trim=LETTER bands=N | fan (x,y,z,length) ... n=N dir= to= | branch (x,y,z,r) ... n=N len=N dir= | wing (JOINT) (JOINT) ... form=feather|membrane len=N n=N cover= bone= tip= | blade (points) w=N form=leaf|spade|arrow|fin|sword | cloth (x,y,z,halfwidth) ... folds=N trim=LETTER | hand (x,y,z,r) dir= grip=0..1 | foot (x,y,z,r) len=N sole=LETTER | body (REAR,R) (CHEST,R) [(NECK,R)] | flesh (JOINT,R) (JOINT,R) ... | eye (PLACE,R) iris=LETTER pupil=LETTER lid=LETTER open=0..1 slant=DEG | bone (p,R) (p,R) | ribs (p,R) (p,R) n=N | mold (PLACE,R) by=N (help anatomy) | muscle (PLACE) (PLACE) r=N peak=0..1 w=N | groove (points) deep=N | ridge (points) | foliage (PLACE,r) form=leaf|needle|drop tip=LETTER | cover (PLACE,r) form=moss|grass|hang | roots (PLACE,r) n=N len=N | paw (JOINT,r) form=toes|pad|hoof claw=LETTER | ear (PLACE) len=N cup=LETTER | dot (x,y,z) | line (points)   ragged=N lets an outline wander   any point may be ON the skin: (JOINT@front+up30+lift1,r), or between joints: (A:B:0.4,r)   [at=JOINT] [mirror] [blend=N] [tilt=(swing,out,twist)] [cut] [paint]
end
```

| key | meaning |
|---|---|
| `at=` | (x,y) top-left in canvas pixels; with inside=, fractional position (0..1, 0..1) within the free space |
| `anchor=` | point expression; the node's own `pin` point is placed there (e.g. canvas.bottom_center+(0,-2)) |
| `pin=` | which point of this node goes to anchor (top_left\|top_center\|top_right\|center_left\|center\|center_right\|bottom_left\|bottom_center\|bottom_right); defaults to the anchor's point name |
| `above=` | node name: place directly above it |
| `below=` | node name: place directly below it |
| `left_of=` | node name: place to its left |
| `right_of=` | node name: place to its right |
| `gap=` | pixels between this node and the above/below/left_of/right_of reference (default 0 = touching) |
| `align=` | start\|center\|end along the other axis for above/below/left_of/right_of (default center) |
| `inside=` | node name: place within it (use at=(fx,fy), default (0.5,0.5) = centered) |
| `center=` | node name: shorthand for inside=NODE at=(0.5,0.5) |
| `on=` | node name: stand on its top surface (the engine finds the surface under this node's footprint); at=fx (0..1) slides along it; sink=px |
| `embedded=` | node name: sit IN it — sunk to the lowest surface point under the footprint, the part below the surface hidden (houses on rock, posts in sand) |
| `sink=` | with on=/embedded=: extra pixels to sink into the surface (default on: 1, embedded: 1) |
| `offset=` | (dx,dy) extra shift applied after placement |
| `size=` | WxH of the picture (default: the canvas) |
| `yaw=` | how far the nose turns from the side view toward the viewer: 0 side, 35 three-quarter (default), 90 front, 180 other side; negative = seen from behind |
| `pitch=` | how far the camera looks down: 0 level, 20 (default), 60 steep top-down; negative = seen from below (what flies, hangs, swims above, or towers over the viewer) |
| `face=` | left (default) or right |
| `scale=` | pixels per unit |
| `place=` | true: lit as a room, building or land (lamps throw shadows, corners gather shade); comes by itself with wall, stairs, column, curtain or light sun |
| `player=` | WIDTHxHEIGHT[xSTEP] of the player's collision body in units: from then on gaps and doorways too tight to pass are reported (measure what=ways); none ends that |
| `join=` | small (default): a piece that stands a little off what holds it is drawn up to it, a post or rope that ends short goes on, and the receipt says so. true: all that hangs in the air, however far. false: nothing is moved. For one line or part: the words join, reach, float (help join) |
| `room=` | free pixels under the lowest point (default 1): space for a lunge or a blow |
| `shadow=` | COLOR of the shadow on the ground (default none) |
| `ground=` | cut: nothing below y=0 is drawn, so a body can rise out of the ground; none ends that |
| `light=` | light direction (default: spec light, else top_left) |
| `add=` | true: replace only the parts and joints given here |
| `outline=` | as for sprite (default dark) |
| `hide=` | [NAMES] parts and groups that are kept but not drawn: an open chest without its lid, a figure without its helmet; none shows all |
| `from=` | another sculpt to take a group out of, with group= |
| `group=` | the group (or part) that from= takes: it becomes a sculpt of its own, with its materials |
| `note=` | free-text note |
| `layer=` | scene layer |
| `behind=` | draw behind this node |
| `in_front_of=` | draw in front of this node |

Flags: `touching`

Example:

```
sculpt thing size=48x48 a=#8a5a9c b=#c8b060:metal x=#201828!
  joint base (0,10,0)
  joint arm (4,16,6) parent=base mirror
  part bulk
    a ball (0,14,0,9,8,7)
    a limb (arm,3) (arm,6,-6,2,2)
    b box (0,24,0,4,2,4) tilt=10
    x dot (8,16,3) mirror
end
```

### `portrait`

The head and shoulders of a character, 32 to 192 px high, best at 48x48 shown 3 or 4 times as large: dialog portraits, character cards, avatars. A skull with a face that turns, features set pixel by pixel, hair in locks, clothes in layers, one light with its shadows, and moods that move brows, lids, cheeks and mouth. A line `portrait NAME mood=anger` without a block gives the same person another face; add=true replaces the forms of the same kind and letter. Read help portrait first.

```
portrait NAME [size=WxH] [head=PX] [at=(x,y)] [turn=(yaw,pitch,roll)] [body=DEG] [mood=NAME[:AMOUNT][+NAME:AMOUNT...]] [gaze=(x,y)] [moods=NAME,NAME,...] [talk=true] [style=modeled|drawn] [light=top_left] [rim=0..1] [outline=dark|tinted|selective|none|COLOR] [PLACEMENT] [add=true] LETTER=COLOR[:FINISH][:SURFACE] ...
  LETTER FORM (points) key=value ...    (the forms: help portrait)
end
```

| key | meaning |
|---|---|
| `at=` | (x,y) where the point between the eyes sits when the head looks straight ahead (default the middle, 0.49 of the height) |
| `anchor=` | point expression; the node's own `pin` point is placed there (e.g. canvas.bottom_center+(0,-2)) |
| `pin=` | which point of this node goes to anchor (top_left\|top_center\|top_right\|center_left\|center\|center_right\|bottom_left\|bottom_center\|bottom_right); defaults to the anchor's point name |
| `above=` | node name: place directly above it |
| `below=` | node name: place directly below it |
| `left_of=` | node name: place to its left |
| `right_of=` | node name: place to its right |
| `gap=` | pixels between this node and the above/below/left_of/right_of reference (default 0 = touching) |
| `align=` | start\|center\|end along the other axis for above/below/left_of/right_of (default center) |
| `inside=` | node name: place within it (use at=(fx,fy), default (0.5,0.5) = centered) |
| `center=` | node name: shorthand for inside=NODE at=(0.5,0.5) |
| `on=` | node name: stand on its top surface (the engine finds the surface under this node's footprint); at=fx (0..1) slides along it; sink=px |
| `embedded=` | node name: sit IN it — sunk to the lowest surface point under the footprint, the part below the surface hidden (houses on rock, posts in sand) |
| `sink=` | with on=/embedded=: extra pixels to sink into the surface (default on: 1, embedded: 1) |
| `offset=` | nudge (dx,dy) |
| `size=` | WxH of the picture (default: the canvas) |
| `fit=` | true (default): a small head moves down and shrinks a little when a tall hat or hair would be cut off at the top; false keeps it as written |
| `style=` | modeled (default): a head built in space and lit; drawn: a flat cartoon head with very large eyes, only when that is asked for |
| `ink=` | modeled only. 1 (default): drawn, with dark contours between forms and flat tones; 0: painted, soft tones and no lines |
| `head=` | height of the head from crown to chin in pixels (default 0.86 of the height up to 60 px, 0.6 above; heads up to 52 px get the finish of small sprites) |
| `turn=` | (yaw,pitch,roll) of the head in degrees: + turns it to the right of the picture, lifts the chin, tips it to the right (default (24,0,0)) |
| `body=` | how far the shoulders turn (default half the yaw) |
| `mood=` | one or more of calm, joy, laugh, smug, sad, worry, fear, surprise, anger, rage, disgust, tired, pain, thinking, blink, talk, talk2, or a single movement: smile, open, teeth, browIn, browOut, knit, lid, squint, wide, gx, gy, tilt, nod, sneer; joined with +, each with :amount |
| `moods=` | a list of faces that export and view kind=moods show: calm,joy,anger:0.6,sad+gx:1; none ends it |
| `talk=` | true: every face of moods= also gets frames for speaking and blinking on export |
| `gaze=` | (x,y) from -1 to 1: where the eyes look |
| `light=` | where the lamp stands: a direction, or (x,y,z) |
| `rim=` | light from behind on the shaded side, 0 to 1 (default 0) |
| `outline=` | as for sprite (default dark; tinted for heads up to 52 px) |
| `add=` | true: keep the forms not given here |
| `note=` | free-text note |
| `layer=` | scene layer |
| `behind=` | draw behind this node |
| `in_front_of=` | draw in front of this node |

Flags: `touching`

Example:

```
portrait thing size=64x80 s=#a87050:skin k=#201820 w=#e0dcd0 r=#5a6a80
  s face
  k eyes white=w
  r garment
end
```

### `fx`

An effect that moves by itself and loops without a seam: fire (tongues that bend and let go of licks), jet (a stream that opens into a cone: breath, steam, a hose), smoke (lit puffs), sparks (thrown, falling, cooling), bolt (lightning that strikes anew), burst (an explosion, plays once), fall (rain, snow, ash, leaves; tiles in both directions). It draws in the flat steps of one ramp. follow= hangs it on a joint, so a torch burns in a moving hand and breath leaves a turning head. It burns along in every animation of the picture; alone its animation is called loop. A glow or point light with source=NAME flickers with it. A second fx in another color behind or in front makes it richer.

```
fx NAME fire|jet|smoke|sparks|bolt|burst|fall size=WxH color=#hex|RAMP|[#dark,...,#light] [dir=90] [n=N] [sway=1] [len=N] [speed=1] [frames=N] [fps=12] [seed=N] [follow=SCULPT.JOINT] [offset=(dx,dy)] [start=FRAME] [stop=FRAME] [PLACEMENT]
```

| key | meaning |
|---|---|
| `at=` | (x,y) top-left in canvas pixels; with inside=, fractional position (0..1, 0..1) within the free space |
| `anchor=` | point expression; the node's own `pin` point is placed there (e.g. canvas.bottom_center+(0,-2)) |
| `pin=` | which point of this node goes to anchor (top_left\|top_center\|top_right\|center_left\|center\|center_right\|bottom_left\|bottom_center\|bottom_right); defaults to the anchor's point name |
| `above=` | node name: place directly above it |
| `below=` | node name: place directly below it |
| `left_of=` | node name: place to its left |
| `right_of=` | node name: place to its right |
| `gap=` | pixels between this node and the above/below/left_of/right_of reference (default 0 = touching) |
| `align=` | start\|center\|end along the other axis for above/below/left_of/right_of (default center) |
| `inside=` | node name: place within it (use at=(fx,fy), default (0.5,0.5) = centered) |
| `center=` | node name: shorthand for inside=NODE at=(0.5,0.5) |
| `on=` | node name: stand on its top surface (the engine finds the surface under this node's footprint); at=fx (0..1) slides along it; sink=px |
| `embedded=` | node name: sit IN it — sunk to the lowest surface point under the footprint, the part below the surface hidden (houses on rock, posts in sand) |
| `sink=` | with on=/embedded=: extra pixels to sink into the surface (default on: 1, embedded: 1) |
| `offset=` | (dx,dy) in pixels from that joint |
| `size=` | WxH of its box |
| `color=` | its color (five steps are made), a palette ramp, or a list from dark to light |
| `dir=` | where it goes, in degrees: 90 up (default), 0 right, 180 left, 270 down (default for fall) |
| `n=` | tongues (3), clouds of a jet (12), puffs (7), sparks (14), side branches (3), balls (9), drops (24) |
| `sway=` | restlessness 0 to 2 (default 1) |
| `len=` | sparks and drops: length in px; bolt: width |
| `speed=` | whole number: how often it repeats inside its loop |
| `frames=` | 2 to 64 (default 12; burst 10) |
| `fps=` | default 12 |
| `seed=` | another one of its kind |
| `follow=` | SCULPT.JOINT |
| `start=` | in the animation of a sculpt or rig: the frame at which it begins (a jet reaches out, a burst goes off) |
| `stop=` | the frame at which it is turned off; what is in the air flies on |
| `layer=` | scene layer |
| `behind=` | draw behind this node |
| `in_front_of=` | draw in front of this node |
| `note=` | free-text note |

Example:

```
fx flame fire size=24x32 color=#ff7a20 n=3
```

### `pixels`

Create an empty pixel-layer node to paint into with grid/set/draw (in=NAME).

```
pixels NAME size=WxH PLACEMENT
```

| key | meaning |
|---|---|
| `at=` | (x,y) top-left in canvas pixels; with inside=, fractional position (0..1, 0..1) within the free space |
| `anchor=` | point expression; the node's own `pin` point is placed there (e.g. canvas.bottom_center+(0,-2)) |
| `pin=` | which point of this node goes to anchor (top_left\|top_center\|top_right\|center_left\|center\|center_right\|bottom_left\|bottom_center\|bottom_right); defaults to the anchor's point name |
| `above=` | node name: place directly above it |
| `below=` | node name: place directly below it |
| `left_of=` | node name: place to its left |
| `right_of=` | node name: place to its right |
| `gap=` | pixels between this node and the above/below/left_of/right_of reference (default 0 = touching) |
| `align=` | start\|center\|end along the other axis for above/below/left_of/right_of (default center) |
| `inside=` | node name: place within it (use at=(fx,fy), default (0.5,0.5) = centered) |
| `center=` | node name: shorthand for inside=NODE at=(0.5,0.5) |
| `on=` | node name: stand on its top surface (the engine finds the surface under this node's footprint); at=fx (0..1) slides along it; sink=px |
| `embedded=` | node name: sit IN it — sunk to the lowest surface point under the footprint, the part below the surface hidden (houses on rock, posts in sand) |
| `sink=` | with on=/embedded=: extra pixels to sink into the surface (default on: 1, embedded: 1) |
| `offset=` | (dx,dy) extra shift applied after placement |
| `size=` | WxH |
| `w=` | width |
| `h=` | height |
| `note=` | free-text note |

Flags: `touching`

Example:

```
pixels emblem size=5x5 inside=shield
```

### `import`

Load a PNG as a pixels node you can inspect, lint, analyze and edit. Undoes integer upscaling (scale=auto), and either adds the image's colors as hue-named ramps sorted dark→light (palette=extract) or snaps them to the current palette (palette=map). `fit` resizes the canvas to the image.

```
import NAME file=PATH.png [palette=extract|map] [max_colors=48] [scale=auto|N] [at=(x,y)] [fit]
```

| key | meaning |
|---|---|
| `file=` | path to a PNG |
| `palette=` | extract (default) or map |
| `max_colors=` | cap for extracted colors (k-means in OKLab beyond it) |
| `scale=` | auto (detect upscaling), or an integer downscale factor |
| `at=` | top-left (x,y), default (0,0) |
| `alpha=` | alpha threshold 0-255 (default 128) |

Flags: `fit`

Example:

```
import ref file=refs/tree.png palette=extract fit
```

### `group`

Create a group (or re-open an existing one) and run the enclosed commands inside it. A group's box is the union of its children; effects on a group (outline, shade) treat the parts as one form.

```
group NAME
  ...commands...
end
```

| key | meaning |
|---|---|
| `note=` | free-text note |
| `layer=` | depth layer: sky \| far \| mid (default) \| near \| fore |
| `behind=` | node name: always draw just behind it |
| `in_front_of=` | node name: always draw just in front of it |

Example:

```
group hero
  shape body rect size=10x12 anchor=canvas.bottom_center+(0,-2) fill=cloth.2
end
```

### `make`

Generate an organic object as a group of ordinary, editable parts: tree (flared trunk forking into branches, each carrying its own scalloped leaf clump with foliage texture; gaps between clumps read as dark pockets), pine (tiered lathe cone), bush, rock (angular facets, crag edge, rock texture), cloud (a row of puffs), cloudbank (a big cumulus mass: back row a step darker, front puffs, flat base), cactus (saguaro: ribbed column with bent arms; leaf= is its green), mountains (a range; each peak split into a lit face and a shadow face along a jagged ridge, crag edges; stone=), mesa (flat-topped butte with a lit cap, strata and a talus apron; stone=), sheep (level of detail by size: under 16 px wide just a wool blob, raised dark head, ear pixel and stick legs; 16–40 px adds a lumpy scalloped fleece, skull+snout head, bead eye, far legs a step darker; over 40 px adds wool curl marks; fill= wool, wood= face/legs; lean<0 faces left). Each seed gives a different, natural silhouette — use this instead of writing organic outlines as coordinates. on=GROUND sets the object on the ground's top surface once (at=fx along it). Rendering follows the scene style.

```
make NAME tree|pine|bush|rock|cloud|cloudbank|cactus|mountains|mesa|sheep size=WxH (at=(x,y) | on=GROUND [at=fx] [sink=1]) [leaf=C] [wood=C] [stone=C] [fill=C] [lean=-1..1] [seed=N] [light=DIR]
```

| key | meaning |
|---|---|
| `size=` | WxH of the whole object |
| `at=` | (x,y) top-left; with on=, a fraction 0..1 along the ground |
| `on=` | ground node to stand on (placed once at creation) |
| `sink=` | with on=: px sunk into the ground (default 1) |
| `leaf=` | foliage ramp/color (tree, pine, bush) |
| `wood=` | trunk ramp/color |
| `stone=` | rock ramp/color (rock, mountains, mesa; use a mid step so the lit face can be one step up) |
| `fill=` | cloud color (cloudbank: a light step; its flat belly uses one step down); mountains: snow color (optional: adds snow above a ragged snowline) |
| `lean=` | -1..1 lean (tree) |
| `seed=` | variation seed (default from the name) |
| `light=` | light direction (default spec light) |

Example:

```
make oak tree size=28x34 on=hill at=0.3 leaf=leaf wood=wood
make boulder rock size=24x14 at=(90,80) stone=rock
```

### `mirror`

Create a live mirrored copy of SOURCE (shape, pixels or group) reflected across a node's center line or a coordinate. Edit SOURCE to change both; edits on the mirror stay on the mirror.

```
mirror NAME SOURCE [across=NODE|EXPR] [axis=vertical|horizontal]
```

| key | meaning |
|---|---|
| `across=` | node (its center line) or number/expression for the axis position |
| `axis=` | vertical (left↔right, default) or horizontal (top↔bottom) |

Example:

```
mirror eye_r eye_l across=head
```

### `copy`

Make an independent copy of a node (or whole group, effects and hand edits included), optionally somewhere else and in other colors: item tiers, monster variants, team colors, animation frames to edit. recolor swaps palette groups step for step (recolor=[steel=gold]). Unlike mirror, later edits to the source don't change the copy.

```
copy NAME SOURCE [at=(x,y) | by=(dx,dy) | cell=(col,row)] [recolor=[from=to, ...]]
```

| key | meaning |
|---|---|
| `at=` | (x,y): top-left of the copy |
| `by=` | (dx,dy): shift from the source |
| `cell=` | (col,row): center it in that cell of a sprite sheet |
| `recolor=` | [old=new, ...] palette ramps/colors to swap; a material preset is added by itself |

Example:

```
copy sword2 sword by=(16,0) recolor=[steel=gold, leather=red]
```

### `edit`

Change a node's size, colors, points or placement. Giving any placement key replaces the whole placement.

```
edit NAME key=value ...
```

| key | meaning |
|---|---|
| `style=` | the feature's style (see the summary); default eye=bead nose=pad beak=cone mouth=line |
| `size=` | WxH, e.g. 10x8 (or use w= and h=) |
| `at=` | (x,y) top-left in canvas pixels; with inside=, fractional position (0..1, 0..1) within the free space |
| `offset=` | (dx,dy) extra shift applied after placement |
| `look=` | where the pupil looks: center, left, right, up, down, up_left, up_right, down_left, down_right (default: the facing direction) |
| `facing=` | left\|right\|front: which way the head faces; side beaks and noses point that way (default front) |
| `view=` | front\|three_quarter: with pair=, the eye on the facing side is the far one and one pixel narrower |
| `pair=` | (x,y) center of the second of a pair (creates NAME2): eyes, brows, cheeks |
| `color=` | palette color for line/curve |
| `pupil=` | pupil color (default: outline) |
| `glint=` | glint color (default: shine / white / the lightest color) |
| `white=` | sclera and tooth color |
| `outline=` | outline color (default: the palette color named outline, else the darkest) |
| `center=` | node name: shorthand for inside=NODE at=(0.5,0.5) |
| `light=` | where the light comes from (default: spec light, else top_left): the glint and lit side follow it |
| `note=` | free-text note stored on the node |
| `anchor=` | point expression; the node's own `pin` point is placed there (e.g. canvas.bottom_center+(0,-2)) |
| `pin=` | which point of this node goes to anchor (top_left\|top_center\|top_right\|center_left\|center\|center_right\|bottom_left\|bottom_center\|bottom_right); defaults to the anchor's point name |
| `above=` | node name: place directly above it |
| `below=` | node name: place directly below it |
| `left_of=` | node name: place to its left |
| `right_of=` | node name: place to its right |
| `gap=` | pixels between this node and the above/below/left_of/right_of reference (default 0 = touching) |
| `align=` | start\|center\|end along the other axis for above/below/left_of/right_of (default center) |
| `inside=` | node name: place within it (use at=(fx,fy), default (0.5,0.5) = centered) |
| `on=` | node name: stand on its top surface (the engine finds the surface under this node's footprint); at=fx (0..1) slides along it; sink=px |
| `embedded=` | node name: sit IN it — sunk to the lowest surface point under the footprint, the part below the surface hidden (houses on rock, posts in sand) |
| `sink=` | with on=/embedded=: extra pixels to sink into the surface (default on: 1, embedded: 1) |
| `w=` | width (number or expression like head.w*1.3) |
| `h=` | height (number or expression) |
| `fill=` | palette color (key like s2, name like skin.2, ramp name for its base) |
| `stroke=` | palette color for a 1px inner border |
| `points=` | [(x,y), ...] for line/polygon/curve; node points allowed (hand.center) |
| `from=` | line start point |
| `to=` | line end point |
| `tension=` | curve tension 0..1 (0 = round, 1 = straight) |
| `closed=` | true to close a line into a loop |
| `seed=` | blob/edge: random seed (default from the name) |
| `lumps=` | blob: number of lumps on the upper rim (default 5) |
| `flat=` | blob: true cuts the bottom flat (clouds, mounds) |
| `profile=` | lathe: [(y,halfwidth), ...] from the top (y=0) down; symmetric with a regular taper, e.g. [(0,4),(36,7)] |
| `odd=` | lathe: true for an odd width (1px center column); default even |
| `smooth=` | lathe: true eases between profile points (bulges, bells) instead of straight tapers |
| `width=` | sweep: stroke width at each spine point, one value or [w1,w2,...] (tapers: [6,4,1]) |
| `rows=` | sketch: ["..##..", ".####.", ...] small ASCII silhouette (# filled, . empty), upscaled smoothly |
| `parts=` | blobs: [(x,y,r), (x,y,rx,ry), ...] circles/ellipses — in canvas pixels when the shape has no placement, else relative to its box — melted into one smooth form — creature bodies (chest + belly + haunch), heads (skull + snout + cheeks), mushrooms, slimes |
| `blend=` | blobs: how softly parts melt together, in px (default 3; 0 = plain union) |
| `scale=` | sketch: pixels per sketch cell (default 4) |
| `edge=` | carve an edge character: crag (angular rock), scallop (clouds, foliage), rough (worn, organic), smooth (rounded) |
| `edge_amount=` | edge: depth of the carving in px (default 2) |
| `edge_scale=` | edge: feature spacing in px (default 6) |
| `clean=` | contour cleanup: true (default for organic kinds), spurs (polygons: remove stray tip pixels), false |
| `carve=` | [node, ...] cut these nodes' silhouettes out of this shape (doorways, coves, bites) |
| `clip=` | node name: keep only the part of this shape inside that node's silhouette (windows, decals, stripes) |
| `layer=` | depth layer: sky \| far \| mid (default) \| near \| fore — drawing order across the scene |
| `behind=` | node name: always draw just behind it |
| `in_front_of=` | node name: always draw just in front of it |
| `lip=` | embedded: rows of overlap kept below the ground surface (default 1) |
| `depth=` | inside a figure group: how far toward the viewer this part is, in steps (default 0; the near leg 2, the far leg -2, the head 1). Nearer parts cast shadow on farther ones and get a contact line along their edge |
| `decal=` | true: inside a figure, a marking on the part under it (shares its surface) rather than a form of its own; parts with clip= are decals automatically |
| `lit=` | false: a figure leaves this part's tones alone |
| `surface=` | inside a figure up to 48 px: how light behaves (matte, skin, metal, wet, gem, glass, glow) and what it is made of (folds, fur, feathers, scales, stone, cracks, wood, leaves, rough); both as wet:scales |
| `relief=` | inside a figure: round (default, inflated), slab (a plate with lit and shaded edges), flat (a plane: shields, signs), membrane (concave between its edges: wings, webbing) |
| `keep=` | true: the node's pixels are intended exactly as drawn; style cleanup never treats them as noise (automatic for nodes of 6 px or fewer) |
| `x=` | left edge in canvas pixels (y= the top edge) |
| `y=` | top edge in canvas pixels |
| `recolor=` | [steel=gold, red=blue]: swap palette groups in this node, its children and their effects |
| `source=` | mirror source |
| `across=` | mirror axis |
| `axis=` | mirror axis direction |

Flags: `touching`

Example:

```
edit head size=11x9 fill=skin.3
edit hat above=head gap=0 align=start
```

### `move`

Shift a node. For a group, the shift is applied to the children that aren't placed relative to siblings, so internal relations stay intact.

```
move NAME by=(dx,dy) | move NAME at=(x,y)
```

| key | meaning |
|---|---|
| `by=` | (dx,dy) in pixels, relative |
| `at=` | (x,y): move its top-left corner there |

Example:

```
move hero by=(2,0)
```

### `delete`

Delete a node (and its children). Refuses if other nodes reference it, unless force=true.

```
delete NAME [NAME ...] [force=true]
```

| key | meaning |
|---|---|
| `force=` | true to delete even if referenced |

Example:

```
delete hat
```

### `order`

Change drawing order among siblings (later = drawn on top).

```
order NAME front|back|forward|backward | order NAME above=OTHER | order NAME below=OTHER
```

| key | meaning |
|---|---|
| `above=` | sibling to draw just above |
| `below=` | sibling to draw just below |

Example:

```
order sword front
```

### `hide`

Hide a node (kept, not rendered).

```
hide NAME
```

Example:

```
hide hat
```

### `show`

Show a hidden node.

```
show NAME
```

Example:

```
show hat
```

## Rigs

### `pose`

Pose a rigged sprite (help rig) or a sculpt (there angles are JOINT=SWING or (swing,out,twist) and points (x,y,z): help sculpt) and show it. For rigs: Everything is measured from the drawing: BONE=30 turns it 30 degrees clockwise and takes its children along; .len foreshortens (0.7 = pointing toward or away from the viewer); .move shifts the joint; .to=(x,y) puts the bone's tip on a point (in the drawing's coordinates) by bending it and its parent (hands on things, feet on the ground), .flip=1 bends that elbow or knee the other way; .hold keeps an angle whatever the parents do (a foot stays flat: .hold=0); .turn=(right,up) turns what the bone carries on its axis by degrees, up to about 35: eyes, nose and markings slide over the round of the head while its outline stays; PART.z= restacks; hide=/show= swap drawn alternatives (an open and a closed hand); turn= slides parts sideways by their depth, a small turn of the whole body. `pose SPRITE NAME` shows a pose again, `pose SPRITE rest` the drawing.

```
pose SPRITE NAME [from=POSE] [BONE=ANGLE] [BONE.len=0.8] [BONE.move=(dx,dy)] [BONE.to=(x,y)] [BONE.flip=1] [BONE.hold=0] [BONE.turn=(20,0)] [PART.z=N] [hide=[parts]] [show=[parts]] [turn=(dx,dy)]
```

| key | meaning |
|---|---|
| `from=` | start from this pose instead of the drawing |
| `hide=` | [parts] not drawn |
| `show=` | [parts] drawn though marked off |
| `turn=` | (dx,dy): parts of depth 3 slide this far, depth -3 the other way |

Example:

```
pose beast crouch spine=12 leg_a.to=(20,55) neck=-10
pose beast crouch
```

### `anim`

Animate a rigged sprite or a sculpt (help sculpt: also swap, spin, waves with amp=(swing,out,twist)): poses at key frames, the engine draws the frames between them (every one drawn and lit fresh, light and feet stay put). A key names a pose, or `rest`, plus changes. A key may also be a moment of another animation (walk@3). ease=snap holds the key until the next one, linear moves evenly; the default slows down at the extremes. swap=[a:b] exchanges two bones, so the second half of a cycle is the first with the limbs traded. wave swings a chain of bones (tail, hair, cloak, breath with move=), each a bit later than the one before; lag makes bones arrive late. View kind=anim shows the frames, export anim=NAME writes a GIF or a sheet. `anim SPRITE NAME` followed by `end` alone deletes it.

```
anim SPRITE NAME frames=N [fps=10] [mode=loop|once|pingpong]
  FRAME POSE [BONE=ANGLE ...] [ease=NAME] [hold=N] [swap=[a:b,...]]
  wave [bones] amp=DEG [move=(dx,dy)] [lag=0.1] [cycles=1] [phase=0]
  lag [bones] by=FRAMES
  tween [NAMES] turn=|move=|size= [from] [start=F|after|with] [for=N] [ease=NAME] [stagger=N] [repeat=N] [yoyo]   (help motion)
  step|spring|delay|noise|pulse|flex|turn|drive|aim|hold|slide [joints] ...   (sculpts, help motion)
  lamp|light ...
end
```

| key | meaning |
|---|---|
| `frames=` | number of frames (2-64) |
| `fps=` | frames per second (default 10) |
| `mode=` | loop (default: the last frame leads back to the first), once, pingpong |

Example:

```
anim beast breathe frames=8 fps=8
  0 rest
  wave [spine] move=(0,1) amp=0
  wave [tail_a,tail_b] amp=9 lag=0.12
end
```

## Pixels

### `set`

Set individual pixels in canvas coordinates. Each edit is stored on the node that owns that pixel (or in=NODE) and moves with it. Use . to erase. Points may be expressions: (head.center_x,head.top)=o.

```
set (x,y)=COLOR ... [in=NODE]
```

| key | meaning |
|---|---|
| `in=` | store the edits on this node instead of the pixel's owner |

Example:

```
set (14,6)=s3 (15,6)=s3 (22,9)=.
```

### `grid`

Write a block of pixels. Cells are SPACE-SEPARATED palette keys (. = transparent, _ = keep existing). Rows may carry `y:` labels and a column ruler exactly as inspect_region prints them, so you can copy, edit and paste back. Every row must have the same number of cells.

```
grid [at=(x,y)] [in=NODE]
  ROW
  ...
end
```

| key | meaning |
|---|---|
| `at=` | (x,y) canvas position of the first cell (optional when rows have y: labels and a ruler line is present) |
| `in=` | store the edits on this node |

Example:

```
grid at=(12,6)
  o  s2 s2 o
  s2 s3 s3 s2
end
```

### `patch`

Hand-draw pixels ON a node, stored in the node's own coordinates so they move with it. Unlike grid, a patch is applied inside the node's rendering (stage=shade: after lighting and texture, before outlines; final: after outlines) and its cells may be RELATIVE: +1 / -1 / +2 / -2 move the pixel underneath along its ramp, so the patch follows relighting and recolors. Cells: _ keep, . erase, +N/-N relative, else a palette color. Rows may carry y: labels and a ruler as inspect_region prints them. Patch pixels are never touched by cleanup. Use it for the last 5%: eye shapes, a nostril, a claw, a crease, fixing a stair step.

```
patch NODE [at=(x,y)] [stage=shade|final]
  ROW
  ...
end
patch NODE off
```

| key | meaning |
|---|---|
| `at=` | (x,y) canvas position of the first cell (optional with y: labels + ruler) |
| `stage=` | shade (default) or final |

Example:

```
patch fox.head at=(43,19)
  _  o  o  _
  o  shine o  o
  -1 o  o  -1
end
```

### `draw`

Paint a pixel-perfect stroke as edits (not a node); rect fills and box outlines the rectangle between two corners. Use shapes for structure and draw for details like strands, cracks or highlights.

```
draw line|curve|rect|box points=[(x,y),...] color=C [in=NODE]
```

| key | meaning |
|---|---|
| `points=` | [(x,y), ...] |
| `color=` | palette color |
| `in=` | store edits on this node |
| `tension=` | curve tension 0..1 |

Example:

```
draw curve points=[(10,4),(12,2),(15,3)] color=hair.1
```

### `fill`

Flood-fill the 4-connected region of identical color containing (x,y), as edits.

```
fill at=(x,y) color=C [in=NODE]
```

| key | meaning |
|---|---|
| `at=` | (x,y) seed pixel |
| `color=` | palette color |
| `in=` | store edits on this node |

Example:

```
fill at=(16,20) color=cloth.1
```

### `clear`

Remove manual pixel edits from a node (all, or within a canvas region), revealing the procedural result again.

```
clear NAME [region=(x0,y0,x1,y1)]
```

| key | meaning |
|---|---|
| `region=` | (x0,y0)-(x1,y1) inclusive canvas rectangle, written as [(x0,y0),(x1,y1)] |

Example:

```
clear hero.head
```

## Effects

### `outline`

Attach a live outline effect. outer: 1px ring outside the form; inner: recolor the form's edge; selective: outer ring that uses a darker shade of the adjacent color on the lit side (sel-out); tinted: every edge pixel takes the darkest tone of the material it borders (soft, colorful). corners=true includes diagonal corner pixels (blockier).

```
outline NAME [color=C] [mode=outer|inner|selective|tinted] [corners=false] [light=top_left] | outline NAME off
```

| key | meaning |
|---|---|
| `color=` | outline color (default: the palette color outline; added if missing) |
| `mode=` | outer\|inner\|selective\|tinted (default from style: selective, else outer) |
| `corners=` | true to include diagonal corners |
| `light=` | light direction for selective mode |

Example:

```
outline hero color=outline mode=selective light=top_left
```

### `shade`

Attach a live first-pass shading effect that shifts ramp colors up/down their ramp by a form under a directional light. Pick the form per material — do NOT dome everything: dome for round soft forms (heads, fruit, cushions), cylinder for towers/trunks/masts/limbs, flat for planes, signs, buildings faces, backdrops (flat also exempts a part from its group's shading). Foliage and rock get their form from `texture` instead. Refine by hand afterwards; manual edits are never overwritten.

```
shade NAME [form=dome|cylinder|flat] [axis=vertical|horizontal] [light=top_left] [style=cel|soft] [scope=parts|whole] [strength=1] [highlight=true] [dither=false] | shade NAME off
```

| key | meaning |
|---|---|
| `tones=` | max tones (2..4; default: the style's) |
| `form=` | dome (default) \| cylinder \| flat |
| `axis=` | cylinder axis: vertical (default) or horizontal |
| `light=` | top_left\|top\|top_right\|left\|right\|bottom_*\|front or angle in degrees |
| `style=` | cel (crisper bands) or soft |
| `scope=` | on a group: parts (default; each child is its own form) or whole (the group is one form) |
| `strength=` | 0.1..3 (how strongly edges turn away) |
| `highlight=` | false to skip the highlight band |
| `dither=` | true: 50% checker bands at tone transitions; only on forms ≥12px thick (dither suits large, gradual areas) |

Example:

```
shade hero light=top_left style=cel
```

### `gradient`

Attach a linear ramp across a node (skies, water, backdrops, light falloff): ramp colors become the ramp step for their position, lightest on the `from` side. Default: clean bands, like professional skies (measured: flat sky colors, interest carried by cloud masses). dither= adds a SHORT seam at each step boundary — a few pixels, never half a band (full-band dithering is what fills a picture with 1px specks; critique measures it). Use instead of shade on flat backdrops.

```
gradient NAME [from=top] [wave=0] [dither=false|true|graded] [seam=3] [steps=LO..HI] [ease=1] | gradient NAME off
```

| key | meaning |
|---|---|
| `wave=` | 0..12 px: each band boundary wanders by its own smooth wave, so big skies/grounds read as streaks instead of ruler-straight stripes (2-4 suits a sky; 0 = straight) |
| `seam=` | with dither: seam height in px at each boundary (default 3, 1..8) |
| `from=` | side the light comes from: top\|bottom\|left\|right\|top_left\|... or degrees |
| `dither=` | false (default): clean bands; true: a 50% checker seam; graded: a 75/50/25% ordered seam |
| `steps=` | limit to ramp steps LO..HI, e.g. 1..3 |
| `ease=` | band spacing: 1 = equal bands (mechanical on big areas); 1.5-2.5 = bands get narrower away from `from`, like real sky falloff |

Example:

```
gradient sky from=bottom dither=true ease=1.8
```

### `aa`

Attach manual-style anti-aliasing: one in-between tone in the notch of each stepped color edge (slopes with runs ≥2; pure 1:1 diagonals are left crisp). Uses the middle ramp step between two tones of one ramp, or the palette color nearest the mix of two materials. inner (default) smooths edges between colors inside the form; outer smooths the silhouette against a known background color (against=). Applied after outline; hand edits are never changed.

```
aa NAME [edges=inner|outer|both] [against=COLOR] | aa NAME off
```

| key | meaning |
|---|---|
| `edges=` | inner (default), outer or both |
| `against=` | background color for outer AA (sprites on unknown backgrounds should not get outer AA) |

Example:

```
aa hero edges=inner
```

### `texture`

Attach a material texture built from deliberate clusters (never per-pixel noise), the way pixel artists render materials. foliage: rebuilds a canopy from overlapping lit leaf clumps with a scalloped silhouette and leaf ticks (replaces shading). rock: chiseled flat planes with cracks and pits (replaces shading). bricks/planks/shingles: courses, joints and grain on walls, boards, roofs. waves: crest and trough dashes with perspective (long in front, short at the horizon). craters: maria and lit-rim craters (moons, asteroids). grain: sparse 2-3px clusters (sand, dirt, plaster). grass: tufted blades growing out of the top edge. stars: varied stars over a sky (needs color=). cobble: rounded stones with recesses between them. tile=true makes the node's box one period of a SEAMLESS surface, with whole courses and evenly spread accents: use it for game tiles and any small (8-64 px) surface. Patterns shift tones relative to the current color, so they sit on top of a gradient or shade. Several kinds can stack on one node.

```
texture NAME kind=foliage|rock|bricks|planks|shingles|waves|craters|grain|grass|stars|cobble|checker [scale=N] [density=0.5] [seed=N] [light=…] [color=C] [tone=-1] [dir=horizontal|vertical] [tile=true] | texture NAME off [kind=K]
```

| key | meaning |
|---|---|
| `horizon=` | GROUND, FLOORS, CEILINGS seen at an angle (cobble, bricks, planks, checker): the canvas row where they would end, at eye height, above the node for a floor and below it for a ceiling. Courses get lower and joints run together toward it. Without it a floor looks like a wall |
| `vanish=` | with horizon=: the column where the joints meet (default: the middle) |
| `tones=` | max tones for this texture (default: the style's) |
| `kind=` | foliage \| rock \| bricks \| planks \| shingles \| waves \| craters \| grain \| grass \| stars \| cobble \| checker |
| `scale=` | feature size in px (default scales with style detail) (clump radius, facet size, course height, dash length, blade height) |
| `density=` | 0..1 how much detail (default 0.5) |
| `seed=` | random seed (default from the node name) |
| `light=` | light direction (default spec light) |
| `color=` | stars: star color (a ramp color: dim stars use one step darker) |
| `tone=` | grain: step offset of the clusters (-1 darker, 1 lighter) |
| `dir=` | planks: horizontal (default) or vertical boards |
| `tile=` | true: seamless; the node's box is one period (default true on canvases up to 48 px, and when spec tileable=true and the node covers the canvas) |

Example:

```
texture canopy kind=foliage scale=5
texture wall kind=bricks scale=4
texture sea kind=waves density=0.6
texture ground kind=cobble scale=5 tile=true
```

### `reflect`

Reflect another node in this node (water). mirror: a flipped copy about canvas row `line` (default: this node's top), rippled sideways and broken into lines; column: a broken column of horizontal dashes under the source, widening toward the viewer (moon, sun, lamps); wet: still water, wet stone and polished floors, in whole runs of the source's own colors, darker steps of its ramps. For the other two colors are the palette color nearest the mix of source and water, so reflections take the water's hue. Live: moving the source moves its reflection. source=scene reflects EVERY object in front of the water (except layer=sky and exclude=), each about its own waterline — where it stands in the water or on the ground it stands on — and only what is visible of it, so occlusion and layering carry into the reflection.

```
reflect NAME source=NODE|scene [exclude=[a,b]] [line=Y] [style=mirror|column|wet] [mix=0.5] [wobble=2] [gaps=0.3] [seed=N] | reflect NAME off [source=NODE]
```

| key | meaning |
|---|---|
| `exclude=` | with source=scene: [node, ...] to leave out (e.g. objects behind a sandbar) |
| `source=` | node to reflect, or scene for everything in front of the water |
| `line=` | waterline canvas row (default: top of this node) |
| `style=` | mirror (default), column or wet |
| `mix=` | 0..1 share of the water color (default 0.5; more = fainter) |
| `wobble=` | max sideways ripple in px (default 2) |
| `gaps=` | 0..1 share of rows that drop out (default 0.3) |
| `seed=` | random seed |

Example:

```
reflect sea source=lighthouse
reflect sea source=moon style=column mix=0.35
```

### `glow`

Light this node's tones up around another node: moonlight in the sky around the moon, a lamp's halo, window light spilling onto a wall or the ground. Shifts ramp colors up by up to `strength` steps at the source's center, falling to 0 at `radius`, with checker bands at the steps. Apply it to the BACKDROP, not the light source. mode=area lights the backdrop inside the source's silhouette instead (beams, light pools): draw the beam as a shape, hide it, and glow the backdrop with it.

```
glow NAME source=NODE [mode=radial|area] [radius=R] [strength=1] [color=C] [fade=top|bottom|left|right] | glow NAME off [source=NODE]
```

| key | meaning |
|---|---|
| `source=` | the light source node, or SCULPT.JOINT for a lamp that is part of a sculpt (or, for mode=area, the hidden shape of the light) |
| `mode=` | radial (default): falls off with distance; area: fills the source's silhouette |
| `radius=` | reach in px from the source's center (default 2x its size) |
| `strength=` | steps of brightening at the center (default 1); with color=, the mix amount 0.2..1 |
| `color=` | colored light: mix the backdrop toward this color (always landing on existing palette colors) instead of stepping its own ramp up — aurora, colored lanterns, a warm sun halo |
| `fade=` | mode=area: the light fades out toward this side of the source shape (aurora curtains: fade=top) |

Example:

```
glow sky source=moon radius=50 strength=2
glow sky source=curtain mode=area color=aurora.2 strength=0.8 fade=top
```

### `wrap`

Paint a band around a shape — stripes on a lighthouse, a belt, a gallery rail, the rings of a barrel — clipped to its silhouette, rows counted from the shape's top. The band follows the outline exactly (no stray pixels at tapered edges); curve=N sags it N px at the middle for a 3/4 view (default from style projection: front 0). Shading and texture run on top, so the band is shaded with the form.

```
wrap NAME rows=A..B color=C [curve=N] | wrap NAME off [rows=A..B]
```

| key | meaning |
|---|---|
| `rows=` | A..B rows from the top of the shape (inclusive) |
| `color=` | band color (a ramp color; shading shifts it) |
| `curve=` | sag in px at the middle (0 = straight) |

Example:

```
wrap tower rows=8..13 color=red.2
wrap barrel rows=2..3 color=iron.1 curve=1
```

### `contact`

Mark where this object meets the ground or water, under its actual visible foot: style=foam draws a broken foam line on the water (needs color=), shadow darkens the ground one step. Computed from the rendered scene, so it follows the object when it moves and never floats.

```
contact NAME on=GROUND [style=foam|shadow] [color=C] [size=2] [seed=N] | contact NAME off
```

| key | meaning |
|---|---|
| `on=` | the ground or water node |
| `style=` | foam (default when color= is given) or shadow |
| `color=` | foam color |
| `size=` | rows below the foot (default 2 for foam, 1 for shadow) |
| `seed=` | random seed for the breaks |

Example:

```
contact rock on=sea color=foam.2
contact cottage on=beach style=shadow
```

### `haze`

Atmospheric perspective for a depth layer (far, mid, ...): every pixel of objects on that layer mixes toward `color` (usually a light sky tone near the horizon) by `amount`, landing on existing palette colors. Far things get lighter, cooler and lower in contrast, which is what makes them read as distant. Typical: haze far amount=0.45, haze mid amount=0.15.

```
haze LAYER amount=0.4 color=C | haze LAYER off
```

| key | meaning |
|---|---|
| `amount=` | 0.05..0.9 how far colors move toward the haze color |
| `color=` | the haze color (a sky step near the horizon) |

Example:

```
haze far amount=0.45 color=sky.3
```

### `light`

A SCENE light: it lights every object at once, so the light tells one story. Objects get a rim of the light's color on the edges that face it (on the lit side the dark outline turns into a lit tone, like a selective outline). sun: elevation=low is sunset/sunrise light — it rims vertical faces and casts long shadows across the ground= nodes; backlit=1 darkens everything outside the rim (sun behind the subject, near-silhouettes). point: a candle, lamp or fire node lights the edges facing it, fading out at radius. Backdrops (over 35% of the canvas) and grounds aren't rimmed. Without a scene light, objects facing a sunset look lit at noon.

```
light NAME sun dir=right [elevation=low|mid|high] [color=C] [rim=auto] [sky=1] [strength=0.6] [shadow=1 ground=[a,b]] [backlit=0] [exclude=[...]] | light NAME point source=NODE [radius=48] [color=C] [rim=1] [strength=0.7] | light NAME off
```

| key | meaning |
|---|---|
| `sky=` | sun: steps of skylight kept on top-facing surfaces (default 1 when backlit): the tops of mesas, roofs and rocks stay lighter than their backlit faces, which keeps the form |
| `rim=` | rim width in px, or auto (default: 1px on small objects up to 3px on big ones) |
| `dir=` | sun: where the light comes FROM (left, right, top_left, top_right, top) |
| `elevation=` | sun: low (long shadows, side rims) \| mid \| high |
| `source=` | point: the light node |
| `radius=` | point: reach in px (default 48) |
| `color=` | rim color (default: a ramp step lighter) |
| `strength=` | 0..1 share of the light color in the rim (default 0.6) |
| `shadow=` | sun: steps darker in cast shadows (default 1 when ground= is given) |
| `ground=` | [node, ...] that receive cast shadows |
| `backlit=` | steps darker outside the rim (0..2) |
| `exclude=` | [node, ...] not lit |

Example:

```
light sunset sun dir=right elevation=low color=sun.1 ground=[desert] backlit=1
light candle point source=candle.flame radius=70 color=flame.2
```

### `marks`

Distribute marks over a node the way a pixel artist places them: fur strokes, feather chevrons, scales, spots, cracks, stipple, stripes. Never on a grid (Poisson-disk spacing, jittered size and angle), oriented by a flow (along the silhouette, across it, or a direction), and gathered where the light turns (zone=terminator, the default), thinner in the highlight. Marks are one ramp step darker than the pixel under them (tone=-1) so they follow shading. tufts=true notches the silhouette on the shadow side (fur, feathers). Several marks effects may stack.

```
marks NAME glyph=fur|feather|scale|spot|crack|stipple|stripe [density=0.5] [size=3] [flow=along|across|down|(dx,dy)] [zone=terminator|shadow|light|even] [jitter=0.5] [tone=-1|color=C] [tufts=true] [seed=] | marks NAME off
```

| key | meaning |
|---|---|
| `glyph=` | fur \| feather \| scale \| spot \| crack \| stipple \| stripe |
| `density=` | 0..1 (default 0.5) |
| `size=` | glyph size in px (default 3) |
| `flow=` | along (default: lying along the form), across, down, up, left, right, down_left, down_right or (dx,dy) |
| `zone=` | terminator (default) \| shadow \| light \| even |
| `jitter=` | 0..1 variation of spacing and angle (default 0.5) |
| `tone=` | ramp steps relative to the pixel under each mark (default -1) |
| `color=` | absolute palette color instead of a relative tone |
| `tufts=` | true: notch the silhouette on the shadow side |
| `light=` | where the light comes from (default: spec light, else top_left) |
| `seed=` | random seed (default from the name) |

Example:

```
marks owl.chest glyph=feather size=3 density=0.6 zone=even
marks fox.tail glyph=fur size=2 tufts=true
```

### `figure`

Light a group as ONE body with volume, instead of shading each part as its own ball: parts are inflated from their silhouettes and raised by their depth= (steps toward the viewer), so the light follows anatomy; higher parts cast shadow on what is behind them (the head on the chest); where a nearer part meets a farther one the farther one darkens and gets a 1 px contact line, open on the lit side (this separates a near leg from a far leg). Parts with clip= or decal=true are markings that ride on the part under them. Replaces per-part `shade` on the group; parts with their own shade or foliage/rock texture keep it.

```
figure GROUP [light=top_left] [tones=] [shadow=1] [occlusion=true] [contact=auto|none|outline] [unit=3] | figure GROUP off
```

| key | meaning |
|---|---|
| `light=` | where the light comes from (default: spec light, else top_left) |
| `tones=` | tones per material (default: the style's) |
| `shadow=` | steps darker in cast shadow (0 = none, default 1) |
| `occlusion=` | true (default): farther parts darken where nearer parts meet them |
| `contact=` | auto (default): contact lines a few steps darker on the farther part; outline: in the outline color; none |
| `outline=` | color for contact=outline (default: the palette color named outline) |
| `unit=` | px per depth step (default 3) |

Example:

```
edit fox.leg depth=2
edit fox.leg_far depth=-2
edit fox.head depth=1
figure fox light=top_left
```

### `glass`

Render a shape as a glass vessel holding liquid (potions, bottles, jars, lanterns). The shape's fill is the LIQUID: above `level` (share filled from the bottom) the empty glass is see-through — it shows the wall behind it, tinted toward `color` — with thin light edges and a shine line up the lit side of the neck; the liquid's surface gets a lighter meniscus; bubbles dot the liquid; a sharp 2-3 px highlight (`shine`) sits on the lit shoulder of the widest part; reflected light brightens the far lower edge. Labels (other ramps, e.g. wraps) are left alone. Shade the bottle with form=dome first for a round bulb.

```
glass NAME [level=0.6] [color=C] [shine=C] [clear=0.35] [bubbles=0.5] [light=DIR] | glass NAME off
```

| key | meaning |
|---|---|
| `level=` | 0..1 share of the vessel filled with liquid (default 0.6) |
| `clear=` | 0..1: the empty glass shows what is behind it, mixed this far toward `color` (default 0.35); 0 = opaque dark glass |
| `color=` | empty-glass tint (a dark, cool color) |
| `shine=` | specular color (the lightest color you have) |
| `bubbles=` | 0..1 how many bubbles in the liquid (default 0.5) |
| `light=` | light direction (default spec light) |

Example:

```
glass bottles.flask level=0.55 color=glass.0 shine=white
```

## Lint rules

| rule | detects |
|---|---|
| `layout` | a node failed to resolve (bad reference, cycle, missing size) or resolved with a warning |
| `orphan_pixel` | a pixel whose color matches none of its 8 neighbors (noise); isolated dots on transparency are info only |
| `doubles` | an L-shaped corner in a 1px line (the corner pixel is redundant and makes the line look thick) |
| `jaggies` | uneven step lengths in a line or curve (e.g. 3-1-3), which read as bumps; steps should be constant or change gradually |
| `pillow_shading` | shading that follows the outline inward instead of a light direction |
| `color_count` | more colors in use than the spec allows |
| `near_duplicate_colors` | two colors in use that are nearly indistinguishable; merge them |
| `ramp_contrast` | adjacent steps of a ramp too close in lightness to read as separate tones |
| `off_canvas` | a node extends beyond the canvas |
| `hidden_part` | a node is drawn but fully covered by others |
| `sliver` | a node is mostly covered and only a 1px-thin strip of it shows (reads as noise; hide it, move it, or reorder) |
| `banding` | a strip of one tone, 1px wide, running between a darker and a lighter tone of the same ramp (tones stacked parallel to an edge read as lines, not form) |
| `mixels` | pixels of two sizes in one picture: enlarged art beside art that is not, or shading in 2x2 to 4x4 rectangles within lines 1px wide |
| `pure_black` | pure black (or near-black, untinted) in use; most pixel artists tint their darkest color toward the shadow hue (info: some styles use black deliberately) |
