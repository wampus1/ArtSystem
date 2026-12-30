// Help text generated from the command registry (single source of truth for syntax).

import { engineHelp, enginePages, searchPages } from "./help-engine.js";
import { TARGETS } from "../render/targets.js";
import { REGISTRY } from "./commands.js";
import { suggest } from "../core/errors.js";
import { RULES } from "../perception/lint.js";
import { MATERIALS } from "../core/materials.js";
import { lesson, LESSONS } from "../render/lessons.js";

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

export const LOOP = `THE LOOP: how to work so that the result gets better instead of just longer
Why it is built like this. A model that draws knows what it MEANT, and sees that instead of what is there. It states relations well and
guesses coordinates badly. It takes the average of everything it leaves open. After one pass it calls the work done. Every step below is
there against one of these habits.

1  SAY what must be true, before the first shape
   spec idea="..." focus=PART values="..." light=top_left
   expect ...      three to six lines. Good ones are about THIS subject:
     what makes it this one     expect hat wider than head by 1.3 · expect arm_r larger than arm_l by 1.4
     what is in front of what   expect shield touches torso · expect sword not touches face
     where one looks            expect lamp lightest · expect core strongest · expect eyes share 1..4
     what must stay apart       expect hair darker than face by 0.15 · expect cloak darker than vest by 0.1
   Weak ones are true for everything ("expect head above feet"). If you cannot write three, the idea is not clear yet: think again.
2  BLOCK in the masses. Place by relation (above=, on=, anchor=, inside=, joints), not by numbers in your head.
   measure what=layout     every part with its size, share, place and distance to its neighbor. Read it like a map: is the largest thing
                           the one that matters? is anything below 3 px?
3  LOOK: view kind=review. Numbers on the picture = numbers in the list, worst first. Read the picture before the list and say in one
   sentence what it shows, as a stranger would. The mirrored copy shows what is crooked, the gray one whether forms part without color.
4  CHANGE ONE THING, the first on the list, and look again. Two changes at once and you do not know which one helped.
   The review says what was solved, what is new, and what has stayed. What stays through two looks is not a matter of numbers:
   take that part out and build it from another form.
5  Large before small. Order of repair: expectations, outline, sizes, light, neighbors that melt, texture, single pixels. Polishing pixels on
   a wrong outline is lost work.
6  STOP when the review is empty AND you can name nothing weaker than the rest. Usually after three to five rounds.
   For a set: finish one completely, note what you learned (note NAME "..."), then the next. Never forty from a loop.

A ROUND, WORKED (the thinking, not the shapes)
   Meant: "a lantern that has burned all night". expect flame lightest · expect flame strongest · expect frame darker than glass by 0.2
   Receipt: expected, but not so (2 of 3 hold): flame lightest: lightness 0.71, everything else 0.66 on average → darken what lies around it.
   Wrong reaction: make the flame white. It was light already; everything AROUND it is light too. The expectation is about a difference.
   Right reaction: the glass goes two steps darker, the flame stays. Now 0.71 to 0.48. Look again.
   Review 1: "glass gets lighter toward its middle on all sides (pillow shading)". The reason: tones set by hand along the outline. They go,
   the engine lights the form, glass gets its finish. Solved; new: "frame and handle melt together over 11 px". The handle becomes thinner and
   stands clear, because an outline that parts is better than a line between two darks. Review 2: nothing measurable.
   Own eyes: "a lantern, but nothing says ALL NIGHT". Soot on the upper glass, a stump of candle: that is the detail worth the pixels.

BEFORE YOU SHADE, answer three questions for every form; they decide nearly everything:
   Which solid is it: ball, tube, box, cone, sheet?     help lesson forms
   What is it made of, and what are its neighbors made of?     help lesson materials
   What throws a shadow on it?     help lesson overlap`;

export const PORTRAIT = `PORTRAITS (dialogs, character cards)
How to work: help loop. Right and wrong side by side: help lesson folds, lesson texture, lesson materials.
SIZE  Work SMALL: 48x48 with a head of about 42 px, or 32x32 to 56x56, and show it 3 or 4 times as large (export scale=). That is how portraits
in games are made, and it is where this tool is strongest. Heads up to 52 px get their own finish: one shadow plane, three tones a material, outlines
in the darkest tone of the thing itself, few bold locks, a few bold marks for the material. Every form gets a light plane and a shade by itself, brims and
hoods throw shadows, plain necklines get an edge, hoods and shoulders get folds. Do not shade by hand. Above that everything is rendered in full (up to 208 px): only when a large picture is asked for.
In a small frame the head fills it (0.85 of the height, 0.75 with a hat or helmet) and the shoulders run out below. One accessory of 5 px and more says who
this is; stitches, rivets, chasing and thin trims are lost. Strong plain colors, clearly different in lightness. Judge it with view kind=actual.
Who this is, the age, the style of hair and dress, the pose and the colors are YOUR decisions, taken from the brief. Nothing here is a house style.
Do NOT draw a portrait from ovals, outlines and flat shapes: that gives a disc with stickers on a pipe. Here the skull, the features, the
hair and the cloth stand in space, one lamp lights them, and the engine sets the pixels. You decide the person.

BEFORE THE FIRST LINE, write down (spec idea="..."): three facts about the person that can be SEEN (work, temper, a history), one thing only
this person has, the mood, and three values: which is lightest and darkest of hair, skin, clothes. Neighbors must differ: hair and skin,
skin and collar, clothes and background. For a cast: vary turn, width, jaw, nose, hair outline and shoulders. Never one head with other hats.

SPACE  one unit is 1/20 of the head. Crown y=10, eyes y=0, nose about -2.6, mouth about -5, chin about -8.3 (real=1: -3.5, -5.6, -10), pit of the neck about -15.
The face is about 5 wide to each side, the head 6.5, the shoulders 15. x goes to the right of the picture (as if seen from the front, whatever the
turn), z toward the viewer: tip of the nose about 8, middle of the head -2. (x,y) alone lies on the surface.

THE USUAL FAILURE is one mannequin in many hats: the same eyes, flat mouth and turn, smooth brown hats. The engine cannot guess a person. For EACH one decide:
 1. MATERIAL of everything worn, by its surface: straw, felt or fur (:rough), knitted (:knit), leather, cloth (:weave), metal. A letter without a surface is
    smooth cloth. This is what makes a hat a hat; two neighbors should not be made of the same thing.
 2. LAYERS: at least two on the body, an inner one lighter or darker, and a collar, scarf or strap whose edge crosses the neck. A hat needs three pieces
    that differ in lightness (crown, band or lining, brim); a hood shows its lining or a trim around the face.
 3. EYES: their own iris color, mostly brown, grey or green; blue on everybody looks like glass. Leave size=, open= and pupil= alone: at this size they are
    set to the pixel. Low lids and looking sideways are moods (tired, smug, gaze=), not decoration.
 4. A MOOD that fits the life, at 0.3 to 0.6 (help below). Calm is a mood for few. Then turn=: some to the left, some to the right, some tipped.
 5. THE HEAD: young= 0.6 to 1 soft and round, 0 grown, age= 0.4 up worn; jaw=, cheek=, nose=, width= at least one of them far from the middle. What you leave
    open the engine picks from the name and reports; copy it into your lines and push it.
 6. HAIR that suits: length, parting, fringe, tuck, and under a hat something that shows on both sides or nothing at all.
 Do not write one template and loop over hats and colors. Write each person, look at it enlarged 6 times, name the weakest thing, change that, look again: two
 or three rounds each. Six people made so beat forty from a loop. Look for: eyes level and both open, face not cut by hair or rim, hat not cut by the frame.

FORMS  LETTER FORM (points) key=value. Settings run from 0 to 1 unless noted; what you leave out is average, so change what makes this person.
 face    width= long= (1 = average) jaw= (narrow to square) chin= cheek= (hollow to full) brow= nose= (1; length) bridge= nostril= ears= (1; 0 none)
         point= (pointed ears) neck= age= (lines, hollows) young= (a child: round, large eyes, small jaw)
         detail=0..1.5 (1: lids, nose wings, lips, chin and brow are sculpted and move with the mood; less = smoother and younger, more = harder)
         real=0..1 (0, the default: simple proportions, small nose, clear eyes; 1: anatomical proportions, painted lips) blush=LETTER (mixed half and half with the skin; small heads get a little by themselves, blush=none stops it)
 eyes    LETTER is the lash line. white=LETTER iris=LETTER size= (1) gap= tilt= open= (1) lash=LETTER (long lashes) bags=1 pupil=
 brows   w= arch= tilt= y= len= rough=          mouth   width= (1) full= inner=LETTER teeth=LETTER (both show when it opens)
 torso   wide= (1) build= bust= drop= (shoulders lower): only needed to change the body under the clothes
 hair    is one carved mass of pointed locks that run unbroken from root to tip, combed from a parting, with grooves and one band of shine. part=-1..1 len= (from the crown: 5 cropped, 12 to the jaw, 22 shoulder, 32 chest) fringe=Y (falls over the
         forehead down to that height; without it the hair falls to both sides) back=0..1 (combed back) volume= w= (width of a lock) wave= curl= (to 0.6 waves, above packed curls) rough=
         line=Y (hairline, about 6; higher recedes) side=Y (how low before the ear) seed=
         tuck=-1|1|2 (combed behind the left ear of the picture, the right, both; hair shorter than 6 does so by itself, tuck=0 stops it)
         loose=0..1 (single strands that break the outline and hang by the ear; above 0.7 one over the forehead)
 beard   len= full= (0 chin only, 1 up to the ears) lip= (mustache, 0 none) w= wave= rough=
 lock    (x,y,z) (x,y,z) ... w= n=N spread=N taper= [barbs=1: a feather] : one lock or a bundle where YOU want it: ponytail, braid, loose strand, feather, tassel. mirror
 garment thick= loose= open=[(x,y),...] (the neckline as an outline on the front) trim=LETTER tw= (its width) neck= : covers the shoulders. Each
         further garment lies over the ones before: shirt, vest, coat, from inside to outside
 panel   shape=[(x,y),...] thick= bulge= ridge= lames= trim= tw= on=body|head [mirror] [behind]: a piece laid on what is there: collar halves, lapels, apron, strap,
         breastplate, badge, eye patch. Run a strap past the shoulder line, or it ends in the air
 lathe   profile=[(r,y),...] thick= open=[(x,y),...] trim= tw= bands=[(LETTER,y0,y1),...] tilt=(side,back) wave=(n,height) sweep=(x,z) ridge= lames= on= at=(x,y,z)
         turned around the head: hat, helmet, hood, coif, crown; with on=body collar or gorget. open= cuts out the face. The skull is 6.5 wide there:
         a crown narrower than 7 comes through the hair
 limb    (x,y,z,r) ... | ball (x,y,z,r) or (x,y,z,rx,ry,rz) blend= tilt= lames= : shoulder plates, horns, bun, beads, buttons, flower. on=head|body mirror
 line    (x,y) ... w= tone= | dot (x,y) r= | rings (x,y,r): on the skin or the cloth: scar, tattoo, freckles, stitches, glasses. LETTER "-" changes
         no color, only the tone (tone=-1): wrinkle, seam, dent
 carve   (x,y) (x,y) ... w= h= on=head|body [mirror]: relief on what is there, lit by the lamp. h=-1..1, below 0 cuts a groove, above 0 raises a ridge.
         LETTER carves only that material, "-" all: a deep scar, a fold where a strap pulls, chasing on a breastplate, a sunken cheek, quilting
Surfaces after a material: :scales (mail) :weave (linen, denim) :rough (felt, wool) :leather :knit :rib :quilt :straw :fur; finishes :skin :metal :gem :wet.
Skin needs :skin. Say what each thing is made of: a material without a surface is smooth, plain cloth. One or two textured things per person and
quiet ones beside them.
stitch=LETTER (garment, panel, lathe) sews along the edge, rivets=LETTER (panel, lathe) sets studs there, both spaced by the engine. They make a
collar, strap or plate look made by hand; use them where the eye should rest, not on every edge.

ARMOR  is many stiff pieces over soft ones, never one grey skin. Under everything mail or quilted cloth (a garment, a coif as a lathe with open=),
 then plates that end where the body must bend: breastplate (panel, ridge= gives the center line that splits light and dark), shoulders (one ball
 each on=body, wider than the shoulder, tilted outward, lames=2 to 4 overlapping bands), neck (lathe on=body), helmet (lathe, ridge=). lames=N cuts a
 form into N bands from top to bottom. Every plate: another letter or an edge (trim=) where it meets the next. The engine gives metal its hard
 bands: bright, mid, a dark core, light thrown back on the far side. Keep the hoop of a coif narrow at the neck, or it becomes a lampshade.

STYLE  Leave style= out (modeled): the head is built in space and lit. style=drawn is a flat cartoon head with very large eyes; there real= ink=
 bridge= nostril= brow= do nothing. Use it only when that look is asked for. Keep one style for a whole cast.
 The hair makes the person: decide part, fringe or free forehead, length, volume, then rough= for loose tips, wave= or curl=.

WHAT MAKES IT PROFESSIONAL
 a. It is DRAWN (ink=1, the default): a dark line where one thing passes in front of another, planes of light on the skin (brow,
    cheek, nose) with one clear shadow, folds pulled from armpit and shoulder, strands and a broken shine in the hair. So decide shapes and edges, not shades. ink=0 gives soft tones without lines.
 b. The face fills the frame: head= about 0.85 of the height in a small frame; above 60 px 0.6, or 0.5 with a hat, helmet or armor. Shoulders may run out of the picture.
 c. Hair follows the skull: volume= 0.2 to 0.5 for most people, more only when big hair is the point. It lies over brows and ears; keep a fringe
    (fringe= about 3 or more) above the eyes when the brows must speak. Hair is a few large pointed locks: w= 1 to 1.4, a fringe with uneven tips (rough=), not many thin ones.
 0. Appeal before anatomy. At this size every extra plane, wrinkle, nostril and painted lip makes a face older, harder and stranger. Keep real= at
    0 to 0.3 unless the brief wants grim or grotesque; above that children look like small adults and calm people look like wax. full= over 0.6
    paints the lips: only for people who wear color. age= over 0.5 draws lines. If a face feels wrong, take something away.
 1. Turn. 15 to 40 degrees of yaw, the shoulders (body=) less or the other way, a little pitch or roll. Straight ahead only for a reason.
 2. One lamp from the side and above. rim= gives a second edge of light on the dark side: good on dark backgrounds.
 3. Large shapes first: look at view kind=silhouette. Hair, hat and shoulders must tell the person before any face is seen.
 4. Clothes in two or three layers with an edge (trim) and one worn or crafted thing. That is where the trade shows.
 5. Asymmetry: a parting off the middle, one loose lock, a crooked hat, one raised brow, one strap.
 6. Few colors, repeated: the color of the eyes or of a trim comes back once elsewhere.
 7. Background: quiet, one or two tones, darker behind the lit side or lighter behind the shaded side. No pattern behind a face.

MOODS  mood=joy | mood=sad:0.6 | mood=anger:0.5+gx:0.8. Halves look more natural than extremes. gaze=(x,y) moves the eyes, turn=(yaw,pitch,roll)
adds posture: pride lifts the chin, shame lowers it, doubt tips the head. moods=calm,joy,anger,... keeps a list: view kind=moods shows them side by
side, and export target=... writes one frame for each, with talk=true also NAME_talk and NAME_blink loops for a dialog box.

MEASURE  measure what=portrait a=NAME compares it with 63 portraits drawn by people: noise, size of the calm areas, borders, contrast, for the whole
and for each material, and names the material that is off. Usual cause: everything is textured. A picture needs one large plain thing beside the
crafted one. The numbers do not see likeness or charm: look at it as well.

STEPS  spec idea and three expect lines (help loop) → face, eyes, brows, mouth → hair → clothes → the one special thing → view kind=review, two or three rounds → view kind=moods.
Change one thing with add=true (a face, eyes, brows, mouth or torso replaces the old one; others replace those of the same letter and kind).`;

export const SMALL = `SMALL ART (8x8 to 48x48: items, characters, monsters, tiles)
How to work: help loop. Right and wrong side by side: help lesson sizes, lesson values, lesson lines.
The subject, pose, proportions, palette and level of finish are YOUR decisions, taken from the brief. Nothing here is a house style.
0. More than one item, or a creature: help design first (idea, outline, values, accent, families without recolors).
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
   finish (light): matte skin metal wet gem glass glow flat · surface: folds fur feathers scales stone cracks bricks wood leaves rough bark hide marble
   form: slab = a flat plate with lit and shaded edges (boxes, shields, books, doors); planes = cut facets (rock, armor, bone); default is round.
   One or two textured materials beside calm ones read better than texture everywhere.
5. Color: 5-6 step ramps (a #hex letter builds six; palette ramp NAME #dark ... #light). Let the hue move along the ramp.
6. Details that carry the character go in as fixed letters (e=#hex!): eyes, teeth, buckles, a glint. 1 px is a glint, 2-4 px a feature.
7. Improve in place: edit NAME c=#hex:wet+1 changes one letter; sprite NAME row=12 / rows / end replaces rows 12 on. view kind=sprite after
   each round. shading=simple keeps the few-tone look of tiny sprites.
8. Shapes work too: group of shapes, blobs and sweeps with depth= and surface=fur, then figure GROUP uses the same light. Good for bodies
   that are hard to write as rows. Or draw the map itself with contours: help 64x64.
9. Tiles at 32 px get bigger bricks, boards and stones with cracks and chips by themselves; scale= overrides the unit size.`;

export const PLACES = `BUILDINGS, VEHICLES, MACHINES, ROOMS, DIORAMAS, AND SETS OF THINGS (all of it in a sculpt block: help sculpt)
What is built differs from what has grown: equal things are exactly equal, edges are straight, surfaces are flat and
calm, and all of it has been made of parts of known sizes. Drawn by hand, that is where pictures go wrong first: sixteen
windows typed one by one are sixteen different windows. Let the tool repeat and draw them.

BUILD IT, DO NOT PAINT IT: a flat box with a pattern on it stays a flat box. The kinds below are geometry: every stone catches
light and throws a small shadow, an opening is a hole with a depth. A sculpt that uses them, or says place=true, is lit as a
place: lamps throw shadows, corners gather shade, the sun comes in by the windows. (x forward, y up, z its left; with yaw=45 one
sees the sides that face +x and +z, so the two back walls of a cutaway room stand at -x and -z; with yaw=90 the one at -x.)
  LETTER wall (x,y,z,hx,hy,hz) build=stone|brick|boards|logs|panels|plain size=LENGTH,HEIGHT of one block, gap= rough= round=
                       half sizes; the thinnest is its thickness. Lying flat it is a floor or a ceiling (boards: turn=90 runs them the
                       other way; upright: run=up|along). As thick as a house it is a whole storey, with blocks on every side
    holes=[(ALONG,BOTTOM,HALF_WIDTH,HEIGHT,square|arch|pointed|round),...]  ALONG from its middle, BOTTOM from its lower edge
    ring=N frame=LETTER (stones around them) glass=LETTER bars=NxM [lit] (panes) leaf=LETTER knob=LETTER (a door, where one reaches the floor)
  LETTER stairs (PLACE,hx,HEIGHT,hz) n=STEPS to=x|-x|z|-z tread=LETTER · LETTER column (PLACE,R,HEIGHT) flutes=N form=round|square cap=none
  LETTER curtain (PLACE,half width,HEIGHT,depth) folds=N tie=0..1 side=-1..1 turn=90 trim=LETTER    from its UPPER edge; tie gathers it
  LETTER cushion (PLACE,hx,hy,hz)                       pillows, mattresses, sacks: full in the middle, corners pulled out
SAY WHERE THINGS BELONG, DO NOT MEASURE IT. Coordinates typed one by one are where rooms go wrong: curtains beside their window, posts
beyond the edge of the meadow, beams that miss the corner. Give things names, then name the relation; the engine finds the numbers,
prints them, and finds them again when the wall or the window moves.
  NAMES      name=WORD on any line; an opening gets a sixth word (ALONG,BOTTOM,HALF_WIDTH,HEIGHT,FORM,NAME); parts go by their own name
  PLACES     NAME.top .bottom .front (+x) .back .left (+z) .right, of a wall .inside .outside; two or three = an edge, a corner. In place of
             a point: (NAME.front.left.top,dx,dy,dz,...) in any line; LETTER limb (A.top,R) (B.left,R) joins two things
  FURNITURE  part NAME against=WALL (its back to it, facing the room; WALL,WALL = into the corner) along=40% (of the way to the wall's end)
             part NAME below=WINDOW · align=NAME · beside=NAME.left · before=NAME (it faces it: a chair at a table) gap=N turn=DEGREES
             part NAME on=THING spot=(FORWARD,LEFT)   a floor, a table, uneven ground: it comes down on the real surface; at=(x,z) too
             model a piece facing x. Without on= it stands on what is named floor or ground
  ON A SIDE  LETTER window|door|vent|dial|box|disc|... on=NAME.front spot=(ALONG,UP) and only its SIZES in the tuple. ALONG from the middle,
             UP to its lower edge; % = share of the way to the edge, so 100% touches it from inside and nothing sticks out
             LETTER box on=NAME.top thick=N over=N (no tuple) covers the whole side: slab, sill, cornice, lid
  LETTER curtain on=WINDOW rod=LETTER [over= open=0..1 drop=sill|floor|N sides=both|left|right]     a pair, as wide and long as the window needs
  LETTER beams on=NAME.front,left posts=N rails=[0,50%,100%] brace=up|down|x [bays=[1,3]] w=N    timber: ends at the corners, makes way for
             windows and doors; on=ROOF.front follows the slopes of its gable
  LETTER fence on=GROUND from=DEG to=DEG inset=N every=N h=N rails=N    along its rim (0 = front, 90 = left, 180 = back), or through points
             (x,z) (x,z) ...; every post stands on the ground, none in a wall
  ON A ROOF  part NAME on=ROOF.left spot=(ALONG,UP): a side that slopes (UP from the eave, 0, to the ridge, 100%). Its front edge stands on
             the slope and the rest goes in: a dormer, a chimney; the answer says how deep it must be to run into the roof.
             LETTER window on=ROOF.left spot=(ALONG,UP) (SIZES) lies in the slope
  LETTER stairs on=DOOR            as high as the sill stands over the ground
FURNITURE IS A PIECE: part NAME at=(x,y,z) turn=DEGREES   its lines are measured from its own foot, so model it once around zero, then
  stand it anywhere. part NAME2 at= turn= like=NAME stands the same one somewhere else. Four legs: row=2 by=
THINGS MADE OF THINGS (help groups): group DESK against=WALL, then its parts, then group LAMP in=DESK on=TOP with its parts. Move the desk
  and the lamp goes along; pose or tween it, copy it, hide it, take it out as a picture of its own.
LIGHT: light sun color= through=WINDOW to=NAME.top beam=0..1 comes in by that opening and lands there, with the shadow of its bars;
  from=(x,y,z) gives the direction yourself. light lamp at=(NAME.top,dx,dy,dz) stays with its lamp.
  One lamp more, warm against a cool sun or the other way round. Put the thing the picture is about where the light lands.
THEN view kind=plan: the floor from above and every wall straight on, with rulers and names. A window beside its curtain, a shelf over a
  door, a beam past the corner are plain there and hidden in the slanted picture. measure what=place says it in words: the plan from above, how high everything is in life beside the door, what stands in what, what blocks the way.
  measure what=contacts: what floats and what runs through what, measured on the forms, with the move that repairs it. What lies in one part or one
  group may overlap as it likes and is not listed; b=GROUP looks into a group. The worst three come with every receipt by themselves.
  \`part NAME float\` hangs in the air on purpose, \`part NAME pierce\` runs through others on purpose.
  player=WIDTHxHEIGHTxSTEP on the sculpt line (units; a person is a third as wide as the door is high, and four fifths as high as it): from
  then on doorways, gaps between houses and ways through a room that are too tight for them are reported. Nooks, stacks, things side by side
  on a wall and gaps that are easy to walk around are not. measure what=ways draws the floor with the places where they fit.
  Sizes that make a room believable, as shares of the door: seat a fifth, table a bit over a third, window sill under a half, ceiling a quarter more.

THE BIG FORMS
  LETTER box (x,y,z,hx,hy,hz) bevel=N taper=0..1        half sizes. Walls, hulls, steps, shelves, beams, a floor
  LETTER roof (x,y,z,hx,HEIGHT,hz) form=gable|hip|shed ridge=x|z flare=0..1
                       thick=N hollow under it, gable=LETTER the wall under the slopes, over=N how far it stands out, rows=N courses of
                       shingles as real steps, cap=LETTER along the ridge, gutter=LETTER. A small roof across a big one = a dormer
                       the point is the middle of its LOWER edge, so y = top of the wall; hx and hz larger than the wall =
                       eaves with a shadow under them. flare = the eaves run out flatter. :shingle on its material lays rows
  LETTER disc (x,y,z,R,H) axis=x|y|z ragged=N           ragged on a flat disc = a shore, a clearing, a puddle: only its rim wanders
  a silhouette is made by what LEAVES the block: chimney, roof edge, lamp on an arm, steps, a pole. measure tells when it is a crate

FITTINGS, drawn on whole pixels in the plane of the wall (PLACE = a point on the wall; dir=(x,y,z) = the way it faces)
  LETTER window (PLACE,hw,hh) bars=NxM form=square|arch|round frame=LETTER [lit] [sill] [inside=LETTER]
                       lit = light inside, bright above and darker at its foot (give the glass a normal color); without it a slanted reflection. inside = heads behind it
  LETTER door (PLACE,hw,hh) bars=NxM (panels) glass=LETTER knob=LETTER frame=LETTER
  LETTER vent (PLACE,hw,hh)                             slats
  LETTER dial (PLACE,R,H) time=HOUR:MINUTE rim=LETTER hand=LETTER n=MARKS     clock, gauge; H = how far it stands off the wall
  LETTER wheel (PLACE,R,H) axis=x|y|z n=SPOKES tire=LETTER hub=LETTER rim=LETTER gap=LETTER teeth=N      teeth = a gear
  LETTER tiles (PLACE,hw,hh) dir=(x,y,z) form=boards|square|checker|bricks|cobble size=WIDTH,LENGTH turn=90 alt=LETTER
                       only on its own letter, and only darker and lighter: the light on the wall stays. dir=(0,1,0) = a floor

REPEAT on ANY shape line: row=N or row=NxM by=(x,y,z) (step along the row) up=(x,y,z) (step to the next row) skip=[2,5]
  One line = one row of windows, posts, stairs, rivets, books. Leave one out or light another: skip= and a second line.

THIN SKIN THAT LIGHT PASSES THROUGH: veil (word) on ball, lathe, limb: bright at the edges, dim in the middle, and the picture
  behind it shows. ribs=N lines from pole to pole; fade=0..1 a limb that gets thinner to the eye toward its end. A lamp INSIDE it
  makes it. Jellies, ghosts, fins, water that falls, bubbles. Seen from below: pitch may be negative.

LIGHT IN A ROOM: one weak cool key, one lamp (light lamp at=(x,y,z) reach=N). Things nearer to it are warmer and lighter by
  themselves. The brightest place is the lamp; the thing the picture is about stands next to it; the corners are dim, not black.
  WATER, WET STONE: a shape below it with reflect NAME source=SCULPT style=wet line=ROW (whole colors, darker, broken by ripples).
  A lamp also lights what is BEHIND a sculpt: glow BACKDROP source=SCULPT.JOINT radius=N.

A ROOM: seen level, yaw=90 pitch about 10: back wall, floor, then what stands on the floor, from back to front, then what lies on
  the furniture. A tall dark thing at one edge holds the picture; small things in groups of three to five, unequal.
A DIORAMA: yaw=45 pitch=30 is the isometric view. Ground with a ragged rim, a layer of earth under it, rock below; one building,
  one tree, one small light, a path that leads from the rim to the door. cover ... on=LETTER keeps grass off path and water.
A STREET, A SQUARE: backdrop sprite or shape with texture kind=cobble|bricks|planks|checker horizon=Y vanish=X: rows get narrower
  toward the horizon, and the far ones run together.

A SET (icons, food, potions, tiles): same cell, same light, same outline, every piece fills its cell about equally, whatever its
  size in life, and each is known by its black shape alone. measure what=set a=NAME,NAME,... says which piece does not belong.
  One thing tells what it is: the cut, the hole, the layer, the crimped edge. A groove in ANOTHER letter shows what is inside a crust.
  lathe profile is (RADIUS,HEIGHT): a row of radii that ends where the height should be is the usual mistake.

THEN LOOK: view kind=sprite at its real size, then large. What is blank (measure names it) gets ONE sign of how it was made and stays
  calm otherwise. What is crowded loses every second thing.`;

const ITEMS = `THINGS PEOPLE MAKE: HATS, CLOTHES, ARMOR, BAGS, TOOLS, BOTTLES (24 px and more; built in a sculpt, help sculpt)
A thing is not a lump. It is a thin wall around a hollow, or a flat piece cut to an outline, with finished edges, joined by seams
and held by fittings. Balls and discs make neither. Three forms do:

  LETTER lathe (JOINT,dx,dy,dz) profile=[(RADIUS,HEIGHT),...]    ONE LINE TURNED AROUND THE UPRIGHT AXIS. From the middle of the top to
                              the rim: crown, side, brim, all in one. Points are joined smoothly; the same point twice is a corner.
      thick=N                 the wall, half of it outward of the profile, half inward; 0 = solid. The underside and the inside are really open
      lining=LETTER           the inside; darker and of another material than the outside
      trim=LETTER w=N         a binding along every edge, of the rim and of each opening
      band=[(LETTER,TOP,LOW),...]    ribbons and hoops around it between two heights
      gap=[(ANGLE,WIDTH,TOP,LOW,ROUND)]    an opening: 0 = the front, 90 = its own left, WIDTH in degrees. Face of a hood or a helmet,
                              neckline, slit of a coat, a missing back. As often as you need
      seams=N stitch=LETTER   panels sewn together from top to rim; thread beside each seam and along the edges
      oval=N                  wider (over 1) or flatter (under 1) from side to side: chests, shoes, flasks
      curl=SIDES,FRONT,BACK   the rim rises or drops there; wave=N,HEIGHT makes it uneven; lobes=N,DEPTH gathers the cloth in puffs
      tilt=(swing,out,twist)  worn at an angle; tilt=90 lays it on its side: lamps, lenses, muzzles, rolled cloth
  LETTER panel (JOINT,dx,dy,dz) shape=[(ACROSS,UP),...]    A FLAT PIECE CUT TO AN OUTLINE, around that point; 'sharp' = straight edges.
      face=side|front|top     which way it shows its face (across = forward for side and top, its own left for front)
      hole=[(a,b),...] thick=N bend=R (wrapped around a radius R; R,R2 = a bowl)  puff=N (padded)  bevel=N (ground to an edge)
      vein=LETTER bow=N       a shaft with slanted lines to both sides, and how far it bends: feathers, leaves
      trim= stitch= w=        as above. For flaps, collars, peaks, buckles, badges, shields, blades, soles, labels, crowns
  LETTER wear (JOINT) (JOINT) arc=FROM,TO span=LOW,HIGH    color around the body, no thickness: vests, aprons, stripes, sashes (help npc)
  LETTER strap (p) (p) ... w=N on=LETTERS stitch=LETTER    a band that LIES ON what is under it from point to point: belts, chin straps,
                              baldrics, laces, reins. It bends with the body
  Lines: 'seam' (word) only darkens, dash=ON,OFF is thread. coat on=LETTER grows fur or tufts on a lathe or panel, along the edge too.

SURFACES that say what it is made of (LETTER=COLOR:SURFACE): knit, weave, straw, leather, quilt, rib, fur, wood, scales; finishes metal,
glass, gem, wet. One or two on the large areas, calm ones between them. Fittings of metal are small.

ORDER OF WORK
  1. Say what it is for and who made it, in one sentence: rich or poor, new or worn, soft or stiff. It decides every number below.
  2. Look at a real one in your mind from the side and write down its profile: where is it widest, where does it turn, is the crown
     higher than the brim is wide? Two hats differ in the profile, not in the color.
  3. Silhouette first: view kind=read. If the black shape could be any hat, exaggerate the one part that only this one has.
  4. Hollow: lining, openings. Something worn is empty; one should see where the head or the arm goes in.
  5. Edges: a trim, a hem, a cuff, a rolled rim. Then where pieces meet: a band or seams.
  6. One story at the focus: a buckle, a patch, a feather, a dent, a knot. Off the middle. Not five of them.
  7. Soft things are never even: wave, curl, a tilt, folds. Hard things are, but have rivets and an edge that catches light.

SIZE AND ANGLE
  Icons: yaw=50 to 75, pitch=12 to 30. Flat wide things (brims, plates) need the higher pitch or only their edge shows. Shields, badges and
  gloves nearly from the front. Leave outline=dark on: an item without outline drowns in an inventory slot.
  Build it once in large units (about 50 across) and set scale=N for each size: stitches drop out by themselves at small scales and
  trims stay one pixel wide. Under 24 px draw a map instead (help small).
  A set: same angle, same light, same outline, each filling its slot to the same degree.

WEARING IT
  The same lines hung on a joint of a person: profile radii a little more than those of what is under it (head radius plus 1 or 2),
  hair ... hat=1 so that no hair comes through, short hair (len=) under a hood. The brim stays above the eyes. Open coats and vests: a
  lathe on the chest joint with gap at angle 0 and oval over 1; belts and baldrics: strap on=LETTERS OF THE CLOTHES.
  ghost (word) on a form: it hides what is behind it and is not drawn itself. Copy the head as a ghost to get a layer of the hat alone
  that fits over a sprite of the head.
`;
export const NPC = `PEOPLE OF 24 TO 40 PX: PLAYERS AND NPCS OF A MAP GAME (read help sculpt first; everything there about joints holds)
One sculpt gives all directions: draw once, export with dirs=4. Never draw the four views by hand, never mirror.
Below a head of 13 px the forms head, hair, torso, arm, leg, hand and foot change to pixel work by themselves: eyes of 1x2 px at an
even distance, three tones per material in whole patches, one dark line between arm and trunk, the neck in shade, flat soles.
Each piece is then toned as a piece: lit side, shaded side, folds below the belt, a band of light and strands on the hair, a cuff, a toe
cap, a dark line where two pieces of one color meet, a shade under what hangs over. Muscles, brows, whites of eyes are left out. So do not
add shading, texture (:folds, :fur) or small balls for detail: give LETTERS (materials) to areas instead, and let the engine tone them.
MIXELS  Shade set in squares of 2x2 and more, or wedges in steps of 2 px, look like larger pixels beside an outline of 1 px. The engine keeps clear of that:
light and shade follow the outline and taper, folds and strands are single lines. It does so with a light key as well. Do not paint patches of
tone over it by hand, never enlarge one piece of a picture (scale= is for the model, export scale= for the finished picture), and look at
lint rules=[mixels]: it names nodes with square patches and nodes drawn on a coarser grid than the rest.
  1. SIZE  Model at twice the size or more, with scale= to come down. pitch=4 to 8, light=top_left. Same canvas, scale and
     joints for everybody in the game, so that hats and animations fit all of them; children and giants get longer or shorter bones.
  2. SHAPE  A head a third of the height or a little less; shoulders a little wider than the head without hair; hands and feet
     larger than life. Two people have to differ as black shapes: hat, hair, skirt length, shoulders, something carried, height.
     A new color is not a new person.
  3. AREAS  Three or four, each at least 3 px high: hair, top, trousers, boots. Neighbors differ in lightness, not only in hue.
     One small accent (buckle, scarf, feather) in the strongest color, near the face. A strap or trim is 1 px wide or it is not there:
     radius times scale of at least 0.7. Pale cloth and metal need a darker neighbor (belt, collar, glove) or they run together.
  4. CLOTHES ARE PAINTED ON, NOT PUT ON  Every solid piece on the body adds a pixel all around, and three of them make a barrel. So:
     LETTER wear (LOWER_JOINT) (UPPER_JOINT) arc=FROM,TO span=LOW,HIGH [rise=N] [trim=LETTER] [on=LETTERS]    colors the body without
     making it thicker, right from every side. arc = degrees around it: 0 front, 90 its own left, 180 back. span = height: 0 at the first
     joint, 1 at the second, less or more goes beyond. rise = its left side is so much higher.
       open vest or coat: an arc that leaves out the 40 to 60 degrees around 0, high span · apron: an arc around 0, span from below the hip
       scarf: the full circle, a low span at the neck (over 1) · belt, stripe, hem: the full circle, a span of 0.1 · strap over the
       shoulder: the same with rise · panel down a robe: a narrow arc around 0 · breastplate: metal, full circle, upper half
     It lies on trunk, neck and skirt of those joints; on sleeves or legs with their joints. Sleeves, cuffs, boots, gloves, belts, hems:
     the settings of arm, leg and torso. Solid pieces only for what really stands off: a bag, a sheath, a scarf's end, a shoulder plate.
     HATS  LETTER lathe on the head joint (help items). Here the engine fits it: wall of one pixel, brim at most half a head wider, wide
     crowns low, rim above the eyes, no trim. band= for a ribbon. Hair with hat=1. Hoods: lathe with gap=; the hair under them is
     shortened. Built from balls or discs nothing is fitted: brim radius 1.3 to 1.5 times that of the head, crown no wider than the hair.
     Shoulder plates 0.35 to 0.45 of the head radius. More plates than two and a breastplate turn to noise.
  5. STANCE  Arms hang a little bent, hands in front of the hips and apart from them; feet a shoe's width apart. For the
     front view it may be nearly symmetric. Let the side view have a forward chest and a head ahead of the neck.
  6. ROBES  torso ... skirt= down to the ankles hides the legs: leave leg out, keep foot. Put a trim on the whole lower edge with
     the torso's hem= (below), not with an extra ring, and give robes a shorter stride, or the shoes swing out through the cloth.
  7. WALK  Loop of 4 to 8 frames at 8 to 10 fps. stride of about two thirds of the leg, lift a tenth of the leg, arms opposite and
     half as far. The body sinks 1 px when the feet are apart and rises when they pass. A stride of the whole leg is a sprint or a split.
     In the front view the walk lives from lifted feet and the 1 px up and down, so do not leave that out.
  8. CHECK  view kind=dirs shows all four ways, standing and walking. Then view kind=actual: judge at the size of the game, not enlarged.
     lineup compares all people of the project as black shapes.
  export PATH target=T dirs=4 gives every animation as NAME_down, NAME_left, NAME_right, NAME_up (dirs=8 adds the diagonals).
  A pose or animation called idle or stand replaces the still picture of each direction.`;

export const DRAWN = `DRAWN SPRITES, 48x48 TO 96x96 (and any 32x32 that looks built from blocks). Read help 32x32 for materials, depth and light.
Nobody counts 4,000 letters. In a sprite block, name the points a contour passes through; the lines are painted in order, later ones on top,
into the same letter map. No house style is implied: proportions, pose and subject are the brief's.
  LETTER path (x,y) (x,y) (x,y)! ...     smooth closed outline; ! after a point makes a sharp corner (a flat base needs ! at both ends)
  LETTER poly (x,y) ...                  straight edges
  LETTER limb (x,y,r) (x,y,r) ...        tapered tube; r = half width at that point
  LETTER oval (cx,cy,rx,ry[,degrees]) ...
  LETTER line (x,y) (x,y) ... [w=2]      smooth stroke, 1 px by default
  LETTER dot (x,y) ...
  LETTER spikes (x,y,len) (x,y,len) ...  pointed locks along a stroke: fur, spines, feathers, roots, torn hems. They stand on the left-hand side as
                                         you travel (left to right = up); flip = other side; step=4 lean=0.6 uneven
  -1 path ... / +1 line ... / =0 poly ...  light and shadow placed by hand on what is already there: steps darker, lighter, or an exact ramp step
  join (x,y,r) ...                       parts of one ramp flow together inside the circle. A limb joins by itself where it starts or ends inside
                                         the body; loose at the end of its line keeps the seam
  stamp (x,y)  then rows of letters      exact pixels; _ keeps what is there, . empties
  words at the end of a line: mirror (also the mirror image) · on=ab (only over those letters: markings) · under (only where still empty)
  the letter . cuts away. Materials go on the sprite line or on lines of their own: a=#hex:folds+1 b=steel
Coordinates are the canvas (or cell, or size=WxH) itself; keep 1 px free all around for the outline.
Working order
1. Pose and silhouette first, as a black shape. A line of action through the body; weight on the ground; gaps you can see through between
   the legs, between arm and body, under the head. Drawn creatures fill 45-72% of their box. Give the head a size on purpose.
2. Bodies: one path for the trunk with 6-12 uneven points (a flat side, a full side, a pinch), then limbs that start INSIDE it. Limbs bend:
   three or four points with a wide thigh or upper arm, a thin joint, a wide end. Avoid oval for body parts.
3. Order and depth: far limbs first with -3 (they go nearly dark), trunk, near limbs, head. Same material, own letter.
4. Hard things (rock, armor, bone, wood, horn): poly outlines and LETTER=COLOR:planes, which cuts the form into flat facets.
   Soft things: path and limb, no surface on most of it. :soft is a bulge without a line, :dent a hollow, :membrane a wing or web.
5. Light: the figure is lit as one body. Then place 2-5 shadow shapes by hand where the design needs them (-1 path ... on=b): under the
   jaw, inside a fold, behind an arm. Shapes with a clear edge, not scribbles.
6. Extremities finish it: toes and fingers as 1 px gaps, claws, a brow over the eye, a jaw line, one row of spikes where the outline is bare.
7. Details as fixed letters (!): seams and gaps as 1 px lines in the darkest step, eyes, buckles, claws.
8. view kind=sprite and critique, then refine: sprite NAME add=true paints more lines onto it; row=N replaces rows; edit NAME a=... changes one material.
Enlarging: sprite NAME scale=2 with a 32x32 map gives a smooth 64x64 (fixed letters stay blocks). It is a base, not a finish: add the details of 6.
64 px tiles: textures scale by themselves; view kind=tiled.`;

function materialsText(): string {
  const by = new Map<string, string[]>();
  for (const [n, m] of Object.entries(MATERIALS)) { const l = by.get(m.finish) ?? []; l.push(`${n} ${m.hex.join(" ")}`); by.set(m.finish, l); }
  return `READY-MADE RAMPS (dark → light; base = third; sprites from 21 px up add two in-between steps). Added to the palette when first named: b=steel in a sprite, fill=steel, palette add steel gold.\nThey are a shortcut. A brief with its own mood deserves its own colors: b=#8fa3b8:metal, or palette ramp NAME #dark ... #light.\nThe finish says how light behaves and can be changed: steel:matte.\n` + [...by].map(([f, l]) => `${f}:\n${l.map((x) => "  " + x).join("\n")}`).join("\n");
}

export const DESIGN = `DESIGN: think before you draw (for every creature, character, boss, item worth looking at twice)
Then help loop: write what must be true as expect lines, so that the engine holds you to it.
Detail does not rescue a weak design. Most art that looks thrown together fails in the first two steps below, and then
gets horns, cracks and glowing dots to make up for it. Painters work from large to small and test each stage; so do you.
Nothing here is a style: which shapes, colors and mood is your decision, from the brief.

1  THE IDEA: write it down first
   spec idea="WHAT it is + the ONE thing that makes it this one and no other" shape="..." focus="..." values="..."
   - idea   one sentence with a verb. Not "an ice golem" (a kind, with a color) but what it does, what happened to it, how it
            moves and attacks. Everything later is measured against it: a part that says nothing about the idea goes.
   - shape  one family of shapes for the whole figure: round (soft, slow, friendly), square (heavy, stubborn, safe),
            pointed (fast, dangerous, wrong). Head, body, limbs, weapon and ornament all come from it; a single part
            from another family draws the eye, so spend that on the focus.
   - focus  the one place to look at first: a face, a core, a weapon. It gets the strongest contrast, the sharpest edge, the only
            accent color and most of the detail. In a side view it has to sit on the profile or on the near flank:
            what points at the viewer's shoulder is not seen.
   - values which area is dark, which middle, which light (three groups, one of them leading with about 60%).
   Think of three bodies for the idea that differ in stance and mass, then take the one whose outline alone tells it.

2  THE BIG SHAPES: outline first
   - One mass leads. Large, medium, small in clearly unequal sizes (about 60, 30, 10 of the area); equal parts look like a toy kit.
     Exaggerate what the idea is about until it feels too much, and shrink the rest: huge arms want small legs.
   - A line of action runs through all of it: a lean, a hunch, a coil. Straight and upright says nothing.
   - The outline tells what it is AND what it does. Air between arm and body, leg and leg. Weapon, claws and head stand
     clear of the body, never in front of face or chest while it rests. No two edges that just touch.
   - Uneven beats even: different heights left and right, a gap in the row, one broken horn. Three equal spikes at equal
     distances are a comb. The same goes for plates, ribs, cracks and rocks: big, small, small, gap, middle.
   - Weight: it stands on something. Feet under the mass, or a wide stance; what comes out of the ground is cut by it
     (sculpt ground=cut, a mound, rubble in loose groups, no ring of beads).
   Stop here and look: view kind=read. If black does not say what it is, change THIS stage. Do not go on.

3  BUILT LIKE WHAT IT IS MADE OF
   flesh, fur      limb and ball that melt together (blend), coat, digits: masses over a skeleton
   stone           rock: few large pieces with flat faces that wedge into each other, smaller ones where they meet. Joints are gaps
                   or small stones, not elbows. Faces catch light as whole planes: no gradient, hardly any texture.
                   One or two cracks that start at an edge and fork (crack); moss, snow, sand lie on TOP faces only
   ice, crystal    crystal in clusters: one tall, the others lower and leaning away; clear planes, a lit edge
   building, room  box, roof, and window, door, dial, tiles drawn by the tool, repeated with row= (help places)
   machine         box with bevel= and taper=, disc, limb as pipe or rod. A hull carries all; every place that turns shows its
                   axle; things have a purpose (where does the fire burn, where does the steam leave?). A few rivets in rows
   armor           shell over a body, each plate overlapping the next, trim on edges only
   cloth           falls from where it is held (shoulder, belt) and rests on the ground. Robe: a limb with folds= and open; its last
                   points on a joint of their own on the root, so that it bends when the body leans
   lava, slime     one flowing mass; heat is brightest deep inside, crust or skin on the outside
   A stone thing and an ice thing are not the same body in gray and in blue.

4  VALUES, THEN COLORS
   - Decide light and dark before hue. The three groups must still read in gray (view kind=read, 3 values). Dark against light at
     the focus; neighbors of like value everywhere else.
   - Few colors: a main hue for most of it, a neighbor of it for the second area, one accent, opposite in hue, on a tenth or
     less. The accent appears at the focus and at most once more, weaker. Eyes, runes, seams and gems all glowing = none glows.
   - Ramps shift in hue: shadows toward cool or toward the ambient color, lights toward warm; middle steps most
     saturated. The engine does this for #hex and palette ramp; do not add gray or black versions by hand.
   - One material, one ramp. If two parts have the same color, separate them by value or by a shadow, not by a line.

5  DETAIL LAST, AND NOT EVERYWHERE
   - Detail gathers at the focus and thins out from there. Between busy places lie calm ones: at least a third of the
     figure has nothing on it but light.
   - A detail follows the form it sits on and has a reason (a scar where it was hit, wear on an edge, straps that hold).
   - Pixels belong to clusters: no lone specks, no strokes strewn over the skin, no bands that hug the outline
     (light comes from one side), no two-pixel steps that repeat into stairs.
   - Repeat one motif two or three times in different sizes (the form of the horn in the claws and in the belt buckle): that is
     what makes a design feel like one thing.

6  JUDGE IT LIKE SOMEONE WHO DID NOT DRAW IT
   view kind=read   far away, in black, in three values, with half-closed eyes. Answer its questions in words.
   Then: which three parts are the weakest? Rebuild the largest of them (sculpt NAME add=true). Two or three rounds like this are
   normal. Read "is not finished yet" in the receipts, but fix causes: a missing idea is not cured by a coat of fur.

A FAMILY (several bosses, a set of monsters, variants)
   - They share a style: scale, outline, number of tones, light, a few palette colors. They do NOT share a skeleton.
   - Before the second one, list for each: stance (upright, on all fours, crawling, hanging, coiled, rooted, floating), how many limbs,
     where the head is, the largest mass, how it attacks. Any two must differ in at least three of these.
   - Never start from the file of the last one. New joints, new parts, from the idea of this one.
   - lineup (tool, or ai-game-toolkit lineup) puts all of them side by side in black and names pairs that are one body in two colors.
   - A real recolor of one creature (rank, season) is fine when it is meant: spec variant_of=NAME.`;

export const SCULPT = `SCULPT: creatures and characters built in space (24 to 256 px)
How to work: help loop. Right and wrong side by side: help lesson build, lesson anchor, lesson growth, lesson bounce, lesson materials, lesson overlap.
First help design: the idea, the outline and the material decide how it is built. A new creature gets a new skeleton.
Drawing a turned body with contours is what goes wrong most: the figure ends up in a strict side or front
view, all feet on one line, limbs glued to the body, everything in middle tones. Placing it in space is
easier to get right, and the engine does the turning, covering, foreshortening, light and shadow.

SPACE   x = forward (where the nose points) · y = up, ground = 0 · z = its OWN LEFT. One unit = one pixel.
        At yaw=0 it looks to the left of the picture and its left side is near. yaw=35 turns the nose toward the
        viewer (90 = front), pitch=20 looks down on it. A third of the figure's length is hidden at yaw 50.

  sculpt NAME size=WxH yaw=N pitch=N shadow=COLOR LETTER=MATERIAL ...
    joint ROOT (x,y,z)                    the first one carries everything
    joint NEXT (x,y,z) parent=ROOT        chains: hip, knee, foot; the pose you give here is the rest pose
    joint LIMB (x,y,z) parent=ROOT mirror makes LIMB_l and LIMB_r; "LIMB" in a shape or pose then means both
    joint LIMB parent=ROOT down=N forward=N out=N [mirror]    the same without coordinates: up down forward back left right out in,
                                          counted from the parent; between=A,B at=0..1 starts from the line between two joints
    chain NAME (x,y,z) (x,y,z) ... n=N parent=JOINT [mirror]    joints NAME1 to NAMEn on a curve: tails, tentacles,
                                          serpents, trunks. In shapes, poses and waves NAME* means all of them, NAME*3
                                          the third: limb (NAME*,FIRST_R,LAST_R) or (NAME*,FIRST,MIDDLE,LAST) for a bushy one,
                                          tip=LETTER colors the end of a limb, ball (NAME*,r) = one per segment
          ... ring=N [axis=y|z|x] [arc=N] [vary=0..1] [stagger=N]    N such chains around the parent: y = a circle on the ground
                                          (tentacles, many legs), z = a fan seen from the side (tails), x = a star
                                          around the nose. Give the path of the first; vary makes them unequal,
                                          stagger puts every second one N behind and into shadow: arms of one color that
                                          lie side by side merge without it. Slim at the root, with gaps at the tips
    part PARTNAME                         a name for the lines after it, so that you can replace them later
    PLACES ON THE SKIN: do not guess where a surface is. (JOINT@front,...) is the place on the skin in front of that joint; lean it with
                                          degrees: @front+up30, @left+back45; +lift2 stands off, +lift-1 sinks in. (A:B:0.4,...) is
                                          a place 40% of the way from joint A to B, (A:B:0.4@left,...) the skin beside it.
                                          front back up down left right out in. What it sits on must stand on an EARLIER line;
                                          the receipt gives the numbers it found. Works in every point of every shape line
    LETTER muscle (PLACE) (PLACE) r=N [peak=0..1]    from where it starts to where it ends, over a joint: it lies on the body, thickest at peak
                                          (0.4), thin at both ends. Shoulder, thigh, calf, cheek, neck: this is what makes a tube flesh
    LETTER groove (PLACE) (PLACE) ... deep=1..3 · LETTER ridge ...    a crease with a light far lip (fold, gap between plates, mouth), or a raised
                                          line with a dark side (tendon, vein, bone). Dies out at both ends. Few, where forms meet
    LETTER foliage (PLACE,R) ... form=leaf|needle|drop len=N dense=0..1 tip=LETTER    crowns, bushes: each point is ONE mass, which the
                                          engine builds from clumps and leaf bundles, dark below, open at the edge. Two to four unequal
                                          masses at the ENDS of branches, wood showing between them; tip = blossom or fruit
    LETTER cover (PLACE,R) ... form=moss|grass|hang len=N dense=0..1 on=LETTERS    grows ON the skin and follows it: cushions with drips,
                                          tufts on what faces up, strands. Several unequal patches, larger on top, and hang below them.
                                          Never a flat ball laid on the body
    LETTER roots (PLACE,R) n=N len=N      from the foot of a trunk of radius R over what is under it; also vines, veins, claws of ice
    ragged=N on any shape                 its outline and its borders wander by N px (0.5 to 3): bark, stone, earth, torn edges. A border
                                          between two grown things is never a straight line
    LETTER paw (JOINT,R) form=toes|pad|hoof n=N claw=LETTER dir=(x,y,z)    a foot that carries: flat on the ground, wider than its ankle of radius R,
                                          toes that stand out in front. JOINT is the ankle, about 1.5 to 2 R above the ground
    LETTER ear (PLACE) len=N w=N dir=(x,y,z) cup=LETTER    a leaf that stands off the head, hollow in another color
    LETTER limb (JOINT,r) (JOINT,dx,dy,dz,r) (x,y,z,r)   a tube with a radius at each point, smooth through 3+
                                          folds=N [deep=N] = a skirt or robe: folds that open toward its last point
                                          open (word) = ends in a straight edge there instead of a dome: hems, sleeves, pipes
    LETTER ball (JOINT,dx,dy,dz,rx,ry,rz)                also (x,y,z,r); tilt=(swing,out,twist) turns it
    LETTER box (JOINT,dx,dy,dz,hx,hy,hz) round=N         half sizes: stone, armor, crates
                                          bevel=N cuts its edges into flat faces, taper=0..1 = width at the top: hulls, blocks,
                                          pillars, boots, hammer heads (tilt=180 widens upward)
    LETTER roof, window, door, vent, dial, wheel, tiles; row=N by=(x,y,z) on any line; veil, ribs=, fade= (thin skin): help places
    LETTER disc (JOINT,dx,dy,dz,R,H) axis=x|y|z round=N    R = radius, H = half its thickness: wheels, drums, barrels, axles
    LETTER rock (JOINT,dx,dy,dz,rx,ry,rz) sides=N seed=N    a stone with flat faces, each lit as one plane and with a light edge.
                                          Few large ones that overlap; another seed = another stone. rock (NAME*,FIRST,LAST) = one per
                                          joint of a chain. For anything of stone, ore, bark plates, heavy shell
    LETTER crystal (JOINT,r) (JOINT,dx,dy,dz,r) n=N spread=DEGREES sides=N    from its foot to its tip; second r near 0 = sharp.
                                          n = a cluster of unequal ones that lean apart. Ice, gems, glass, horns, fangs
    LETTER rubble (x,y,z,R) n=N size=MIN,MAX    broken stones in loose groups around something of radius R
    LETTER crack (p) (p) ... n=BRANCHES w=N seed=N    a jagged break ON the skin that starts at the first point and forks: one long
                                          one, from an edge inward, says more than ten strokes
    LETTER sheet (p) (p) (p) ...                         thin skin or cloth, a fan from the first point
    LETTER spikes (JOINT,dx,dy,dz,length) ... step=N dir=(x,y,z)    a row: crest, mane, claws, spines
    LETTER digits (JOINT,dx,dy,dz,r) n=N len=N spread=DEGREES dir=(x,y,z) stagger=N claw=LETTER    toes or fingers in a fan from
                                          a foot or hand of radius r, each with a knuckle and a claw. stagger = each toe that much
                                          further back: in a side view they would merge without it
    LETTER coat [(JOINT,dx,dy,dz,r) ...] on=LETTERS len=N w=N step=N dir=(x,y,z) lift=N form=hair|plate
                                          grows tufts or rows of scales on the shapes of THIS part that have those
                                          letters, or only within the areas given. dir = the way it lies, lift = how far it
                                          stands off; form=bump = warts, eggs, eyes (pupil=LETTER). It leaves the outline, covers seams, follows every pose.
                                          Toes and claws stay free of it. bare=[JOINT,LETTER,(JOINT,dx,dy,dz,r)] keeps it off
                                          more: what hangs on a joint, all of a letter, a round area (muzzle, beard, eyes);
                                          no tuft starts there or lies across. bare=none = also over the toes
    LETTER shell (JOINT,dx,dy,dz,rx,ry,rz) on=LETTERS thick=N trim=LETTER bands=N dir=(x,y,z)    ARMOR and carapace: the
                                          point and radii are the AREA covered, the plate takes the form of the body in
                                          it. trim = its edge (w=N wide), bands = overlapping strips along dir
    LETTER lathe | panel | strap | wear ...    MADE THINGS: a profile turned around an axis (hollow, with brim, opening, lining, trim), a flat
                                          piece cut to an outline, a band that lies on the body. Hats, clothes, bags, tools: help items
    LETTER fan (JOINT,dx,dy,dz,length) ... n=N w=N dir=(x,y,z) to=(x,y,z)    overlapping blades along a line, turning from
                                          dir to to: feathers, fins, leaves, frills. Two or three rows make a wing
    LETTER wing (SHOULDER) (ELBOW) (WRIST) len=N n=N w=N dir=(x,y,z) cover=LETTER bone=LETTER tip=LETTER    a feathered
                                          wing on its arm joints: long feathers trail toward dir and swing round over the
                                          hand, two rows of coverts over them. n is the least number: more are added until
                                          the outer edge is closed. Pose the joints and it folds or opens
    LETTER wing (SHOULDER) (WRIST) form=membrane len=N n=N dir=(x,y,z) to=(x,y,z) bone=LETTER    fingers from dir to to,
                                          skin with hollow edges between them and back to the shoulder
    LETTER blade (p) (p) ... w=N form=leaf|spade|arrow|fin|sword dir=(x,y,z)    a flat form with a ridge: tail tips, fins,
                                          leaves, spear heads; sword = straight ground edges and a point, w = half its width. dir = across it (up, so that a side view shows it whole)
    LETTER cloth (JOINT,W) (JOINT,W) ... folds=N deep=N dir=(x,y,z) trim=LETTER    capes, sashes, sleeves, banners: hangs along
                                          its points, W = half the width there, dir = across it (z if left out), trim = its
                                          hem. Put it on a chain and give that chain a spring. Two to four folds, no more
                                          On a figure the first point is the SEAM: put it near the back or the belt, and all of it is laid on
                                          the body, bends with it, and the rest gives way to legs and arms. part NAME float = leave it alone
    LETTER hand (JOINT,R) dir=(x,y,z) grip=0..1 palm=(x,y,z) len=N    palm, four fingers, thumb. dir = where the knuckles
                                          point, palm = where the palm looks; grip=1 closes around a handle at the JOINT
    LETTER foot (JOINT,R) len=N dir=(x,y,z) form=boot|point|bare sole=LETTER    heel, instep and toe with a flat sole. JOINT is
                                          the ankle, R its radius; the sole reaches the ground by itself
    LETTER branch (JOINT,dx,dy,dz,r) ... n=N len=N dir=(x,y,z)    a curved beam with n tines toward dir: antlers, coral
    LETTER eye (PLACE,R) iris= pupil= lid=    an eyeball in a socket under two lids. LETTER flesh, body, bone, ribs, mold:
                                          limbs and trunks with bone and muscle in them, dents and swellings: help anatomy
  hull (PLACE,UP,DOWN,WIDE) ...           ONE skin over cross-sections: trunks, skulls, horns, flaps, anything not a ball: help space
    LETTER dot (p) size=WxH · LETTER line (p) (p) w=N    single pixels ON the skin: mouth, teeth, seams, eyes of tiny heads.
                                          They move to the nearest surface; loose = free in the air (a string)
  end
  sculpt NAME ground=cut draws nothing below y=0: a body that rises out of sand, water or a grave.
  A point with a joint follows it in every pose; plain points follow the root, or at=JOINT.
  mirror (word) = also on the other side · blend=N = how softly it grows into the rest (0 = a hard seam, 1 = a
  muscle, 3 = one mass) · cut (or the letter .) = carve away · paint = color the skin inside this shape only
  · soft (shell) = bends with the body like leather; without it a plate that hangs on one joint keeps its form and size.
  Eyes: dot, or a ball with a dot on it. Dots on one joint keep their arrangement to the pixel while the head turns.
  · clear = jelly, glass, ghosts: what is inside shows through in mixed colors, more so the deeper it lies;
  the engine makes those colors itself · ring=N [axis= arc=] = N copies around the
  joint: teeth of a round maw, petals, eyes.
  WHAT IT IS MADE OF: every material spreads light in its own way, so name it. Living: fur feathers scales hide (thick cracked skin) leather.
  Grown: wood (grain, knots) bark leaves straw. Stone: stone rough cracks marble bricks. Cloth: weave knit rib quilt folds. The marks gather
  where light turns to shade and leave calm areas by themselves; glass is bright across from the lamp, and the ground lights far edges.
  BEFORE COLOR: view kind=form shows it in grey clay, in three tones and as an outline, and says which mass leads, what is a pipe or beads.
  Letters take finishes and surfaces as in sprite: :skin :metal :fur :scales :folds :planes (facets) ...
  :shine0 to :shine5 = how many steps above its own color a letter may go at most (LETTER=COLOR:fur:shine0 never gets
  lighter than its color). Fur, feathers and cloth stop at 1 by themselves; use it when something looks wet or plastic.
  Colors given as #hex get a deep ramp, near black to near white.

LIGHT AND ITS COLOR  (lines of the block, before or after the joints)
    light sun color=C from=(x,y,z) beam=0..1      in a room: comes in by the openings of its walls (help places)
    light key color=C [from=DIRECTION|(x,y,z)]     the main light: tints the lit side
    light fill color=C                             the color of the shadows. Warm key with cool fill, or the other way round
    light rim color=C [from=...] [power=N]         from behind: a thin colored edge that parts the figure from the background
    light lamp color=C at=JOINT|(JOINT,dx,dy,dz)|(x,y,z) reach=N [power=N]    a torch, a spell, a glowing core. Several may burn
    light none                                     takes them away. In motion: lamp at=JOINT color=C flicker=N (help motion)
  One strong colored light tells more than three. The engine makes the extra colors; the letters stay as they are.
  For lights of the GAME export with maps=true: NAME_base.png is the art without this light (help export).

WHERE THINGS ARE  Don't guess from the picture, ask:
    measure what=space a=NAME [b=POSE]        every part: its box in space, its pixels, how much of it is seen and what hides it,
                                              what it touches; joints in space and pixels; what floats, sinks or would fall over
    measure what=space a=NAME x=N y=N         what is at this pixel: the line that made it, and the point ON ITS JOINT there,
                                              ready to paste into a new dot, line or shape
    measure what=space a=NAME b=JOINT:JOINT   the way from one to the other in units, in words and in pixels
    view kind=sculpt                          side, front and top have rulers in the same units

PEOPLE  (heroes, villains, human bosses, townsfolk)
  Forms that know a body. They set no look: build, age, clothes and stance are yours. Joints: hip, chest, neck, head,
  then sho_l elb_l hand_l and thigh_l knee_l foot_l, and the same with _r.
    LETTER torso (HIP,R) [(WAIST,R)] (CHEST,R) (NECK,R)    pelvis, rib cage, shoulders; each leans with its own piece of the
                                          spine. wide= (across : deep), waist=, bust=, belly=, muscle= shape it; neck=LETTER bare
                                          skin, hips=LETTER trousers, belt=LETTER, collar=LETTER, skirt=LENGTH hem=LETTER folds=N = the tail of
                                          a tunic, coat or dress: it lies on the thighs and moves with them
    LETTER leg (THIGH,R) (KNEE,R) (FOOT,R)    thigh, knee, calf, ankle. muscle=, boot=LETTER high=0..1 (share of the shin),
                                          loose=0..1 = cloth gathers at the knee and over the boot, cuff=LETTER
    LETTER arm (SHOULDER,R) (ELBOW,R) (HAND,R)    the same with glove=LETTER high=, sleeve=LETTER short=0..1 (a short sleeve
                                          over a bare arm), loose=, cuff=LETTER
    LETTER head (HEAD,R) eye=LETTER white=LETTER brows=LETTER lips=LETTER    R = the skull. jaw= chin= nose= brow= long= make the
                                          person, dir= where the face looks, ear=0 none. Eyes take the pixels there is room for
    LETTER hair (HEAD,R) len=N n=LOCKS fringe=0..1 vary=0..1 hat=0..1 dir=    locks from the crown, unequal, ending in points. dir up = it
                                          stands. form=beard = along the jaw. Same R as the head. Long hair: limbs on a chain
  Then hand and foot in the letter of skin, glove or boot. A handle goes through the FIST, not the wrist: its joint lies about
  1.4 R further along dir than the hand joint, and it hangs on the hand joint.
  Joints are made for you: a point of bone outside the bend, a fold inside it, narrow wrists and ankles, a line where a limb
  passes in front of the trunk. Do not cover them with balls. Give knee and elbow a radius of about 2/3 of thigh and shoulder,
  wrist and ankle about 1/2, and bend them: a limb that is nearly straight has no joint to see. A foot whose joint ends a leg
  gets a heel and an arch; its R is that of the ankle or a little more.
  1. WHO, before any joint: age, trade, temper, what the hands are doing. Build follows: jaw, shoulders, belly, stance.
  2. GESTURE: one curve from heel to crown. The hip pushes one way, the chest answers the other, the head leads. Weight over
     one foot, the other out in front or behind; knees never both straight, feet at different x. The two arms do different things,
     with air between arm and body. Hip, chest and head exactly above each other = a post.
  3. PROPORTION is a choice by size: life is 7 to 8 heads. About 100 px: 5.5 to 6.5. 64 px: 4.5 to 5. 48 px: about 4.
     32 px: 3 to 3.5. Below 70 px make hands and feet a fifth larger too. Wrists reach the hip, elbows the waist, a hand is as long
     as the face, a foot longer. Left and right bones have the same length. measure what=space counts the heads.
  4. HEAD: brow, nose, chin leave the outline. Near a side view one eye, dark toward the nose, white behind it; one pixel
     changes the temper. Do not paint every feature: eye, shadow under the brow, mouth. Hair is one mass with a hairline, then a
     few locks that break the outline; hat or helmet sits low, on top of it, and leaves the face free.
  5. CLOTHES in layers, each with an edge: shirt, then vest, coat or plate (shell on=LETTER trim=), then belt, collar, cuffs, bag.
     Folds start where cloth is pulled or pressed: elbow, knee, belt, boot top. Between them it stays calm. Two or three values far
     enough apart that shirt, trousers and boots part at a glance; the brightest contrast near face and hands.
  6. Something hangs or trails: cape, coat tail, sash, long hair, a plume. One big shape says who it is, filled in black.
  A shape that no person wears (cut, spikes, extra balls) needs a reason. Never carve (.) near a face: it opens the skull.

ORDER OF WORK
  1. POSE FIRST. Decide what it is doing, then place the joints: weight over one foot, a bent spine, a head that
     leads, no two limbs alike. Standing to attention is a pose too, but rarely a good one. Give left and right
     their own joints when they differ; mirror is for things that hang on them.
  2. Masses: chest and hip as separate balls, limbs tapering, wide where muscles sit, narrow at the joints.
     Or let the forms do it: LETTER body and LETTER flesh through the same joints (help anatomy).
     Seams between two masses (small blend) are what reads as muscle; one big blend reads as a balloon.
  3. EXAGGERATE. Below 40 px heads are a third of the height, hands and feet twice life size. An eye needs a dark
     socket (3x2) with a bright 2x2 or 1x1 in it.
  4. Gaps: elbows out, knees apart, wings off the back. What leaves the outline tells what it is.
  5. view kind=sculpt shows six sides: something that floats or sinks in hides in one view and shows in the next.
     Not everything is an animal. Ask first what carries it (legs, coils, arms in a ring, a puddle, nothing), where it
     looks from, and what repeats. One regular thing plus one that breaks it is stronger than ten odd details.
     SIDE VIEW GAMES: yaw=10 pitch=4, not 0: the far legs step out, and the engine darkens them. Give left and right
     their own joints with feet at different x (or one lifted); let antlers, wings and horns of the two sides point
     apart, the far wing raised or swung forward so that its edge shows; digits with stagger= so that claws stay apart.
     All of it works at yaw=0 pitch=0 too, for games that allow no turn at all.
  6. Turn it: sculpt NAME yaw=N alone (no block). Try three angles, keep the one with the clearest silhouette.
  7. BIG ONES (bosses, 80 px and more) need more than bigger shapes. Three to five large areas in different values
     (back, belly, mane, armor, bare skin), not one color with thin lines on it. A form per 3 px of size: shoulder
     blade, elbow, knee, heel, brow, jaw. Coats of different length on back, belly and legs; keep face and feet
     bare, so the eye finds them. A clear near and far leg. Detail in groups, with calm areas between them.
     The answer to sculpt lists what still looks unfinished: work through it before you show the picture.
  8. view kind=sprite, and measure what=creature a=NAME: compares it with 1104 creatures drawn by people.
  8. Repair part by part: sculpt NAME add=true / part PARTNAME / all its lines / end. Last touches on single
     pixels with set, draw, grid (in=NAME): any later sculpt line removes them.

POSES AND ANIMATION
  pose NAME P JOINT=SWING               degrees; what hangs below the joint swings FORWARD (what stands up: back)
  pose NAME P JOINT=(SWING,OUT,TWIST)   out = away from the body on its own side, twist = turn left
  pose NAME P JOINT.to=(x,y,z)          put a foot or hand there; the two joints above it bend, in a hind leg
                                        (thigh, knee, hock, foot) all three by the same share. Use it to keep
                                        feet planted. JOINT.move=(x,y,z) shifts. yaw=, pitch= turn the view
  anim NAME A frames=N fps=N            keys: FRAME POSE [swap] [changes] [ease=in|out|over|linear|snap] [hold=N]; swap trades left
                                        and right, so half a walk makes the other half
    wave [joints] amp=N lag=0.1         tails, wings, breath (move=(0,1,0)); spin 360 = a turntable
  end
  Leave space for it: a larger size=, room=N under the feet.
  view kind=anim (frames=4: a quick look at four of them), export anim=A. Every frame is rendered from the model, so light, shadow and overlaps are right.
WHEN NOT: icons, items, tiles and anything under 24 px: sprite. Flat graphic styles: sprite with contours.`;

export const RIG = `RIGS: draw once, pose and animate (16 to 96 px)
A rigged sprite is drawn in PARTS on BONES. A pose moves the drawing lines through the bones; the
engine rasterizes, stacks and lights every part again. Contours stay clean at every angle, the light
stays where it is, a chest keeps its form when the arm before it swings away.
BEST WAY: make the still first, look at it until it is good, then rig THAT drawing. Drawing straight into
parts tends to lose the face, the color areas and the silhouette.

FROM A FINISHED DRAWING (made of drawing lines, not of letter rows)
  describe node=NAME                      numbers its lines
  sprite NAME add=true room=12            space around it for the poses (or [left,top,right,bottom]);
    bone ...                              all coordinates stay those of the drawing
    part BODY bones=BODY take=[a,12-15]   takes lines by letter or number; 7a and 7b are the two halves of
      LETTER path (x,y) ...               a mirrored line. Lines below add what was hidden (under = behind)
  end
Every line must go to a part. List parts back to front. The answer says in how many pixels the rig at
rest differs from the drawing, and where. Lines that cross two limbs (a row of claws) should be split first.

DRAWN AS A RIG FROM THE START

  sprite NAME LETTER=MATERIAL ...
    bone BODY (x,y) (x,y)                 from the joint to the tip; one bone without a parent carries all
    bone UPPER (x,y) (x,y) parent=BODY    limbs: a chain, upper then lower then hand or foot
    part PARTNAME bones=BODY z=0          the drawing lines after it are this part (help 64x64)
      LETTER path (x,y) ...
    part LIMB bones=[UPPER,LOWER] z=3     several bones: it bends at their joints
      LETTER limb (x,y,r) (x,y,r) (x,y,r)
    part OPENHAND bones=HAND z=4 off      an alternative, drawn but hidden until a pose says show=[OPENHAND]
  end

THE CREATURE MUST BE WHOLE
- Draw every part as if nothing stood in front of it: the far half of the chest, the hip under the
  thigh, the neck inside the collar, the back of the head behind the ear.
- Both sides of a joint overlap: the limb starts INSIDE the body, about its own radius past the joint,
  and the body is solid around that point. Then no angle opens a gap.
- One bone per thing that turns: jaw, ears, tail in 2-4 pieces, cloak, weapon (a bone of the hand that
  starts at the GRIP, or it swings away when the arm turns; what bends both ways from it gets two).
- Letters per part: the same ramp may repeat with its own letter. Far limbs -3, as in help 64x64; far
  parts depth=-1..-3, near ones 1..3, so turn=(dx,dy) can slide them.
- Leave room on the canvas for the widest pose plus 1 px for the outline.
- Hands and feet are parts of their own; bent joints at rest leave a limb room to reach and to push.
- view kind=rig shows the bones and every part alone. A part with a bite out of it is unfinished.

POSING   pose NAME POSE ...   angles in degrees from the drawing, clockwise
  BONE=25  BONE.move=(dx,dy)  BONE.len=0.7 (toward the viewer)  BONE.to=(x,y) (its tip goes there; it and its
  parent bend)  BONE.flip=1 (the elbow or knee points the other way)  BONE.hold=0 (stays flat)
  BONE.turn=(20,0) (turns what it carries right/up on its own axis, up to 35: eyes, mouth and markings slide
  over the round of a head, the outline stays; beyond that draw a second head and show= it)
  PART.z=5  hide=[..] show=[..]  turn=(2,0)  from=POSE (start from another pose)
- Start with the body, then the head, then limbs. One curve should run through the whole figure; a
  pose where only an arm moves looks like a puppet.
- Feet on the ground: .to for the shin, .hold=0 for the foot. The body can then move freely.
- Push it: at 32 px a change under 2 px is invisible. Check the silhouette alone.

ANIMATING   anim NAME ANIMATION frames=N fps=8-12 [mode=loop|once|pingpong]
  FRAME POSE [changes] [ease=snap|linear] [swap=[near:far,...]]
  wave [chain of bones] amp= lag= cycles=   lag [bones] by=
- Few strong keys: where it starts, the wind-up AGAINST the movement, the extreme, the recovery. Slow
  into a wind-up, one or two frames for the strike, a hold after it (ease=snap).
- Cycles: draw half of it and trade the limbs with swap= for the other half. A planted foot moves back
  evenly while the body passes over it, and lifts on the way forward. The body is lowest when the legs
  are widest and highest when they pass.
- What hangs follows late: wave for tail, hair, cloak; lag for ears and hands. Breath: wave with move=(0,1).
- view kind=anim shows all frames; the last picture lays them on top of each other: planted feet dark,
  tips fanned out evenly. Warnings name the frames where a part is cut off, a limb can't reach or the
  outline jumps.
- export PATH.gif anim=ANIMATION scale=4, or PATH.png for a sheet with a .json.

CHANGING IT   sprite NAME add=true / part LIMB / its new lines / end   redraws that part only; poses and
animations stay. edit NAME c=MATERIAL and copy ... recolor= work as on any sprite, motion included.`;

const SPACE = `SHAPES IN SPACE: how to model what you can't turn in your head
WHY IT GOES WRONG  You write numbers and never see the thing turn. Sizes along one axis you judge well; what a form looks like from
  behind, or how two of them meet, you guess. Balls and tubes invite that: each is easy to place, and together they look like
  balloons tied in a row, with a dark groove around every one. So do not stack volumes. Draw OUTLINES, and let one skin run over them.
HULL  one skin over a row of cross-sections, for anything that is thick here and thin there
  LETTER hull (PLACE,UP,DOWN,WIDE) (PLACE,UP,DOWN,WIDE) ...    PLACE = JOINT, or JOINT,dx,dy,dz, or x,y,z. How far the skin lies from that place
         upward, downward, and to EACH side. On upright parts UP is the back and DOWN the front. One number instead of three = round.
         edge=0..1   0 round, 1 eight flat faces (0.4). A mass needs a top, a side and an underside: 0.5 to 0.7 for skulls, brutes, hides.
         cap=0..2    how far its two ends bulge (0.6; 0.1 a flat cut) · sharp (word): a crease at every section instead of a curve
         dir=(x,y,z) which side counts as up · blend= mirror tilt= as with a ball
  It bends with its joints without a gap: let ONE hull run through several joints rather than one per bone.
HOW  1. SIDE VIEW FIRST. List the places along the middle line. At each write the height of the back and of the belly: that is UP and DOWN.
     2. FRONT VIEW. At the same places write half the width. It is NOT the same curve: a rib cage is deep and narrow, a pelvis wide.
     3. Neighbors differ: no two sections alike, the widest at least half as large again as the narrowest. Equal numbers make a sausage.
     4. Where the outline turns (brow, breast, heel), put a section on both sides of the turn. Four to seven sections make a mass.
     5. Limbs start INSIDE the trunk. A groove around a shoulder means that it is stuck on.
A HEAD is one hull from the back of the skull to the nose: skull, brow (the widest), a step down to the bridge, muzzle, tip. A second
  flat one below it is the jaw. Ears, horns and fins are hulls too: thick at the root, almost nothing at the tip.
FLAT THINGS  a flap, a strap, a tongue, a fin: UP and DOWN near 1, WIDE large, edge=0.8 cap=0.2.
LOOK  measure what=profile a=NAME [b=PART]    both outlines as text with a ruler, and the masses that meet in a bare groove. The numbers in it
         are those a hull takes: change the one that is wrong. After every large change; it costs less than a picture.
      view kind=pixels    front, side and behind in the pixels of a 3D game. Nobody plans the back: look at it each time.
      One change at a time, and say before it which row of the outline should move, and where to.
`;
const ANATOMY = `BODIES: bone, muscle, hands, eyes (lines of a sculpt block; help sculpt first)
A row of tubes with balls on them is what an unfinished creature looks like. These forms are ONE skin each, and know what lies under it.
They read the skeleton you gave: which way a limb bends says where the knee cap, the calf and the heel go, for any number of joints.
What they don't have you draw yourself with hull, the form they are made of: help space. Read it first.
MADE FOR FEW PIXELS  everything is seen small, as a sprite or in a coarse 3D picture. A form smaller than three pixels is noise. Two broad
  masses and a narrow joint make a limb. Do not add bumps to a body that already reads; change its proportions. Judge in view
  kind=sprite and kind=pixels, never in a large smooth picture.
ORDER  skeleton with bends in it (a straight leg shows no muscles) → body → limbs → head → hands and feet → eyes → mold → color.

TRUNK
  LETTER body (REAR,R) [(BELLY,R)] (CHEST,R) [(NECK,R)]    any animal or monster, lying or upright: pelvis, belly, a deep rib cage,
         haunches, shoulder blades. R = half its height there. wide= across : high (0.8 a runner, 1.2 a brute), muscle= bone= 0..1.5,
         tuck=0..1 how far the belly rises toward the hips, ribs=N hollows between ribs, spine=0..2 bumps down the back,
         edge=0..1 round to flat planes (also flesh).
         People in clothes: torso (help npc, help sculpt).
LIMBS
  LETTER flesh (JOINT,R) (JOINT,R) (JOINT,R) ...    arm, leg, hind leg with a high heel, neck of a brute. One line from the body to the
         foot. Thick near the body, then tendon and bone. muscle=0..1.5 bone=0..1.5. R at a joint is the bone there, so let it be
         thin: a wrist half as thick as the upper arm, a heel a third of the thigh. dir=(x,y,z) says which side is the front where
         the limb is straight.
  LETTER muscle (PLACE) (PLACE) r=N [w=N n=STRANDS]    one more muscle on top of all that. w= makes a fan, as wide as that where it
         starts and gathered at the second place: breast to arm, back to shoulder, jaw to temple.
HANDS
  LETTER hand (JOINT,R) dir=(x,y,z) palm=(x,y,z)    dir = where the fingers go, palm = where the palm looks. R = half the width of the
         palm: about two thirds of a head for people, a whole one for brutes. n=1..6 fingers, spread=DEG, len=N, claw=LETTER or
         nail=LETTER. grip=0 open to 1 a fist. curl=(FIRST,...,LAST,THUMB) bends each by itself: pointing, a claw, holding a cup.
         No hand hangs flat and open: 0.3 at rest, 1 around a handle, and the two hands differ.
         Below about five pixels it becomes a mitt by itself: then only size, tilt and grip count.
EYES are things of their own, never a dot painted on the skin (that is right only for heads under ten pixels)
  LETTER eye (PLACE,R) iris=LETTER pupil=LETTER lid=LETTER [glint=LETTER]    LETTER is the white. It cuts a socket, sets a ball in it and
         closes two lids over it. lid = the letter of the skin around it.
  where  (HEAD@front+left30+up20,R) puts it half into the head; the same with right30 for the other one, or mirror. Hunters look forward
         (left20 to 35), what is hunted looks sideways (left60 to 80). On the level of the middle of the skull or lower, not on top.
  size   R a sixth to a fourth of the head. Larger is a child or a joke, and a ball that stands out is a frog.
  look   open=0..1 (0.75), slant=DEG (above 0: the outer end is higher: fierce; below: sad, tired), brow=0..1.5 a ridge that throws a shadow,
         form=round|slit|bar, wide=0..1 how much of it is iris, dir=(x,y,z) where it looks.
  alive  joint eye PLACE parent=head mirror, then (eye,R): a joint whose name has "eye" in it turns only the ball: pose NAME P eye=(0,0,20) looks aside.
         blink=JOINT hangs the upper lid on a joint of its own: turn that to close it.
BONES THAT SHOW
  LETTER bone (PLACE,R) (PLACE,R)    a shaft with two knobs at each end, R = the end. LETTER ribs (TOP,R) (END,R) n=PAIRS w=THICKNESS
         wide= deep=    an open cage with spine and breast bone, for skeletons and wrecks of bodies.
LAST TOUCHES
  LETTER mold (PLACE,R) by=N    like a thumb in clay: pushes the skin out by N over a round area, or in with a minus. Cheek, brow, a hollow
         temple, a sunken flank, a swollen knuckle. Its edges are soft. The place is best said as JOINT@DIRECTION. The letter is that of the skin.
WRONG → RIGHT
  legs as limbs of one thickness → flesh, with a radius at every joint that is smaller than the one before
  a skull of three balls → one hull of five sections with a step at the brow (help space)
  a ball for a hand → hand with dir, palm and grip · a dot for an eye → eye with lid
  body, haunch and shoulder all as large → one is the largest: shoulders for strength, haunches for speed, belly for greed
  hard rings where forms meet → the same letter on both and a larger blend=, a first limb point deeper in the body
  every muscle at 1.5 → strong where it works (the jumping leg, the striking arm), calm elsewhere`;

const GROUPS = `GROUPS: things made of things (lines of a sculpt block, help sculpt)
A room holds furniture, the furniture holds things, the things have lids and handles. A person wears an armor, the armor is a
helmet, a breastplate, two gauntlets. Say so, and every one of them stays a thing of its own: it can be moved, turned, posed,
copied, hidden, replaced or made into a picture alone, together with all that belongs to it.

  group NAME                    the parts and joints that follow belong to it, until the next group line or \`group none\`
  group NAME in=GROUP           a group in a group, as deep as you like; part NAME in=GROUP says it for one part
  group NAME at=(x,y,z) turn=DEG  or a relation (help places): on=, against=, below=, beside=, before= ...
      a group with a place is modeled around its own zero, at its foot, facing x, as a piece is. Everything in it is measured from
      there: at=(x,y,z) of what lies in it, joints too. A group without a place only ties parts together: the armor on a body,
      whose parts hang on the joints of that body
  group NAME2 at= like=NAME     a second one with everything in it. Its parts are called NAME2_PART, or say NAME2.PART
  drop NAME                     takes a part or a group out, with all it holds

NAMES ARE PATHS where one word is not enough: DESK.LAMP, on=DESK.TOP, (DESK.LAMP.top,dx,dy,dz). A relation to a group means all of it.
LATER, each with sculpt X add=true ... end:
  group DESK turn=DEG           the same desk turned, its things go along; with at= or a relation it goes elsewhere
  group DESK / part NAME / ...  opens it again: one more part, or a new form of an old one
  sculpt X hide=[NAME,...]      kept but not drawn; hide=none shows all
  sculpt NEW from=X group=NAME size=WxH    that group as a sculpt of its own, with its materials: an icon, a pickup, a loot drop
IN MOTION a placed group is a joint of its name: pose X p DESK=DEG, tween [LID] turn=, spring, aim. A hinge is where its zero is: put
  the zero of a lid at its back edge, of a door at its side. Signs: swing + lifts what lies in front (+x); twist + takes the front
  toward the left (+z), so a door whose hinge is at its left opens outward with +, one with the hinge at its right with -.
HOW TO CUT IT UP  one group for what one would pick up, open, wear or knock over as one thing; one part for what is made of one
  piece. Ask of each thing: does it move by itself? Is there a second one? Could someone take it? Then it is a group.
SEE IT  describe node=X shows the tree with places; view kind=plan and measure what=place take a group as one thing.`;

const MOTION = `MOTION: how to time it, and rules that work it out (for the anim block of a sculpt; help sculpt first)

LIKE AN ANIMATOR
  1. Poses first, few and strong: each must read in solid black and differ clearly from the next. Push it further than
     looks right in the still; in motion it is seen for a tenth of a second.
  2. An attack is wind-up, hold, strike, hold, recovery. The WIND-UP goes the opposite way with the whole body, is slow and
     then waits (hold=N): that is what the player reads. The strike takes one or two frames. Let the blow go past its goal,
     hold it two or three frames, come back slowly. Boss: long wind-up, short strike. Player: the reverse.
  3. Force starts at the ground: hip, then chest, shoulder, elbow, hand, weapon. delay [CHEST,SHOULDER,ELBOW,HAND] by=0.5
     makes each follow the one before. Never everything on the same frame. Eyes and head look first.
  4. Slow at the ends, fast between. ease=in before a hit (gathers speed), ease=out after it, over = shoots past and
     settles; the default is slow at both ends but flows THROUGH a key that lies on the way. Never ease=linear for bodies.
  5. Whatever hangs arrives late: spring for cape, hair, tail, belt; wave with lag for things that move by themselves.
  6. Weight: before a jump and after a landing the body goes down. A walk is contact (legs wide), DOWN (lowest), passing,
     UP (highest), then the same for the other side; root.move does it, the chest turns against the hips. Heavy ones: slower, lower.
  7. Idle: breath of one or two pixels in the chest, arms half a beat later, the feet planted. Not everything moves.
  8. Plant feet with JOINT.to=(x,y,z) in every key, or they slide.
  The answer to anim lists what an animator would object to. measure what=motion a=NAME b=ANIM shows the timing chart: how
  many pixels each joint travels per frame. Then view kind=anim, and look at every frame.

TWEENS: one thing on its own clock (sculpts, drawn rigs, and any picture)
  tween [NAMES] turn=|move=|size=VALUE [start=F] [for=N] [ease=NAME] [stagger=N] [repeat=N|loop] [yoyo] [gap=N] [from]
Keys pose the whole body at once; a tween moves a joint or a group from its place to VALUE beside them, and several add up.
  VALUE    turn=DEG or (swing,out,twist), move=(x,y,z), size=FACTOR or (x,y,z) (squash: lower and wider). A list [(..),(..),(..)] is a
           path it flows through, the first is where it begins: an arc needs three
  start    a frame, seconds (0.4s), after (when the tween above ends), with (together with it), after+2, with-1
  for      how long; without it to the end. It keeps what it has reached
  from     turned around: it begins at VALUE and arrives in its place (things that fall, slide or grow into the picture)
  yoyo     and back again; repeat=N times, gap=N frames of rest between. A loop has to end where it began: yoyo, or whole turns
  stagger  each name of the list starts N frames after the one before (a row of lamps, plates, doors); negative = from the last
  ease     quad, cubic, quart, expo, circ, sine with _in (gathers speed), _out (arrives softly), _in_out; back goes past and returns,
           elastic swings out, bounce falls and rebounds (back:N, elastic:N, bounce:N for more), steps:N ticks like a clock,
           (x1,y1,x2,y2) is a bezier curve. Key frames take the same names: FRAME POSE ease=NAME
  Which one: what is thrown _out, what falls _in and then bounce, what is pushed by a body back, machines sine or linear, a clock steps
  tween camera yaw=DEG pitch=DEG   turns the view · tween lamp power=N reach=N   dims the lamp of this animation
  tween whole move=(dx,dy)  the picture itself over the canvas, in pixels: the only one for shapes, tiles, effects and other
                            things without joints (anim NODE NAME frames=N ... end works on them too)
FROM ONE ANIMATION INTO ANOTHER: a key may be a moment of another one. FRAME walk@3 is the pose of walk at its frame 3, so
  a short anim from walk@N to idle@0 is the transition between them. What springs did is left out.

RULES
A rule stands beside the key frames (FRAME POSE ...) and is worked out for every frame. All of them close
their loop. There are no ready-made gaits: the numbers are yours. NAME* = a whole chain, sho = both sides.

ANATOMY
  delay [JOINT,JOINT,...] by=FRAMES   each joint of the list does its keyed move that much later than the one before
  step [FEET] stride=N lift=N lag=0.5 duty=0.6   feet stand on the ground while the body passes over them, then
        swing forward; the leg above bends by itself. lag = how much later each next foot is (1 = a whole
        cycle), duty = share of the time on the ground (over 0.5 walks, under it runs). The answer names the
        speed at which the game must move the creature so that no foot slides.
  spring [CHAIN] stiff=0..1 damp=0..1 gravity=N [pin=JOINT] [floor=Y]   weight that arrives late: tails, ears,
        ropes, chains, cloaks. pin holds the far end, floor keeps it above a height.
  noise [JOINTS] amp=(swing,out,twist) speed=N   small restless movement that never repeats inside the loop
  pulse [JOINTS] amp=0.05   swells and shrinks what hangs on a joint: breath, a heart, a throat
  flex [ELBOW,KNEE] by=0.2   the muscle above a joint thickens as it bends
  aim [JOINT] at=JOINT|(x,y,z) [max=DEG]   looks at, points at;   hold [HAND] at=JOINT   grips what moves

RIGID PIECES (blend=0, or they melt together; wheels are "LETTER disc (JOINT,0,0,0, RADIUS, HALF THICKNESS)")
  turn [JOINT] turns=N axis=z   drive [JOINT] from=JOINT ratio=-R   gears: R = teeth of the first / teeth of the second
  slide [JOINT] along=(x,y,z) rod=JOINT   a piston on a rail; its rod to that joint keeps its length. Draw the
        rod as a limb from one joint to the other.

LIGHT
  lamp at=JOINT reach=N power=1 [flicker=0..1] [color=COLOR]   a light in the scene of the body: it brightens and
        tints the sides that face it
  light from=DIRECTION [to=DIRECTION] [orbit=360] [flicker=0..1]   moves the main light
FIRE, SMOKE, BREATH, SPARKS, LIGHTNING, RAIN: fx (help fx). follow=SCULPT.JOINT hangs it on a joint.

ORDER: key frames and waves, then step/hold/slide, then springs over everything. Check with view kind=anim:
planted feet dark in the last picture, tails fanned out evenly.
MOTION COMPUTED BY THE GAME (a hand that follows the mouse, feet on real ground): help export, rig=true.`;

const MESH = `3D MODELS FOR FIRST PERSON AND OTHER 3D GAMES
A sculpt has a real form, so it can leave as a model: few triangles, one texture with even pixels, skeleton, clips.
  export PATH target=glb [height=METRES] [texel=N] [tris=N] [lod=N] [collision=false] [maps=true] [split=true]
         [pixels=true: the game draws its 3D world as steady pixel art, help pixels3d]
         [ink=true: only its shader, light as on the sprite, help ink]
         [stepped=true] [light=baked] [density=N] [node=NAME]         look first: view kind=mesh
Tested in Godot 4 (drag it in) and three.js; Blender, Unreal, and Unity with the glTFast package read the same format.
height      how high it stands in the game. Without it one pixel of the sprite is 1/32 m. density = texels per metre instead
texel       texels per unit of the sculpt; without it, as many as the sprite has pixels. 2 for what comes near the eye: things
            held in the hand, faces, doors. All things of one game should end up near one density (the report gives texels per metre)
tris        a limit; the form gives way evenly. A creature needs 1000 to 5000, a prop 50 to 800, a furnished room 1000 to 4000
lod=2       two lighter files for far away, NAME_lod1 and NAME_lod2
collision   the model says itself what is solid; nothing is typed by hand. Elsewhere than in Godot: boxes along its own form in the
            file, a post for people and beasts, read by artsystem-solid.js (help solid). Godot: a body inside the file; people
            and beasts want a capsule of the size the report gives. true: also NAME_collision.glb, or a body for people, too.
            false: nothing (what one walks through on purpose)
light       soft (default): the texture holds only colors, pattern and creases, the lights of the game do the rest. Lamps of
            the sculpt come along as real lights. baked: light and shadows are painted in and the model needs no lights at all
split       every group is a node of its own, to move, hide or pick up from code. Without it one draw call holds all of it
stepped     clips jump from drawing to drawing instead of gliding
WHAT MOVES  every anim becomes a clip (loops marked), every pose a clip of one key. Joints are the bones; in a sculpt that is
            no place they are there without any anim too: hang a weapon on the bone of a hand. A clip with a step says how many
            metres per second it walks: move the body just as fast, or the feet slide.
WHERE IT STANDS  (0,0,0) of the sculpt is the origin of the model: put the ground at y=0 under the middle, for a thing that is
            held put the grip there. x (forward) becomes +Z of the file.
BUILDING FOR IT  a player walks around everything and looks up at it, so
  - finish the back, the underside, the inside of what opens; a fitting shows on the side it was put on
  - no holes to hide by the angle, no part that only works from one view (sheets have two sides but no thickness worth seeing)
  - one sculpt per thing that repeats or moves alone (a door, a chair, a lamp); a room is its walls, floor and what never moves
  - pieces of a level that shall fit together: the same length for all (say 64 units), walls that end exactly there, no trim
    beyond the end, and the same colors
  - round forms cost triangles, boxes and patterns (brick, boards, tiles, windows) nearly none
WHAT IS WORN TOUCHES  the export looks at every clip: a blade, a bag or a cape that stands a little off the figure is drawn up to
            it, one that is too far off is named. Read these notes and put it right in the sculpt.
Making the whole game: help game3d (what is solid, what burns, what to look at before it is done).
view kind=mesh shows it in coarse pixels, as the game does, from four sides, its triangles, and as a player sees it; anim=NAME picks the clip. Its text says
what it costs. For a whole game in one go: ai-game-toolkit init --target glb, then build.`;

const INK3D = `INK: a 3D model with the light of its sprite
Usual materials take a color and darken it by the light that is missing: shadows turn grey, edges soft, metal looks like paint.
A sprite is made the other way: the light of a place is ONE number, and the ramp says which color that is. The ink shader does
this in the game, for every angle and every moving lamp. So the ramps you chose for the sprite ARE the shading of the model.
  export PATH target=glb pixels=true (or ink=true: the shader alone, on a normal screen)     look first: view kind=pixels
three.js     artsystem-ink.js     await ink(gltf, { follow, sun, sky })     Pixels keeps ink materials as they are
Godot 4.3+   artsystem_ink.gd     ArtSystemInk.apply(node); a node ArtSystemPixels does it by itself
             NAME_ink.png must stay beside NAME.glb. Import it as it comes: no compression, no mipmaps
elsewhere    the .glb still holds its usual texture and looks like before
IN THE MAP, per texel: which ramp, how the full sculpt slopes (not the simplified mesh), how open the place is, what the
             pattern adds, what kind of surface. The finish of a material decides that kind:
             metal has a bright sky, a dark horizon and a glint; skin glows a little in the shade; the shapes cloth and coat take
             no light from behind; fan, wing and sheet are thin: light falls through them, so neither side goes black;
             wet, gem and glass have a sharp glint; glow needs no light
follow       0 to 1, usually 0.75: how far the light on the FORM turns with who looks. A sprite is always seen from its lit side;
             with a light that only stands in the world half of all views are black. Shadows on the ground still fall away
             from the sun. A place has no follow: its walls keep their light while the player walks about
sun, sky     gain, when a scene of your own is lit stronger or weaker than usual
WHAT YOU CAN DO FOR IT
  - ramps of five or more steps that shift in hue from dark to light: a grey or short ramp gives a grey or flat model
  - the right finish on every material; two materials side by side want different values, not only different hues
  - form in the sculpt instead of painted shadows: a painted shadow stays when the light moves
  - view kind=pixels puts the sprite beside the model from the same side. Is the model poorer there, look for a thin part that got
    lost, a material without finish, a pattern finer than two pixels; not for more light. The text below the picture counts it:
    LOST ON THE WAY INTO 3D names the letter, its line and the side. Repair that before you export
  - look at FROM THE FRONT and BEHIND as long as at the side you built: a flat blade, wing or sheet is a line from its edge. Give
    it thickness, or put a second one across it. Mind what is black there: a color with nothing darker below it loses its form
  - a person is as good in 3D as it was built: with torso, arm, leg, hand, foot, head and hair, a stance, and five or more worn things
    (help sculpt, help items) it comes out like its sprite; from limbs and balls it stays a dummy, and the note says so
  - the steps of each ramp are set by the sprite: how often it is dark, middle and lit from your side, so often is the model. Get
    the sprite right first, at the yaw where most materials show in light AND shade; a flat sprite makes a flat model
  - a dark line between feathers, plates or fingers is LETTER groove, in the letter of the skin. A marker color stays a marker
COST         one texture and three reads per pixel, no normal, roughness or environment maps. One sun with a shadow, any number
             of lamps the engine allows.`;

const GAME3D = `A 3D GAME: what goes wrong between good models and a good world
There is an engine for it that does all of this by itself: help engine. How to make the game itself: help \"engine process\". What follows is for models in a program of your own.
SOLID  Every .glb says what of it is solid, box by box, from its own form (help 3d, collision). Use that. Boxes typed by hand are
  forgotten for half of the things and wrong for the rest.
  three.js   import { Solids } from "./artsystem-solid.js"; const world = new Solids();
    world.add(gltf.scene)                          a thing that stands; { at: matrix } for one copy of many that are drawn together
    world.add(person.root, { moves: true })        a thing that moves, turns, opens: a door, a lid, a person
    world.update()                                 once a frame, before anyone walks
    world.move(from, by, { r, tall, step, but })   → where a body of that radius ends up: it slides along walls and climbs low steps
    world.ground(x, z, y, ...)                     the floor under it
    world.check(scene, { floor })                  → everything one can see at the height of a body and walk through. Call it once
                                                   when the world stands, and again after every change: the list has to be empty,
                                                   or hold only what is meant (grass, water)
    scene.add(world.show(THREE))                   draws the boxes over the world
  Then walk through every door, both ways. A list that is empty and a door that is shut for good are the same mistake twice.
  Godot      the bodies are in the file. Debug > Visible Collision Shapes shows them. A CharacterBody3D gets a capsule of the size
             the report gives.
JOINED  A figure is seen from behind, from the side and in motion. What it wears hangs from a joint of the body it touches, and there is
  something that holds it: a belt with a loop, a clasp, a strap. A leg whose knee follows the ground is still one form with the
  hip: run the limb through both joints. The export measures all of that in every clip and names what it moved.
FIRE   A lump that glows is a picture of a fire. One that moves: a joint in the sculpt where it burns, and an effect that hangs on it
    joint burn (X,Y,Z)                             in the sculpt; no flame is modelled, only what glows under it (embers, a wick)
    fx NAME fire size=WxH color=[DARK,...,LIGHT] n=N follow=SCULPT.burn        (help fx: fire, smoke, sparks, jet, fall, burst)
  Its pixels are as large as those of the sculpt. Two together are richer: a few sparks over a fire, smoke over a chimney.
  export target=glb puts it into the file, and the runtime beside it:
  three.js   import { Fire } from "./artsystem-fire.js"; const fire = new Fire(); const [flame] = fire.add(gltf.scene);
             px.fire = fire;   without Pixels: fire.render(renderer, camera) after the picture of the world
             light.intensity = STRENGTH * flame.power;   flame.on = false puts it out;   flame.play() starts a burst
  Godot      ArtSystemFire.apply(node); a node ArtSystemPixels does it by itself
  A fire without a light on what stands around it looks pasted in: give each a warm lamp of short reach.
BEFORE IT IS DONE  look at the running game, not only at the models:
  - world.check(scene) is empty, and every door can be walked through
  - each kind of person and beast from the front, the side and behind, one arm's length away, in the middle of a step
  - each room through its window from outside, and the street from inside
  - two pictures half a second apart: flames, water, cloth and people differ
  - by day and by night
  - at the size of the screen the player has. Zoomed in, faults show that nobody sees, and the ones that matter get lost`;

const PIXELS3D = `3D PIXELS: a 3D world that looks like pixel art and keeps still
A plain low resolution picture of a 3D scene crawls: with every step and turn all pixels are chosen anew. Here the scene is
drawn from a point that stands still, into a cube around the player, and every pixel goes back into the world as a small tile
on the surface it came from. Turning the head changes no pixel; walking only shifts tiles, until the point moves on by a step.
No voxels: the models stay light meshes (help 3d).
  export PATH target=glb pixels=true     the model, and beside it the runtime. Look first: view kind=pixels
three.js   artsystem-pixels.js      new Pixels(renderer, scene, camera, { rows: 180 }), then px.render() in place of
           renderer.render(). px.moving(thing) for what moves or plays clips, px.touch() after a change to what stands still,
           px.hand = a scene of its own for what the player holds
Godot 4.3+ artsystem_pixels.gd      a node ArtSystemPixels in the running scene. Bodies that move, scenes with an
           AnimationPlayer and the group "moving" are found by themselves; refresh_scene() after adding or removing things.
           Tonemapper of the environment: Linear. It takes render layers 16 to 20
rows       pixels over the height of the screen: 140 coarse, 180 usual, 240 fine: more looks like a smooth model with a filter on it. The cost grows with its square
light      models of this system bring an ink map: they are lit like their sprites, in the colors of their ramps (help ink)
line       color of the line around things that move
steps, dither, outline    (for other models) levels of light, dots where two levels meet, strength of the dark lines at edges
palette    a list of colors: every pixel of the picture takes the nearest. Give each material dark, middle and light,
           or things change hue where the light changes
cell       how far the point steps, in metres; near a wall or a person it takes smaller steps by itself
fire       effects that move: px.fire = fire (help fire3d)
grain      how much finer than the pixels the picture is taken for what the point could not see. 1 is cheaper
refresh    sides of the standing world drawn anew per frame. 1 keeps moving lights alive, 0 is for light that never changes
MAKE IT CHEAP  call moving only what moves: the rest is drawn one side a frame. Few draw calls and few lamps with shadows
  per room, since every side that is drawn anew pays for them.
DRAW FOR IT    the picture has few pixels, so the model needs few details: large plain areas, clear steps between materials,
  nothing thinner than two pixels at the distance it is seen from. Texels of the texture about as large as pixels of the
  screen at two or three metres: 48 to 96 texels per metre (the report gives them). Finer patterns turn to noise.
  Light does the drawing: few lamps with a clear side, soft light from the sky low.
LIMITS  what the point could not see (through a window, behind a post, at arm's length) is drawn from the eye, in the same
  pixels and tones; they stand still while the head turns and shift a little when it walks. Nothing is shown as a smooth model.
  Shiny spots stay where the point saw them. Fast turns of a creature still change its pixels.`;

const EXPORT = `INTO ANY PROGRAM
export PATH target=T [scale=N] [maps=true] [rig=true] [node=NAME] writes ALL animations and poses at once.
(CLI: ai-game-toolkit export FILE.art --target T --out FOLDER --maps --rig)   3D and first person games: target=glb, help 3d
${Object.entries(TARGETS).map(([k, v]) => `  ${k.padEnd(10)} ${v}`).join("\n")}
All frames have one size, cut to what is ever drawn, with a pivot on the ground under the creature, so
nothing jumps between animations. groundSpeed in the JSON = pixels per second at which feet don't slide.
maps=true   NAME_base.png, the art nearly without its own light and with no colored light: use THIS with the normal map when
            colored lights of the game shine on it, or its light counts twice; NAME_n.png, the way every pixel faces (OpenGL style: green is up), and NAME_glow.png, what
            shines by itself: lights of the game move over the art.
dirs=4      every animation facing down, left, right and up from one sculpt (help npc); 8 adds the diagonals
rig=true    NAME.rig.png + NAME.rig.json: a sculpt cut into one piece per joint. Standing still the pieces
            are exactly the sprite. The runtime (artsystem-rig.js, or artsystem_rig.gd for Godot) plays the
            animations and adds rules at play time: reach, aim, spring, step, plant, rotate. Use the frames
            wherever a fixed animation will do: they are redrawn and relit for every frame, while pieces of a
            rig only turn, so wide bends show their joints.

SET UP A PROJECT ONCE
  ai-game-toolkit init [DIR]    recognizes the engine; writes artsystem.json, an art folder with notes for AI
                          agents, and the MCP server's entry (--client cursor|vscode|gemini|all)
  ai-game-toolkit build [DIR] [--watch]    every NAME.art / NAME.art.json in the art folder → files for the engine
In artsystem.json, "files": {"NAME": {"scale": 2, "rig": true}} changes options for one source.
Through MCP: setup, then project_save into the art folder builds as well; build does all of it.`;

const JOINS = `JOIN: every piece holds on to something
A model falls apart when a piece ends beside its neighbour instead of in it. The engine looks at every sculpt, at rest, in every
pose and in every clip, and closes what is open. Its answer names what it did: "NAME, joined: ...".

  sculpt NAME join=small        the default: a piece that is a little off slides on, a post goes on until it carries the roof
  sculpt NAME join=true         however large the gap: every piece that hangs in the air goes to what is nearest
  sculpt NAME join=false        nothing is moved, only told
  LETTER ... join=NAME          this line belongs to that part, group or joint: it goes there, however far, and moves along with it
  part|group NAME join=NAME     the same for all of it
  LETTER limb ... reach[=NAME]  this limb goes on the way it points until it touches NAME, or whatever comes first
  part NAME float               it is meant to hang free. So does everything called hover, orbit, spark and the like

WHAT COUNTS AS HELD  A piece is held where it touches what moves with it: the same joint, or one next to it. An arm that swings past a
  sword does not carry it, one corner does not carry a cape. What stands on the ground needs nothing; on a body only feet stand.
NOT JOINED, N pieces: these were too far off for a guess. Say what they belong to with join=, or join=true for all.
COMES APART, in a clip: it touches at rest and tears off in motion. It hangs on the wrong joint: join=JOINT, or build it on that joint.
BUILD IT SO  End inside, not at the skin: a limb starts a radius deep in the body. Name places instead of numbers: (JOINT), PART.top,
  on=, against=. What is worn is made on the joint it is worn on. measure what=contacts lists what touches what.`;

const INTERIORS = `INTERIORS: rooms, doors, and your things in them (3D worlds, and rooms one looks into)
Say what stands by what; the engine finds the places, keeps doors and windows free, walks through and tells what is wrong. All
numbers are units of your sculpts. There is no ready furniture: a thing is a sculpt of yours, or a size that waits for one.

  plan NAME metre=UNITS wall=THICK high=HEIGHT player=WIDTHxHEIGHTxSTEP
    room NAME size=WIDTHxDEPTH                  width goes across (z), depth along x
    room NAME size=WIDTHxDEPTH beside=ROOM side=SIDE shift=N     one wall between them
    door NAME in=ROOM side=SIDE at=N wide=N high=N swing=in|out|none hinge=left|right model=SCULPT
    window NAME in=ROOM side=SIDE at=N wide=N high=N sill=N
    thing NAME model=SCULPT high=N              its size is measured; high= scales it
    thing NAME size=WIDTHxDEPTHxHEIGHT round flat                a block until the model is there; flat: one walks over it
    put THING as=NAME in=ROOM against=SIDE|any at=N|N% n=N gap=N    its back to the wall; without at= the first free place
    put THING in=ROOM corner=SIDE,SIDE          its back to the first of the two
    put THING in=ROOM at=(X,Z) turn=DEG n=NxM step=(DX,DZ)       from the middle of the room, once or in rows
    put THING around=NAME n=N sides=[SIDE,..]   on all sides of it, looking at it; gap below zero: pushed in under it
    put THING beside=NAME side=SIDE    put THING before=NAME     before: in front of it, looking at it
    put THING on=NAME n=N                       on its surface, where that is free; spot=(X,Z) says where
    face=NAME|SIDE turn=DEG up=N                with any of them
  end

SIDES  front (+x), back (-x), left (+z), right (-z), also for around= and beside=, there as the thing itself sees it. A thing looks
  along +x of its sculpt: model a cupboard with its doors, a bed with its foot, a chair with its open side toward +x. at= along a
  wall is counted from its middle.
SEE IT  the answer is a map with every place and the list TO REPAIR. view kind=plan draws it (green: the player gets there, orange:
  too tight, red: wrong). view kind=room shows it furnished, from above and from the eyes of who stands in it; node=PLAN.ROOM one
  room from two sides. measure what=plan tells it again after a model has changed.
WALLS  sculpt NAME place=true ... with the line  plan NAME wall=LETTER floor=LETTER ceiling=LETTER build=BUILD boards=BUILD frame=LETTER
  glass=LETTER  gives walls with the openings in them and the floors, as parts of that sculpt; every wall is called ROOM_SIDE, and
  your own lines go beside it. The lines are made once: after a change of rooms or openings send that sculpt again.
INTO THE GAME  export target=plan: NAME.json in metres (rooms, wall boxes, doors with hinge and both turns, windows, every thing with
  at, turn, scale and body) and a .glb of each model in the same measure. Place them by a loop, never by hand.

ORDER  1. Rooms and the ways between them, things as sizes. Walk it (view kind=room) before you model anything.
  2. What the room is for stands where one sees it from the door. Large things to the walls, the middle for what people gather at.
  3. Model the things, change size= to model=, and look again. 4. Small things last, in groups, where hands would have left them.
JUDGE  Would one know from the door what is done here? Is there a way of about two players' widths from door to door? Does the eye
  find one brightest or largest place? Do heights change along a wall? Is something of the next room to be seen? Is every wall used or
  empty on purpose? Is there a sign of who lives here? What does the owner touch first in the morning, and can they get to it?`;

export function helpText(topic?: string): string {
  if (!topic) {
    const byTopic = new Map<string, string[]>();
    for (const d of REGISTRY.values()) {
      const l = byTopic.get(d.topic) ?? [];
      l.push(`  ${d.verb.padEnd(8)} ${d.summary.split(". ")[0].replace(/\.$/, "")}`);
      byTopic.set(d.topic, l);
    }
    const parts = ["ARTSCRIPT COMMANDS (help loop FIRST: how to work; help design for anything that should look good; help lessons: right and wrong side by side for light, form, texture, material, overlap, sizes, placement, color, lines, values, folds; help VERB for syntax, keys and an example; help conventions; help lint; help engine: the 3D engine, whole games you write, play and measure by tool; help \"engine process\": from a request to a finished game in eight stages, with pages on game design, level design, game feel, art and polish; help items: hats, clothes, armor, bags, tools from 24 px; help places: buildings, vehicles, rooms, dioramas, sets of icons; help anatomy: muscle, bone, hands and eyes that are more than tubes and dots; help groups: things made of things, armor on a body, drawers in a desk; help interiors: rooms with doors and furniture laid out by relations, checked and exported; help join: how pieces hold together; help portrait: faces with moods for dialogs and character cards; help npc: players and villagers of 24 to 40 px in four directions; help small: items, characters, monsters and tiles at 8-48 px; help 32x32: more for 24-48 px; help 64x64: drawing sprites with contours, 32-96 px; help motion: timing, tweens and easing, planted feet, springs, gears, lamps; help export: engines and project setup; help sculpt: creatures built in space, any angle, posed and animated; help rig: drawn parts on bones; help materials)"];
    for (const [t, l] of byTopic) parts.push(`${t}:\n${l.join("\n")}`);
    return parts.join("\n");
  }
  { const e = engineHelp(topic); if (e) return e; }
  if (["design", "idea", "concept", "boss", "bosses", "family", "variants", "silhouette", "critique-art", "pixelart", "pixel-art"].includes(topic)) return DESIGN;
  if (["loop", "start", "process", "method", "how", "review", "critique-loop", "examples"].includes(topic)) return LOOP;
  { const m = /^lessons?\b[\s:]*(.*)$/.exec(topic); if (m) return m[1] ? lesson(m[1]).text : `LESSONS: right and wrong side by side, on plain balls, boxes and sheets. help "lesson NAME" shows the picture (command line: ai-game-toolkit lesson NAME out.png)\n${Object.entries(LESSONS).map(([k, l]) => `  ${k.padEnd(11)} ${l.title}`).join("\n")}`; }
  if (topic === "conventions") return CONVENTIONS;
  if (topic === "lint") return "LINT RULES\n" + Object.entries(RULES).map(([k, v]) => `  ${k.padEnd(22)} ${v}`).join("\n");
  if (["small", "sprites", "16x16", "characters", "monsters", "tiles"].includes(topic)) return SMALL;
  if (["32x32", "32", "24x24", "48x48", "medium", "surfaces", "surface"].includes(topic)) return MEDIUM;
  if (["items", "item", "clothes", "clothing", "hat", "hats", "helmet", "helmets", "armor", "armour", "outfit", "equipment", "gear", "props", "tools", "lathe", "panel", "strap"].includes(topic)) return ITEMS;
  if (["space", "hull", "shape", "shapes", "form3d", "profile", "blobs", "blobby", "skull"].includes(topic)) return SPACE;
  if (["anatomy", "muscle", "muscles", "flesh", "hand", "hands", "eye", "eyes", "body", "bodies", "bone", "bones", "ribs", "mold", "limbs"].includes(topic)) return ANATOMY;
  if (["join", "joins", "joined", "connect", "connections", "attach", "floating", "reach"].includes(topic)) return JOINS;
  if (["interior", "interiors", "layout3d", "plan", "plans", "floorplan", "furnish", "furniture"].includes(topic)) return `${INTERIORS}\n\n${verbText("plan")}`;
  if (["group", "groups", "grouping", "subgroup", "subgroups", "hierarchy", "nesting"].includes(topic)) return GROUPS;
  if (["build", "building", "buildings", "house", "houses", "vehicle", "vehicles", "machines", "room", "rooms", "place", "places", "diorama", "isometric", "street", "window", "windows", "roof", "set", "sets", "icons", "veil", "glass"].includes(topic)) return PLACES;
  if (["npc", "npcs", "player", "players", "villager", "villagers", "topdown", "top-down", "directions", "dirs", "spritesheet"].includes(topic)) return NPC;
  if (["portrait", "portraits", "face", "faces", "avatar", "avatars", "dialog", "dialogue", "bust", "mood", "moods", "expression", "expressions"].includes(topic)) return `${PORTRAIT}\n\n${verbText("portrait")}`;
  if (["64x64", "64", "96x96", "drawing", "drawn", "contour", "contours", "large"].includes(topic)) return DRAWN;
  if (["sculpt", "sculpts", "sculpting", "creature", "creatures", "human", "humans", "people", "person", "space", "lighting", "lights", "turnaround", "model"].includes(topic)) return `${SCULPT}\n\n${verbText("sculpt")}`;
  if (["motion", "timing", "tween", "tweens", "tweening", "ease", "easing", "transition", "attack", "animator", "delay", "procedural", "physics", "spring", "walk", "step", "gears", "machine"].includes(topic)) return MOTION;
  if (["3d", "mesh", "glb", "gltf", "fps", "first-person", "first_person", "3d-game", "model3d", "lod", "collision"].includes(topic)) return MESH;
  if (["game3d", "solid", "solids", "collisions", "fire3d", "effects3d", "fx3d", "world3d", "walk3d"].includes(topic)) return GAME3D;
  if (["ink", "shader", "shaders", "shading3d", "light3d"].includes(topic)) return INK3D;
  if (["pixels3d", "3d-pixels", "3dpixels", "pixels-3d", "shadowglass", "texels"].includes(topic)) return PIXELS3D;
  if (["export", "engines", "targets", "workflow", "setup", "init", "godot", "unity", "phaser", "pixi", "tiled", "gamemaker"].includes(topic)) return EXPORT;
  if (["rig", "rigs", "rigging", "bones", "bone", "part", "parts", "animation", "animate", "posing", "poses", "frames"].includes(topic)) return RIG;
  if (["materials", "material", "finish", "finishes"].includes(topic)) return materialsText();
  if (!REGISTRY.get(topic)) {
    const s = suggest(topic, [...REGISTRY.keys(), "conventions", "lint", "npc", "items", "portrait", "small", "32x32", "64x64", "sculpt", "groups", "space", "anatomy", "rig", "motion", "export", "3d", "pixels3d", "ink", "materials", "design"]);
    const near = s.length ? null : searchPages(topic, [["loop", LOOP], ["design", DESIGN], ["conventions", CONVENTIONS], ["small", SMALL], ["32x32", MEDIUM], ["64x64", DRAWN], ["items", ITEMS], ["space", SPACE], ["anatomy", ANATOMY], ["joins", JOINS], ["interiors", INTERIORS], ["groups", GROUPS], ["places", PLACES], ["npc", NPC], ["portrait", PORTRAIT], ["sculpt", SCULPT], ["rig", RIG], ["motion", MOTION], ["3d", MESH], ["game3d", GAME3D], ["ink", INK3D], ["pixels3d", PIXELS3D], ["export", EXPORT], ["materials", materialsText()], ["lint", Object.entries(RULES).map(([k, v]) => `${k}  ${v}`).join("\n")], ...[...REGISTRY.keys()].map((v) => [v, verbText(v)] as [string, string]), ...enginePages()]); if (near) return near;
    return `no help for "${topic}"${s.length ? ` — did you mean ${s.join(" or ")}?` : ""}\n\n${helpText()}`;
  }
  return verbText(topic);
}

function verbText(verb: string): string {
  const d = REGISTRY.get(verb)!;
  const keys = Object.entries(d.keys).map(([k, v]) => `  ${(k + "=").padEnd(12)} ${v}`).join("\n");
  return `${d.verb}: ${d.summary}\n\nsyntax:\n  ${d.syntax.replace(/\n/g, "\n  ")}\n${keys ? `\nkeys:\n${keys}\n` : ""}${d.flags?.length ? `\nflags: ${d.flags.join(", ")}\n` : ""}\nexample:\n  ${d.example.replace(/\n/g, "\n  ")}`;
}
