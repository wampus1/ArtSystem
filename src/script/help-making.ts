// help engine process | design | level | feel | art | polish: how to get from a request to a finished game, step by step.
// Every step names what to do, the tool that does or measures it, and when it is done. No genre, theme, look or example game stands here:
// those are for the maker. Words that cannot be checked (nice, fun, interesting ...) are kept out; test/making.test.ts sees to that.

export const PROCESS = `ENGINE, FROM REQUEST TO FINISHED GAME      read this first for every new game; for a change to a game that is there, go to the stage it belongs to
Eight stages. Each has a gate: a thing a tool can show. Pass the gate, then go on. If it fails, do what stands after "else".
Keep DESIGN.md in the folder of the game: what every stage decided and measured goes in there. Read it again at the start of each session, and after a summary.

COPY THIS INTO DESIGN.md AND TICK IT OFF
  [ ] 1 request    each wish of the request is a line that can be answered with yes or no
  [ ] 2 design     the sentence, the verbs, the choice, the table of rules            help "engine design"
  [ ] 3 one rule   the main rule works in one place made of plain boxes
  [ ] 4 level      beats, plan, plain boxes, walked and measured                      help "engine level"
  [ ] 5 course     start to end can be played; every end is reached by a test
  [ ] 6 feel       every action is answered within 0.1 s                              help "engine feel"
  [ ] 7 art        style rules, then models one after the other                       help "engine art"
  [ ] 8 polish     the list of checks, then three rounds on the weakest point         help "engine polish"

1 REQUEST  Copy each wish into DESIGN.md as one line that a stranger could answer with yes or no by playing. What the request leaves open you decide: write
     "decided: ..." beside it, so that nobody takes it for a wish.      gate: no line contains a word of taste without a number, a name or a picture of what is meant
2 DESIGN   help "engine design", steps 1 to 6.      gate: the sentence has all six parts, and three plays are described that end differently
3 ONE RULE One place of about 20 x 20 m, plain forms (model: { box: ... }), the one verb the game is about, what resists it. No menu, no story, no second verb.
     Write the three plays as tests: one that does it well, one that does the obvious wrong thing, one that does nothing.
     gate: game_check runs them, and they end in three different ways or with clearly different numbers      else: change the rule, not the numbers, and play again.
     After three failed changes take another choice from step 3 of the design page
4 LEVEL    help "engine level", steps 1 to 9, still in plain forms.      gate: the measured pace is within 30% of the beats that were written down
5 COURSE   Beginning, everything in between, every end, starting again. A test wins from the first second on by go, use, press and hold alone (no set, no do), a second one loses.
     gate: game_check names no missing end under NOT FINISHED      else: finish this before any model is made. A game that cannot be completed is not saved by its look
6 FEEL     help "engine feel".      gate: a script with the line  feedback  shows a sound and one more channel for each action
7 ART      help "engine art". Only now: a layout that still moves throws finished models away.      gate: its step 10
8 POLISH   help "engine polish".      gate: its list is ticked, each tick with the tool that showed it

HOW TO WORK IN EVERY STAGE
  - One change, then measure, then the next. Two at once, and nobody knows which one did it.
  - Say before the change what the tool will show after it ("quiet stretch below 20 s"). Compare. A surprise is the most useful line of the answer: explain it before going on.
  - A test that fails means the game is wrong until shown otherwise. Change the expect line only when DESIGN.md says something else than the test.
  - "Done" is said with its proof: the tool, and the line of its answer. What was not looked at is reported as not looked at.
  - What stays wrong after three tries is built another way, or cut. Write down which.
  - New kinds, rules and places come in only while no gate behind you is open.

WHAT GAMES MADE BY AN AI GET WRONG      (from published tests of such games and from games made with this engine; look for each one in yours)
  SIGN                                              WHERE IT SHOWS                                  DO THIS
  it starts and reacts, but cannot be completed     no test reaches an end                          stage 5 before anything else
  the rule works, the player cannot tell            feedback: "nothing at all" or one channel       feel, step 2
  it looks right in a picture, and the keys do      pictures were looked at, no script was played    for each picture one script that uses what is in it
     nothing
  two rules meet in the wrong order                 things vanish, count twice, trigger a tick late  design, step 4: write the order down, one test per pair
  a puzzle that cannot be solved, or by accident    not seen by reading the code                    game_solve on every one of them
  the first idea that came to mind, in the look     others would have made the same from the        write three that differ in verb, place and end. Take one
     and names everybody would choose                same request                                    whose rule could not be swapped for that of the others
  equal rooms, equal distances, everything on a     game_look show=above: a grid                    level, step 5
     grid
  much of everything, nothing finished              more than one stage is open                     cut to what passes the gate of stage 5, then go on
  clear to its maker, and to nobody else            game_playtest: NEVER TOLD, WALKED PAST, goal="none"   change the first line of its list, let somebody new play
  long texts explain what cannot be seen            more than 12 words shown at once                show it in the world, or make the player do it
  reported as finished, never played to the end     DESIGN.md has ticks without a tool beside them  take the ticks away and run the tools`;

export const DESIGNING = `ENGINE, GAME DESIGN      before the first line of code, and again whenever a play shows that nobody would care which way it goes
All numbers here are values to start from. When a measurement of your game says otherwise, the measurement counts: write it into DESIGN.md.

1 THE SENTENCE   The player VERB THING to reach GOAL, while RESISTANCE. It is won when STATE, lost when STATE.
     Six parts, each one something that can be seen on the screen. "Explore", "survive", "experience", "manage" are no verbs of the hand: write what is pressed and what moves then.
     Write three sentences that differ in the verb. Take the one where VERB and RESISTANCE pull at the same thing.
     done when  every word in capitals has a kind, a key or a value of game.tune that stands for it      else  the word is decoration: replace it
2 VERBS   At most three besides walking and looking. For each one a line: key | what it changes in the world | how one sees that | when it is the wrong thing to do.
     done when  the last column is filled for each      else  a verb that is always right is no decision: give it a price (time, place, noise, something used up) or let it happen by itself
3 THE CHOICE   What does the player weigh every 5 to 30 seconds? Two or more ways, what each gains and costs, in numbers. Put these numbers into game.tune.
     with  three plays as tests: careful, greedy, idle      game_tune sweep={ ... } measure=[ ... ] test=NAME over the two numbers that pull against each other
     done when  the three differ in result or in what is left by a quarter or more, idle never wins, and no single way is best at every value of the sweep
     else  one way always wins: it costs too little, raise its price first and leave the others alone. NOTHING CHANGES in the sweep: the rule does not reach the player.
       Bring what resists nearer, make it faster, or let the way to the goal lead through it
4 RULES AS A TABLE   cause | what changes | what the player sees and hears | in which order within a tick.
     Then go through the pairs: what if two causes fall into the same tick? the thing is gone by then? the value is 0, or at its most? the level ends meanwhile? it happens twice?
     done when  each row has a test (tests/NAME.play), and each pair that can happen has a sentence that says what comes first
5 GOALS IN THREE SIZES   the next 10 to 30 s | the next 2 to 5 min | the whole game. For each: where on the screen or in the world is it seen how far one is?
     done when  game_look show=words at the start names something that shows the first of them
6 LOSING   For each way to lose: what warns, and how long before? What does it cost? Can one see whose doing it was?
     A warning stands at least 0.5 s before the blow, 0.8 s if one has to turn round. Back to the last checkpoint is at most 30 s of play that one did already.
     done when  a test loses in each of these ways, and see right after it shows a line or a thing that says why
7 TEACHING   One new thing at a time, in this order: alone and without danger → needed to go on → with danger → together with something known → in a way that turns it round.
     List: new thing | second at which it first appears | where it can be tried without a loss. Words only where the world cannot say it: at most 12, shown in the moment they are needed.
     done when  no two new things lie less than 20 s apart, and the row "first time" of  pace  has no stretch longer than 60 s without a digit
     else  move them apart, or save one for later
8 DIFFICULTY   Write the wanted numbers first: how long until the first success (30 s or less), until the first loss (not in the first 60 s), how many of 10 plays an average player
     wins at the first try, and how much is left then.
     with  game_playtest test=NAME: how many of three kinds of people get through, and  game_tune sweep  with seeds=10
     Raise one value at a time. When something new comes in, set the others back by a step: the line of pressure is a saw that climbs, not a ramp.
     done when  the table of the sweep shows the wanted numbers
9 MORE FROM WHAT IS THERE   Before a new kind is made: write three situations out of kinds that exist, by place, number, height, light, order or pairing. Build the one that asks for another decision than before.
     done when  three such situations stand in the beats of the level page, before the list of kinds grows
10 CUT   For each kind and each rule: which decision becomes a different one without it? None: out with it. Do this once at the end of stage 3 and once at the end of stage 5.
     done when  a decision stands beside each kind and each rule in DESIGN.md

QUESTIONS WITH NUMBERS FOR ANSWERS      (put these lines into scripts)
  does the player decide anything?      careful, greedy and idle compared, step 3
  is there anything to do?              pace: longest without anything 20 s or less
  does it change over time?             graph EXPRESSION of the value that is fought over: rises and falls, not a line and not a stair
  can it be done?                       game_solve: POSSIBLE; its list of dead ends is empty, or each of them ends the play at once
  is a rule used?                       happened("EVENT") > 0 in the play that wins
  is it needed?                         game_brute: the thing does not stand under WON AS WELL WITHOUT`;

export const LEVELS = `ENGINE, LEVEL DESIGN      for every place one plays in: a room, a landscape, a board. Steps 1 to 9 in plain forms only; models come at step 10
Numbers are values to start from; those of step 2 come from your own player.

1 WHAT IT IS FOR   Two sentences: what does the player do here that was not done before? What is different when leaving: able to do, having, knowing?
     done when  both name a verb of the design or a thing      else  this place has no reason: join it to its neighbor
2 MEASURES   game_play script="metrics"      tells width, height, speed, jump and reach of your player, and what follows for doors, ways, ledges, gaps and cover. Copy it into DESIGN.md.
     Change speed or jump later, and every gap changes with it: settle walk, run and jump now.
     done when  the table stands in DESIGN.md, and a line that says these speeds stay
3 BEATS   A table, before any geometry:      no | what the player does | new, known or both | pressure | seconds
     pressure: 0 nothing can go wrong · 1 a mistake costs time · 3 a mistake costs something one had · 5 one mistake ends it
     - pressure climbs over three beats or more, then falls to 0 or 1 for 10 to 20 s. The highest one comes in the last quarter, and a beat of 0 or 1 after it
     - neighbors differ in verb or in pressure by 2      - no beat with pressure 0 is longer than 20 s      - a new thing first comes at pressure 0 or 1
     done when  the seconds add up to the time the level should take      else  add or strike beats, not seconds
4 PLAN   Places and the ways between them as lines:  A - B open · B - C gate, opened by THING, which lies in D
     - a gate is seen before that which opens it      - at least one way leads back to a known place from another side      - a dead end holds something, or it goes
     - whoever has passed a point without return can still get everything needed after it
     done when  two orders of places are written down, the shortest and the most foolish one, and at each gate of both the thing that opens it could be had before
5 PLAIN BOXES   game.map for rooms, game.ground with height for land, game.block for ledges, game.plan for interiors, game.rooms and game.road for generated ones.
     - length of a place = seconds of its beat x speed x 0.6 (one looks, waits and turns)      - the main way at least 1.5 times as wide as side ways
     - neighbors differ in area by a third or more, and in one of these: height of the ceiling or sky, height of the floor, form, amount of light
     - no straight view longer than 40 m that ends at nothing: a bend, a step, a thing that hides half
     - what is dangerous is seen from outside its reach, with two ways to go about it, and with a cover or a way out within 1.5 s of running
     with  game_look show=map, then show=above      done when  every place of step 4 is reached (".") and no two neighbors look alike from above
6 WHERE TO GO   Stand at the start, and in every entrance:  game_look at=PLACE yaw=DIRECTION  or  test=NAME secs=SECOND
     Look at the PLAIN picture first and write one sentence: where would somebody go who has never been here? Then read the marked one.
     Means, in the order to try them: the goal itself in view · one thing taller or lighter than all else · an opening framed by darker walls · light on the way · ground of another paint · a sign
     done when  the sentence names the right way in every entrance      else  use the next means on that place. No arrow before the first four were tried
7 WALK IT   The script that wins, with these lines at its beginning:      pace      graph dist("player", "GOAL") every 1
     Compare with the table of beats: how long was each? where are the quiet stretches, and what stands there?
     done when  each beat is within 30% of its seconds, nothing is quiet for more than 20 s, and the line of the distance has a turn back in it where the plan has a loop
     else  too long: shorten the way before you fill it. Too short: a detour with a decision in it, not a longer corridor
8 BREAK IT   What must not work gets a test, too:  expect !can("GOAL", 1, "jump") while the gate is shut · the wrong order · running past everything · jumping where a wall is just too low
     with  game_solve for gates and puzzles, game_brute never=[what must not happen] without=[what must be needed] for all else, game_check
     done when  IMPOSSIBLE stands where it should, no dead end is left without a word to the player, and game_check names nothing under LOOK AT that was not meant
9 AGAIN   Back to step 3 with what was found, at least twice. In each round change the layout of one place, the one with the longest quiet stretch or the wrong sentence in step 6.
     done when  a whole round changes nothing. Write "layout stands" into DESIGN.md. From now on forms keep their size and place
10 DRESS IT   Large to small, and look after each: a. paints of ground and walls, by meaning (what one walks on, what stops, what can be used) b. light: brightest where one should go
     or look, darkest where nothing is c. large models in place of the boxes, in the same size (fit) d. middle ones in groups, with empty ground between e. small ones where hands or weather
     left them: at walls, under tables, along ways.
     Each place gets one thing that no other place has, seen from its entrance.
     done when  the script of step 7 still wins, no beat has become longer by more than 10%, and the sentences of step 6 still hold      else  what was added stands in the way or draws the eye: move it

SEEN FROM THE SIDE   step 6: the picture shows at least 1.5 s of running ahead. A fall leads back within 5 s, or to another way, not to a wait. Each ledge of the main way is within "gap everybody clears".
SEEN FROM ABOVE, OR A BOARD   all that is needed for the next decision is in the picture at once. What can be moved differs from what cannot in lightness and in form.
GENERATED   steps 1 to 4 become tests on what is made: can(...), count(...), dist(...). Run them on ten seeds, and look at three (game_look show=map seed=N). Steps 6 and 7 on the worst of them.`;

export const FEEL = `ENGINE, GAME FEEL      when the course can be played to its end, and for each new action after that. All numbers are values to start from: put them into game.tune
IN THE ENGINE ALREADY   a jump pressed 0.12 s too early still counts, and so does one 0.1 s after the edge; walking speeds up and slows down in about 0.1 s; whoever is hurt swells for a moment, and
  nothing can hurt the player again for 0.8 s (safe). Do not build these a second time; change them with air, safe, run, jump.

1 LIST   Play the script that wins with the line  feedback  at its beginning. It tells for each action how often it was answered within 0.1 s, and by what: sound, motion, picture, words.
     Do the same with a script that loses, and with one that tries what is refused (locked, too far, empty, full).
     done when  every key, every use, every hit, everything picked up or lost and every refusal stands in one of the tables
2 ANSWER EACH   A sound, and one thing that is seen where it happened, both within 0.1 s. How much, by weight:
                     often, small             now and then             at most once in 10 s
       sound         0.05 to 0.15 s           0.15 to 0.3 s            0.4 to 1 s, deeper
       the thing     tween scale by a tenth   play("CLIP") or a push   gone, changed, or limp
         itself        and back, 0.1 s
       pieces        none, or n: 3            burst n: 6 to 12         burst n: 20 to 40, and mark
       picture       still                    shake 0.03 m, 0.15 s     shake 0.1 to 0.2 m, 0.3 s; flash 0.1 s
       freeze        none                     game.freeze(0.03)        game.freeze(0.06 to 0.1)
     game.freeze(SECS): world and picture stand still for that long, then go on where they were. It gives a blow its weight. Scripts and tests do not notice it, nor does a game over the net.
     A refusal has a sound of its own and says what is missing, in 6 words or less.
     done when  feedback names nothing under NOTHING ANSWERS, "one channel only" or "without a sound"
3 KEEP THE ORDER   Sort all answers by how much they matter to the player. The loudest, largest and longest one belongs to the most important; no smaller event comes near it.
     done when  no two neighbors in the list have the same sound, and shake is used by a third of the events or less      else  take away from the small ones, do not add to the large one
4 BEFORE, DURING, AFTER   What hits, falls, opens or changes by itself has three parts: a sign (0.3 to 0.8 s; the larger, the longer), the deed (0.05 to 0.2 s), the rest (0.2 s or more, in which
     one can answer). With states: { ready, strike, rest } and e.stateTime. The sign changes the outline or the light, not only a color.
     done when  film 0.1 over it shows three outlines that can be told apart, and a script that reacts 0.3 s after the sign gets away
5 MOVEMENT   metrics and pace: a way the player goes often and on which nothing happens takes 10 s or less.      else  raise run, shorten the way, or put a decision on it
     From standing to full speed, one jump, one turn: film 0.1 of each. A model has clips for idle, walk, run, jump and fall (help rig).
     Doors, lifts and lids: 0.3 to 0.6 s, and nobody has to wait for them to end.
     done when  pace shows no such way above 10 s, and no film shows a thing that jumps from one place to another between two moments
6 CAMERA   It moves because of the player and in no other way, but for shake and scenes. view "third" and "top": far so large that 1.5 s of running lie ahead in the picture.
     A scene can be skipped (skip) and is 10 s or shorter the first time.
     done when  no picture of the play has the player hidden (the marked picture says how much)
7 SOUND   One wave and pitch per material and meaning: things that belong together sound alike, danger like nothing else. vary: 0.1 to 0.2 on all that is heard more than once in 5 s.
     Loudness: danger and hits 1, own actions 0.6, steps and surroundings 0.3, music 0.3 (volume; bus sorts them for the settings).
     A loop for each kind of place, changed with game.music over 1.5 s. After the highest pressure 3 s with nothing but the place itself.
     done when  every place has a loop or silence that DESIGN.md calls meant, and the table of step 2 has a name in the column of sounds for each row
8 VALUES   What rises or falls is shown twice: where it happens (game.pin or a burst in its color) and at the rim (hud with of).
     done when  feedback shows "words" for each action that changes a value
9 AGAIN   Play both scripts, read the table, take the weakest row. Three rounds.
     done when  a round changes no row.      A script feels nothing. Say so in the report: what was measured, and that hands have not tried it.`;

export const ARTING = `ENGINE, MAKING THE ART      after the layout stands (help "engine level", step 9). How a single model is built: help loop, help design, help sculpt
1 STYLE RULES   Six lines in DESIGN.md. Each later choice is checked against them:
       family     one family of shapes for what is friendly or usable, another one for what resists
       values     how light is the ground, how light are walls, things to use, dangers, the player, the goal: 0 black to 1 white
       colors     one main hue, one neighbor of it, one accent and what the accent means. It appears nowhere else
       material   three or four that make up this world, and what wear looks like on them
       detail     the smallest thing that gets a form of its own, in metres; the pixel size (rows)
       light      hour, where it comes from, what is dark
     They come from the design: what the player has to tell apart, and what the place is for. Write two sets that share no line, then choose.
     done when  ten things named at random can be sorted into "belongs" and "does not" with these lines alone      else  a line that sorts nothing out gets a number or goes
2 LIST   Every kind | metres high | how many | metres from the eye at which it is mostly seen | role (use, danger, goal, ground, filler) | clips it needs.
     with  the marked list of game_look at six moments of the play that wins (test=NAME secs=SECOND): it has the distances
     done when  every kind of the game has a row (game_look show=models names them)
     Order of work: what fills the most of these pictures first, then danger and goal, then filler. A thing of one use that is never nearer than 10 m gets the least work.
3 PLAIN FORMS IN COLOR   Give the paints and the plain forms their values and colors from step 1, set game.light, and look:  game_look at the start and at three more moments.
     Look at the plain picture small, at a third of its size. Can player, danger, use and goal be told apart? Neighbors in the picture differ by 0.15 or more in lightness.
     done when  yes, without color as the only difference (form or size as well)      else  change paints and light here, where it costs a word, not later in twenty models
4 THE FIRST MODEL   The one at the top of the list, alone, to the end. It sets the measure for all others.
       a. SAY     spec idea="..." focus=PART values="...", three to six expect lines about this subject. None fails? They were too weak
       b. MASSES  two to five large forms with unequal sizes, built like what it is made of. view kind=read: does the black shape say what it is? If not, back to b with another build
       c. JOIN    help join. measure what=space says nothing floats
       d. REVIEW  view kind=review: number 1, one change, look again. Until the list is empty
       e. DETAIL  at the focus only, a third of the surface stays calm
       f. IN SIZE view kind=pixels: at the size it has in the game. Detail that cannot be made out there goes
     Write down what was learned: note NAME "...". Two lines are enough.
     done when  every expect line holds, the review is empty, and the picture of view kind=read, described in one sentence before the name is read, says what it is
     else  back to b: detail does not repair a mass
5 IN ITS PLACE   Name the model in the kind, fit: METRES. game_look at 2 m, at 5 m and at the distance of the list.
     done when  at that distance it can be named by its outline, it has the size of the list beside the player, stands on the ground, and what is solid fits it (game_check)
     else  outline or size: back to 4 b. Lightness: paints of its surroundings first, then the model
6 THE OTHERS   One after the other through 4 and 5, never several from one pattern with other numbers. Before each one: what does its outline have that none of the others has?
     After every third: game_look show=models, and lineup in the project of the art. Pairs that are one body in two colors: rebuild the younger.
     done when  the list of step 2 is through, and game_check names no plain form that was not meant
7 A SET   show=models, all side by side. Ask for each: same size of pixels and same fineness of detail? inside the values of its role? the largest detail smaller than that of the first model?
     done when  you can name the three that stand out, and each of them is meant to (danger, goal, player)      else  change those that stand out without a reason
8 THE PLACE   Three layers in every view: something within 3 m, the place itself, something beyond 20 m or a wall that closes it. Light with one direction; lamps where people or fires would be.
     Ground in two or three paints with a reason for each border. Scatter by a noise, with bare ground between: a third of it stays empty.
     Height: something above the eye in every place.
     done when  the four pictures of step 3, taken again, still pass its question, and each has a brightest place that is the one the level wants seen
9 MOTION   What lives moves within any 2 s, also when it waits. What burns, flows or hangs, too. film 0.25 over 2 s: neighbors in the film differ. Feet do not slide (measure what=motion).
     done when  no living thing in a film stands in the same outline from its first to its last moment
10 LAST LOOK   Pictures of six places: start, every kind of place, the highest pressure, the end; at each hour the game has. For each one three answers in DESIGN.md:
       what is seen first, and should it be?      which thing is the weakest?      what would somebody take for something else?
     The weakest thing that appears in most of them goes back to 4 b. Three rounds. Keep the picture from before each round and put both side by side: if you cannot name what is
     clearer now, take the older one back.
     done when  a round names nothing that has been named before
WHERE IT COMES APART MOST OFTEN   models made in twenty minutes of code without a look at one of them · each in its own fineness · everything equally light · glow on more than one kind
  · detail in place of an outline · textures and cracks spread evenly · people without the clips that the engine plays by itself · a box left standing because nobody looked at that side`;

export const POLISH = `ENGINE, POLISH      when the course, the feel and the first round of art have passed their gates. Three parts: checks, the first minute, the weakest point
A  CHECKS      Go through all of them. Beside each tick stands the tool that showed it. A line that does not concern the game gets "not here: reason"
  COMPLETE     [ ] won from the first second by a test without set and do      [ ] lost by a test, in each way there is      [ ] started again after both, and won once more in the same script (restart)
               [ ] game_check: BROKEN and TESTS THAT FAIL are empty; every line under LOOK AT and NOT FINISHED is repaired or explained in DESIGN.md
               [ ] every wish of stage 1 is answered with yes, by a tool or a picture
  STARTS       [ ] what the player can do is known within 10 s without a text of more than 12 words      [ ] the first thing answers within 10 s (pace: "the first thing after")
               [ ] name of the game and one key to begin, or it begins at once
  ENDS         [ ] the last act has the largest answer of the whole game      [ ] the end says what was reached, in the words and numbers of this game      [ ] one key starts again
  STOPS        [ ] Escape: the menu is there, and it looks like the game (game.skin)      [ ] a panel that needs reading pauses the world      [ ] a game longer than 10 min saves by itself (game.store),
               and restore brings back the same: a test that compares three values
  WORDS        [ ] each text says what to do or what happened, 12 words or less      [ ] one word per thing, the same in the hud, in labels and in talk      [ ] each label of a use is a verb
               [ ] lightness of text against its ground at least 4.5 to 1; no text over a busy part of the picture without a ground of its own      [ ] nothing covers what one aims at
  SENSES       [ ] nothing is told by color alone      [ ] nothing is told by sound alone      [ ] no more than three flashes in a second      [ ] shake, volume and keys can be changed (the menu has it)
  PICTURE      [ ] no plain form left that was not meant      [ ] no DARK or PALE after any picture      [ ] outside of the edge of the world there is something, or it cannot be seen
               [ ] from every window, door and highest point: nothing ends in the air      [ ] models that touch the ground stand on it
  WRONG HANDS  [ ] game_brute secs=120 with never= for all that must not happen: no ERROR, HANGS, RULE BROKEN or STUCK, and no way to win shorter than you meant
               [ ] all keys at once, no key at all for 60 s, use on everything, walking against every wall (explore 120 with three seeds)      [ ] the same act twice within 0.1 s
               [ ] leaving and coming back in the middle of each act      [ ] three things of what is usually one
  SPEED        [ ] game_lag: DO FIRST is empty, or each line is explained; no jerk above 8 ms      [ ] the same at the fullest moment of the game (test=NAME)
  HANDED OUT   [ ] game_build, then the page from its folder: it starts, sounds, wins

B  THE FIRST MINUTE      Everybody sees it, few see the rest. game_playtest begin=true, played by somebody who has not seen the code.
  If there is nobody: film 2 over the first 60 s of the play that wins, and game_look at second 1, 10, 30 and 60.
  Answer in one sentence each: what is this place? what am I to do? what have I done already that changed something? what do I want to see next?
  done when  each answer names a thing in one of the pictures      else  change the start, not the text

C  THE WEAKEST POINT      Three rounds at least.
  1. Judge as somebody who paid for it and did not make it. Rate each from 1 to 5, with the line of a tool or the thing in a picture as the reason:
       choice · clear what to do · answers to actions · pace · level · look of one thing · look of the whole · sound · beginning · end
     A rate without a reason does not count. If all of them are 4 or 5, name for each what a 5 has that this one lacks: then rate again.
  2. Take the lowest. Is it built the wrong way, or built right and left rough? The wrong way: back to its page, to the step that went wrong. Rough: one change.
  3. Measure or look again, with the older picture or table beside it. Not clearer in a point you can name: take it back.
  4. game_check. Then round 2 begins at 1.
  STOP when two rounds in a row did not raise any rate, or the lowest is a 4 with its reason.
  Do not add kinds, rules or places here. What is missing is written down for the next version.

D  THE REPORT      What can be played and how long it takes; what was measured, with numbers; what no tool can tell (whether hands like it, how the sound is in a room); what is known to be weak.`;
