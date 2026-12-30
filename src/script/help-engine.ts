// help engine: the 3D engine, page by page. Syntax only: what the game is, looks like and plays like is for its maker to decide.

const OVERVIEW = `THE 3D ENGINE: games written, played, tested, measured and tuned by you, with models made here
A game is a folder of text. You never have to click or watch: scripts play it, words and maps say what a player sees, checks find what is
broken, one report says what is slow and where.
  game.js        export default (game) => { ... }    the whole game; import more files by "./NAME.js" when it grows
  art/NAME.art   the source of a model (help 3d, help sculpt). It becomes models/NAME.glb by itself before every tool looks at the game
  tests/*.play   scripts that play it (help "engine play")
  tune.json      values set by game_tune over those in the code

DECIDE FIRST   what the player does over and over, what makes it hard, what ends it, what the place is like. The engine has no answer to that and no example.
THE ROUND  game_new once, then small steps:
  1 write a little: the place in plain boxes, the one rule that matters. A model that is not there yet gets a stand-in
  2 game_play script="..."     does it do what it should? The answer says what happened, second by second (no browser, under a second)
  3 game_look                  does it look right? show=above to see where things stand; show=models for all kinds side by side; show=map for letters
  4 game_check                 everything that is broken, missing, floating, stuck, out of reach, unheard; runs all tests
  5 game_lag                   after much was added: what costs the time, where, what to do first
     game_solve               for anything one can get stuck in: is it possible, and where not any more
  6 make the models (help sculpt), then the next piece. A test per thing that has to work, written when it works
MEASURES   metres; +y up; +x east, +z south, so rows of a map run from north to south. turn in degrees: 0 looks south (+z), 90 east (+x).
  A place is [x, z] (on the ground), [x, y, z], a thing, or the NAME of a thing. Time in seconds; 60 ticks a second, always.
SAME AGAIN  The same seed and the same script give the same game, to the last digit. Chance comes from game.random, time from game.time;
  Math.random, Date and setTimeout break that, and game_check says so.
PAGES  help "engine WORD" with any other word finds the lines that have it
       help "engine world"   ground, maps of letters, plans of interiors, paints, light, scatter
       help "engine things"  kinds, what they do, doors, people that walk, states, the player, talking, levels, saving, sounds
       help "engine make"    generating: random, noise, rooms, roads, rules for where things go
       help "engine play"    the script that plays and tests
       help "engine look"    seeing: pictures, above, words, maps; how the picture is drawn
       help "engine mechanics"  parts for unusual rules: ground that changes, running water, light and shade, tapes of the past, sticking and rolling,
                             the hand instead of a player
       help "engine solve"   can it be done at all, how short, where is one lost
       help "engine lag"     what makes it slow, how to keep it fast
       help "engine tune"    values to turn, sweeps over many plays
CLI  artsystem game new|play|look|check|solve|lag|tune|serve|build`;

const WORLD = `ENGINE, THE WORLD
game.paints({ NAME: { color, look, size } })     what ground, walls and blocks are painted with. color="#..." makes the ramp by itself, or
     ramp=[dark, ..., light]. look: plain grain tufts stones tiles bricks boards grid. size: metres of one element. glow: true shines
game.ground({ size: [X, Z], paint, height, water, at, cell, edge })      the land; one per level
     paint: "NAME" or (x, z) => "NAME"           height: (x, z) => metres     water: metres, the level it stands at
     edge: "wall" (default: nobody leaves it) or "open"; cell: metres between two heights
game.map({ rows, legend, cell, high, wall, floor, ceiling, at })         rooms from letters, north first
     rows: a text or a list of lines. "#" wall, "." and "+" floor, blank: nothing. legend: { LETTER: "KIND" } puts a thing there on the
     floor; { LETTER: { place: "KIND", turn, with: { name, data, ... } } }; { LETTER: { paint } } another floor; { LETTER: { wall: METRES, paint } }
     cell: metres per letter. wall, floor, ceiling: paints. A door between two walls turns by itself. → m: m.things (thing.cell = [column, row]), m.at(column, row) → the place of a cell
game.block({ at, size: [X, Y, Z], paint, through }) → { set, remove }     a box: a step, a ledge, a wall. at is the middle of its FOOT.   through: true = one jumps up through it and lands on it
game.plan("NAME", { at, turn, kinds, paint })    an interior made with plan and exported with target=plan (help interiors): walls, furniture, doors that
     open. kinds: { THING: "KIND" } gives things of the plan a kind of yours, by their name or their sort. → { rooms: { NAME: { at, size } }, things: { NAME } }
game.scatter("KIND" | ["KIND", ...] | { KIND: weight }, { apart, n, at, size, paint, slope, keep, ok, scale, turn })
     apart: least distance. paint: only where the ground has it. slope: steepest. keep: [[PLACE or ROAD, metres], ...] stays clear.
     ok: (x, z) => true|false. scale: a number or [from, to]. It never puts anything into water, walls or other things → the list of things
game.light({ hour, sun, sky, fog, back, indoor, stars })    hour: 0 to 24, or morning noon evening night; may run on in game.every(...).
     sun and sky: strengths over those of the hour. fog: metres one sees. indoor: true = no sun and no sky, only lamps. back: the color behind all
     Lamps come with the models (light lamp in the sculpt) or with a kind's light. thing.data.lit = false puts them out
game.height(x, z)   the ground there      game.top(x, z)  the highest thing one can stand on      game.free(at, r, tall)  is there room?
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
  walk, run   metres a second: it can walkTo.  fly: metres above the goal.   turnSpeed, climb
  opens    { turn: degrees, secs } | { lift: metres } | { clip: "NAME" }          a door, a lid, a gate: the use key opens it, people do too
  loose    { bounce, roll }  it falls, rolls, lies still. Give it speed: e.vel.x
  life     how much it can lose; e.hurt(n, { by, push }) takes it, safe: SECS after that nothing can     hurt(e, by, n)   die(e, by): instead of vanishing
  flies    { speed, drop, secs, hits, r, harm, hit(e, thing, at) }   something shot. It meets walls, ground and what has life, between two ticks too. hits:
        "KIND" or a list: only these. drop: 0 straight, 1 falls like a stone. harm: life it takes (usual 1); with hit() you decide, and hit() returning false
        lets it fly on. e.by: who shot it
  hangs    true: it is meant to be in the air (game_check says nothing).   through: true: a ledge one jumps up through
  states   { NAME: { enter(e), update(e, dt), leave(e), on: { EVENT(e, data) } } }, state: "NAME" first      e.to("NAME"); e.stateTime
  click(e, p), pick, floats, loose { rolls }     the hand, water, rolling: help "engine mechanics"
  clips    { idle, walk, run, jump, fall: "NAME" }  when the clips of the model are called otherwise. They play by themselves
game.place("KIND", at, { name, turn, scale, on, y, data, state, tags, label, near, locked })  → e.   on: "NAME": it stands on that thing
e   .pos.x .y .z  .turn  .scale  .vel  .data  .state  .shown  .solid  .gone  .tilt  .name  .kind  .walking  .isOpen  .locked  .ahead  .onGround
    a thing without a name of its own is called KIND1, KIND2, ... in the order it was placed; each kind counts for itself
    walkTo(place or thing, { near, run, speed, then })   finds its way around everything, through doors, after what moves. Call it once, not each tick
    stop()  face(at)  distance(at)  sees(who, { far, wide })  say(text)  play("CLIP", { once, rate, then })  open()  close()  remove()
    tween({ x, y, z, turn, scale }, secs, ease, then)     ease: linear smooth in out back bounce.   Whoever stands on something solid goes along with it
    after(secs, f)  every(secs, f)                        like game.after and game.every, but they end with the thing
    life  hurt(n, { by, push })  heal(n)                  hurt() → false when nothing happened
    shoot("KIND", { at, from, yaw, pitch, speed, spread, data }) → what flies. at: a thing or place; without it, the way it looks. from: a joint or place
    hold(thing, joint)  drop(thing, { at })               it hangs in the hand of the model      joint("NAME") → where that joint is now
game.player({ at, turn, view, walk, run, jump, eye, reach, body, model, far, update, data, life, safe, hurt, die, lowest })     view: first third top side (all but
     first need model). die: usual is respawn. lowest: metres; who falls below it comes back to the last checkpoint and "fell" is sent
game.checkpoint(at)   from now on one comes back here     game.respawn()   back there, with all of its life
game.who the player   game.one("NAME") (a kind: the nearest)   game.has   game.all("KIND" or tag)   game.near(at, metres, "KIND") nearest first
game.after(secs, f)   game.every(secs, f) → call it to stop   game.update((dt) => ...)
game.emit("NAME", data)   game.on("NAME", f)    the engine sends: opened closed took dropped arrived stuck used fell landed bumped level ended hurt died hit
game.say(who, text)   game.ask(who, text, [{ text, do }, ...])   game.show(text, secs)   game.hud("ID", () => text or number, { at: "top left", label, of, color })
     of: NUMBER or () => NUMBER draws a bar, in steps up to 12
game.burst(at, { paint, n, speed, size, secs, up, fall, wide })   small pieces fly apart     game.shake(metres, secs)   the picture trembles
game.beam([place, place, ...], { paint, width }) → b   a line in the world, straight from place to place. b.set([...])  b.remove()     All three are only seen
game.action("NAME", { key, label, do })         keys that are there: WASD and arrows, shift run, space jump, E use, 1-9 answers
game.sounds({ NAME: { wave: "sine|square|triangle|sawtooth|noise", from, to, secs, notes, every, volume, loop, file } })   game.sound("NAME", at)
game.state   what the game knows about its course: plain values only, it is what save() keeps      game.finish("won", text): the world stands still from then on   game.restart()
game.level("NAME", () => { ... })   the first one starts; game.go("NAME", { at, turn }). Kinds, paints and rules stand outside of levels
game.save() → plain data     game.load(data)      game.log(...) speaks to game_play and game_check only`;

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
  - look at several seeds: game_look show=map seed=N, and game_check seed=N. A world that is good once is luck
  - what is scattered evenly looks sprinkled. Let a noise decide where it is thick, thin and empty; put big, middle and small together
  - a way needs an end that is seen from its start, and a place needs one thing that no other place has`;

const PLAY = `ENGINE, PLAYING BY SCRIPT      game_play script="..." or test=NAME (tests/NAME.play); one line, one step; # comment
  go NAME | KIND | (x, z)  [run] [within METRES] [for SECS]     walks there as a player would, around walls, through doors. Says why not
     touch               as near as the two can stand       avoid EXPRESSION   around where it is high; x and z stand for the place: avoid lit([x, z])
     instead of a name an expression can say which: go near(player, METRES, "KIND").find((e) => e.data.X > N)
  use [NAME]             goes there, looks at it, presses the use key           look NAME | (x, z) | left right back up down
  press ACTION [for S]   hold forward|back|left|right [run] [jump] SECS         release
  wait SECS              wait until EXPRESSION [for SECS]
  answer N or words      of what was asked
  expect EXPRESSION [ : what it means ]     a failure says both sides of the comparison
  point NAME | (x, z)    the hand: moves over it      click ... [for SECS]      drag A to B [to C] [for SECS]     only what is in the picture and not covered
  graph EXPRESSION [every SECS]      written down from here on, drawn as a line at the end, with lowest and highest
  film [SECS] ... film end           moments between the two side by side in one picture: for judging movement
  see                    what is seen, said, shown, usable now, in words        map [METRES]   letters: what is solid, what can be reached
  map of EXPRESSION      any value over the ground as digits, x and z stand for the place: map of height(x, z), of depth([x, z]), of lit([x, z])
  shot [NAME]            a picture of this moment (needs a browser; everything else does not)
  set state.NAME = V     set tune.NAME = V    do EXPRESSION     prepare a moment without playing up to it
  explore SECS           a player that goes everywhere and uses everything      restart [seed=N]      repeat N ... end
  if EXPRESSION ... else ... end        while EXPRESSION [for SECS] ... end    each on a line of its own. What one does again and again, looking first:
                         that is how to play against something that moves. A kind of which there is none now counts as false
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
     this direction and can't be seen. Judge the look on the plain one, find and name things on the marked one
     focus=NAME marks the parts of one thing (its joints) instead      marks=false leaves it out
game_look show=above [around=PLACE size=METRES]     from above: spacing, ways, empty and crowded parts
game_look show=models [focus="KIND KIND"]           every kind side by side in one light, with its size in metres and its clips: do they belong together, is one too
     large, too detailed, turned the wrong way?
game_look of="EXPRESSION"          a value over the whole ground as digits (as map of in a script)
game_look show=map | words         without a picture: cheap, exact, first choice for "where is it" and "can one get there"
  shot NAME in a script of game_play gives several moments of one play; the first four come marked as well
DARK or PALE after a picture: hardly anything can be made out, with the numbers.
LOOK AT WHAT A PLAYER SEES: at eye height, at the start, in every room, on the way, by day and by night. From each: what draws the eye, is it
what should? Is there something near, something in the middle, something far? Is the way to go lighter, or framed?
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
     Then a script that plays as someone who is neither a master nor a fool, and a sweep of one or two values, wide first, then near the best.
     A script does not feel anything: distances, speeds and waiting times are judged by game_play's times against what a person would bear.`;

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
ASKING            game.where((x, z) => true|false, { at, r, step }) → the nearest such place, or null     game.near(at, r, "KIND")  game.free(at, r, tall)  game.path(a, b, { avoid })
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

const PAGES: [string[], string][] = [
  [["world", "ground", "map", "paint", "paints", "plan", "light", "scatter"], WORLD], [["things", "thing", "kind", "kinds", "api", "player", "people", "code", "states", "levels", "sound", "sounds", "save"], THINGS],
  [["make", "generate", "generating", "procedural", "random", "noise", "rooms", "road"], MAKE], [["play", "script", "test", "tests", "testing", "playtest"], PLAY], [["look", "see", "picture", "view", "camera"], LOOK],
  [["lag", "speed", "fast", "slow", "performance", "optimize", "profile"], LAG], [["tune", "tuning", "balance", "sweep"], TUNE],
  [["mechanics", "mechanic", "rules", "water", "dig", "digging", "terrain", "shadow", "shade", "tape", "replay", "time", "rewind", "pointer", "mouse", "click", "drag", "stick", "roll", "puzzle"], MECHANICS], [["solve", "solver", "possible"], SOLVE],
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
  const m = /^(?:3d[- ]?engine|engine|gameplay|playtest|lag)\b[\s:_/-]*(.*)$/.exec(topic); if (!m) return null;
  const q = m[1] || (/^lag/.test(topic) ? "lag" : /^playtest/.test(topic) ? "play" : ""); if (!q) return OVERVIEW; if (q === "all") return [OVERVIEW, ...PAGES.map((p) => p[1])].join("\n\n");
  return PAGES.find(([names]) => names.includes(q))?.[1] ?? searchPages(q, enginePages()) ?? `there is no page "${q}", and no line in any page has it\n\n${OVERVIEW}`;
}
