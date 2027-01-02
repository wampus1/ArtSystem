// help engine: the 3D engine, page by page. This file: syntax. help-making.ts: the way from a request to a finished game, step by step.
// What the game is, looks like and plays like is for its maker to decide: neither holds an example game.

import { ARTING, DESIGNING, FEEL, LEVELS, POLISH, PROCESS } from "./help-making.js";

const OVERVIEW = `THE 3D ENGINE: games written, played, tested, measured and tuned by you, with models made here
A game is a folder of text. You never have to click or watch: scripts play it, words and maps say what a player sees, checks find what is
broken, one report says what is slow and where.
  game.js        export default (game) => { ... }    the whole game; import more files by "./NAME.js" when it grows
  art/NAME.art   the source of a model (help 3d, help sculpt). It becomes models/NAME.glb by itself before every tool looks at the game
  tests/*.play   scripts that play it (help "engine play")
  tune.json      values set by game_tune over those in the code

HOW TO MAKE A GAME WITH IT      steps with a tool and a condition for each. Read a page when its stage begins, not all at once
       help "engine process"  FIRST, for every new game: eight stages from the request to the end, a list to copy, what games made by an AI get wrong
       help "engine design"   the sentence, verbs, a choice with a price, rules as a table, losing, teaching, difficulty
       help "engine level"    beats, plan, plain boxes, leading the eye, measuring the pace, breaking it, dressing it
       help "engine feel"     what answers an action, how strongly, in which order; movement, camera, sound
       help "engine art"      style rules, values, the order of models, one model to the end, the set, the place
       help "engine polish"   the list of checks before it is done, the first minute, rounds on the weakest point
THE ROUND  game_new once, then within every stage small steps:
  1 write one thing: a place in plain boxes, one rule. A model that is not there yet gets a stand-in
  2 game_play script="..."     does it do what it should? The answer says what happened, second by second (no browser, under a second)
  3 game_look                  does it look right? show=above to see where things stand; show=models for all kinds side by side; show=map for letters
  4 game_check                 everything that is broken, missing, floating, stuck, out of reach, unheard; runs all tests; lists under NOT FINISHED what a player would miss
  5 game_lag                   after much was added: what costs the time, where, what to do first
     game_solve               for anything one can get stuck in: is it possible, and where not any more
     game_brute               a network plays it thousands of steps long to break it and to win it in ways nobody thought of: after each stage that changed a rule
     game_playtest            the game as somebody meets it who does not know it: what was seen, read, understood; whether usual hands get through
  6 make the models (help sculpt), then the next piece. A test per thing that has to work, written when it works
MEASURES   metres; +y up; +x east, +z south, so rows of a map run from north to south. turn in degrees: 0 looks south (+z), 90 east (+x).
  A place is [x, z] (on the ground), [x, y, z], a thing, or the NAME of a thing. Time in seconds; 60 ticks a second, always.
SAME AGAIN  The same seed and the same script give the same game, to the last digit. Chance comes from game.random, time from game.time;
  Math.random, Date and setTimeout break that, and game_check says so.
PAGES OF SYNTAX  help "engine WORD" with any other word finds the lines that have it
       help "engine world"   ground, maps of letters, plans of interiors, paints, light, scatter
       help "engine things"  kinds, what they do, doors, people that walk, states, the player, talking, levels, saving, sounds
       help "engine make"    generating: random, noise, rooms, roads, rules for where things go
       help "engine play"    the script that plays and tests
       help "engine look"    seeing: pictures, above, words, maps; how the picture is drawn
       help "engine mechanics"  parts for unusual rules: ground that changes, running water, light and shade, tapes of the past, sticking and rolling,
                             the hand instead of a player
       help "engine bodies"  what falls and is tied: stacks, ropes, hinges, motors; limbs: a second clip, looking, going limp
       help "engine motion"  vehicles, mounts, crouch, dash, ledges, ladders, swimming, roads and rails, wind and gravity, things that break
       help "engine minds"   effects and stats, mana, abilities, who decides by himself, senses, kinds made from kinds
       help "engine cameras" cameras that take over, mirrors, screens, portals, colors of the picture
       help "engine effects" smoke, trails, marks, weather, fades; where sound comes from, music
       help "engine screen"  panels, slots, menu, pins, small map, settings, saves that last, directed scenes, other languages
       help "engine players" several people in one world, over the net
       help "engine solve"   can it be done at all, how short, where is one lost
       help "engine brute"   the network that plays: errors, broken rules, shortcuts, what is never needed
       help "engine playtest"  playing like a person: eyes, hands, reading speed, and what one cannot know
       help "engine lag"     what makes it slow, how to keep it fast
       help "engine tune"    values to turn, sweeps over many plays
CLI  ai-game-toolkit game new|play|look|check|solve|brute|playtest|lag|tune|serve|host|build`;

const WORLD = `ENGINE, THE WORLD
game.paints({ NAME: { color, look, size } })     what ground, walls and blocks are painted with. color="#..." makes the ramp by itself, or
     ramp=[dark, ..., light]. look: plain grain tufts stones tiles bricks boards grid. size: metres of one element. glow: true shines.
     walk: 0.1 to 2, how fast one is on it; whoever looks for a way goes around what is slow
game.ground({ size: [X, Z], paint, height, water, at, cell, edge })      the land; one per level
     paint: "NAME" or (x, z) => "NAME"           height: (x, z) => metres     water: metres, the level it stands at
     edge: "wall" (default: nobody leaves it) or "open"; cell: metres between two heights (usual: 320 of them to a side, 0.5 at the least)
const c = game.cave({ line: [[x, y, z], ...], wide, tall, paint, walls, uneven, seed })      a tunnel, a cave, an overhang under the ground. line: the middle of its floor; caves that run into each other open into one another; a place
     of it can have its own width and height: [x, y, z, wide, tall]. Where the ground cuts through it, it is open: let an end lie in a slope or a pit. uneven: 0 smooth to 1
     Over and under are two floors: name places inside with their y. c.at(METRES along it, to the side) → such a place, c.inside(at), c.long. It is dark in there: lamps
game.regions({ size, far, build({ x, z, i, j, size, random, inside(x, z) }) })      a world too large to stand all at once: squares of size metres, built when somebody is nearer than far,
     taken down behind him. Use the random that is given: a square is the same however one comes there. What was changed, taken or moved is remembered, in saves, too
     → { up, all() }      all(): builds what is waiting, for a jump far away. Everything for good (goal, people with a name) is placed outside of it
game.map({ rows, legend, cell, high, wall, floor, ceiling, at })         rooms from letters, north first
     rows: a text or a list of lines. "#" wall, "." and "+" floor, blank: nothing. legend: { LETTER: "KIND" } puts a thing there on the
     floor; { LETTER: { place: "KIND", turn, with: { name, data, ... } } }; { LETTER: { paint } } another floor; { LETTER: { wall: METRES, paint } }
     cell: metres per letter. wall, floor, ceiling: paints. A door between two walls turns by itself. → m: m.things (thing.cell = [column, row]), m.at(column, row) → the middle of a cell on its floor, a list: x, y, z
game.block({ at, size: [X, Y, Z], paint, through }) → { set, remove }     a box: a step, a ledge, a wall. at is the middle of its FOOT.   through: true = one jumps up through it and lands on it
game.plan("NAME", { at, turn, kinds, paint })    an interior made with plan and exported with target=plan (help interiors): walls, furniture, doors that
     open. kinds: { THING: "KIND" } gives things of the plan a kind of yours, by their name or their sort. → { rooms: { NAME: { at, size } }, things: { NAME } }
game.scatter("KIND" | ["KIND", ...] | { KIND: weight }, { apart, n, at, size, paint, slope, keep, ok, scale, turn })
     apart: least distance. paint: only where the ground has it. slope: steepest. keep: [[PLACE or ROAD, metres], ...] stays clear.
     ok: (x, z) => true|false. scale, turn: a number or [from, to]. It never puts anything into water, walls or other things → the list of things
game.light({ hour, sun, sky, fog, back, indoor, stars })    hour: 0 to 24, or morning noon evening night; may run on in game.every(...).
     sun and sky: strengths over those of the hour. fog: metres one sees. indoor: true = no sun and no sky, only lamps. back: the color behind all
     Lamps come with the models (light lamp in the sculpt) or with a kind's light. thing.data.lit = false puts them out
game.height(x, z)   the ground there      game.top(x, z)  the highest thing one can stand on      game.free(at, r, tall)  is there room?
game.sight({ far, but }) → the same along the eyes of the player, with yaw and pitch: what is looked at, aimed at, pointed at
game.path(from, to) the way someone would walk, or null      game.ray(from, { yaw, pitch } or place, { far, but }) →
     { hit, thing, name, far, at }   hit: the thing, or the name of a wall or "ground", or null. at: where. but: a thing to look through (from a thing: itself)
export const look = { rows, fov, outline, shadows, pixels, far }      beside the game: how it is drawn (help "engine look")`;

const THINGS = `ENGINE, THINGS AND PEOPLE
game.kind("NAME", { ... })     every key can be left out; a wrong one is named, with the nearest right one
  model    "NAME" of models/NAME.glb, or a plain form { box: [X, Y, Z], paint } { post: [R, H] } { ball: R } { cone: [R, H] }
  scale, fit   times, or metres high: a model is as large as its canvas made it, so say what it should be. game_check lists the heights
        label, tags, data     data: an object (each thing gets its own copy)
  solid    false: walk through it. Otherwise it is as solid as its model says      body   { r, tall } one upright round body instead
  start(e)  update(e, dt)  end(e)              on: { EVENT(e, data) }             light  { color, power, reach, at }
  use      { label, do(e, player), reach }     what the use key does; label may be a function
  zone     metres, or [X, Z], or [X, Y, Z]     enter(zone, who), leave(zone, who); zoneFor: "KIND", [KINDS] or "all": whoever walks, rolls, swims or is moved (usual: the player)
  hears(e, { at, by, what, loud })      game.loud(at, { reach, what, by }) is heard: less through walls. loud: 1 near, 0 at the edge of reach
  walk, run   metres a second: it can walkTo.  fly: metres above the goal.   turnSpeed, climb
  opens    { turn: degrees, secs } | { lift: metres } | { clip: "NAME" }          a door, a lid, a gate: the use key opens it, people do too
  loose    { bounce, roll }  it falls, tips, rolls, lies still. Give it speed: e.vel.x      weight, push, moments, feet: help "engine bodies"
  life     how much it can lose; e.hurt(n, { by, push }) takes it, safe: SECS after that nothing can     hurt(e, by, n)   die(e, by): instead of vanishing
  flies    { speed, drop, secs, hits, r, harm, hit(e, thing, at) }   something shot. It meets walls, ground and what has life, between two ticks too. hits:
        "KIND" or a list: only these. drop: 0 straight, 1 falls like a stone. harm: life it takes (usual 1); with hit() you decide, and hit() returning false
        lets it fly on. e.by: who shot it
  hangs    true: it is meant to be in the air (game_check says nothing).   through: true: a ledge one jumps up through
  states   { NAME: { enter(e), update(e, dt), leave(e), on: { EVENT(e, data) } } }, state: "NAME" first      e.to("NAME"); e.stateTime
  drives, seat, breaks, ladder      vehicles, mounts, pieces: help "engine motion"      like, stats, pools, wants, senses      help "engine minds"
  click(e, p), pick, floats, loose { rolls }     the hand, water, rolling: help "engine mechanics"
  clips    { idle, walk, run, jump, fall: "NAME" }  when the clips of the model are called otherwise. They play by themselves
game.place("KIND", at, { name, turn, scale, on, y, data, state, tags, label, near, locked })  → e.   on: "NAME": it stands on that thing
e   .pos.x .y .z  .turn  .scale  .vel  .data  .state  .shown  .solid  .gone  .tilt  .name  .kind  .walking  .isOpen  .locked  .ahead  .onGround
    a thing without a name of its own is called KIND1, KIND2, ... in the order it was placed; each kind counts for itself
    walkTo(place or thing, { near, run, speed, then })   finds its way around everything, through doors, after what moves. Call it once, not each tick
    stop()  face(at)  distance(at)  sees(who, { far, wide })  say(text)  play("CLIP", { once: false goes round, rate, then })  play(null) ends it  open()  close()  remove()
    tween({ x, y, z, turn, scale }, secs, ease, then)     ease: linear smooth in out back bounce.   Whoever stands on something solid goes along with it
    after(secs, f)  every(secs, f)                        like game.after and game.every, but they end with the thing
    life  hurt(n, { by, push })  heal(n)                  hurt() → false when nothing happened
    shoot("KIND", { at, from, yaw, pitch, speed, spread, data }) → what flies. at: a thing or place; without it, the way it looks. from: a joint or place
    cover(from, { far, tall }) → the nearest place where one is not seen from there, or null
    hold(thing, joint)  drop(thing, { at })               it hangs in the hand of the model      joint("NAME") → where that joint is now
game.player({ at, turn, view, walk, run, jump, eye, reach, body, model, far, update, data, life, safe, hurt, die, lowest })     view: first third top side (all but
     first need model). die: usual is respawn. lowest: metres; who falls below it comes back to the last checkpoint and "fell" is sent
game.checkpoint(at)   from now on one comes back here     game.respawn()   back there, with all of its life
const G = game.group("KIND" or [things], { form, gap, turn, speed, roam, shy: { from, far } })      many as one, with one search for a way. form: line column wedge box ring flock, or
     (i, n) → place in gaps. G.to(at, { run, speed, then })  .stop()  .add(e)  .remove(e)  .end()  .members  .center  .lag. flock: also for what flies; roam: metres around its start
game.who the player (several: help "engine players")   game.one("NAME") (a kind: the nearest)   game.has   game.all("KIND" or tag)   game.near(at, metres, "KIND") nearest first
game.after(secs, f)   game.every(secs, f) → call it to stop   game.update((dt) => ...)
game.emit("NAME", data)   game.on("NAME", f)    the engine sends: opened closed took dropped arrived stuck used fell landed bumped snapped level region joined left ended hurt died hit
game.say(who, text)   game.ask(who, text, [{ text, do }, ...])   game.show(text, secs)   game.hud("ID", () => text or number, { at: "top left", label, of, color })
     of: NUMBER or () => NUMBER draws a bar, in steps up to 12
game.burst(at, { paint, n, speed, size, secs, up, fall, wide })   small pieces fly apart     game.shake(metres, secs)   the picture trembles
game.beam([place, place, ...], { paint, width }) → b   a line in the world, straight from place to place. b.set([...])  b.remove()     All three are only seen
game.action("NAME", { key, label, do })         keys that are there: WASD and arrows, shift run, space jump, E use, 1-9 answers
game.sounds({ NAME: { wave: "sine|square|triangle|sawtooth|noise", from, to, secs, notes, every, volume, loop, file } })   game.sound("NAME", at)
game.state   what the game knows about its course: plain values only, it is what save() keeps      game.finish("won", text): the world stands still from then on   game.restart()
game.level("NAME", () => { ... })   the first one starts; game.go("NAME", { at, turn }). Kinds, paints and rules stand outside of levels
game.save() → plain data     game.load(data)      (store and restore: help "engine screen")      game.log(...) speaks to game_play and game_check only`;

const MAKE = `ENGINE, GENERATING
game.random()  0 to 1    .int(a, b)  .between(a, b)  .chance(p)  .pick([...]) or .pick({ NAME: weight })  .shuffle([...])
  .stream("NAME")        a source of its own: what one part of the world draws then never changes what another one gets. One per part
game.noise(x, z, seed)   0 to 1, one hill about 1 wide: divide by the width you want.     game.rough(x, z, seed, layers)  with finer ones on top
game.rooms({ size: [COLUMNS, ROWS], n, small, large, loops })  → { rows, rooms }   rooms and corridors in letters; all can be reached. rows go into
  game.map. rooms[i]: x, z, w, d, middle [column, row], ways [other rooms], far (rooms from the first one: use it for what comes early and late).
  Places in it: m = game.map({ rows, ... }), then m.at(...rooms[i].middle)
game.road([[x, z], ...], { cell, steep, cost })  → { line, far(x, z) }     goes around steep land. far() inside paint: draws it; keep: [[road, metres]] clears it
game.scatter     help "engine world"
RULES THAT HOLD
  - generate from few values with names (game.tune): then game_tune can show the ten worlds they make
  - after generating, state what has to be true, in a test: that the goal can be reached, how many there are, how far apart
      wait until / expect can(one("NAME")) · expect count("KIND") >= N · expect dist("A", "B") > N
  - look at several seeds: game_look show=map seed=N, and game_check seed=N. One seed that passes proves nothing about the others
  - scatter evenly and it looks sprinkled. game.noise in ok: decides where it is thick, thin and empty (a third stays empty); three sizes side by side
  - a way needs an end that is seen from its start, and a place needs one thing that no other place has`;

const PLAY = `ENGINE, PLAYING BY SCRIPT      game_play script="..." or test=NAME (tests/NAME.play); one line, one step; # comment
  go NAME | KIND | (x, z)  [run] [within METRES] [for SECS]     walks there as a player would, around walls, through doors. Says why not
     touch               as near as the two can stand       avoid EXPRESSION   around where it is high; x and z stand for the place: avoid lit([x, z])
     instead of a name an expression can say which: go near(player, METRES, "KIND").find((e) => e.data.X > N)
  toward NAME | (x, z) | EXPRESSION [run] for SECS     only leans that way, straight, looking anew at every moment; never fails. For reacting: inside a while,
     with a function of your own (do globalThis.F = ...) that says where one should be now
  use [NAME]             goes there, looks at it, presses the use key           look NAME | (x, z) | left right back up down
  press ACTION [for S]   hold forward|back|left|right [run] [jump] SECS         release
  wait SECS              wait until EXPRESSION [for SECS]
  answer N or words      of what was asked
  expect EXPRESSION [ : what it means ]     a failure says both sides of the comparison
  point NAME | (x, z)    the hand: moves over it      click ... [for SECS]      drag A to B [to C] [for SECS]     only what is in the picture and not covered
  metrics                what the body of the player can do, in metres and seconds, and how wide, high and far to build for it
  pace                   from here on: how much happens when, when something is new, the longest stretches without anything and where. Told at the end
  feedback               from here on: which act of the player is answered within 0.1 s, by sound, motion, picture or words, and which by nothing. Told at the end
  graph EXPRESSION [every SECS]      written down from here on, drawn as a line at the end, with lowest and highest
  film [SECS] ... film end           moments between the two side by side in one picture: for judging movement
  see                    what is seen, said, shown, usable now, in words        map [METRES]   letters: what is solid, what can be reached
  map of EXPRESSION      any value over the ground as digits, x and z stand for the place: map of height(x, z), of depth([x, z]), of lit([x, z])
  shot [NAME]            a picture of this moment (needs a browser; everything else does not)
  set state.NAME = V     set tune.NAME = V    do EXPRESSION     prepare a moment without playing up to it
  try LINE               a line that may fail without the play failing
  explore SECS           a player that goes everywhere and uses everything      restart [seed=N]      repeat N ... end
  press LABEL            of an open panel, too      join [NAME]  as N  leave      several players: help "engine players"
  if EXPRESSION ... else ... end        while EXPRESSION [for SECS] ... end    each on a line of its own. What one does again and again, looking first:
                         that is how to play against something that moves. A kind of which there is none now counts as false
ON A FLOOR THAT MOVES (loose, floating, swinging) there is no map of ways: go and walkTo go straight there, around nothing
WITH JUMPS  Where there is no way on foot, go jumps, in every view, and says how often. can(PLACE, metres, "jump"): is there one with jumps?
WITH RIDES  Where jumps do not lead either, go rides on whatever moves and can be stood on, one after another if need be, in every view: it waits, gets on, gets off
  where it has to. It knows only courses it has seen: let the thing go round once (wait SECS) before asking. can(PLACE, metres, "ride"): with jumps and rides
IN A SIDE VIEW  map is drawn from the side: "." is
  reached by steps and jumps, ":" only with a ride. A jump counts as possible when it works with the very steps of the game: change jump, run or air and see.
EXPRESSIONS  plain JavaScript with: state, player, tune, time, count("KIND"), one("NAME"), has("NAME"), dist(a, b), near("NAME", metres) is it that near?, near(PLACE, metres, "KIND") the list of them, nearest first, can(place, within) on foot, can(place, within, "jump" or "ride")
  height(x, z)  depth(place)  lit(place, { tall })  where((x, z) => ...)  things: one("NAME").pos.x .wet .stuck .isOpen
  happened("EVENT") times, said("words"), hud("ID"), level, ended, game
The answer lists what happened between the lines: said, events, clips, levels, falls. Read it: what you did not expect is there.
A TEST is a script with expect in tests/. Play the whole game once from start to end in one, and the ways to lose in others. Use names,
not coordinates: then a test still holds when the world is another one. Tests run several at once, in a second or so each.`;

const LOOK = `ENGINE, SEEING IT
game_look                          what the player sees at the start, and the same in words. script="..." or test=NAME first plays to the moment;
                                   secs=N stops that play at second N: any moment of a test that is there already
game_look at=[x, z] yaw=D pitch=D  from anywhere ([x, y, z]: from that height).
  EVERY PICTURE COMES TWICE  as it is, and marked. Marked: each thing outlined in a color of its own with a number and the name that go, use and
     one("NAME") take; surfaces with letters; dotted lines on the ground at 2, 5, 10 ... m (from above: x and z of the world); a ruler in pixels; what is written on the screen in
     yellow boxes. A list goes with it: what each number is, how far, where in the picture, how much of it is hidden and by what, what is in
     this direction and can't be seen. Judge the look on the plain one first, find and name things on the marked one
     focus=NAME marks the parts of one thing (its joints) instead      marks=false leaves it out
game_look show=above [around=PLACE size=METRES]     from above: spacing, ways, empty and crowded parts
game_look show=models [focus="KIND KIND"]           every kind side by side in one light, with its size in metres and its clips: do they belong together, is one too
     large, too detailed, turned the wrong way?
game_look of="EXPRESSION"          a value over the whole ground as digits (as map of in a script)
game_look show=map | words         without a picture: cheap, exact, first choice for "where is it" and "can one get there"
  shot NAME in a script of game_play gives several moments of one play; the first four come marked as well
DARK or PALE after a picture: hardly anything can be made out, with the numbers.
LOOK AT WHAT A PLAYER SEES: at eye height, at the start, in every room, on the way, by day and by night. From each: what draws the eye, is it
what should? Is there something near, something in the middle, something far? Is the way to go lighter, or framed? (step by step: help "engine level", 6, and help "engine art", 10)
THE PICTURE is drawn in the pixels of the models (help pixels3d, help ink): one size on everything, still on the walls. In game.js:
  export const look = { rows, fov, outline, shadows, pixels, far }
     rows: how many pixels high the picture is (fewer: larger pixels, faster)    far: metres that are drawn, behind them haze
     outline: 0 to 1      shadows, pixels: true|false      fov: degrees
  the same models look the same here as in view kind=pixels. What is wrong with a model is repaired in its source, not here
  lod=N when exporting gives lighter files for far away; the engine takes them by itself
game_serve    a link to play it in a browser (?stats shows what it costs)       game_build    a folder web/ to put on any web server`;

const LAG = `ENGINE, KEEPING IT FAST       game_lag [script="..." or test=NAME] [secs=N] [picture=false]
It plays the game with a clock on everything and answers in this order:
  CODE     milliseconds a tick, by whose code: KIND.update, KIND.STATE.update, timers, events, finding ways, moving; how often, how much each
  where    the parts of the map (10 m squares) that cost most, and which kind it is there
  slowest  the moments that were felt as a jerk, with what ran then
  MODELS   triangles and draw calls by kind, with their number
  PICTURE  the views that take longest, and what each one would gain without each kind, without shadows
  DO FIRST what to change, the most useful first. Change one, measure again. Nothing there: leave it alone
  picture=false skips the browser: under a few seconds, enough for questions about code
WHAT IT CAN CARRY  thousands of things that stand cost next to nothing in code; equal ones are drawn together. Hundreds can walk at once.
HABITS   - what need not happen 60 times a second goes into game.every(0.2, ...), at different moments for different things
         - ask for distance first, sees() and ray() last. game.near(at, r, "KIND") instead of a loop over all
         - walkTo once per goal; it follows by itself. Not toward what can't be reached
         - those far from the player stand still
         - many copies of few models, not one of each. tris= and lod= for what stands in numbers; a small thing needs few triangles
         - walls that hide a view are the cheapest speed there is`;

const TUNE = `ENGINE, TUNING
  const T = game.tune({ NAME: { value, min, max, note }, ... });      in the code; then use T.NAME everywhere, read when it is needed
game_tune                                 all values, what they are now, what the code says
game_tune set={ NAME: V }                 writes tune.json, over the code. null: back to the code's value
game_tune sweep={ NAME: [V, V, V], ... } measure=["EXPRESSION", ...] script="..." or test=NAME  seeds=N
     plays every combination N times and gives a table: mean, smallest, largest, how it ended. Expressions as in help "engine play"
HOW  Say first what is wanted, as numbers: how long until the first success, how often it is lost, how much is left at the end.
     Then a script that reacts 0.3 s late and does not aim exactly, and a sweep of one or two values: half and double first, then steps of a tenth around the one that came nearest.
     A script does not feel anything: nothing quiet for more than 20 s, no way without a decision longer than 10 s (pace), every act answered within 0.1 s (feedback).`;

const MECHANICS = `ENGINE, BUILDING A MECHANIC      parts for games whose rule is not walking and hitting. Put them together; none of them decides what the game is
A WORLD THAT CHANGES
  game.shape(at, { r, by | to, soft, paint, min, max }) → m³ that came (+) or went (-)      open ground: a round dent or heap of r metres. by: metres up or down in the
     middle; to: levels toward that height. soft: 0 a sharp rim, 1 all slope. paint also paints it. min, max: heights it never passes
  game.carve(at, { FORM, turn, along, of, but, inside }) → m³ that went      whatever is built, walls, floors, ceilings and blocks, loses that form. at: middle of its foot
     FORM, one of: size: [across, high, deep]   ball: R   post: [R, LENGTH]   cone: [R, LENGTH]   ramp: [X, Y, Z]      turn: degrees; along: [x, y, z] the way its length points
     of: a thing, a KIND, a list or "all": these are cut instead, models too, in the picture and in what is solid; the hole goes with them. At most 48 cuts to a thing
     but: a PAINT that is spared      inside: the PAINT of what the cut lays open (usual: what is around it)
  m.set(i, j, "LETTER")  m.cellAt(at) → [i, j]  m.letter(i, j)      a cell of a game.map becomes another one (or whole again). b = game.block(...); b.set({ at, size, paint }), b.remove()
     Ways, water, shadows, the picture, saves and game_solve follow all of these
  game.slope(at)   game.painted(at) → "PAINT"
WHAT RUNS OR LIES IN HEAPS   const w = game.water({ level, cell, size, at, soak, drag, heap, weight, carries, deep, clear, edge, paint })      any number of them, each by itself
     finds its own level over ground, floors and around walls; none gets lost. drag: how fast it loses its swing (thin 0.6, thick 10, creeping 40)
     heap: the slope at which it lies still, metres up per metre: sand, grain, snow. Then one walks on it (carries: true or false says otherwise)
     level: filled up to there at the start. soak: metres a second that seep away. deep: from there on nobody wades. clear: 1 is not seen through
     edge: "wall" (usual) stays on the land, "open" runs off it
     weight: 1 like water, heaps 1.6. Where two meet, the heavier lies below and lifts the lighter
  w.source(at, m³ a second, r) → s; s.rate = N, s.remove()       w.pour(at, m³, r), below 0 it takes       w.depth(at)  w.level(at)  w.flow(at) → { x, z }  w.total  w.calm
  kind floats: true or 0..1     swims, drifts with the stream; the number: how much of its height lies under water. e.wet: metres of water where it is
LIGHT AS A RULE   game.lit(at, { by, hour, tall, but }) → 0 to 1      how much light reaches a thing (a place; with tall: someone that high there): sun, moon (about 0.4) and
     every lamp, unless something stands between. by: "sun", "lamps", a KIND, one lamp. A lamp: kind light: { range, power, color, at }, on while e.data.lit is not false
THE PAST          const t = game.tape(WHAT, { secs, keep })      WHAT: a thing, a KIND, a list, "all". Writes down place, turn, size and clip, tick by tick. secs: only the last ones
     keep: true, or of "state", "life", "data", "game" (game.state and luck), "world" (timers, tweens, ground, blocks, maps, cuts, what runs); the last two on a tape of many
  t.back(secs)      sets all of it back; what has gone since is there again, what came since is gone. false: no more      t.secs  t.at(second)  t.of(thing)
  t.mark("NAME", data)  t.stop()  t.cut() → what there is so far, and a new one begins
  other.follow(TAPE OF ONE, { from, rate, loop, mark(e, name, data), then(e) })      does the same again; rate below 0: backwards. zones, sees() and doors know it like anyone
PARTS OF EACH OTHER, TURNING   e.stick(other, { sink, joint, at })  e.unstick()  e.stuck [...]  e.stuckTo      other becomes a part of e, where it is. joint: "NAME" of e's model:
     it goes and turns with it in every clip; at: true puts it on the joint. sink: 0 edge to edge, 1 inside. (hold: in the hand, but upright)
  e.spin([x, y, z], degrees)     about any direction, not only upright        e.roll(dx, dz, r)     as something round that went so far        e.scale = N grows body, eye and reach, too
  loose: { rolls: true } and player rolls: true       turn as they go
THE HAND          game.pointer({ press(p), drag(p), release(p), only })      p: { thing, name, at, ground, start: where it was pressed, last }. only: "ground", or KIND(s): what it goes through everything else to
  kind click(e, p)     pick: false      it lets the hand through             game.point: what is under it now
THE EYE           const c = game.camera({ at, far, yaw, pitch, pan, zoom })  without a player: over a board, a table, a land. c.at = thing follows it. pan: metres one
     may shift it, zoom: [near, far]
ASKING            game.where((x, z) => true|false, { at, r, step }) → the nearest such place, or null     game.near(at, r, "KIND")  game.free(at, r, tall)  game.path(a, b, { avoid, within: METRES })
                  e.walkTo(at, { avoid: (x, z) => 0 to 1 })       a way around what is to be avoided, as far as there is one. kind avoid(x, z, e): always

FINDING OUT WHETHER IT WORKS AS A GAME
  game_play  graph EXPRESSION     a value over the whole play as a line: does it rise, saw, run out?
             map of EXPRESSION    any value over the ground, as digits: where it is deep, lit, steep, dangerous
             go ... avoid EXPRESSION     plays it as a careful player would, and says how long it was in it
  game_solve moves=[...]          can it be done at all, in how few moves, where is one lost without knowing it, which move is never of use. The answer has a test ready
  game_tune  sweep over the two values that pull against each other, several seeds. One that always wins and one that never does are equally wrong
  Write three plays: one that does it well, one that does the obvious wrong thing, one that does nothing. Each has to end differently`;

const SOLVE = `ENGINE, IS IT POSSIBLE?      game_solve moves=["LINE", "LINE; LINE", ...] goal="EXPRESSION" [same="EXPRESSION"] [script="..."] [secs=N] [deep=N]
Tries the moves in every order, in the real game, by playing. For puzzles, locks and keys, orders of doing things, anything where one can get stuck.
  moves    what one can do, each as lines of a script (help "engine play"), ";" between lines. KIND* stands for each thing of that kind: "use KIND*"
           a move that fails there (no way, locked, nothing to use) is not a move there. Make them whole: go and do and wait until it has happened
  goal     usual: ended?.result === "won"
  same     what tells two situations apart, when the usual (places, states, doors, data, state) is too fine. A list: "[state.A, one('NAME').isOpen]"
  script   played first
THE ANSWER  POSSIBLE with the shortest way and the same as a test · IMPOSSIBLE: all was tried · NOT FOUND: time ran out, so nothing is proved
  dead ends: situations from which the goal can't be reached any more, and the move that leads into them. Say so in the game, or open a way back
  never of use: a move that changes nothing anywhere
FASTER  fewer and larger moves; same= with what matters; time that passes makes every situation new, so leave clocks out of data and state`;

const BRUTE = `ENGINE, A NETWORK THAT PLAYS      game_brute [secs=60] [goal="EXPRESSION"] [never=["EXPRESSION", ...]] [without=["KIND", ...]] [best="EXPRESSION"] [script="..."] [level=NAME]
Plays the real game over and over on all processors, faster than it is played by hand, first by chance, then by what it has learned. It needs no script and no list of moves:
it goes to things, uses them, presses the keys of the game, aims, jumps, answers, chooses in panels. What it has learned is kept in .brute/, so the next call goes on from there.
  never     what must not happen, ever: "state.coins < 0", "!can('KEY', 50)", "player.pos.y < -5". Looked at all the time. The most useful thing you can give it
  goal      usual: the game is won. Give one on the way there when it is never won, or to ask whether something can be reached at all
  best      a number that should rise: points, distance, time survived. Give one for games that are lost quickly by chance: there it learns from every rise, not only from winning
  without   kinds or acts that should be needed to win: it then tries to win without them
  script    played first. level: begins there. long: seconds of the game in one play at most (600)      keep=true puts the tests into tests/      anew=true forgets
THE ANSWER    what was found comes as the shortest way to it, as a test that game_play plays again
  ERROR, HANGS, RULE BROKEN      in this order, first of all
  STUCK, OUT, FELL               the player can't move any more, is outside the world, falls without an end
  REACHED + the quickest way     shorter than you planned? Then there is a way around your level: close it, or keep it on purpose
  WON AS WELL WITHOUT            what you built and nobody needs: a price too low, a gate one can pass, a weapon without use
  NEVER HAPPENED, NEVER REACHED  kinds, events, levels, ends that no play met. Out of reach, or too hard to find
  HOW HARD                       share won by chance, by the network, and by it with other seeds. Won mostly by chance: there is nothing to decide
WHAT IT CANNOT SAY   Not won is no proof that it is impossible (game_solve proves, for games in steps). It finds games of going, using and choosing quickly; where one wins by
  reactions alone it is slow: give best=, more secs, or a level= to begin in. It does not know what is dull, unclear or ugly: game_playtest`;

const PLAYTEST = `ENGINE, PLAYING IT LIKE A PERSON      game_playtest test=NAME      or      game_playtest begin=true
You know the code, so you can't see what is missing in it. This tool takes that knowledge away.
1 EYES AND HANDS OVER A TEST      test=NAME or script="..." [who=practised|usual|new]      for every test that wins, after each change of pace, words or enemies
  GONE BEFORE IT COULD BE READ   words that stood for less than reading takes: show longer, or say less
  NEVER TOLD                     keys that were needed before anything on the screen named them
  WALKED PAST                    things within a few metres that were never in the picture, or too small or too short to be noticed
  HURT WITHOUT A CHANCE          hits by what was not in the picture, or not for as long as a reaction takes
  THE SAME PLAY BY PEOPLE'S HANDS   played again by three kinds of people, who react in 0.22, 0.35 and 0.6 s and aim 1.5, 3 and 6 degrees off. Share that gets through
     usual players below half: the game asks for faster hands than you planned. All of them always: nothing depends on how one plays. Write such tests with while and if, looking first
2 A VISIT      begin=true, then step by step:  do="..." goal="what you want now" expect="what you think will happen" [felt="how the last step was"] [took="3 = a lamp"]
  You get the picture with numbers on what a person would notice, what is written and heard, and nothing else: no names, no places in metres, no state.
  do takes what hands can do: walk forward 2; walk to #3; turn left 90; look at #2; use; press q; choose 1; keep at #1 with q for 5. Several with ; between them
  The world goes on while one reads and thinks. Whatever is new or hurts stops you in the middle. Somebody who does not know what to do says so: goal="none, ..."
  Words for things that were never shown are pointed out: then you are playing from the code
  end=true tells where there was no goal, what was not as expected, what nothing came of, which form was taken for something else. keep=NAME makes a test of the visit
  session=NAME: several visits side by side. seed, level, who: as above. picture=false: words only
WHO SHOULD VISIT   An assistant that has never seen the code, with these words alone: play this with game_playtest, path=..., begin=true, read no file. If there is none, do it yourself
  and take every goal only from what the screen has shown.
THEN   change the one thing that stands first in the list, and let somebody play from the start again. Who has played once knows the way.
  A first visit passes when   the first goal that fits the game is named within 30 s · no goal is "none" · two of three expectations come true, and the rest surprise in the way you meant`;

const BODIES = `ENGINE, BODIES THAT FALL, SWING AND MOVE THEIR LIMBS
WHAT IS LOOSE     kind loose: true | { bounce, roll, rolls, grip, upright }      falls, tips, stacks, slides, is pushed by whoever walks. bounce 0 to 1, grip 0 (ice) up,
     upright: true never tips. weight: kilograms (usual: from its size). push: newtons one can push with, 0 for one who moves nothing. What lies still costs nothing
  e.push([x, y, z], { at })      a blow, speed times weight; at: where it hits      e.vel, e.whirl (degrees a second), e.asleep, e.weight
TIED TOGETHER     const j = game.join(A, B or a place, { kind, ... })      at least one of the two is loose or walks. A player hangs on a rope, too
     hinge  { at, axis, min, max, speed, force, rest, stiff, damp }      a door, a wheel (speed: a motor), a lid that falls back (rest, stiff)
     ball   { at, max, stiff, damp }      a chain, a joint      fixed { at }      as one piece
     rope   { length, ends }      only ever pulls      spring { length, ends, stiff, damp }      stiff: swings a second (0.3 slow, 3 firm), damp: 1 without any swing      ends: [place on A, place on B], from its foot, or names of joints
     all: breaks: newtons, then "snapped" is sent; paint, width: it is drawn; touch: true, the two also meet      j.remove()  j.angle  j.span
ON TOP OF A CLIP  (a rigged model, help rig)
  e.play("CLIP", { on: "JOINT" or [JOINTS], once, rate, fade, moments, then })      only from that joint on, while the rest goes on walking. e.play(null, { on }) ends it
  moments: { SECOND: (e) => ... }      in play, or in the kind as moments: { CLIP: { ... } }: a foot sets down, a blow lands
  e.lookAt(place or thing or null, { joint, max, up, speed })      the head follows, as far as a neck goes
  e.bend("JOINT", [x, y, z] or null)      degrees on top of the clip      kind feet: true or [JOINTS]      feet stand on steps and slopes
  e.limp({ push: [x, y, z], at })      without will: falls joint by joint, can be tied and dragged      e.isLimp      e.rise(secs)      gets up where it lies`;

const EFFECTS = `ENGINE, WHAT IS ONLY SEEN AND HEARD
  const s = game.emitter(place or thing, { paint(s), rate, secs, speed, up, fall, size: [from, to], wide, drift, joint, off, far })      smoke, sparks, spray, dust. s.rate = N, s.at, s.remove()
  game.trail(thing, { paint, width, secs, joint, off })      a ribbon behind it      game.burst(...)  game.beam(...)      once, and a line (help "engine things")
  game.mark(place, { paint, size, turn, secs, round, on })      a spot on the nearest surface: ground, wall, ceiling, or a thing, with which it then goes along
  game.weather({ paint, much, speed, size, drift, sway, wide } or null)      falls around the eye, stops at roofs
  game.fade(0 to 1, secs, { color, then })   game.flash(color, secs, much)   game.tint(color, much)   game.shake(metres, secs)      over the whole picture
  game.freeze(secs)      everything stands still for that moment (0.03 to 0.1), then goes on: the weight of a blow. Scripts do not notice it, nor do games over the net
SOUND  game.sounds({ NAME: { ..., bus: "effects | music | voice", far: metres, vary, loop } })      (the rest: help "engine things")
  game.sound("NAME", place or thing, { volume, pitch })      comes from its side, fades with the distance, dull behind walls. vary: 0 to 1, so that it is not the same each time
  game.music("NAME" or null, secs)      goes over into the other one      game.hush("NAME", secs)      ends a loop
All of this is the same in a play by script; none of it changes the game. Emitters far from the eye cost nothing.`;

const SCREEN = `ENGINE, PANELS, SAVES, SCENES, WORDS
PANELS  game.panel("ID", () => [ROW, ...], { at, wide, title, key, open, pause, hold, close, back })      asked anew all the time: rows say how it is now. null instead of rows takes the panel away for good; a function that returns null hides it for now: no box, no keys held, no pause. Too high for the picture: drawn smaller
  at: middle, full, left, right, top, bottom, "top left" ...      key: opens and closes it      pause: the world stands still      hold: hands are off the player (usual in the middle)
  size and wide are pixels of a window about 540 high (words are 16 unless said), align: left, center, right
  ROW  "text" · { text, size, color, align } · { press: "LABEL", do, key, off, sel, icon, count, text } · { bar, of, label, color } · { icon: "KIND", text, count }
       { slots: [{ icon: "KIND", count, sel, off, label, tip, bar, do } or null, ...], across } · { row: [ROW, ...] } · { line: true } · { gap }
       { setting: "volume | music | effects | voice | mouse | shake | flip | language | keys" } · { map: { ... } }
  icon: a kind, drawn from its own model      game.open("ID")  game.close("ID")  game.opened("ID")
  Escape opens a menu with what the game has (volume, mouse, language, keys, start again): game.menu((rows) => rows) changes it, game.menu(false) leaves it out
  game.skin({ font, color, back, line, accent, size, round })      how all of it looks
  game.pin(thing or place, { text, icon, bar, of, color, up, far, edge, through, dist }) → { text, remove() }      hangs over it; edge: at the rim of the picture when it is out of sight
  game.minimap({ size, at, wide, turn, round, around, show: { KIND or NAME: color } } or null)
SETTINGS  game.setting("NAME")  game.setting("NAME", value)      they outlast the page, as do keys the player changed
SAVES     game.store("NAME", "about") · game.restore("NAME") · game.slots() → [{ name, about, level, time, when }] · game.forget("NAME")
          game.keep("KEY", value) · game.kept("KEY")      single values beyond any save: records, what is unlocked
          Kept: things, places, data, states, state, ground, water, blocks, squares, timers set while the level is built. Not kept: game.after(...) set later on: use a state or e.data
TIME      game.pace = 0 to 4 (slow motion)      game.paused = true
SCENES    game.scene(function* (s) { ... }, { skip, bars, back, then(skipped) })      directed: hands are off, a yield waits. yield SECS, yield [A, B] both at once, yield another function*
  s.cam({ at: place or [places], look, secs, fov, ease, hand, off, lookOff })      s.cam({ see: [A, B], side, far })      finds a place from which both are seen
  s.say(who, text, { secs })   i = yield s.ask(who, text, [ANSWERS])   s.walk(who, place, { run, turn })   s.play(who, "CLIP")   s.turn(who, place)   s.fade(0 to 1, secs)   s.until(() => ...)
  Skipping puts everybody where the scene would have left them. game.inScene
WORDS     game.texts({ LANGUAGE: { "as in the code": "there", "{n} left": "..." } })      everything shown is looked up by itself; game.t("{n} left", { n }) fills in. game_check names words without a translation
IN A SCRIPT  press LABEL presses what a panel shows, press menu, press ID; see says what is open`;

const ONLINE = `ENGINE, SEVERAL PLAYERS
Every machine runs the whole game and only what is pressed goes over the net: nothing has to be sent, copied or told apart by you. The world is one, each player has his own
body, view, panels, talk and data. What was written for one player works on:
  game.who        in what a player sets off (use, zone, action, press, his timers) that player; in what a thing does by itself the player nearest to it; else the first one
  game.players    all of them      game.all("player")      names: player, player2, player3 ...; e.label is what one calls himself
  events          joined { thing, name }      left { thing, name }
  per player goes into e.data (or game.who.data), what all share into game.state. game.say() from a thing is read by those near it, from a player's doing by him
  The player needs a model, or the others see nobody. They start beside each other. Nothing pauses while others play
PLAYED      game host DIR [--port N] [--most N]      builds it and hands it out to everyone who can reach this computer. ?room=NAME a room of its own, &name=WHO
            game_build makes web/ with server.mjs in it: node server.mjs PORT on any computer with Node, no packages. game_serve: ?room=NAME in two windows of this computer
BY SCRIPT   join [NAME]      one more comes, the script goes on as him      as N or NAME      goes on as that one      leave
HOLDS WHEN  chance comes from game.random and time from game.time (game_check says so), and nothing is kept in variables outside of the game's function.
            Whoever comes late plays all of it through quickly; a machine that went another way is given the world of the first one`;

const MOTION = `ENGINE, WAYS OF GETTING ABOUT      moves of the player, vehicles and mounts, lines that things follow, places with other forces, things that break
MOVES OF THE PLAYER   game.player({ moves: { ... } })      each is off until it is named; true takes the usual numbers, a table changes some of them
  crouch: { tall, speed, key }      held (c or Ctrl): lower body and eye, fits under things, does not stand up where there is no room      slide: { speed, secs } from a run into a crouch
  dash: { speed, secs, wait, air, safe, key }      q. safe: true nothing hurts him in it      airJumps: 1 a double jump      wallJump: { push, slide } off a wall; slide: how fast he slips down it
  ledge: { high, hang }      jumps at an edge and pulls himself up as far as high; hang: true he hangs first, forward or jump goes up, back lets go
  glide: { fall, air }  jump held while falling      swim: { speed, breath }  jump up, crouch down, forward where he looks; breath: seconds under water, then he loses life
  ladder: { speed }      any kind with ladder: true is climbed by walking against it, also without moves; jump lets go
  e.how  "crouch" "slide" "dash" "ledge" "hang" "ladder" "glide" "swim" "airjump" "walljump" or null; the clips crouch, slide, dash, climb, hang, glide, swim play by themselves
  game.on("move", (e) => ...)  e.how, for sounds and dust      in scripts: hold crouch 2 · press dash · press jump
VEHICLES          kind drives: true | { as, top, power, brake, steer, grip, ... }      a loose body that is driven: it crashes, tips, tows and is thrown like any other
  as: "wheels" (usual) · "tracks" turns on the spot · "boat" floats · "flyer" jump up, run or crouch down      top: metres a second   power, brake: what it gains, loses a second
  steer: degrees (less at speed by itself)   grip: 1.1; below 0.6 it drifts   slide: how much the back slips while braking   travel: metres its springs give
  wheels: joints of the model named wheel... are found; else four corners. Or a list of joints or places [x, y, z]. r: size. wheel: "KIND" puts one there that turns
  turns: "front" | "back" | "all" which ones steer      rights: false it stays on its roof (event righted)
  e.steer = { go: -1 to 1, turn: -1 to 1, brake, up }      from code      e.going  metres a second forwards      e.wheels [{ on, slip, load }] for dust and noise
  e.driveTo(line | place | thing, { speed, near, loop, then })      by itself: brakes for bends, backs off when it is stuck. null: stops
SEATS             anything one can get into: kind seat: { at, joint, clip, eye, far, hide, turn, label, enter(e, who), leave(e, who) }. A kind with drives has one by itself
  use gets in, use gets out. at: [x, y, z] in the thing; eye: metres over the seat, far: distance of the picture      a kind with walk and a seat is ridden: it goes where the hands say
  who.mount(e)  who.dismount()  who.riding  e.rider      people too, not only the player      events mounted, dismounted { thing, on | from }
  in scripts: use NAME gets in, go PLACE drives there by itself, hold forward left 2 at the wheel, hold jump 1 brakes, use without a name gets out
LINES             const L = game.line([[x, z], ...], { closed, smooth: false, up })      a smooth way through places, in metres. [x, y, z] in the air; [x, z] stays on the ground
  L.long   L.at(m, side, up) → { x, y, z, turn, tilt }   L.near(place) → { m, far, side }   L.bend(m) metres of radius   L.spots(apart, { side, up }) places for posts and lamps
  L.lay({ wide, paint, level: false })      levels and paints the ground under it      L.build({ wide, thick, paint, up, side, from, to, solid })  a road, rail, wall or bridge along it → .remove()
  e.along(L, { speed, from, loop: true | "back", side, up, turn, lean, then })  → { m, speed } to read and to set      e.along(L, { behind: OTHER, gap })  a train
     what stands on it goes along. null: leaves it      for people on foot: walkTo; for what drives: driveTo
FORCES            const f = game.field({ at, size | r, ... })      a box, a ball, or without both the whole level. at a thing: it goes along with it
  gravity: 0.3 a share of the usual, or [x, y, z]      push: [x, y, z] metres a second more each second      flow: [x, y, z] the speed it carries things to: wind, a shaft of air
  belt: true with flow, only what stands on the ground      pull: N towards the middle, below 0 away from it      swirl: N around it      drag: how fast it slows things
  soft: metres over which it fades in      for, but: kinds or tags      enter(e), leave(e)      f.on  f.set({ ... })  f.remove()  f.members
BREAKING          kind breaks: true | { n, at, push, secs, paint, sound, solid, do(e, by) }      hit faster than at metres a second it comes apart into n pieces of itself, smaller where it was hit
  paint: the inside of it; without one the colors next to the break. secs: how long the pieces lie (Infinity: for good). solid: true others stand on them; costs more
  with life: breaks when life is gone, not from a blow      e.shatter({ at, n, push })  at any time → the pieces      event broke { thing, by }
  A model with closed forms breaks cleanly. Heavy ones (over 20k triangles) take a moment the first time`;

const MINDS = `ENGINE, POWERS AND MINDS      effects and numbers they change, what is used up, abilities, who decides for himself, kinds made from kinds
EFFECTS           game.effect("NAME", { secs, stats, every, tick(e, q), start(e, q), end(e, q), stack, most, tags, stops, blocks, look, label })
  stats: { walk: "x0.5", life: 20, hurt: "=0" }      a number adds, "x" multiplies, "=" sets; given back by themselves when it ends, however many overlap
     walk, run, jump, life, turnSpeed, hurt (what a blow does to it), wait (of abilities), POOL.max, POOL.grow, and any name in stats of the kind
  e.give("NAME", { secs, by, n })      stack: "renew" (usual) its time begins anew · "add" longer · "more" one more of it, up to most · "keep" the first stays
  every, tick: each so many seconds      q: { n, by, data, end }      stops: names or tags it takes off      blocks: names or tags that can't come while it lasts
  look: smoke or sparks as in help "engine effects"      e.under("NAME or tag") → how many      e.lasts("NAME") seconds      e.lift("NAME or tag")      events gained, lost
NUMBERS           kind stats: { NAME: N }      e.stat("NAME") → with all that is in effect on it. Use it in your rules instead of the bare number
WHAT IS USED UP   kind or player pools: { NAME: { max, grow, start, rest } | N }      grow: a second, by itself; rest: seconds after use before it grows again
  e.pool("NAME")      e.fill("NAME", N)  below 0 takes; false: not enough, and nothing was taken. Without N: full      hud: game.hud("NAME", () => game.who.pool("NAME"), { of: N })
ABILITIES         game.ability("NAME", { key | button, label, cost: { POOL: N }, wait, charges, cast, moves, clip, needs, not, when(e, to), far, begin, do(e, to), broken })
  cost life: N works too      wait: seconds until the next      charges: how many are kept      cast: seconds it takes; walking breaks it off unless moves: true
  needs, not: effects or tags he must, must not be under      when: returns true, or the reason as a text      key: the player does it to what he looks at
  e.cast("NAME", to)      for anybody      e.can("NAME", to)   e.whyNot("NAME", to) → text or null   e.waits("NAME") seconds   e.casting   e.breakOff()
  events cast { thing, name, at }, refused { thing, name, why }, broken      show why: a refusal without a word feels like a broken key
WHO DECIDES       kind wants: { NAME: { score, start(e), do(e, dt), stop(e), least, rest } }      the one with the highest score is done; 0 or less never
  score: N or (e) => 0 to 1, asked five times a second. Give one a small number: what is done when nothing matters. What was begun has a small lead, so nobody dithers
  do returning "done" ends it   least: seconds it goes on at least   rest: seconds before it comes again      e.mind → { now, secs, scores }; game_play writes down each change
  Take wants when any of several things can matter at any time; states (help "engine things") when one thing follows on another
WHAT ONE KNOWS    kind senses: { of: "player" | KIND or tag | [...], far, wide, close, forget, every }      sees with walls and backs in mind; keeps where it saw them last
  e.knows("WHO") → { who, sees, at, ago } or null      e.learn("WHO", at)  told, heard      events spotted { thing, who, again }, hid, forgot
     go to k.at when k.sees is false: that is what searching looks like
KINDS FROM KINDS  game.kind("NAME", { like: "OTHER", ... })      all of the other but for what is said here. Tables (data, on, clips, states, wants, stats, drives ...) are laid over each other,
     null takes a key away; the rest is replaced. all("OTHER"), nearest, on.touch and sees count them in      a family of ten costs ten short lines`;

const CAMERAS = `ENGINE, CAMERAS, MIRRORS, COLORS OF THE PICTURE
CAMERAS THAT STAND READY   game.eye("NAME", { place, what it looks at, when it counts })      the most important one that counts has the picture; one goes over into the other by itself.
     When none counts it is the view of the player again
  place, one of   at: [x, y, z] or a thing, with up      line: L, ahead, side, up  goes along a line with him (help "engine motion")      around: a thing with far, yaw, pitch, side, up
     behind: true turns with the thing      free: true the mouse turns it      clear: false goes through walls instead of coming nearer
  looks at        look: a place or a thing (usual: the player), lookOff: [x, y, z]      see: [A, B] keeps all of them in the picture
  how             fov   soft: seconds it lags   dead: metres he may move before it follows   sway: N like held in a hand   blend: seconds of going over, 0 cuts
  when            when() → true   in: a zone or thing he is in   order: the higher one wins   c.on = false      c.live  c.set({ ... })  c.remove()
  lock: a thing   the player keeps facing it: a duel      while a camera has the picture, forward means forward as it is seen
     A cut never turns him round: who holds a key walks on the way he went
  For a scene that runs by itself: game.scene (help "engine screen"). For a board without a player: game.camera (help "engine mechanics")
WINDOWS           game.window({ at: middle of its lower edge, size: [wide, high], turn, tilt, ... })      it faces turn, as a thing does. Put a frame around it
  as it is        a mirror      eye: "NAME" of a camera, or { at, look, fov }  a screen that shows it. every: seconds between two pictures of it
  to: OTHER       a way through: const a = game.window({ ... }); game.window({ ..., to: a }). One sees through it and walks through it; what is thrown or shot goes on at the other end,
                  turned as the two are to each other. for: KIND or tag, through: false only looks      event through { thing }
  tint   sharp: below 1 coarser and cheaper   far: beyond that it stands still      w.on  w.set({ ... })  w.remove()
  Each one in sight draws the scene once more, small. At most two a picture, the nearest first; keep two in view, not six
COLORS            game.grade({ light, contrast, color, warm, tint, much, edge }, secs)      over the whole picture: 1, 1, 1, 0 are as it was. color 0 is grey, warm -1 to 1,
                  tint with much 0 to 1, edge 0 to 1 darkens the corners      null: as it was      costs one pass, only while it is on
                  for a state of things (hurt, night, memory), not for a look that is always there: that belongs in the paints`;

const PAGES: [string[], string][] = [
  [["process", "stages", "workflow", "start", "begin", "how", "steps", "mistakes", "checklist"], PROCESS], [["design", "game design", "gamedesign", "loop", "goal", "goals", "difficulty", "teaching", "tutorial", "fun"], DESIGNING],
  [["level", "level design", "leveldesign", "levels design", "blockout", "layout", "pacing", "beats", "metrics", "pace"], LEVELS], [["feel", "game feel", "gamefeel", "feedback", "juice", "impact", "freeze", "hitstop"], FEEL],
  [["art", "arting", "art direction", "style", "models", "assets"], ARTING], [["polish", "finish", "finishing", "done", "review", "release", "accessibility", "quality"], POLISH],
  [["world", "ground", "map", "paint", "paints", "plan", "light", "scatter"], WORLD], [["things", "thing", "kind", "kinds", "api", "player", "people", "code", "states", "levels", "sound", "sounds"], THINGS],
  [["make", "generate", "generating", "procedural", "random", "noise", "rooms", "road"], MAKE], [["play", "script", "test", "tests", "testing"], PLAY], [["look", "see", "picture", "view", "camera"], LOOK],
  [["lag", "speed", "fast", "slow", "performance", "optimize", "profile"], LAG], [["tune", "tuning", "balance", "sweep"], TUNE],
  [["mechanics", "mechanic", "rules", "water", "dig", "digging", "terrain", "shadow", "shade", "tape", "replay", "time", "rewind", "pointer", "mouse", "click", "drag", "stick", "roll", "puzzle"], MECHANICS], [["solve", "solver", "possible"], SOLVE], [["brute", "network", "neural", "fuzz", "exploit"], BRUTE], [["playtest", "playtesting", "visit", "person"], PLAYTEST],
  [["bodies", "physics", "loose", "joint", "joints", "join", "rope", "hinge", "spring", "ragdoll", "limp", "limbs", "animation", "clips"], BODIES], [["effects", "particles", "smoke", "weather", "rain", "decals", "trail", "audio", "music"], EFFECTS],
  [["motion", "vehicle", "vehicles", "car", "drive", "driving", "mount", "ride", "riding", "boat", "seat", "moves", "crouch", "dash", "climb", "climbing", "ladder", "swim", "swimming", "glide", "path", "paths", "line", "rail", "wind", "gravity", "force", "forces", "field", "break", "breaking", "shatter", "destruction"], MOTION],
  [["minds", "mind", "powers", "power", "ability", "abilities", "effect", "buff", "buffs", "stats", "mana", "stamina", "pool", "pools", "cooldown", "ai", "behavior", "behaviour", "wants", "utility", "senses", "variant", "inherit"], MINDS],
  [["cameras", "eye", "eyes", "mirror", "mirrors", "portal", "portals", "window", "windows", "grade", "grading", "postprocessing", "colors", "vignette"], CAMERAS],
  [["screen", "ui", "interface", "panel", "panels", "menu", "menus", "inventory", "icons", "minimap", "settings", "keys", "pause", "saves", "scene", "scenes", "cutscene", "language", "translation", "texts"], SCREEN], [["players", "online", "multiplayer", "net", "network", "coop", "together"], ONLINE],
];
/** Every page of the engine with its topic, for searches. */
export const enginePages = (): [string, string][] => [["engine", OVERVIEW], ...PAGES.map(([n, t]) => [`engine ${n[0]}`, t] as [string, string])];
/** The lines of any pages that have all the words, the pages that say most about them first. */
export function searchPages(q: string, pages: [string, string][], most = 10): string | null {
  const words = q.toLowerCase().split(/[\s,]+/).map((w) => w.replace(/^game\.|[^\w*-]/g, "")).filter((w) => w.length > 1); if (!words.length) return null;
  const at = words.map((w) => new RegExp(`(?<![a-z0-9])${w.replace(/[*-]/g, "\\$&")}`)), P = pages.map(([name, text]) => ({ name, hit: text.split("\n").filter((l) => { const s = l.toLowerCase(); return at.every((r) => r.test(s)); }) })).filter((p) => p.hit.length).sort((a, b) => b.hit.length - a.hit.length); if (!P.length) return null;
  const cut = (l: string): string => { const s = l.trim(); if (s.length <= 400) return s; const i = Math.max(0, s.toLowerCase().search(at[0]) - 150); return `${i ? "..." : ""}${s.slice(i, i + 400)}...`; };
  return `no page is called "${q}"; these lines have it:\n${P.slice(0, most).flatMap((p) => [`in help "${p.name}":`, ...p.hit.slice(0, 5).map((l) => `  ${cut(l)}`), ...(p.hit.length > 5 ? [`  and ${p.hit.length - 5} more`] : [])]).join("\n")}${P.length > most ? `\nalso in: ${P.slice(most).map((p) => p.name).join(", ")}` : ""}`;
}
/** The page a topic asks for, or null when it is not about the engine. */
export function engineHelp(topic: string): string | null {
  const m = /^(?:3d[- ]?engine|engine|gameplay|playtest|lag)\b[\s:_/-]*(.*)$/.exec(/^(?:(?:game|level)[- ]?(?:design|feel|art)|levels?|polish|game process|making a game|blockout|game ?feel)$/.test(topic) ? `engine ${topic.replace(/^game (process|art)$/, "$1").replace("making a game", "process").replace(/^levels?$/, "level").replace("-", " ")}` : topic); if (!m) return null;
  const q = m[1] || (/^lag/.test(topic) ? "lag" : /^playtest/.test(topic) ? "playtest" : ""); if (!q) return OVERVIEW; if (q === "all") return [OVERVIEW, ...PAGES.map((p) => p[1])].join("\n\n");
  return PAGES.find(([names]) => names.includes(q))?.[1] ?? searchPages(q, enginePages()) ?? `there is no page "${q}", and no line in any page has it\n\n${OVERVIEW}`;
}
