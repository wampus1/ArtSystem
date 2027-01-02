# Changelog

What each version added and why, newest first. Up to v0.65 the project was called **ArtSystem** and its command `artsystem`; older entries keep that name.

## v0.68: two ways to test a game that do not depend on knowing it

Whoever wrote a game tests what they thought of. These two tools find the rest.

- **`game_brute`: a neural network that plays.** It plays the real game over and over on every processor, learns which choice pays in which situation, and tries to break it and to win it. It reports errors, endless loops, broken rules (`never=`), places one is stuck in, the quickest way to win, what one can win without (`without=`), what never happened, and how much is won by chance. Each find is shortened and written as a `.play` test that repeats it. What it has learned stays in `.brute/`, and the next call goes on from there. No package and no graphics card is needed.
- **`game_playtest`: the game as a person meets it.** Over an existing test it says which words were gone before they could be read, which keys nobody named, what was walked past unnoticed and which hits nobody could see coming; then practised, usual and new players repeat the play with human reactions and aim. With `begin=true` an agent plays step by step and gets only what the screen gives: numbers instead of names, no state, a world that goes on while one reads. Every step names a goal and an expectation, and the end lists where either failed.
- **Pictures** stop drawing once four frames in a row are alike (they took 13 each time), and the page of a visit stays open between its steps: 5 s a step where it was 21 s, on a machine without a graphics card.
- **Scripts**: `try LINE` may fail without the play failing. `go` ends when a panel stops the world.
- **Fixed**: looking along a line from the player of a level one has left ended in a stack overflow. The network found it.
- **Help**: pages `engine brute` and `engine playtest`, and both tools in the stages of `engine process`.

## v0.67.1: found by making one whole game

A game was taken through all eight stages of `help "engine process"`. What stood in the way was in the engine:

- **A camera of `game.eye` keeps the angle the game asked for** (`look.fov`). Until now it drew 62 degrees when the eye itself named none, so everything was smaller than planned.
- **Escape opens the menu** also while a panel that has nothing to say is waiting; before, such a panel could block it for the whole game.
- **`explore` and `go`** answer a panel that stops the world, or say that one does, instead of reporting that the player is stuck.
- **`thing.play(null)`** ends a clip that goes round.
- **`game.scatter`** takes a range for `turn`, as it does for `scale`.
- **Panels** refuse sizes nobody can read and an `align` that does not exist; help says that `size` and `wide` are pixels.

## v0.67: what the large engines have as systems of their own

Compared with Unity, Unreal and Godot, eleven things had to be written by hand in every game. They are now parts of the 3D engine. Each costs nothing until it is used.

- **Vehicles and mounts**: cars and tanks on sprung wheels, boats, things that fly. The player and others get in, ride and get out; a vehicle can follow a road by itself.
- **Moves of the player**: crouch, slide, dash, jumps in the air and off walls, ledges, ladders, gliding, swimming.
- **Roads and rails**: a smooth line through places. Lay a road along it, build a bridge, send a train down it.
- **Forces**: wind, belts, lifts of air, low gravity, magnets, small planets.
- **Breaking**: a thing comes apart into pieces of its own model, smaller where it was hit.
- **Effects and abilities**: effects change numbers for a while and give them back; pools such as mana; abilities with a price, a wait and a reason when they are refused.
- **Minds**: people weigh what matters most right now, and remember where they last saw somebody.
- **Cameras** that stand ready and take over when they count. **Mirrors, screens and portals** that one can walk through. **Colors** of the whole picture.
- **Kinds made from kinds**: a variant is written in one line.

Three new pages of help (`engine motion`, `engine minds`, `engine cameras`). Scripts can get in, drive to a place and get out.

## v0.66: a new name

The project is now called **AI Game Toolkit**, because it makes whole games and not only art. The package, the command and the MCP server are `ai-game-toolkit`.

Projects that use it keep working: the commands `artsystem` and `artsystem-mcp` still exist, and `artsystem.json`, the runtime files (`artsystem-pixels.js` and the others), the file formats and the `ARTSYSTEM_*` variables keep their names.

## What's new in v0.65: from a request to a finished game

`help "engine process"` leads an AI through eight stages, each with a gate that a tool can show. Pages on game design, level design, game feel, art and polish give the steps: what to do, with what, when it is done, and where to go back to if it is not. No starters, genres or looks in them.

- Lines for scripts that measure: `metrics` (what the player's body can do, and how to build for it), `pace` (quiet stretches, and when something is new), `feedback` (acts that nothing answers within 0.1 s).
- `game_check` lists under NOT FINISHED what a player would miss: ends no test reaches, silent acts, plain forms.
- `game.freeze(secs)` for the weight of a blow; a sweep in which nothing changes says so.

## What's new in v0.62: what the large engines have

![A tunnel through a hill, loose boxes, a rope bridge of links, smoke, a panel with slots](examples/engine/parts.png)

- **Real bodies**: boxes tip over edges, stacks stand and fall, whoever walks pushes. Hinges with motors, ropes, springs, chains; ropes snap. Rigged models go limp and get up again.
- **Layers of movement**: a second clip from one joint on, a head that follows, joints bent by hand, feet on steps, code at a moment of a clip.
- **Panels, slots, icons drawn from the models, pins, a small map**, all as plain data: a script presses what a person presses.
- **What surrounds the play**: a menu, pause, slow motion, volumes, keys that can be changed, saves that outlast the page, other languages (`game_check` names the missing words).
- **Directed scenes**: cameras with paths, two people in one shot, words and walks one after another or at once. Skipping puts everybody where they would have ended.
- **Effects that last**: emitters, trails, marks on surfaces, weather that stops at roofs, fades. **Sound** from its side, dull behind walls, music that goes over.
- **Groups**: forms and flocks with one search for a way, ground that slows, hearing, cover.
- **Caves and overhangs** in open ground, drawn as one shut surface, with two floors at one place for feet, ways, bodies, rays and the camera.
- **Large worlds**: squares that are built when somebody comes near and remember what happened there.
- **Several players**: every machine runs the same game, only what is pressed goes over the net. What was written for one player works for eight. `game host DIR` hands it out; scripts play it with `join` and `as`.

What it costs, on one core: 8 boxes in a stack at rest nothing, 100 walkers in a form 0.1 ms a tick, a flock of 200 0.5 ms, eight players with 60 people around them 0.12 ms, running through a world of 2 km 0.09 ms (the slowest tick 14).

## v0.61: cuts of any form, liquids that push, rides, a fuller rewind

![A round tunnel, a crater, a slanted slice, things with holes in them](examples/engine/cuts.png)

- **Cuts of any form in anything**: `game.carve` takes a box, ball, post, cone or ramp, turned any way, out of walls, floors, blocks and, with `of`, out of models made here, posed ones too. The inside of the cut is closed and painted, what is solid follows, the hole goes with the thing and into saves.
- **What runs pushes what else runs**: each has a weight; the heavier lies below and lifts the lighter, and none gets lost.
- **`go` rides in every view**: lifts, ferries, wheels of platforms, several one after another. It learns the course by watching, also when a thing moves by its own code. `can(place, metres, "ride")` asks for it.
- **Rewinding takes the world with it**: `keep: "world"` on a tape brings back timers, tweens, dug and painted ground, blocks, maps, cuts and what runs.
- **Two who walk straight at each other** pass. Before, they could stand face to face for good.

## v0.60: parts for games nobody has thought of yet

Much of what v0.58 and v0.59 added fitted the games it was found with. Each of those parts was taken apart again: what is the rule behind it, and for whom does it not hold yet? The checks use other cases on purpose.

![Sand in heaps, a creeping mass held by a wall, a lamp](examples/engine/general.png)

- **Everything built can change**, not only open ground: `game.carve` cuts into walls, floors, ceilings and blocks, `map.set` makes a cell another one, a block can be moved, resized and taken away. Ways, water, picture, saves and the solver follow.
- **Whatever runs or heaps up**, not only water: thin, thick or creeping, or sand, grain and snow that lie at a slope and carry who walks on them. As many kinds at once as wanted.
- **All light counts**, not only the sun: lamps, by range and strength, with what stands between; the moon less than the day.
- **Tapes of one thing, a kind, a list or everything**, with size, turn, state, life, data and the state of the game. `back` brings back who has gone. Following works backwards, too.
- **Sticking to a joint** that moves in a clip, and to forms of any proportion. What is held in a hand now follows that hand through every clip; before it hung where the hand is at rest. The core also read the clips of models from the wrong place, so that a door opened by a clip was solid in the wrong spot.
- **`go` jumps in every view**, over gaps and up ledges, with the physics of the game; `can(place, metres, "jump")` asks for it.
- **Zones that take `"all"`** notice what rolls, swims or is moved as well. A kind can always `avoid` something.
- **Small details of any form** (not only balls) stay on what they are put on in 3D, and are named when they are sunk into it.
- **Help searches every page** for a word that is no topic, not only the engine's.

## v0.59: rules that are not walking and hitting

Four stranger games were built with the engine as it was: one with loops of time, one in which water is led by digging, one in which only the shade is safe, one with a ball that everything sticks to. What was missing became a part anyone can build other rules from.

![Scenes of four test games](examples/engine/mechanics.png)

- **Ground that changes**: `game.shape` digs, heaps, levels and paints. Ways, water, shadows and the picture follow.
- **Running water** that finds its level, is held by walls and gates, breaks through when they go, carries what floats, and loses not a drop. Still water costs nothing.
- **Light as a rule**: `game.lit(place)` says how much sun reaches it, behind moving things as well.
- **The past**: a tape writes down what a thing does. Another one plays it, or it goes back in time.
- **Sticking, turning about any direction, rolling, growing**, and **a hand instead of a player**: pointer, click, drag, a free camera.
- **`game_solve`** plays every order of the moves it is given: possible and how short, impossible, or where one is lost without knowing it. The answer comes with a test ready to save.
- **Seeing a rule work**: `graph` draws any value over the play, `map of` any value over the ground, `film` puts moments side by side, `go ... avoid` plays carefully. `game_look test=NAME secs=N` shows any second of a test.
- **Help that searches**: `help engine WORD` finds the lines that have the word.
- **Repaired**: studs, buttons and spots on a hollow form vanished in 3D; small forms sunk into another one are now named, with the way out; `ragged=` was refused by lathe and panel; an opened locked gate still blocked the way; `game_look` ignored `test`; `game_lag` counted far too many draw calls.

## What's new in v0.58: what three small games asked for

A side-view game, a top-view one and a first-person one were built with the engine as it was. Everything that got in the way became a tool or a fix.

- **Things that move carry who stands on them**, and turn with them.
- **Shots, life and hits**: `flies` for a kind and `e.shoot(...)`, `life`, `e.hurt(n, { by, push })`, `game.checkpoint`, `lowest` for falling. A shot never passes through a thin wall, at any speed.
- **What one feels**: `game.burst`, `game.beam`, `game.shake`, and bars in the HUD with `of`.
- **A script can play a side view**: `go` jumps gaps, up through ledges, waits for a lift and rides it. `map` is drawn from the side there, with what can be reached by jumping and what only with a ride. `game_check` judges reach the same way.
- **A script can react**: `if`, `else`, `while`. A loop that keeps failing stops and says so once.
- **All models side by side** with `game_look show=models`, with sizes and clips. A picture in which hardly anything can be made out is called DARK or PALE, with numbers.
- **The world stands still** after `game.finish`. Names count per kind (`NAME1`, `NAME2`). `e.after` and `e.every` end with their thing.
- **Repaired**: a tween begun in the `then` of another was lost; ways led through thin locked doors; a jump went up through ceilings; `game.ray` did not answer as its help said. One broken line in a source is now told once instead of once per line that needed it.

## What's new in v0.57: every screenshot twice

`game_look`, and `shot` in `game_play`, now give two versions of a picture: as it is, and marked. The marked one tells an AI what it is looking at.

- **Every thing has an outline in a color of its own, a number and a name**, the same name that `go`, `use` and `one("NAME")` take. Walls, floors and ground have letters. Many small things of a kind share one number.
- **Where it is.** Dotted lines on the ground at 2, 5, 10 m and so on, or the world's own x and z from above; a ruler in pixels; boxes around what is written on the screen.
- **A list goes with it**: what each number is, how far, where in the picture, how much is hidden and by what. It also names what is in this direction and can't be seen, and zones that have no form.
- `focus=NAME` marks the parts of one thing, for example the joints of a figure. `marks=false` leaves the marked version out.
- The names come from the scene, pixel by pixel, not from guessing at the picture.
- The package holds no models, pictures or game content, and a test keeps it so.

## What's new in v0.56: a 3D engine for AIs

Whole 3D games, written, played, tested, measured and tuned by an AI. There is no editor and nothing to click: a game is a folder of text, and every tool answers in words, with a picture where one helps. `help engine` explains it page by page.

| Tool (MCP) | Command | What it does |
|---|---|---|
| `game_new` | `artsystem game new DIR` | An empty game: a bare ground and a player. No template, no sample content |
| `game_play` | `artsystem game play --script "..."` | Plays by script, in well under a second without a browser: `go`, `use`, `expect`, `wait until`, `see`, `map`, `explore`, `shot`. The answer says what happened, second by second |
| `game_look` | `artsystem game look` | What the player sees, any other view, the world from above, a map in letters, or the same in words |
| `game_check` | `artsystem game check` | What is broken, missing, floating, overlapping, stuck, out of reach or never heard. A player that tries everything by itself, and all tests |
| `game_lag` | `artsystem game lag` | What is slow: by whose code, in which part of the map, at which moment, by which model and in which view, then what to change first |
| `game_tune` | `artsystem game tune` | Named values: list, set, and compare over many plays in a table |
| `game_build` | `artsystem game build`, `serve` | A folder for any web server, or a local link to play |

- **It fits the rest of ArtSystem.** Sources in `art/` build themselves into the game. Models bring their skeleton, clips, lamps, fire, solid form and lighter versions; plans of interiors come in with rooms, furniture and working doors. The picture uses the same pixels and light as the sprite.
- **It is exact.** The same seed and script give the same game every time, in Node as in the browser. A test holds or it doesn't.
- **Mistakes explain themselves.** A wrong name gets the line and the right name. A model that isn't there yet gets a stand-in, so the rules can be tried first. A loop without an end is stopped and named.
- **It is fast.** 4,300 things and 300 walking people take about 1.4 ms of the 16.7 ms a tick has. Equal things are drawn together, far ones lighter.

See DESIGN 89 for how it works and what it can't do.

## What's new in v0.55: capes that are worn

The whole upper edge of a cape now lies on the shoulders and back it hangs from, bends with them in every pose and clip, and the rest gives way to legs and arms instead of cutting through them. Nothing has to be written for it. See DESIGN 88.

## What's new in v0.54: pieces that hold, rooms that work

- **Models hold together by themselves.** The old check looked at the resting pose only, took any touch for a hold (a sword that leaned on a swinging arm passed), cried wolf over leaves and robes, and left the sums to the author. Now every sculpt is looked at in its poses and clips, small gaps are closed on the spot (a post goes on until it carries the roof, a cape slides onto the shoulders), and the answer says what was done. `join=NAME` and `reach` on a line tie the rest; `part NAME float` is for what hangs free. `help join`.
- **Interiors.** `plan` lays out rooms, doors, windows and your own models by relation: against a wall, four around a table, on a shelf, in a corner. It finds free places, keeps doors and windows clear, walks through as the player and lists what to repair. `view kind=room` shows it furnished from inside, a `plan` line in a sculpt builds its walls and floors, `export target=plan` hands every place to the game in metres. `help interiors`.

## v0.53: steady up close, smooth on slopes

- **Pixels up close no longer crawl.** What the probe can't see is now cut into pixels around a point that stands still while one walks. On a test wall 1.4 to 11% of the picture changed with every step; now none of it does.
- **Slopes are slopes.** Ramps and roofs travel in the `.glb` as planes beside the boxes, and `world.ground()` follows them: no stairs under the feet.
- A thing that is hidden, a candle in the player's hand say, takes its flame along.

## v0.52: a 3D world that holds together

Four faults of a first person game that was built with ArtSystem, repaired where they came from. `help game3d` has the whole list of what to check.

- **What is solid comes from the models.** Every `.glb` says it box by box, from its own form; `artsystem-solid.js` moves a body through that world, and `world.check(scene)` lists everything one can see and still walk through. In that game's town the list went from 1169 things to 4, with every door still open. In Godot the bodies are now in the file by default; `collision=false` leaves them out.
- **What is worn touches the body, in every clip.** A sword that only leaned on a swinging arm is drawn up to the hip, a cape lies on the shoulders and over the armor, and the export says what it moved. Legs whose knees follow the ground no longer tear off the body.
- **Fire, smoke and sparks burn in 3D.** `fx ... follow=SCULPT.JOINT` leaves with the model and moves in three.js and Godot, in flat pixels, all effects in one draw call.
- **Everything is in pixels**: through a window, behind a post, at arm's length. The plain smooth model is never shown any more.

## v0.51: people in 3D like their sprites

<img src="examples/ink/people.png" width="900" alt="a traveller and a guard as sprites and as 3D models from four sides, and the same guard built from tubes">
<img src="examples/ink/people-game.png" width="900" alt="five people in three.js">

- **The sprite sets the ramps of its model.** Before, levels were guessed, and shade came out a step too light, lights a step too dull: about 70% of the contrast. Now the finished model is looked at once from the author's side, and each material is as often dark, middle and lit as in the sprite. The shader costs the same.
- **Clothes in layers stay in order**: a shirt that breaks through a coat in small islands goes back under it.
- Hems no longer break into dots, flat metal faces no longer go black, capes keep their folds from behind.
- **A person made of tubes is called a dummy**, in `view kind=pixels` and at the export, with the forms that are missing.

## What's new in v0.50: what got lost on the way into 3D

<img src="examples/ink/lost.png" width="900" alt="crab, eagle, guard and serpent: the sprite, then the 3D model from the same side, the front and behind, before and now">

Another AI exported its own sculpts and got needles for crystals, black wings and flat fur. Most of that was ArtSystem's fault:

- **Blades keep both halves.** One half of every leaf, fin and crystal blade faced inward and was not drawn.
- **Fur and feathers make an outline.** Tufts that stand off the body are now geometry (at most 500 tufts of two triangles, bent with their joint); before they were only painted on.
- **Wings, fans and skins let light through**, so they no longer go black from the front or from behind. Coverts lie on both sides of a wing.
- **Cloth shows its folds from every side**; spikes are never thinner than a pixel.
- **`view kind=pixels` counts the losses** and names letter, line and side: a material that shrank, an outline that is gone, a side that is black.
- Pure magenta as a "draw a dark line here" marker gets a warning that points to `groove`.

## What's new in v0.49: models with the light of their sprites

<img src="examples/ink/compare.png" width="900" alt="six creatures: the sprite, the 3D model of v0.48, the same model with the ink shader, and from the side and behind">

The 3D models looked duller than the sprites they came from: muddy shadows, no contrast, no glints. Usual materials darken a color by the light that is missing. A sprite adds the light up to one number and looks the color up in its ramp. Now the models do that too.

- **The ink shader** (`help ink`): `artsystem-ink.js` for three.js, `artsystem_ink.gd` for Godot 4.3+. Shadows, lit sides and glints are the colors of your ramps, metal mirrors a horizon, moving lamps tint what they reach. Slopes come from the full sculpt, not from the simplified mesh.
- **Light that turns with the viewer**: a sprite is always seen from its lit side. With a fixed sun half of all views were black. `follow` says how far the light on a form turns along; cast shadows stay with the sun, and rooms keep their light.
- **3D pixels** draw a line around things that move and darken what lies behind an edge, as sprites do.
- **`view kind=pixels`** puts the flat sprite beside the model from the same side, so that a loss shows.
- `export target=glb pixels=true` brings it all along, `ink=true` only the shader. One texture, three reads per pixel: no slower than before in either engine (measured without a graphics card). Files grow by about two thirds.

<img src="examples/ink/game.png" width="900" alt="the same scene in three.js by day and by lamplight, before and after">
<img src="examples/ink/godot.png" width="900" alt="the scene in Godot 4.3, by day and by lamplight">
<img src="examples/ink/hall.png" width="700" alt="a hall with columns, standing in it and from behind">

## What's new in v0.48: one skin instead of stacked balls

<img src="examples/hull/creatures.png" width="900" alt="a hound, a horned brute and a drake: the sprite, and the same model as 3D pixels from the front, the side and behind">

Creatures looked like balloons tied together: every mass was a ball, a dark groove ran around every joint, and nobody had looked at them from behind.

- **`hull`** (`help space`): one skin over a row of cross-sections, `(PLACE,UP,DOWN,WIDE)`. The numbers are the ones you read off a side view and a front view. `edge=` goes from round to flat planes. It runs through several joints and bends with them without a gap. Trunks, skulls, horns, ears, flaps.
- `body`, `flesh` and `paw` are made of it now, from the same lines as before. Limbs grow out of the trunk. A heel is round and as wide as the ankle.
- **`measure what=profile`**: side and front outline as text with a ruler, and the masses that still meet in a bare groove, with the blend that fills it.
- **3D pixels**: 180 rows instead of 240, fewer levels of light, no dots over flat skin, only a breath of painted shadow in creases. `view kind=pixels` shows front, side and behind.
- Rows of spikes bend with all the joints they stand on, not only with the first.

<img src="examples/hull/before-after.png" width="900" alt="three creatures from the same lines, drawn by v0.47 and v0.48">

## What's new in v0.47

**Bodies with bone and muscle, eyes that are eyeballs, and checks for what floats, clips or blocks the way.**

<img src="examples/anatomy/before-after.png" width="900" alt="three creatures on the same skeletons, once from tubes and dots, once from the new forms, as sprites and as 3D pixels">

- **Anatomy** (`help anatomy`): `flesh` runs along any chain of joints and gives it muscle, tendon and bone where it bends. `body` is a trunk with pelvis, belly, rib cage and shoulder blades. `hand` has one to six fingers that curl one by one. `bone`, `ribs`, fans of `muscle`, and `mold`, which pushes skin out or in like a thumb in clay.
- **Eyes as objects**: `eye` cuts a socket, sets a ball in it with iris and pupil, and closes two lids over it. On a joint of its own the ball turns, and `blink=` moves the lid.
- **Made for few pixels**: forms smaller than about three pixels are left out. `view kind=mesh` now shows the model in the coarse pixels of the game, so nobody polishes what no player sees.
- **What floats, what clips** (`measure what=contacts`): measured on the forms, not on boxes. A blade that misses its hilt and a curtain in the bed are named with the move that repairs them. What overlaps inside one part or group is not listed, and a receipt shows the worst three at most.
- **Can the player get through** (`player=WxHxSTEP`, `measure what=ways`): the floor is walked over with the player's body. Reported are doorways that are too small, gaps that look like a way and are none, and places that are shut off. Nooks, stacks and things side by side on a wall are not.

<img src="examples/anatomy/eyes.png" width="430" alt="three heads with set-in eyes: tired, startled, angry; as a sprite and as 3D pixels">

## What's new in v0.46: 3D pixels

<img src="examples/mesh/pixels-compare.gif" width="804" alt="the same walk drawn in plain low resolution, where pixels crawl, and as 3D pixels, where they stay">

*Left: a 3D scene simply drawn in low resolution. Right: 3D pixels. Same models, same walk, three.js.*

A 3D world that looks like pixel art and keeps still, without voxels. The scene is drawn from a point that stands still, and every pixel goes back into the world as a small tile on its surface. The idea is known from Project Shadowglass and from texel splatting; this is an implementation of its own, for three.js and Godot 4.3+.

- **`export target=glb pixels=true`** puts the runtime beside the model: `artsystem-pixels.js`, or `artsystem_pixels.gd` in a Godot project. It works on any scene, not only on models from here.
- **Steady:** when the view turns, 0.05% of the pixels change color, against 1.60% in plain low resolution (three.js, 240 rows, frames laid over each other by the known turn).
- **Light in steps, dots between tones, dark outlines**, and a palette for the whole picture if you like. What the still point can't see is filled in from the plain meshes.
- **Made to be cheap:** standing things are drawn anew only one side of the cube a frame, moving things only where they are, tiles out of sight not at all.
- **`view kind=pixels`** shows a sculpt this way without an engine, **`help pixels3d`** says how to model for it.

<img src="examples/mesh/pixels-godot.png" width="640" alt="a stone room with a stove and a wolf as 3D pixels in Godot">

*Measured without a graphics card, on the processor alone:* in three.js a frame took 74 ms against 84 ms for plain full resolution in a furnished room, and 101 against 59 ms outdoors with three moving things. In Godot it was about 170 to 190 against 18 ms for the room with a wolf, since Godot can't do several of the shortcuts. How fast it is on a real graphics card is not measured yet, nor are Godot's Forward+ and Mobile renderers.

## What's new in v0.45: 3D models for first person games

<img src="examples/mesh/room-godot.png" width="640" alt="a stone room lit by a stove, seen by a player in Godot">

*A sculpted room and a wolf in Godot 4.3, lit in real time by the lamps that came along in the file.*

- **`export target=glb`** turns every sculpt into a model (glTF 2.0): a light mesh, one texture with even pixels, a skeleton, all animations and poses as clips, lamps as real lights. Tested in Godot 4.3 and three.js. Blender, Unreal and Unity (with the glTFast package) read the same format, but were not tested.
- **Few triangles.** Creatures take 700 to 5,600, a furnished room about 1,500, each in one or two draw calls. Faces nobody can see are left out, patterns such as brick and boards are painted.
- **Everything around it:** `height=` in metres, `texel=` for sharper pixels near the eye, `tris=` as a limit, `lod=` for lighter files far away, what is solid from the model's own form (`collision=false` leaves it out), `light=baked` for worlds without lights, `split=true` for a node per group.
- **`view kind=mesh`** shows the finished model from all sides, its triangles, and as a player sees it, with what it costs. No engine needed.
- **`help 3d`** says what to mind when a player can walk around everything.

<img src="examples/mesh/outdoors-threejs.png" width="640" alt="a wolf, a troll, a knight, a dragon, a cabinet and a mill in three.js">

## What's new in v0.44: groups, tweens, and three times the speed

- **Groups**: `group desk against=WALL`, then its parts, then `group lamp in=desk on=top`. Groups nest as deep as you like. What lies in one is measured from there and goes with it when it is moved, turned, posed or animated. A group without a place ties parts together, such as the armor on a body, piece by piece.
- **Work with a group as one thing**: copy it (`like=`), hide it (`hide=`), remove it (`drop`), name it by path (`desk.lamp`), or take it out as a sculpt of its own (`sculpt icon from=room group=desk.lamp`). `help groups` explains it.
- **Tweens**: `tween [lid] turn=70 for=8 ease=back_out` moves one thing on its own clock, on top of the key poses. Ten curve families (quad to bounce and elastic), steps and bezier curves, paths, `stagger=`, `yoyo`, `repeat=`, `start=after`. They work on sculpts, drawn rigs, the camera, the lamp, and any picture without joints.
- **From one animation into another**: a key may be a moment of another animation (`0 walk@3`), so a transition is two lines. A loop that does not meet its beginning is reported.
- **On a sloped roof**: `part dormer on=roof.left spot=(ALONG,UP)` stands in the slope, and the answer says how deep it must be. Windows can lie in the slope.
- **Fences keep their rhythm** where they turn toward the viewer, and things set by plain numbers get the relation that says the same.
- **Speed**, measured on the same 4-core machine against v0.43: a furnished room 5.1 s to 1.9 s, its plan 4.3 s to 0.5 s, its six-sided view 19.7 s to 1.5 s, creatures about 1.7 times faster, their animations 1.6 to 2.3 times. Creature pixels are identical.

<img src="examples/places/cabinet-open.gif" width="400" alt="a cabinet opens: doors swing past their stop, drawers slide out one after the other, the flasks hop"> <img src="examples/places/cabinet-groups.png" width="560" alt="the same cabinet, with four of its groups taken out as pictures of their own">

## What's new in v0.43: things know where they belong

In v0.42 the curtains hung over the bed instead of the window, fence posts stood beyond the grass and beams missed the corners. All of that came from typing coordinates one by one. Left: v0.42. Right: the same scenes, said as relations.

<img src="examples/places/room-relations.png" width="1000" alt="the tower room before, curtains beside the window, and after, curtains on the window above the bed">
<img src="examples/places/mill-relations.png" width="1000" alt="the mill before, fence off the grass and beams past the wall, and after">

- **Names and relations**: walls, openings and pieces have names, and everything else says what it belongs to: `part bed below=WINDOW`, `against=WALL,WALL`, `beside=`, `before=`, `on=TABLE spot=(..)`. The engine finds the numbers, prints them, and finds them again when the wall or window moves.
- **Things that fit themselves**: `curtain on=WINDOW`, `beams on=HOUSE.front,left` (ends at the corners, makes way for windows), `fence on=GROUND` (follows the rim, every post on the ground), `stairs on=DOOR`, `box on=NAME.top` (covers a whole side), windows and doors `on=NAME.front spot=(..)`.
- **`view kind=plan`**: the floor from above and every wall straight on, with rulers and names.
- **`measure what=place`** now also names posts over nothing, beams that run past their wall or end in the middle of it, curtains beside their window, windows that are covered, and furniture that floats or hangs over an edge.
- **Window light** keeps the color of what it falls on and carries the shadow of the window bars. `light sun through=WINDOW to=BED.top` aims it.

<img src="examples/places/plan.png" width="700" alt="the tower room as a plan: floor from above and two walls straight on, with rulers and names">

## What's new in v0.42: rooms and buildings are sculpted too

Creatures had volume and light, rooms were flat boxes with patterns painted on them. Now places are modelled in the same 3D system. The same workshop, before and after:

<img src="examples/places/before-after.png" width="1000" alt="the watchmaker's workshop in v0.41 with flat painted walls, and in v0.42 with modelled brick, panelling and furniture">

- **Walls made of blocks**: `wall` with `build=stone|brick|boards|logs|panels`. Every block has its own depth and tone. Doors and windows are real holes with a reveal, a ring of stones, panes and a door leaf.
- **More architecture**: `stairs`, `column`, `curtain` (hanging folds, gathered by `tie=`) and `cushion`. Roofs have thickness, shingle courses, gable walls, ridge caps and gutters; a small roof across a big one is a dormer.
- **Furniture as pieces**: `part NAME at=(x,y,z) turn=DEG` is modelled around its own foot and stood anywhere; `like=NAME` stands the same one again.
- **Light as in a place**: lamps throw shadows, corners gather shade, and `light sun` comes in through the openings, falls on floor and furniture, and shows in the air with `beam=`.
- **`measure what=place`** draws the plan from above, gives heights in meters beside the door, and names what stands in what and what blocks a doorway.
- **Fixed from last time**: `reflect ... style=wet` reflects whole colors instead of mixing them to mud, specks of lamp light are gone, and a lathe profile with radius and height swapped gets a warning.

<img src="examples/places/tower-room.png" width="480" alt="a bell ringer's tower room, moonlight through the window, a warm stove"> <img src="examples/places/mill.png" width="480" alt="a watermill at dusk">
<img src="examples/places/chapel.png" width="560" alt="a chapel with light shafts above dark water"> <img src="examples/places/tram.png" width="480" alt="the night tram with its new reflection">

## What's new in v0.41: five projects, and what each one was missing

Five very different pictures were built with ArtSystem. After each first draft we asked what had been hard, fixed that in the tool and built the picture again. Top: first drafts. Bottom: the final versions. Part of the difference is better modelling, not only better tools.

<img src="examples/projects/before-after.png" width="1000" alt="first drafts above, final versions below: a tram, a jellyfish, a workshop, baked goods, a floating shrine">

| Project | What was hard | What exists now |
| --- | --- | --- |
| Night tram | 16 windows typed by hand, none equal; blank wheels; advice meant for creatures | `window`, `door`, `vent`, `wheel`; `row=NxM by= up= skip=` on any line; ground textures with `horizon=`; advice for machines |
| Lantern jellyfish | skin looked like a painted egg; no view from below; a lamp inside lit nothing behind | `veil`, `ribs=`, `fade=`; negative `pitch`; `glow X source=SCULPT.JOINT` |
| Watchmaker's room | clocks, floorboards, panels; hard light circles; dark walls went black | `dial`, `tiles`; soft edges of lamp light on walls; the darkest step stays for creases |
| Eight baked goods | cuts in the crust vanished silently; black sides; nothing compared a set | `groove` in another color; `measure what=set` |
| Floating shrine | no roofs; the lawn was a plate | `roof` (gable, hip, shed, `flare=`), `:shingle`, `ragged=` rims on discs |

`help places` teaches all of it: buildings, vehicles, rooms, dioramas, sets of icons.

<img src="examples/projects/workshop.png" width="640" alt="a watchmaker's workshop at night"> <img src="examples/projects/jelly.gif" width="256" alt="a swimming lantern jellyfish">
<img src="examples/projects/shrine.png" width="480" alt="a shrine on a floating island"> <img src="examples/projects/tram.png" width="480" alt="a double-decker tram at night">

## What's new in v0.40: what grows is not a ball

Zoomed in, the beast of v0.39 showed ten flaws: crowns like eggs, moss like balls laid on the back, a border cut with a ruler, stumps for feet. Most came from missing tools: with only balls and tubes to build from, leaves become balls.

<img src="examples/growth/before-after.png" width="900" alt="the same beast in v0.39 and v0.40">

- **`foliage`**: a point is one mass of leaves. The engine builds it from unequal clumps and small leaf bundles, dark below, open at the edge (`form=leaf|needle|drop`, `tip=` for blossoms).
- **`cover`**: moss, grass and hanging strands that grow on the skin and follow it (`form=moss|grass|hang`), with drips at the border.
- **`roots`** creep over what is under them. **`paw`** gives feet that stand (`toes|pad|hoof`). **`ear`** is a leaf with a hollow.
- **`ragged=N`** on any shape lets its outline and borders wander by N pixels.
- **`view kind=form`** now names three more flaws: leaves drawn as smooth eggs, lines that do not show because another form swallowed them, and borders that run ruler-straight. `review` passes them on.
- **`lesson growth`**: eggs, specks and bundles side by side.

<img src="examples/growth/kinds.png" width="900" alt="crowns, covers, a ragged block, roots, feet and an ear on plain solids">

Creatures that use none of this render exactly as before.

## What's new in v0.39: sit on the skin, flesh on the bones, real materials

Four things a language model finds hard in a sculpt, each with a tool and a lesson.

<img src="examples/form/beast.png" width="720" alt="a beast with a hill of bark and a tree on its back, built with the new tools">

- **Positioning.** No guessed surface coordinates: `(chest@front+up30,2)` is the place on the skin in that direction from a joint, `+lift2` stands off it, `(hip:chest:0.4@left,2)` lies beside a point between two joints. The engine finds the numbers and reports them. Joints can be said from their parent: `joint knee parent=hip down=12 forward=2 out=5 mirror`.
- **Sculpting.** `muscle` runs from where it starts to where it ends, over a joint, and follows the body between; `groove` and `ridge` are creases and tendons with their own light and shadow. `view kind=form` shows the model in grey clay, in three tones and as an outline, and says which mass leads and what is still a pipe or a string of beads. The review passes that on.
- **Texturing.** Every surface has its own pattern of small clusters, gathered where light turns to shade, with calm areas between. New: `bark`, `hide`, `marble`.
- **Shading.** Light comes back from the ground on far edges, so the darkest band lies before the edge; glass is bright across from the lamp.
- **Lessons** `anchor`, `build` and `bounce`, on plain solids like the others.

<img src="examples/form/materials.png" width="720" alt="fourteen materials on a ball, before and after">
<img src="examples/form/clay.png" width="900" alt="the same beast in clay, in three tones and as an outline">

## What's new in v0.38: say it, measure it, look, change one thing

A language model says well what a picture should show, and sees badly that it does not. This version gives the first half to the model and the second to the engine.

<img src="examples/review/review.png" width="900" alt="the review of a first draft and of the same figure three rounds later">

- **`expect`**: say what has to be true before drawing (`expect hat wider than head by 1.2`, `expect hair darker than face by 0.15`, `expect lamp lightest`). It is measured on the pixels after every change, and the receipt names what is not so and the number that would do.
- **`view kind=review`**: the worst faults (five at most) numbered on the picture, each with its place and a repair, beside the real size, the values and a mirrored copy. It remembers the last look: what was solved, what is new, what has stayed. New checks find pillow rings laid by hand, light from the wrong side, neighbors that melt together, flat areas and gray fog. Its limits were set on 328 color areas of drawn sprites.
- **`measure what=layout`**: every part with size, share, place and distance to its neighbor, in pixels and words, for sizing and positioning without guessing.
- **Lessons**: `help "lesson NAME"` (command line: `artsystem lesson NAME out.png`) shows right and wrong side by side for light, forms, texture, materials, overlap, sizes, placement, color, lines, values and folds. Only plain balls, tubes, boxes and sheets, so there is no subject and no style to copy.
- **`help loop`** and the top of the server's instructions are a short way of working instead of a list of rules, with one worked round of thinking. The server also says so after three changes without a look, or an export nobody has looked at.
- **Portraits**: clean hair outlines without teeth or chains of rings, visible `:leather` and `:weave`, and a tall hat no longer leaves the frame (`fit=false` keeps it as written).

<img src="examples/review/lessons.png" width="720" alt="six lessons: light, texture, placement, overlap, values, folds">

## What's new in v0.37: portraits modeled by the engine

<img src="examples/portrait/small-modeling.png" width="1000" alt="twelve plain portraits in hats and hoods, before and after: light planes, folds, straw, knit, felt and fur, matching eyes">

Same script lines above and below. An AI that used the tool in another project got flat hats and lifeless faces, because everything it left open fell back to "average".

- **Light and shade on every form.** Each hat, hood, coat and head of hair gets a light plane, a middle and a shade in balance, wherever the lamp stands. Brims and hoods throw shadows, necklines get an edge, hoods and shoulders get folds.
- **Materials show at small size:** straw, knit, felt, fur, leather, weave, each as a few marks where light turns to shade.
- **Eyes are set to the pixel**, both on one row with the same height, whatever `size=` or `open=` say.
- **Nobody is average.** Jaw, cheeks, nose, brows and age that a script leaves open are chosen from the name and reported. Young faces get some color in the cheeks (`blush=none` stops it).
- **`help portrait`** says how to get from a mannequin with forty hats to forty people, and the review names repeated eyes and expressions and clothes without a material.

## What's new in v0.36: no more mixels on small people

<img src="examples/sculpt/npcs-shading.png" width="936" alt="five small characters in five views, before and after: square patches of tone are replaced by shading that follows the outline">

- **Shading follows the outline.** Light and shade on small people taper to one pixel, folds and strands are single lines of unequal length. Before (left), square patches of 2x2 and more looked like larger pixels.
- **A `light key` no longer switches this off.** It used to bring back sampled light, the main source of wedges and blocks.
- **`lint` has a rule `mixels`** for any small art: square patches of tone, and parts drawn on a coarser grid than the rest of the picture.

## What's new in v0.35: portraits at the size they belong

<img src="examples/portrait/small.png" width="1000" alt="twelve portraits of 48 by 48 pixels: ponytail, helmeted captain, blond boy, laughing builder in a feathered hat, woman with a flower, redhead, old man, elf, scarred brute, hooded mage, lady with a bun, girl">

<img src="examples/portrait/small-moods.png" width="900" alt="two of them in six moods">

- **48x48, shown 3 or 4 times as large**, is now the recommended size. Large portraits have to be rendered in full and show every weakness; small ones live from silhouette, a few tones and well placed pixels.
- **Heads up to 52 px have a finish of their own:** one shadow plane on the face, three to four tones a material, bold locks, no texture, lines one pixel wide without doubled corners.
- **Colored lines:** every outline is the darkest tone of the thing it surrounds. Shadows keep their color and lean to red brown or violet, dark materials stop short of black.
- **The advice knows the size:** in a small frame the head fills the picture.

## What's new in v0.34: connected hair, calmer portraits

<img src="examples/portrait/portraits.png" width="756" alt="six character portraits: a girl with a ponytail, a shouting captain, a sad guard in mail, a frightened blond boy, a laughing builder in a feathered hat, a woman with curls and a flower">

<img src="examples/portrait/moods.png" width="972" alt="two of them in six moods: calm, joy, sad, anger, surprise, fear">

- **Hair is one connected mass.** Locks run unbroken from root to pointed tip and lie over the shoulders. Before, long hair was built from tiers and looked like stacked blocks. Short hair leaves the ears free, `tuck=` combs longer hair behind them, `loose=` sets how many single strands break the outline.
- **`measure what=portrait` finds broken hair**: it counts the lines that run across the locks.
- **One tone carries each material.** Skin, cloth, metal and hair keep one dominant tone, with light and shadow as smaller shapes. Half tones appear only where the face has form. Drawn portraits do the same: their largest single area covers 7 to 44% of the figure.
- **Cloth shadows are clean shapes**: ripples are taken out of the light before it is cut into tones, creases stay sharp.
- **Mail** shows its full pattern only where the light turns, and a sparse one elsewhere.
- **`carve` reads on metal**: carved lines are kept out of the cleanup, so chasing and emblems stay whole.

## What's new in v0.32: carved hair, relief in cloth, and a yardstick

- **Hair is carved**: one mass over the skull, cut into overlapping pointed clumps along the way it is combed, with grooves and one band of shine. Long hair lies on the shoulders. Beards, ponytails and braids are made the same way. `curl=` below 0.65 gives waves, above it packed curls.
- **Folds are relief** lit by the same lamp: pinched at the armpit, running out over chest and sleeve. Hems and seams have thickness, leather is worn at the edge, plates have a rolled rim.
- **Texture sits where the light turns**, not all over. Weave, felt, leather and mail leave the middle of an area calm, and small patches of half tones on skin are merged into planes.
- **`carve`** cuts a groove or raises a ridge along a curve, on one material or on everything.
- **`measure what=portrait`** compares a portrait with 63 drawn by people (noise, size of calm areas, borders, contrast), for the whole and per material, and says which material is off.

## What's new in v0.31: sculpted faces

- **Features are sculpted**: eyelids and their creases, nose wings and nostrils, lips, chin and brow muscles are relief on the head, lit by the same lamp. Before, they were pixels painted on a smooth egg.
- **Flesh moves with the mood**: cheeks rise in a smile, the brow folds when it knits, the forehead wrinkles when it lifts, age deepens the folds.
- **Skin has twice as many tones**, so fine form shows without hard patches. Lash, iris and the line of the mouth are still set pixel by pixel.
- **Beards and hair under hats** are carved into strands.
- `face detail=0..1.5` sets how strongly the relief shows (1 by default).

## What's new in v0.30: the portrait style, refined

- **Faces**: the shadow follows the side of the head instead of cutting across cheek and mouth.
- **Hair** lies close at the sides, short hair is layered and ends above the jaw, long hair falls straight past it onto the shoulders, tails show their strands.
- **Eyes** keep clean whites and a visible iris under low lids; in large portraits the shine sits on the iris and the pupil is round.
- **Mouths** stay level when the head tilts a little, frightened ones show teeth, and brows make room for a fringe.

## What's new in v0.29: an optional cartoon portrait style

- `style=drawn` draws portrait heads as flat designed shapes with very large eyes. It was the default in v0.29.0; since v0.29.1 the style of v0.28 is the default again, because its faces have more character.
- Portraits made with v0.29.0 go back with `portrait NAME style=modeled`.

## What's new in v0.28: detail, texture and shading in portraits

- **Shading**: faces have planes (brow, cheekbone, bridge of the nose, chin, eye sockets), cloth has a full range of tones with drawn folds, and shaded edges get light thrown back.
- **Texture**: strands follow every lock of hair; mail shows its rings in light and in shadow; `:weave`, `:rough` and `:leather` have their own grain; plates have a few dents.
- **Craft**: `stitch=LETTER` sews along an edge, `rivets=LETTER` sets studs, evenly spaced however the edge runs.

## What's new in v0.27: portraits that are drawn

- After studying portraits by pixel artists, the finish changed from *rendered* to *drawn*: **ink contours** where jaw, hair, collar and plates pass in front of
  each other, **flat skin with one clear shadow**, hair as **pointed locks with strand lines and a broken shine**, a head that fills the frame. `ink=0` brings the soft look back.
- **Armor in pieces**: `lames=` cuts shoulders and collars into overlapping plates, `ridge=` gives helmets and breastplates a center line. Metal has hard
  bands, a dark core, reflected light and bright edges; mail shows its rings quietly.
- **Hair lies on the head**: closer to the skull, falling along the cheeks instead of flaring, over eyebrows and ears.
- `lock ... barbs=1` is a feather. The guide has a section on building armor; advice names smooth armor and heads that are too small.

## What's new in v0.26: character portraits

- **`portrait`**: head and shoulders from 48 to 208 px high. Not ovals with stickers: a skull with brow, sockets, cheekbones, nose, jaw and neck that
  turns, tips and nods, under one lamp with real shadows. Eyes, brows and mouth are then set pixel by pixel, as one would by hand.
  Faces are simple and friendly by default; `real=` adds anatomy for grim or grotesque characters.
- **Hair** grows in overlapping locks from a parting, lies on skull and shoulders, and parts around the face. Beards, braids and loose strands too.
- **Clothes in layers**: garments with necklines and trims, collars, straps, aprons, plates, and hats, hoods and helmets with a cut-out for the face.
- **Moods**: `portrait NAME mood=anger:0.6` gives the same person another face. `moods=` with `talk=true` exports every face with loops for speaking and blinking.
- `help portrait` teaches how to decide on a person first. Advice names mask-like front views, hidden eyes, stiff poses and plain clothes. `view kind=moods` shows all faces.

## What's new in v0.25: small people again

<img src="examples/sculpt/npcs.png" width="780" alt="six map characters: trader, baker, scout, guard, sage and dancer, from the front, turned, from the side and from behind"> <img src="examples/sculpt/npcs-walk.gif" width="780" alt="the same six walking">

- **Toned like pixel work, not like a small photo.** With a head under 13 px the engine now knows which piece each pixel belongs to and
  shades hair, face, sleeve, trouser, skirt, boot and hat each by its own rules: strands, folds, cuffs, toe caps, clean lines between.
- **`wear`** paints clothing around the body by angle and height: vests, aprons, sashes, scarves, breastplates. No thickness, right from every side.
- **Hats fit.** A `lathe` on the head of a small person gets a thin wall, a brim of sensible width, a low crown, and stays above the eyes.
- Eyes stay visible beside dark hair, feet are as wide as their shoes, hair stays under hoods.
- Advice names oversized hats, balloon shoulders and barrel trunks. Large people, creatures and items are unchanged.

## What's new in v0.24: hats, clothes and items

<img src="examples/sculpt/items.png" width="900" alt="eighteen items: hats, helmets, a hood, goggles, a tunic, a satchel, a boot, a glove, a shield, an axe, a potion; below them the same as 32 px icons, and hats worn by map characters">

- **`lathe`**: one line, from crown to rim, turned around an axis. A real wall around a real hollow, with `lining=`, `trim=`, `band=`,
  `gap=` (faces of hoods, necklines), `seams=`, `stitch=`, and rims that `curl=` and `wave=`.
- **`panel`**: a flat piece cut to an outline with holes, bent, padded or ground to an edge: flaps, buckles, shields, blades, feathers (`vein=`).
- **`strap`**: a belt or baldric that lies on whatever is under it and moves with the body.
- **Surfaces** `knit`, `weave`, `straw`, `leather`, `quilt`, `rib`; fur (`coat`) grows on made things too; yellow darkens to brown there, not to green.
- **Advice for things.** Until now a hat was told to split its haunches and bend its elbows. Items get their own list, and **`help items`**
  gives the order of work, icon angles and how to hang the same hat on a character.

## What's new in v0.23: players and NPCs

- **Small people are pixel work now.** When a head is under 13 px tall, `head`, `hair`, `torso`, `arm`, `leg`, `hand` and `foot` change by
  themselves: level eyes of 1x2 px, few tones in whole patches, a line between arm and trunk, a mirrored front view, flat soles.
- **One model, four directions**: `export ... dirs=4` (CLI `--dirs 4`, `"dirs": "4"` in artsystem.json) writes `walk_down`, `walk_left`,
  `walk_right`, `walk_up`; `dirs=8` adds the diagonals. `view kind=dirs` shows them all.
- **`hair ... hat=1`** keeps hair from coming through hats and helmets; **`torso ... hem=LETTER`** puts an even trim on a robe.
- **`help npc`** tells how to plan a cast, and the advice for creatures (more relief, more gaps) no longer reaches people of this size.
- **Fixed**: a material whose hex ends in digits, such as `#4656b0`, could be painted from its darkest tone.

## What's new in v0.22: joints

<img src="examples/sculpt/people-joints.png" width="780" alt="the smith and the duelist before and after: elbows, knees, wrists and ankles">

- **Elbows and knees** have a point of bone outside and a fold inside instead of bending like a hose. Wrists and ankles are narrow.
- **Limbs stay apart**: an arm no longer melts into the trunk; a line shows where it passes in front, and at the armpit when it is raised.
- **Shoes** on a `leg` have a heel, an arch and an instep; boot tops close over loose trousers. **Fists** show their fingers.
- Folds of loose cloth are drawn lines, not bulges. Settings are the same as before: people made with v0.21 gain by being built again.

## What's new in v0.21: people with a body, a face and clothes

<img src="examples/sculpt/people-family.png" width="780" alt="a smith, a duelist, a guard, a mage and a young man in side view, and four of them again at 64, 48 and 32 px">

<img src="examples/sculpt/people-walk.gif" width="300" alt="the mage walks, skirt, hair and cape follow"> <img src="examples/sculpt/people-smash.gif" width="340" alt="the smith swings a hammer">

- **Forms that know a body**: `torso` (pelvis, rib cage and shoulders that lean each on their own), `leg` and `arm` (thigh, calf, narrow joints), `head` (skull, brow, nose, jaw, ear, and eyes with as many pixels as there is room for) and `hair` (locks from the crown, fringe, beard). Numbers such as `jaw=`, `nose=`, `waist=`, `belly=`, `muscle=` make one person differ from the next; none of them brings a look of its own.
- **Clothes are part of them**: `skirt=` lies on the thighs and walks with them, `loose=` gathers at knee, elbow and boot top, `boot=`, `glove=`, `sleeve=`, `belt=`, `collar=`, `cuff=` each have an edge.
- **From 128 down to 32 px** with the same forms: eyes, fringe and temples adapt to the size.
- **`help sculpt`, section PEOPLE** is new: who it is, gesture, proportions by size, head, layers of clothing, how a hand holds a shaft.
- **The review of a person** names a head that is a ball, a trunk that is one tube, a figure that stands like a post, two arms that do the same, too many heads for its size. It no longer calls a shaft in the fist floating or hair behind an arm a hidden face.

## What's new in v0.20: design before detail

<img src="examples/sculpt/design-family.png" width="780" alt="a furnace machine, a burrowing serpent, a crystal beast, a masked monk and a stone giant, in color and as black shapes">

- **`help design`**: how to get from an idea to a figure that looks thought through. Idea, family of shapes, focus and values first (`spec idea= shape= focus= values=`), then large shapes, then building it the way its material is, then values and few colors, detail last. A section on families says how several bosses differ in more than color. The MCP instructions and the notes of `init` start with it.
- **Forms for hard things**: `rock` (flat faces, lit edges), `crystal` (single or in clusters), `rubble`, `crack` (one break that forks), `box bevel= taper=`; `limb ... open` ends in a straight hem; `sculpt NAME ground=cut` lets a body rise out of the ground.
- **`view kind=read`**: the figure at 1x, as a black shape, in three values and with half-closed eyes, next to the plan it should keep.

<img src="examples/sculpt/design-read.png" width="780" alt="the furnace machine at 1x and 2x, in black, in three values, blurred">

- **`lineup`** (tool and command): all creatures of a project side by side, in color and in black. It, `build` and saving into a project name creatures that are one body in two colors; `spec variant_of=NAME` says that it is meant.
- **The review sees more**: stone or machines built from balls, pieces in the air, a body under the ground, arms or a weapon in front of the face, strokes strewn over the skin, robes that tip over like a bell, too many hues, no value groups, accents everywhere. It no longer asks stone and steel for fur.

## What's new in v0.19: people, colored light, timing, a sense of place

<img src="examples/sculpt/people-light.png" width="780" alt="an armored king under warm, green and red light, and a sorceress in a folded robe">

<img src="examples/sculpt/people-attack.gif" width="460" alt="the king draws back, waits, strikes and recovers while cape and belt follow">

- **Forms for people**: `foot` (heel, instep and toe with a flat sole), `hand` (palm, fingers and thumb that grip), `cloth` (capes, sashes, sleeves with uneven folds and a hem), `limb ... folds=N` (robes), `blade form=sword`. `help sculpt` has a section on people, and the review names tube feet, lump hands and visible segments. No templates: the figures shown are not in the package.
- **Colored light**: `light key|fill|rim|lamp color=` in the block of a sculpt, several lamps at once. `maps=true` also writes `NAME_base.png`, the art without its own light, for engines that light the scene themselves.
- **Animation like animators do it**: keys flow through poses on the way instead of stopping there; `ease=in|out|over`, `hold=N`, and `delay [CHEST,SHOULDER,ELBOW,HAND]` for blows that travel through the body. The answer to `anim` lists what an animator would object to (no wind-up, no settling, everything at once, sliding feet), and `measure what=motion` prints a timing chart.
- **Where things are**: `measure what=space` lists every part with its place, its pixels, how much is seen and what hides it, what floats or would fall over. With `x= y=` it leads from a pixel to the line that made it and to the point on its joint; `b=JOINT:JOINT` gives a distance in words. `view kind=sculpt` has rulers.
- **Eyes stay put** in a moving head: details on one joint keep their arrangement to the pixel. **Armor keeps its size**: plates on one joint are rigid (`soft` for leather).
- Sculpts up to 256x256.

## What's new in v0.18: from a review by an AI that builds bosses with it

<img src="examples/sculpt/side-claws.png" width="780" alt="a bear in a flat side view: claws merged, then apart with stagger=1.2 and 2">

- **Hind legs** with three bones (thigh, knee, hock, foot) fold at knee and hock by the same share when a foot is planted, in poses, in `step` and in the runtimes for JavaScript and Godot.
- **`:shine0` to `:shine5`** on a material: how far above its own color its light may go.
- **Coats stay off toes and claws**, and off anything named in `bare=[JOINT,LETTER,(JOINT,dx,dy,dz,r)]`.
- **Flat side views**: the review no longer asks for a turn. It says how to part legs, wings and toes; `digits ... stagger=N` spaces claws.
- **Faster**: a quick look at a few frames (`view kind=anim frames=4`, `run --frames 4`), and casting takes 7 to 41% less time, most on creatures with many forms.
- **Advice that is not lost**: `build` and `export` print what still looks unfinished although nothing failed. `--json` and `Receipt.advice` carry it as a list, `--strict` makes it exit code 1.

## What's new in v0.17: motion, effects, any engine

<img src="examples/sculpt/dragon-breath.gif" width="480" alt="a dragon draws breath and spits fire"> <img src="examples/sculpt/lion-walk.gif" width="320" alt="a winged lion walks">

<img src="examples/sculpt/machine.gif" width="360" alt="gears drive a piston beside a lamp"> <img src="examples/sculpt/fx.gif" width="400" alt="fire, breath, smoke, sparks, lightning, an explosion, rain and snow">

<img src="examples/sculpt/unusual-2.png" width="780" alt="winged lion, nine-tailed fox, slime with a skull inside, giant centipede">

- **Motion rules** in an animation: `step` plants feet and says how fast the game must move the creature, `spring` gives tails and ropes weight, `turn`, `drive` and `slide` move gears and pistons, `lamp` and `light` move light. See `help motion`.
- **`fx`**: fire, jets, smoke, sparks, lightning, bursts, rain. They loop without a seam and can hang on a joint.
- **Ten export targets**: Godot, Unity, Phaser and others in Aseprite's format, PixiJS, GameMaker, Tiled, Minecraft, web, plain JSON, single frames. `maps` adds normal and glow maps.
- **Cut-out rigs** for motion the game computes, with a small runtime for JavaScript and Godot. At rest the pieces are exactly the sprite.

The Godot files were opened and drawn in Godot 4.4. The Unity importer has not been run in Unity yet.

### Use it in a project

```bash
npm install github:wampus1/ArtSystem
```

```bash
npx artsystem init
```

`init` recognizes the engine and writes `artsystem.json`, an `art/` folder with notes for AI agents, and the MCP entry. From then on the AI draws, saves into `art/`, and the engine's files are there. By hand:

```bash
npx artsystem build --watch
```

As a library: `import { Session, bundle } from "artsystem"`. The rig runtime is `artsystem/rig`.

## What's new in v0.16: wings, armor and stranger bodies

<img src="examples/sculpt/side-poses.png" width="920" alt="dragon, bone stag, nine-tailed fox and winged lion, five poses each, from the side">

- **`shell`** is armor and carapace: it covers an area and takes the form of the body there, with a trimmed edge and overlapping bands.
- **`wing`** builds feathers in three rows, or a membrane between fingers, on the joints of an arm. It opens and folds with them, and adds feathers until its edge has no gaps.
- **`blade`** (tail tips, fins, leaves), **`fan`** (frills, crests), **`branch`** (antlers, coral).
- **`chain`** makes tails, tentacles and serpents in one line; `ring=N` puts many around a joint, `stagger=` sets every second one behind the others. `NAME*` shapes, poses and waves all of them.
- **Fur, feathers, wing skin and cloth** get a lit side but no glints; scales, horn and metal keep theirs.
- **`clear`** bodies tint what they hold: jelly, glass, ghosts.
- **Side views** (`yaw=10 pitch=4`): far limbs are darkened, so four legs read as four.
- A pose that pushes a foot into the ground says so.

<img src="examples/sculpt/strange.png" width="780" alt="a many-eyed watcher with eight arms, a slime holding a skull and a sword, a giant centipede">

## What's new in v0.15: bosses

<img src="examples/sculpt/bosses.png" width="780" alt="a bear, a mammoth, a plated jackal and a drake">

Large sculpts made in a real project came out as smooth balloons: one ball per haunch, mitten feet, near and far legs on top of each other, one color with thin lines on it. The engine made that easy and said nothing.

- **`coat`** grows hair or rows of scales on the shapes of a part. It has direction, length and lift, breaks the outline, keeps the big light of the body under it, stops at armor, and follows every pose.
- **`digits`** makes toes and fingers with knuckles and claws.
- **Wings and cloth** billow: light turns across a `sheet`.
- **The answer to `sculpt` says what is unfinished:** legs that coincide in this view, one color for everything, too few forms for the size, a bare outline, a strict side view.
- **Up to 192×192**, and a section on large creatures in `help sculpt`.
- A resized sculpt stays centered, and one cut off by the canvas is reported.

<img src="examples/sculpt/bear-attack.gif" width="380" alt="the bear striking"> <img src="examples/sculpt/drake-roar.gif" width="380" alt="the drake roaring">

## What's new in v0.14: creatures built in space

<img src="examples/sculpt/before-after.png" width="825" alt="dragon, troll, golem, archer and a four-legged animal: v0.13 above, v0.14 below">

v0.13 above, v0.14 below. The archer and the animal went from 32 to 64 px as well.

**Where AI pixel art falls short.** Our creatures were measured against 1,104 monsters and units drawn by people (Dungeon Crawl Stone Soup, 32 px; The Battle for Wesnoth, 30–110 px). Medians at the larger size:

| | drawn by people | v0.13 | v0.14 |
|---|---|---|---|
| height between lowest and highest foot | 0.12 | 0.01 | 0.09 |
| width resting on one ground line | 0.21 | 0.71 | 0.28 |
| how much of its hull the figure fills | 0.74 | 0.84 | 0.75 |
| light to dark over the figure | 0.71 | 0.50 | 0.72 |
| light to dark within a small window | 0.64 | 0.46 | 0.59 |
| area in big single-tone fields | 0.06 | 0.51 | 0.28 |

(462 drawn sprites, 4 of ours in v0.13, 6 in v0.14.) A model draws strict side and front views, with all feet on a ruler line, closed outlines and only middle tones. It cannot picture a turned body as contours, but it is good with coordinates. So:

- **`sculpt`.** Say where hip, knee and wing tip *are* (`joint`, `limb`, `ball`, `box`, `sheet`, `spikes`, and `dot`/`line` for eyes and teeth on the skin). The engine turns the body to any angle, foreshortens and covers it, lights it, darkens the creases, casts the ground shadow, and writes the result as an ordinary sprite. `help sculpt` teaches the method, without any ready-made body.
- **Any angle from one model.** `sculpt NAME yaw=70` shows it from there. `view kind=sculpt` shows six sides, so that mistakes in depth can't hide.
- **Poses and animation in space.** `pose` and `anim` work on the joints: swing, out, twist, `.to=(x,y,z)` for planted feet, `swap` for the second half of a walk, `wave`, `spin 360`. Light, shadow and overlaps are right in every frame.
- **`measure what=creature`** puts any sprite next to the 1,104 drawn ones and says what is off and what to do about it.

<img src="examples/sculpt/creatures-64.png" width="860" alt="dragon, knight, archer, troll, golem and wolf at 64 px">
<img src="examples/sculpt/creatures-32.png" width="640" alt="goblin, spider and mage at 32 px">

<img src="examples/sculpt/archer-turn.gif" width="300" alt="an archer turning around once"> <img src="examples/sculpt/troll-slam.gif" width="380" alt="a troll slamming its club down"> <img src="examples/sculpt/wolf-run.gif" width="330" alt="a running wolf">
<img src="examples/sculpt/dragon-beat.gif" width="380" alt="a dragon beating its wings"> <img src="examples/sculpt/knight-strike.gif" width="360" alt="a knight striking"> <img src="examples/sculpt/goblin-walk.gif" width="200" alt="a sneaking goblin">

<img src="examples/sculpt/dragon-turnaround.png" width="760" alt="the dragon from six sides with its joints">

Still behind people: surface detail (hair, folds, ornament) and expressive faces.

## What's new in v0.13: rigs that keep the character

<img src="examples/rigs/before-after-v13.png" width="640" alt="dragon, lynx and archer: v0.12 above, v0.13 below">

Some characters lost their look when they were rigged (v0.12 above, v0.13 below). They had been drawn again from scratch as parts, and the engine lit a rig differently from a flat drawing.

- **Rig a finished drawing.** `sprite NAME add=true` with `bone` and `part ... take=[lines]` hands the lines of an existing drawing to parts. Only what was hidden has to be added. `describe` numbers the lines, and the answer says in how many pixels the rig at rest differs from the drawing.
- **`room=`** adds space around the drawing for its poses; coordinates stay those of the drawing.
- **`BONE.turn=(right,up)`** turns a head on its neck: eyes, mouth and markings slide over its round form while the outline stays. It works up to about 35 degrees; another view still needs a second drawing.
- **Same light.** A drawing carried by one bone now renders identically to the flat one. Cut into parts it keeps every shape, and some tones shift where a covered part now has its full form.
- **Shoulders and haunches keep their form.** A joint opens on the lit side only.
- **Grass tiles from 48 px** have clumps of taller blades with calm ground between them.
- **Gallery:** dragon, lynx and archer were rigged again, a troll is new, and the lizard and the heron went back to their better, earlier drawings.

<img src="examples/rigs/troll-slam.gif" width="400" alt="a troll swinging its club"> <img src="examples/rigs/troll-parts.png" width="400" alt="bones over the troll, and each of its parts alone">

## What's new in v0.12: rigs, poses and animation

<img src="examples/rigs/dragon-roar.gif" width="368" alt="a dragon winding up and roaring"> <img src="examples/rigs/archer-shoot.gif" width="320" alt="an archer drawing and loosing an arrow">
<img src="examples/rigs/lynx-walk.gif" width="300" alt="a lynx walking"> <img src="examples/rigs/dragon-idle.gif" width="368" alt="the dragon breathing">

A sprite can be drawn in **parts on bones**. Each part is a complete shape, also where another part covers it, so a wing or an arm can move away and the body behind it is there.

<img src="examples/rigs/dragon-parts.png" width="760" alt="bones over the dragon, and each of its parts alone">

- **The rig moves the drawing, not the pixels.** A pose sends the contour points through the bones; every frame is rasterized, stacked and lit fresh. No smeared pixels, and the light stays where it is while limbs turn.
- **`bone` and `part`** lines inside a `sprite` block. One bone moves a part rigidly, several bend it at its joints. Eyes and buckles move by whole pixels.
- **`pose`**: angles, foreshortening, reaching for a point (planted feet, hands on things), swapping drawn alternatives, a slight turn of the body by depth.
- **`anim`**: poses at key frames, everything between is computed. `swap=` mirrors half a walk cycle, `wave` makes tails and cloaks follow through.
- **Checks** name joints that would tear, parts drawn around another instead of under it, limbs that can't reach, frames that are cut off or jump.
- **`view kind=rig`** and **`kind=anim`**; export as GIF, or as a sheet with a JSON description.
- **Stills:** the line at a joint fades in, parts several depths apart keep a full line all around, and critique reports crowded sprites. Archer, golem, lizard and heron were redrawn with that (v0.11 above, v0.12 below).

<img src="examples/small32/before-after-v12.png" width="640" alt="archer, golem, lizard and heron: v0.11 above, v0.12 below">

## What's new in v0.11: figures instead of balloons

<img src="examples/small32/before-after-v11.png" width="760" alt="golem, drake, small golem and lynx: v0.10 above, v0.11 below">

- **One light for the whole figure.** Parts no longer get a highlight each; the lower half and far limbs sink back.
- **Joints.** A limb that starts inside the body grows out of it, and the line appears only further down (`join (x,y,r)` does it by hand, `loose` keeps the seam).
- **`:planes`** cuts rock, armor and bone into flat facets with lit ridges.
- **Placed light:** `-1 path ...`, `+1 line ...`, `=0 poly ...` put shadow and light shapes where the drawing needs them.
- **`spikes`** along a contour: fur, spines, feathers, moss, torn hems.
- **Critique** compares with drawn creatures: closed figures without gaps, body parts that are plain ovals, neighbors that melt together.

## What's new in v0.10: 64×64, and forms that look drawn

<img src="examples/small32/gallery64.png" width="800" alt="golem, drake, lantern, warden and troll at 64x64">

- **Drawing instead of typing rows:** a sprite block takes contours (`a path (x,y) ...`), tapered limbs, ovals, strokes, dots and pixel stamps, up to 96×96. They land in the same letter map, so lighting and editing work as before. This also gives 32×32 creatures real contours instead of blocks.
- **Refining:** `sprite NAME add=true` paints onto the finished sprite; `scale=2` enlarges a 32×32 map to 64×64 with smooth contours.
- **Body:** `:soft` bulges grow out of their neighbor without a seam, `:dent` hollows, `:membrane` wings, `:bricks`. Parts of one material are separated by the shadow side, not by a line all around.
- **Light:** big forms use every step of a long ramp and cast longer shadows; surface marks grow with the picture; thin metal stays readable.
- **Critique** checks legibility up to 64 px. `help 64x64` explains the workflow, without example art.

The 32×32 golem, before and after:

<img src="examples/small32/golem-before-after.png" width="560" alt="the v0.9 golem beside the v0.10 golem at 32x32">

## What's new in v0.9: 32×32

At 32×32 the v0.8 engine drew enlarged 16×16 art: two or three tones, blocky bands, bare surfaces. Sprites from 21 to 64 px now have their own light model.

<img src="examples/small32/gallery.png" width="720" alt="archer, golem, lynx, lizard, heron scribe, jellyfish, chest, gourd cottage and axe at 32x32">

The same maps and colors, v0.8 lighting above, v0.9 below:

<img src="examples/small32/before-after.png" width="640" alt="golem, archer and lizard with the old and the new lighting">

- **Volume:** every form is inflated into a solid and lit as one, with curved bands, highlights and a shadow side.
- **Depth:** `h=#hex+1` is nearer, `f=#hex-2` farther. Nearer forms cast shadows; farther ones continue behind them.
- **Surfaces:** `:folds :fur :feathers :scales :stone :cracks :wood :leaves :rough`, `:slab` for flat plates, and a `wet` finish. They show where light turns into shadow. Better glass, gems and metal.
- **Refining in place:** `edit NAME c=#hex:wet+1` changes one part; `sprite NAME row=12` replaces a few rows.
- **Tiles:** 32 px tiles get bigger bricks, boards and stones with cracks, chips and nails.
- **Shape-built creatures** up to 48 px (`figure`) use the same light, with `surface=`.
- **Critique** recognizes enlarged 16×16 art and ramps too short for the size. `help 32x32` explains the decisions, without example art.

## What's new in v0.8: small art and friendlier tools

16×16 items, monsters, characters and tiles, all original. There are no templates, starters or house style in the system: an agent chooses subject, silhouette, palette and finish from the brief.

<img src="examples/small/relics.png" width="512" alt="eight relics: sickle, conch, lantern, amphora, mask, compass, trident, octopus idol">
<img src="examples/small/critters.png" width="512" alt="eight monsters: toad, mushroom, hermit crab, moth, angler fish, imp, shade, beetle">
<img src="examples/small/folk.png" width="512" alt="four characters without outlines: baker, herbalist, fisher, acrobat">
<img src="examples/small/ground.png" width="512" alt="eight seamless tiles">

- **Sprite maps:** `sprite NAME a=#hex b=#hex:metal e=#hex!` followed by rows of letters. The agent draws the silhouette and parts; the engine lights each form by its finish, separates parts and adds the outline. Sending the map again edits it.
- **Seamless tiles:** eleven textures redrawn for small surfaces; they wrap by themselves.
- **Sheets and variants:** `cell=(col,row)`, `copy NEW OLD recolor=[old=new]`, `export cells=16x16` or `node=NAME`.
- **`view kind=sprite`:** pixels, real sizes, dark/mid/light backgrounds, silhouette and values in one image.
- **Forgiving input:** a near miss with one possible meaning runs, and the receipt says how the line was read. Others fail with the exact correction. Effects that change no pixel say so.
- **Critique for small art:** merging materials, tile seams and holes, drawings that vanish on dark or light floors; sheets are judged cell by cell.
- **Fixed:** undo could leave hand-painted pixels behind.

`help small` teaches the method. `help materials` lists optional ready-made ramps.

## What's new in v0.7: fine detail

v0.6 got the big things right. The 1–6 px decisions (eyes, beaks, marks, thin lines, where parts meet) were left to a rasterizer. v0.7 makes them decisions. Below, v0.6 and v0.7 at 6x:

<img src="docs/images/detail-before-after.png" width="720" alt="fox, owl, frog, wyvern and meadow sheep details, v0.6 then v0.7">

- **Features:** `feature NAME eye|nose|beak|mouth|brow|cheek|claws|sparkle|flower|rivet style= size= at=(cx,cy) [pair=] [look=] [facing=]`. Small parts are drawn as pixel decisions from templates:
  - the glint sits toward the light;
  - a looking pupil never touches the ring;
  - pairs mirror;
  - a lid reads the skin under it.
  
  The critique flags eyes, pupils and beaks drawn as tiny ellipses and suggests the feature line.
- **Figure:** give parts `depth=` (and `decal=true`, `relief=membrane|flat`), then `figure GROUP`. One light runs over the whole creature: the head shadows the chest, far limbs recede a step, and overlaps get contact lines.
- **Marks:** `marks NODE glyph=fur|feather|scale|spot|crack|stipple|stripe`. Marks are spread Poisson-style, gather at the terminator, follow a flow, and sit one step below whatever is under them. `tufts=true` notches fur. The critique flags rows of identical stamped marks and parts that touch edge to edge.
- **Intent survives:** style cleanup no longer erases 1 px highlights, features or marks, and it says when it recolors a small node.
- **Patches and diffs:** `patch NODE at=(x,y)` rows with relative cells (`-1 +1 _ .`) follow recolors and moves. `inspect_region diff=true` stars what changed since your last look.
- **Clean strokes:** ellipse arcs never step back, curves have even runs, and thin sweeps are true 1–3 px strokes (the windmill spars).
- **Level of detail:** `make NAME sheep size=WxH` draws the read set for its size.

Design, as-built notes and honest limits: [DESIGN.md §40](DESIGN.md).

## What's new in v0.6: fixing what v0.5 made worse

Side by side, some v0.5 remakes were worse than v0.4. The comparison sheet above shows them.

| Scene | What went wrong | Tool-level cause |
|---|---|---|
| Canyon | Turned into maroon blocks. | Backlighting shifted whole objects down a step, and the new mesa generator had no texture, so form and material vanished. |
| All skies | Ruler-straight, equal-height stripes, like a poster. | Clean bands with nothing to break them. |
| Potions | Dark bottle necks merged with the dark wall. | "Glass" was one fixed dark color. |
| Winter | The aurora was an opaque teal slab with a picket fence of rays. | Aurora has to be light, but the engine could only paint. |
| Meadow | Trees looked like broccoli with diagonal planes, the grass turned teal, and clouds had dirty grey back rows. | The foliage texture's scale was larger than the separate small clumps. Hue shift was too high (72° over the ramp). The cloud back row was a darker step. |

The upgrades:

- **Gradients:** `gradient … wave=N` displaces each band boundary by its own smooth wave, in whole pixels. Bands read as streaks of sky without adding specks.
- **Glass:**
  - `glass … clear=0.35` (the default) makes the empty glass see-through. A scene pass fills it with whatever is drawn behind the vessel, tinted toward the glass color, between thin light edges.
  - `glass … clear=0` keeps the opaque v0.5 look.
- **Colored light:** `glow … color=C [fade=top]` mixes the backdrop toward a light color, always landing on existing palette colors, instead of stepping its own ramp up. `fade=` follows the source shape's own wavy edges.
- **Light:**
  - `light … rim=auto` (the default) scales the rim with each object, from 1 to 3 px.
  - `sky=1` (on by default when `backlit`) keeps top-facing surfaces lit by the sky, so backlit rocks keep their form.
- **Depth:** `haze LAYER amount= color=` gives atmospheric perspective per depth layer.
- **Palette:** `palette grade color= amount= except=[…]` pulls every color's hue toward the scene's light, so a green cactus and a red rock belong to the same sunset.
- **Generators:**
  - `tree`: one crown silhouette made of clumps, each painted as dark underside, mid-tone and lit cap, back to front, with asymmetric pockets where branches show. (Symmetric pockets read as a face; the fix is in DESIGN.)
  - `mountains`: deeper crags, gullies, and optional snow (`fill=`).
  - `cloudbank`: a flat grey-blue belly.
  - `mesa`: rock texture.
- **Shapes:** `shape … blobs parts=[(x,y,r),(x,y,rx,ry)…] blend=` is a smooth union of circles and ellipses, the body primitive for creatures. Without `at=`, the parts are in canvas coordinates.
- **Critique:**
  - Flags ramps whose hue drifts more than 70° across the steps you use.
  - `hidden_part` no longer flags children of a hidden group (glow sources, carve shapes).

## What's new in v0.5: one light per scene, glass, clean skies

A critical comparison of the v0.4 gallery against professional pieces showed several problems:
- **Noise.** About 80% of same-color clusters were 1–2 px specks, against 27–37% in the references.
- **Color count.** 24–37 colors on screen, against 6–18.
- **Lighting.** It didn't match the scene: noon-lit cacti at sunset, and bottles the candle didn't touch.
- **Glass.** It read as opaque ceramic.
- **Shapes.** Trees were lollipops and mountains were clip-art.

v0.5 fixes these in the engine:

- **`light`: one scene light.**
  - `sun` lights rims on the edges facing the light. A low sun lights vertical faces, a high sun lights the tops.
  - `backlit=` darkens the faces turned toward the viewer.
  - With `ground=[…]`, it casts shadows whose length follows the elevation.
  - `point source=NODE` lights rims toward a lamp or candle, with falloff.
  - It runs on the composite after all objects are drawn, so every object belongs to the same lit place.
- **`glass`.** The shape's fill is the liquid, and `level=` sets how full it is. Above the liquid: dark empty glass with a lighter edge and a shine line. At the level: a meniscus. In the liquid: bubbles. Plus a compact specular on the lit shoulder and reflected light on the far lower edge.
- **Clean gradients by default.** `dither=` is now opt-in. When used, it is a short `seam=` (default 3 px) at each band boundary instead of half of every band, and glow rings use a 2 px checker seam.
- **New generators.**
  - `tree` now forks into branches, each carrying its own leaf clump, with back clumps behind the trunk and a flared root.
  - New `cactus` (saguaro), `mountains` (peaks split into lit and shadow faces along a jagged ridge), `mesa` (cap, lit face with a gully edge, strata), and `cloudbank` (a big cumulus mass with a darker back row).
- **Critique measures noise and color count.** It reports the share of 1–2 px clusters, names the objects producing them, and flags more than 26 colors on screen.

Measured on the 1× renders (the noise figure is the same `small%` as in the critique):

| scene | colors before → after | specks (`small%`) before → after |
|---|---|---|
| canyon | 24 → 17 | 80% → 52% |
| winter | 29 → 21 | 78% → 40% |
| meadow | 27 → 20 | 82% → 45% |
| potions | 37 → 30 | 44% → 20% |

These measurements also show what is still off. Large flat areas now cover 76–83% of the landscapes, against 39–58% in the references. Clean skies and few textures traded noise for emptiness. The potions still use 30 colors, because five liquids each need a ramp.

## What's new in v0.4: organic shapes, depth and one consistent style

v0.3's harbor (below) still had four problems. Organic shapes were hard to make. The lighthouse had rogue pixels and a curve effect that didn't work. Things overlapped in the wrong order. And objects were rendered at different levels: a flat lighthouse and bridge next to a 3D rock next to an even rounder tree. v0.4 fixes each of these in the engine, not in the example.

<img src="examples/harbor-v0.3.png" width="384" alt="v0.3 harbor">

- **Organic shapes without coordinates.**
  - `make NAME tree|pine|bush|rock|cloud size=WxH` generates editable groups. Each seed gives a different, natural silhouette, and `on=GROUND` stands the object on the ground.
  - `sketch rows=["..##..",...]` turns a small ASCII silhouette into a smooth shape.
  - `sweep points=[...] width=[6,3,1]` draws tapered trunks, limbs and tails.
  - `edge=crag|scallop|rough|smooth` carves an edge character into any area shape.
  - `carve=[...]` and `clip=X` cut shapes out of each other or mask one by another.
  - Every organic mask goes through contour cleanup: spurs and pinholes are removed and step lengths are evened out.
- **Clean symmetric construction.**
  - `lathe profile=[(0,5),(36,8)]` builds towers, bottles and vases: symmetric, one solid span per row, with a regular taper.
  - `wrap X rows=A..B color=C` paints a band clipped exactly to the silhouette, and it curves only in a three-quarter style.
  - An automatic per-object cleanup removes stray single pixels.
- **A depth model.**
  - `on=GROUND [at=fx] [sink=]` stands an object on the ground's real top surface under its footprint. `embedded=GROUND [lip=]` sinks it in and hides the buried part. Both are live: move the ground and the object follows.
  - `layer=sky|far|mid|near|fore`, `behind=`, `in_front_of=` set the drawing order, independent of source order.
  - `reflect SEA source=scene` reflects every object about its own waterline, and only what is visible of it.
  - `contact X on=SEA color=foam` draws foam (or a contact shadow) under the object's real foot.
  - Where overlapping objects have nearly the same value, their edges are darkened apart.
- **One style for the whole scene.** `style preset=flat|cel|rendered` sets tones per material (2, 3 or 4), texture chunkiness, projection, default outline, cleanup and separation. Shading and textures take their defaults from it. `measure what=style` lists tones, interior detail and value range per object against the scene median, and `critique` flags outliers. On the v0.3 harbor it flags the trees, cottage, boat and jetty (2× the rock's detail); the v0.4 harbor passes.
- **Silhouette perception.** `measure what=silhouette a=X` describes a shape in words: fill ratio, symmetry, lean, bumps along the top, thin parts, and a top profile.
- **Fixes.**
  - Blob `seed`, `lumps` and `flat` were silently dropped by the parser. They are now stored.
  - `critique` counted info-level lint findings as warnings.
  - Names are scoped. Inside a group, `wall` means that group's own `wall`, so two cabins can each anchor their roof to their own wall without full paths.
  - The automatic cleanup could erode a 1px line end to end in one pass. It now reads each pass from a snapshot, and drawn `line`, `curve` and `pixels` nodes are left as drawn.

## What's new in v0.3: materials, not one shader

v0.2's harbor was built with one dome shader on every part and no texture, and it looked amateur. v0.3 adds the missing professional practices, and critique now flags that failure on its own.

<img src="examples/harbor-v0.2.png" width="256" alt="v0.2 harbor: everything dome-shaded, no texture">

- **Shading forms per material.** `shade X form=dome|cylinder|flat`. Cylinders get a highlight stripe, a core shadow and a reflected-light rim. A `flat` part opts out of its group's shading.
- **Textures built from clusters, never noise** (`texture X kind=…`):
  - `rock`: Voronoi planes, each with one flat tone, plus lit ridges and shadow cracks along ledges.
  - `foliage`: overlapping lit leaf clumps with a scalloped silhouette.
  - `bricks`, `planks`, `shingles`: courses, joints and grain.
  - `waves`: crest and trough strokes in perspective.
  - `craters`, `grain`, `grass`, `stars`.

  Pattern textures shift tones relative to the current color, so they sit on top of gradients and shading. All of them are seeded and deterministic, and none of them touch hand edits.
- **Light between objects.** `glow BACKDROP source=LAMP` brightens a backdrop's tones around a light; `mode=area` lights it inside a hidden shape, for beams. `reflect SEA source=OBJ` makes a live, rippled reflection in the water's colors, and `style=column` gives the broken dash column under the moon or sun.
- **`blob` shapes** for organic silhouettes. **`gradient … dither=graded ease=1.7`** gives sky falloff with 75/50/25% ordered transitions.
- **The checks know about all this.** `critique` flags one-shader-for-everything, large flat areas and missing texture. `analyze` reports detail density and the share of large flat areas: professional scenes measure 44–65% and 44–60%. v0.2's harbor measured 33% and 72%; v0.3's measures 53% and 52%. Lint treats texture and reflection strokes as deliberate, and `pillow_shading` no longer pushes toward shading everything.
- **Performance.** A node's result before its hand edits is cached, so a 1-pixel edit on a textured 1000² surface costs 25–58 ms instead of re-texturing the whole surface.

## What's new in v0.2

- **High resolutions.** Overlays are sparse 32×32 tiles with copy-on-write. Lint and group compositing are incremental: only the dirty rectangle is re-checked. A one-pixel edit on a 2048² canvas costs about 80 ms, including the receipt and lint delta (it was about 1.4 s in v0.1).
- **Professional techniques as effects.** `gradient` gives stepped ramps with 50% checker transitions. `shade … dither=true` uses checker bands between tones. `aa` adds selective anti-aliasing on notches, using in-between tones from the shared ramp. Shading uses an exact Euclidean distance transform, with blur that scales with form size, so large forms get smooth bands instead of creases.
- **Craft analyzer (`analyze`).** It measures the statistics professionals' art shows: color and cluster counts, the share of 1–2 px clusters, AA share, hue shift per ramp step, the chroma trend, value range, banding and dither share. Use `against=FILE.png` to compare with a reference image and get plain-language flags. The lint thresholds were recalibrated against measured professional sprites (see DESIGN.md §28).
- **New lint rules.** `banding` (staircased parallel tone edges) and `pure_black` (info). `orphan_pixel` and `doubles` now tell deliberate dither dots, AA and diagonal staircases apart from real mistakes.
- **PNG import.** `import NAME file=… [palette=extract|map] [max_colors=] [scale=] [fit]` decodes any PNG (all color types and bit depths, tRNS, Adam7). It detects and undoes integer upscaling, quantizes in OKLab, and rebuilds the image's palette as named ramps by spatial adjacency. The knight sprite round-trips to its 5 original ramps.
- **Perception at scale.** `view overview` is an integer downsample with labels in canvas coordinates. `inspect_region format=blocks` is a text minimap. `measure hotspots` ranks tiles by lint findings and suggests the next `inspect_region` call.

## The first pictures (v0.2 to v0.6)

<img src="examples/knight.png" width="256" alt="knight sprite"> <img src="examples/knight-zoom.png" width="256" alt="zoom view with coordinate labels">

*`examples/knight.art`: 21 lines of ArtScript (spec, palette, 10 named shapes with relations, shading, selective outline). The right image is the `zoom` view an agent sees: coordinate labels drawn as text, gridlines, and blue lines every 8 px.*

<img src="examples/harbor.png" width="512" alt="moonlit harbor scene, 256x160">

*`examples/harbor.art`: a 256×160 moonlit harbor, rendered at one level throughout (`style preset=cel`). The lighthouse is a `lathe` standing **on** the headland, with wrapped bands. The cottage is **embedded** in the rocky spit, with every part anchored to its front wall. Trees, bush, rocks and clouds come from generators. The water reflects the whole scene, each object about its own waterline, and foam comes from `contact`, not drawn lines. Canvases go up to 4096².*

<img src="examples/harbor-detail.png" width="512" alt="detail of the harbor at 5x">

### Gallery

Four scenes, each a short ArtScript file in [examples/gallery](examples/gallery), each with its own style preset, palette and subject.

<img src="examples/gallery/canyon.png" width="384" alt="desert canyon at sunset"> <img src="examples/gallery/winter.png" width="384" alt="snowy village under an aurora">

<img src="examples/gallery/meadow.png" width="384" alt="windmill on a summer meadow"> <img src="examples/gallery/potions.png" width="320" alt="potion bottles on a shelf by candlelight">

- **Canyon** (`rendered`): a low sun inside a carved stone arch. The rocks are backlit, but the rock texture and the skylit tops keep their form. Rims grow to 3 px on big objects. The far mesas fade into the haze, the sky is wavy streaks round a sun halo, and the palette is graded warm.
- **Winter** (`cel`): the aurora is light rather than paint. Hidden curtain shapes tint the sky toward green, brightest at the hem and fading up each ray. The mountains (`make … mountains fill=snow`) have lit faces, gullies and a ragged snowline.
- **Meadow** (`flat`): oaks whose crowns are clusters of clumps (each with a dark underside, mid-tone and lit cap), cumulus with flat grey-blue bellies, and warm yellow-green grass.
- **Potions** (`rendered`, a close-up): the glass is clear. The empty part of each bottle shows the brick wall behind it, tinted, between thin light edges, above the liquid with its meniscus, bubbles and highlight.

v0.4, v0.5 and v0.6, left to right, at 2×:

<img src="examples/gallery/before-after.png" width="720" alt="the four scenes in three versions">

### Creatures

Five original creatures, in [examples/creatures](examples/creatures). Each is built from `blobs` bodies (circles melted into one form), sweeps for limbs, tails and necks, and polygons for ears, horns and wings.

<img src="examples/creatures/creatures.png" width="720" alt="a fox, a frog, an owl, a jelly slime and a wyvern hatchling">

- **Fox:** a haunch, chest and belly melted together and lit as one `figure`. The far leg and ear recede. Eye and nose are features; fur marks are commas gathered in the shadow.
- **Frog:** the folded legs are a separately outlined group behind the body, so they read against it. Round eyes with glints; spots are scattered `marks`.
- **Owl:** a facial disc made of two blended circles, template eyes and beak, and feather chevrons scattered over the breast.
- **Jelly slime:** `glass` on a creature. Its upper half shows the cave wall through it, and the crystals rim it with a point light.
- **Wyvern hatchling:** the near wing has a membrane between finger lines and a scalloped trailing edge. The far wing is a darker copy, offset.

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

## Speed of the art tools

`npm run bench` (one container core; `BENCH_SIZES` picks the sizes). A one-pixel edit includes the receipt and the lint delta.

| Canvas, parts | One-pixel edit | 16×16 grid write | Lint, all rules | Uncached render |
|---|---|---|---|---|
| 32², 26 | 0.7 ms | — | 0.4 ms | — |
| 256², 138 | 1.7 ms | — | 2.3 ms | — |
| 512², 266 | 4.8 ms | 5.1 ms | 4.8 ms | 1.9 ms |
| 1024², 400 | 18.7 ms | 18.9 ms | 18.3 ms | 7.9 ms |
| 2048², 400 | 84 ms | 68 ms | 79 ms | 25 ms |

Applying a whole scene from scratch (every part shaded and outlined) takes 0.3 s at 512², 1.6 s at 1024² and 5.9 s at 2048².
