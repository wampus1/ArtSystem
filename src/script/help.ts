// Help text generated from the command registry (single source of truth for syntax).

import { REGISTRY } from "./commands.js";
import { suggest } from "../core/errors.js";
import { RULES } from "../perception/lint.js";
import { MATERIALS } from "../core/materials.js";

export const CONVENTIONS = `CONVENTIONS
- One command per line: verb positional... key=value... Near misses with one possible meaning are accepted and the receipt says how the line was read.\n  (no spaces inside a value unless quoted or inside () or []).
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
  column ruler that inspect_region prints, so its output can be edited and pasted back.`;

export const SMALL = `SMALL ART (8x8 to 48x48: items, characters, monsters, tiles)
The subject, pose, proportions, palette and level of finish are YOUR decisions, taken from the brief. Nothing here is a house style.
1. canvas 16 · spec subject="..." (light=, tileable=true for a tile). Decide before drawing: what single feature makes the thing
   recognizable, seen from where, and what fills the frame.
2. Draw it as a map: sprite NAME LETTER=MATERIAL ... / rows / end. One letter per pixel, "." empty. Think in silhouette first.
   - Exaggerate the identifying feature; a 1 px bump disappears, 2-3 px reads. Leave notches of empty space so limbs, handles
     and gaps show in the silhouette.
   - 14x14 leaves room for a 1 px outline in 16x16. outline=dark | tinted | selective | none | COLOR changes the whole character
     of the piece: choose it for the brief.
   - mirror=even|odd saves half the counting for symmetric things. For a pose, a turn or a tool in hand, write the full map.
   - Two touching forms of one color need two letters (r=#b04030 q=#b04030): each is lit on its own.
   - A ! fixes an exact color: r=#c04030 e=#101018! makes e an unlit detail. # draws outline-colored lines inside the form.
   - Finish decides how light behaves: matte, skin, metal, gem, glass, wet, glow, flat (no shading at all: flat styles).
   At 24-48 px there is room for more; see help 32x32.
3. Look: view kind=sprite (1x, three backgrounds, silhouette, values). Then fix the map and send it again under the same name;
   letters you don't mention keep their material. critique reports merged parts, cut outlines, seams.
4. Variants: copy B A cell=(1,0) recolor=[old=new]. Sheets: canvas 64x16, sprite NAME cell=(col,row) ... centers each one in its cell
   (from 0; spec cell=WxH if not 16x16), then export cells=16x16.
5. Tiles: canvas 16 (or 32) · spec tileable=true · a rect over the canvas · texture X kind=bricks|planks|shingles|cobble|rock|grass|grain|
   foliage|waves|craters|stars (seamless by itself), or a sprite map with outline=none. Check with view kind=tile.
Colors: choose your own ramps for the brief (LETTER=#hex builds one around that base; palette ramp NAME #dark ... #light gives full
control). The ready-made ramps in help materials are a convenience, not a recommendation.`;

export const MEDIUM = `24x24 TO 48x48 (read help small first: the same map, more decisions)
Four times the pixels of 16x16 are for form and one or two details, not for a bigger 16x16. Again no house style: how much of this you use is the brief's call.
1. Size: 30x30 leaves room for the outline in 32x32. Mirrored maps (mirror=even: 15 letters a row) are the easy way to a front view; a
   three-quarter or side view with a pose usually says more. Count every row; wrong lengths are reported all at once.
2. Forms, not colors: give each body part its own letter even when the color is the same (torso, near arm, far arm, head). From 21 px
   up each form is lit as a solid: curved bands, a highlight, a shadow side.
3. Depth: +N / -N after a material says how near a form is: h=hide+1 (head, in front), f=hide-2 (far leg). Nearer forms cast a shadow
   and the farther one continues under them. Without it the upper form shades the lower one.
4. What things are made of: LETTER=COLOR:FINISH:SURFACE, any of them optional.
   finish (light): matte skin metal wet gem glass glow flat · surface: folds fur feathers scales stone cracks wood leaves rough
   form: slab = a flat plate with lit and shaded edges (boxes, shields, books, doors); default is round.
   One or two textured materials beside calm ones read better than texture everywhere.
5. Color: 5-6 step ramps (a #hex letter builds six; palette ramp NAME #dark ... #light). Let the hue move along the ramp.
6. Details that carry the character go in as fixed letters (e=#hex!): eyes, teeth, buckles, a glint. 1 px is a glint, 2-4 px a feature.
7. Improve in place: edit NAME c=#hex:wet+1 changes one letter; sprite NAME row=12 / rows / end replaces rows 12 on. view kind=sprite after
   each round. shading=simple keeps the few-tone look of tiny sprites.
8. Shapes work too: group of shapes, blobs and sweeps with depth= and surface=fur, then figure GROUP uses the same light. Good for bodies
   that are hard to write as rows.
9. Tiles at 32 px get bigger bricks, boards and stones with cracks and chips by themselves; scale= overrides the unit size.`;

function materialsText(): string {
  const by = new Map<string, string[]>();
  for (const [n, m] of Object.entries(MATERIALS)) { const l = by.get(m.finish) ?? []; l.push(`${n} ${m.hex.join(" ")}`); by.set(m.finish, l); }
  return `READY-MADE RAMPS (dark → light; base = third; sprites from 21 px up add two in-between steps). Added to the palette when first named: b=steel in a sprite, fill=steel, palette add steel gold.\nThey are a shortcut. A brief with its own mood deserves its own colors: b=#8fa3b8:metal, or palette ramp NAME #dark ... #light.\nThe finish says how light behaves and can be changed: steel:matte.\n` + [...by].map(([f, l]) => `${f}:\n${l.map((x) => "  " + x).join("\n")}`).join("\n");
}

export function helpText(topic?: string): string {
  if (!topic) {
    const byTopic = new Map<string, string[]>();
    for (const d of REGISTRY.values()) {
      const l = byTopic.get(d.topic) ?? [];
      l.push(`  ${d.verb.padEnd(8)} ${d.summary.split(". ")[0].replace(/\.$/, "")}`);
      byTopic.set(d.topic, l);
    }
    const parts = ["ARTSCRIPT COMMANDS (help VERB for syntax, keys and an example; help conventions; help lint; help small: items, characters, monsters and tiles at 8-48 px; help 32x32: more for 24-48 px; help materials)"];
    for (const [t, l] of byTopic) parts.push(`${t}:\n${l.join("\n")}`);
    return parts.join("\n");
  }
  if (topic === "conventions") return CONVENTIONS;
  if (topic === "lint") return "LINT RULES\n" + Object.entries(RULES).map(([k, v]) => `  ${k.padEnd(22)} ${v}`).join("\n");
  if (["small", "sprites", "16x16", "items", "characters", "monsters", "tiles"].includes(topic)) return SMALL;
  if (["32x32", "32", "24x24", "48x48", "medium", "surfaces", "surface"].includes(topic)) return MEDIUM;
  if (["materials", "material", "finish", "finishes"].includes(topic)) return materialsText();
  const d = REGISTRY.get(topic);
  if (!d) {
    const s = suggest(topic, [...REGISTRY.keys(), "conventions", "lint", "small", "32x32", "materials"]);
    return `no help for "${topic}"${s.length ? ` — did you mean ${s.join(" or ")}?` : ""}\n\n${helpText()}`;
  }
  const keys = Object.entries(d.keys).map(([k, v]) => `  ${(k + "=").padEnd(12)} ${v}`).join("\n");
  return `${d.verb}: ${d.summary}\n\nsyntax:\n  ${d.syntax.replace(/\n/g, "\n  ")}\n${keys ? `\nkeys:\n${keys}\n` : ""}${d.flags?.length ? `\nflags: ${d.flags.join(", ")}\n` : ""}\nexample:\n  ${d.example.replace(/\n/g, "\n  ")}`;
}
