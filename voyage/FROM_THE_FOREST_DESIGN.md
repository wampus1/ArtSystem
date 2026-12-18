# From The Forest: UI, mechanics and ambience design

Draft 4, December 14 2026. For the Voyage world **From The Forest** and its Voyage+ module
`wampus1.forestAmbience` (v0.4.0, in `wampus1.forestAmbience/`).

**Changed in v0.4.0:** the look moves to an inked picture-book style, after studying *A Tale of Moss & Bone*
(section 10). Each scene is washed in one colour with one bright accent. Trunks, the branch and the frames are
drawn as wobbly ink with spiral grain, panels are carved pewter frames, and labels use hand-lettered capitals.
Condition tags are inked tags, the same in the story and the strip.

**Changed in v0.3.0:** the module now restyles Voyage's own game screen (section 9). Bark trunks and a branch
frame the scene, the action box becomes a stitched leather satchel, and the story is set in an old printed face.
Voyage's cyan becomes ember, and its slate panels become dark wood. Enhanced Combat tags in the story become paper
scraps with a note on hover. Players can switch back to Voyage's own look, or to plain letters, from the card.
This goes past the guide's rule against restyling Voyage's page (§0, row 2), at the world maker's request. The
strip's drawing code, lost in 0.2.1, is back.

**Changed in v0.2.0:** sound is taken out. Enhanced Combat tags show as chips in the strip, with a hover card for each.
The card designs are in `preview/cards.html` (section 2.1). Section 7 is about rebuilding Voyage's UI.

**Changed in v0.2.1:** the strip's chips, notes and buttons follow the forest style of section 8: torn paper,
charcoal glyphs, scratches for turns, and a wooden Camp plank. No emoji, glows or pills.

Sources: the Voyage+ module guides (agent guide and reference r5), the Voyage+ 1.0.2 extension itself,
the unofficial wiki (wiki.unofficial.voyage, read via api.unofficial.voyage/wiki.md), help.voyage.io.
voyage.io itself could not be inspected: its game screen needs a sign-in, and the app loads from hosts
this session cannot reach.

---

## 0. What shapes every idea below

| Fact | Where it comes from | What it means for From The Forest |
| :- | :- | :- |
| A module reaches the game only through **the player's line** and **the save**. It cannot call the AI or rewrite told story. | Voyage+ guide §1 | Visuals are the module's job. Rules that change *what happens* are split: the module puts a tag in the line, and the **world's instructions** tell the narrator how to honour it. |
| A module may draw only in **two places**: a one-line **bar** above the action box, and a **window** over the game. No full-page overlay, no restyling Voyage's page. | guide §2 rule 8, §11 | There can be no fog over the whole screen. The "forest feel" lives in a living strip (the bar), a scene window (campfire, dream, village), and the side panel card. |
| The bar hides while Voyage plays a turn's story and while Voyage's own windows are open. | guide §11 | Nothing essential is shown only in the bar. Health and morale also go on the card. |
| Voyage has its own **music system**: track families picked by `cues` (`combat`, `travel`, `near-death`, `dying`, `dead`, `recovery`) or `matchTags`, and pinned by the `music-track-set` trigger effect. | wiki: Music | Music belongs to the world. Since v0.2 the module plays no sound: forest ambience goes into the world's own tracks. |
| `partyState` holds `currentLocation`, `currentLocationArea`, `currentRegion`, `timeOfDay` (`dawn` … `midnight`), and `musicMood`. | wiki: Story Starts, initialization | The module reads these to choose the hour, the place and the mood without asking the AI. Triggers can set `time-of-day`, so the world controls the clock. |
| Status effects, morale and bleeding are not native. They are built from **resources + traits + triggers** (recurring triggers, `player-resource`, `player-traits`, `storage`). | wiki: Resources, Scripting Patterns, Triggers | Bleed and morale are world-side data. The module only *shows* them, and makes them felt. |
| Mods are partial worlds merged in (records added, the later mod wins a shared key). | wiki: Modding | Keep your own keys distinct from your mods' keys. |
| **Enhanced Combat** (mod by Purplejump, voyage.io/mod/LGnQ64ZseRT4), which I take to be the combat effects mod you meant, writes persistent condition tags into the story: `(Vero — Pinned \| cannot stand or move \| until he breaks free)`, `(Guard — Frozen \| … \| 2 turns left)`. | voyage.io mod page | The tags are plain text in a fixed form, so the module can read them. v0.1 lists them on the card, and a `Bleeding` tag on your own creature drips blood down the strip and raises danger. Please confirm this is the right mod. |

---

## 1. Module v0.1.0: what it does today

A first, working build: read-only, five tools (`save.read`, `panel`, `action`, `slots.bar`, `slots.window`).
It never writes the save and never touches the player's line. The package is about 15 KB zipped, all drawn in code, with
no image files.

### 1.1 The canopy strip (bar)

```
┌────────────────────────────────────────────────────────────────────────────────────┐
│ 🍃 Thornwood Edge · night   ▌ ▌ ·  ▌ ••  ▌   ▌ ·    ▌   ▌    ▌ •    [🔊 Mute][Camp] │
│  ╱╲╱╲╱╱╲╱╲╲╱╲╱╲╱╱╲╱╲╱╲╱╲╱╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲╱╲ │
└────────────────────────────────────────────────────────────────────────────────────┘
```

A 36 px canvas, redrawn about 30 times a second while the tab is visible:

- **Sky by the hour.** It reads `timeOfDay`: dawn is bruise-violet to peach, noon is green-gold, night is near
  black. An empty hour falls back to a deep-woods gloom.
- **Giant trunks and grass.** These are stalks and trunks at a mouse's scale, in two depths, swaying. The grass
  sways harder as danger rises.
- **Motes.** Pollen and dust by day, blinking fireflies at dusk and night, rising violet spores in a dream.
  When the woods feel *hunted*, most fireflies go out.
- **Eyes.** At danger 2 or more after dark, a pair of eyes blinks at the edge of the canopy. At danger 3 there
  are three pairs, and they turn red.
- **Fog** drifts across, thicker at dawn or when the story mentions mist. **Rain** streaks when the story
  mentions rain.
- **Bleeding.** When an Enhanced Combat tag on your creature says it bleeds, red drops run down both edges.
- **Wounds.** Below 50% health, a red pulse beats at both edges in time with the heartbeat. It beats faster as
  health drops.
- **Low morale** (under 40%) drains the strip's colour.
- **Camp and dream.** At camp a warm firelight glows from the left. In a dream it is violet.
- Label: a glyph for the scene (🍃 woods, 🏡 village, 🔥 camp, 🌸 dream, ⚔️ fight), then the place and the hour.
  Button: **Camp**.

### 1.2 The campfire window

```
┌ The fire ─────────────────────────────────────────── [Close] ┐
│   (stars through a gap in the canopy)                        │
│ ▌   🍄            ·  · embers ·                    🍄    ▌   │
│ ▌        🐭        ▲🔥▲        🦋     🪲               ▌     │
│ ════════════════ stones · firelight on the ground ══════════ │
│ The fire is small. The dark is not. Rest, and speak of …     │
│ [Tend the fire] [Share a memory] [Keep watch] [Sleep near …] │
└──────────────────────────────────────────────────────────────┘
```

- **The scene.** A procedural fire with three layers of flame and rising embers. A mouse, a beetle and a moth
  sit as silhouettes, each rim-lit by the flicker. The mushrooms and stalks are tree-sized. The dark presses in
  harder as danger rises.
- **The buttons** only *fill* the action box (`fillAction`): the player still sends the action. They seed the
  camp loop: rest, share a memory, keep watch, and sleep near the bloom.
- **The Dreambloom.** When the scene is a dream (camp plus dream words in the turn), the window becomes
  *The Dreambloom*. The palette turns violet, a strange flower opens and breathes, and spores rise.

### 1.3 The side panel card

```
From The Forest
Author: wampus1
Place ............ Thornwood Edge
Hour ............. night
Scene ............ the deep woods
The woods feel ... hunted
Conditions in the scene:
• Bramble: Bleeding (3 turns left). loses 1 health each turn
• Thistle: Pinned (until she is pulled free). cannot move from under the root
Health ........... 6 / 20
Morale ........... 3 / 10
[Campfire] [Hide strip] [Look around]
```

### 1.4 The conditions rack (Enhanced Combat tags)

Enhanced Combat writes tags into the story: `(Bramble — Bleeding | loses 1 health each turn | 3 turns left)`.
The strip shows each live one as a chip between the place and the buttons:

```
 🍃 Owl Hollow · midnight          ( 🩸 Bramble · Bleeding ••• ) ( ⛓️ Thistle · Pinned )   [Camp]
                                    ┌──────────────────────┐
                                    │ 🩸 Bleeding          │   ← hover card
                                    │ Bramble              │
                                    │ loses 1 health each  │
                                    │ turn                 │
                                    │ ⌛ 3 turns left      │
                                    └──────────────────────┘
```

The icon and colour come from words in the tag: bleed, poison, frozen, burning, pinned, stunned, afraid,
blind, prone, hidden, inspired, collapsing, drunk. Anything else gets a ◆. There is one pip for each turn left,
up to five. The same list goes on the card. The tags stay in Voyage's story text: a module may not change that
text (section 7).

### 1.5 How the mood is decided (no AI needed)

```
danger  = world setting for the place (default 1)
        + 1 if Voyage's musicMood sounds tense (apprehensive, ominous, dread …)
        − 1 if it sounds calm (peaceful, calm, triumphant …)
        + 1 for 2+ threat words in the turn (blood, claw, talon, hunt, stalk …), +1 more for 5+
        + ½ at night or midnight,  + ½ under 35% health
scene   = village   if the place name has a "safe" word   (danger ≤ ½)
          camp      if the place or the turn has camp words (danger ≤ 1)
          dream     if camp, and the turn has dream words
          combat    if musicMood or partyState says combat (danger ≥ 2½)
          wild      otherwise
```

Enhanced Combat tags in the turn are read with one fixed pattern, `(who — condition | effect | duration)`. The
newest tag for each creature and condition wins. Tags whose duration says `0 turns`, `ended` or `gone` are
dropped. A bleeding tag on your own creature adds ½ danger.

Health and morale are found by key (`health`, `morale`) wherever they sit in the character entry. The first
turn writes the save's real keys to the Voyage+ log (`partyState keys: …`, `character keys: …`), so the module
can be fitted to the live save. **Please send me those lines after your first test.**

### 1.6 Install and test (hand this over as is)

1. `chrome://extensions` → Voyage+ → **Details** → turn on **Allow User Scripts** (once).
2. In a **copy** of From The Forest, add a trait named exactly **Voyage+ Settings**, in **no trait category**:
   ```
   {"voyagePlus": 1, "modules": {"wampus1.forestAmbience": {
     "title": "From The Forest: Ambience", "author": "wampus1", "optional": true,
     "safe": ["Hearthroot"], "danger": {"Thornwood": 2, "Owl Hollow": 3}
   }}}
   ```
3. Voyage+ **Options** → *Modules from other creators* → **Install from a folder** → pick
   `voyage/wampus1.forestAmbience` (or install `voyage/wampus1.forestAmbience.zip`).
4. Reload the Voyage tab (F5). Start a game in the test world and play one turn.
5. Open **Camp**. Hover a condition chip when Enhanced Combat writes one.
6. Send back: the line the options page showed after install; Voyage+'s **Log** (Developer view on the options
   page → the side panel shows a **Log**) with the `wampus1.forestAmbience` lines; a screenshot of the strip.

### 1.7 World settings the module reads (all optional)

| Key | Default | Meaning |
| :- | :- | :- |
| `healthKey` | `"health"` | the resource key of health |
| `moraleKey` | `"morale"` | the resource key of morale |
| `safe` | `["village"]` | words in a place name that mean the safe hub |
| `danger` | `{}` | place-name word → base danger 0 to 3 |
| `camp`, `dream`, `threat`, `rain`, `fog` | built-in word lists | words that switch the scene or raise danger |

A setting of the wrong type falls back to its default, and the log says so in one line.

### 1.8 Preview without Voyage

`voyage/preview/index.html` runs the **real** `main.js` against a mock of Voyage+ and a mock game screen. Open it
in Chrome, pick a scene on the right, open **Camp** and hover the chips. `voyage/preview/cards.html` is the card design board. Rebuild it after you change the module:
`node voyage/preview/build.mjs`.

---

## 2. UI designs for later versions

All of these fit the two places and the card. **★** marks what I would build next.

### 2.1 ★ The card hand (v0.3): cards as action modifiers

**See `preview/cards.html`**: the interactive design board. It has the card anatomy, five suits and a card back,
three ways to play (A. the hand in the window, B. the satchel in the strip, C. inline in the story), and the morale tiers
that set hand size. The sketch below is the first draft.

The player types an action. Before it goes, a hand of cards fans out in the window, and the player may lay one
down. This needs `line` (hold the typed action) and `files` (the deck for this save).

```
┌ Your hand ─────────────────────────────────────────────── [Close] ┐
│ "I leap from the root onto the beetle's back."                     │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐                   │
│  │ RECKLESS│ │ SMALL & │ │ BORROWED│ │ FOR THE │                   │
│  │  LUNGE  │ │  UNSEEN │ │ COURAGE │ │  OTHERS │   (12 s ▮▮▮▮▯)    │
│  │ +Might  │ │ +Stealth│ │ +2 now  │ │ +ally   │                   │
│  │ −guard  │ │ −speed  │ │ −1 mor. │ │ −you    │                   │
│  └─────────┘ └─────────┘ └─────────┘ └─────────┘                   │
│                    [Play no card]                                  │
└────────────────────────────────────────────────────────────────────┘
```

- `line.hold(true)` → `line(ctx, h)`: open the window, call `line.keep(h.id, 60000)`, and wait for a click.
- Play a card: `line.release(h.id, h.text + ' [Card: Reckless Lunge. +Might, the creature leaves its guard open]')`.
- **No card**, the window closed, or any error: release the line unchanged (in `finally`).
- Hand, deck and discard live in the module's `files` for this save. Draw back to 4 after each turn. A camp
  reshuffles.
- **The world's rule** (in `aiInstructions`, `generateActionInfo` and the story task): *A tag `[Card: Name.
  benefit, cost]` at the end of an action is a card the player chose. Apply both halves: the benefit to this
  action's check and outcome, and the cost visibly in the story this turn. Never ignore the cost.*
- Each card has two sides (**+** and **−**). The costs carry the "dangerous forest" feel: you win the moment and
  pay for it.

Sample deck (original):

| Card | + | − |
| :- | :- | :- |
| Reckless Lunge | strong push on a physical action | your guard is open; the next hit on you lands harder |
| Small & Unseen | a stealth or escape action almost always succeeds | slow; you lose the initiative |
| Borrowed Courage | +2 to this check | −1 morale after the scene |
| For the Others | an ally gets the benefit of your action | you take the risk in their place |
| Old Wound | add a memory as motivation (the narrator weaves it in) | the bleed returns if you are hit |
| Forager's Eye | find food or material in passing | make noise; danger +1 this turn |
| Play Dead | predators lose interest | you cannot act next turn |
| Kindle | light: fireflies, spark, glowmoss | the light carries; something sees it |

### 2.2 The bleed and wound HUD

The strip already pulses below 50% health. v0.2 adds a **bleed drip**: when the character holds a `Bleeding`
trait (world-side, see 3.2), red drops fall slowly down the left edge of the strip, one per turn of bleed left. A
**Bleeding: 2 turns** row also goes on the card. Tending a wound fills the action box with a bandage action.

### 2.3 The morale gauge

Shown as a row now. In v0.3 it becomes a fern frond in the strip that curls shut as morale falls:

```
 morale 9/10  🌿 unfurled — abilities empowered
 morale 5/10  🌱 half-curled
 morale 2/10  ➰ curled tight — abilities weakened, the strip loses colour
```

### 2.4 The village window (the hub between expeditions)

```
┌ Hearthroot ──────────────────────────────────────────────────────── [Close] ┐
│  lantern-lit burrows under one great root, smoke from chimneys of acorn caps │
│  Expedition 4 · Gone into the woods: 11 · Came back: 7                       │
│  [Recruit] [Rest at the hearth] [Visit the Memorial] [Set out]               │
└──────────────────────────────────────────────────────────────────────────────┘
```

The scene is warm and lantern-lit, with a calm look. It is the
counterweight to the woods. The buttons fill the action box. The window opens itself when `scene` becomes
`village` after an expedition (once per return, never mid-scene).

### 2.5 The Memorial (the roster of the fallen)

The Darkest-Dungeon-style loop is about **loss you remember**. When a character's health reaches 0 with
permadeath on, the module writes a line to the Memorial: name, kind of creature, expedition, how they fell, and
the last thing they said (taken from their last typed action). It is kept in **settings**, so it is the same in
every save of this player, in this browser. The window lists them as engraved bark plaques, with a quiet
loop of wind and one low bell.

### 2.6 Dream sequence window (v0.3)

The Dreambloom window becomes a stage for **"revisiting a memory"**. Its palette shifts to sepia or blue
depending on whose memory it is. A **Wake** button fills *I wake beside the dimming flower*. The card records which
character's past was visited, so a dream at a later camp goes to someone else.

---

## 3. Mechanics (world-side data, with the module's part)

All JSON follows the wiki's shapes. Validate with `POST https://api.unofficial.voyage/validate` before pasting.

### 3.1 Health: low, and it bleeds

- `resourceSettings`: one resource with `isHealth: true`, `maxValue` around **12 to 20**, `gainPerLevel` 2.
  Small creatures die easily.
- `usageInstructions`: tiers scaled to the small pool (minor 1 to 3, serious 4 to 7, near-fatal 8+), plus the
  "Do not deduct when" list from the wiki's pattern.
- `death.permadeath: true` for the expedition loop, with `death.instructions` for a final ending.

### 3.2 Bleeding (a trait plus a recurring trigger)

A trait `Bleeding`, left out of every trait category so that only triggers grant it. Then:

```json
{
  "id": "bleed_tick",
  "components": {
    "TriggerDefinition": {
      "name": "bleed_tick",
      "recurring": true,
      "conditions": [ { "type": "player-traits", "operator": "contains", "value": "Bleeding" } ],
      "effects": [
        { "type": "player-resource", "resource": "health", "operator": "subtract", "value": 1, "target": "satisfyingPlayers" },
        { "type": "story", "instruction": "A bleeding creature weakens visibly: blood mats its fur or seeps from its shell. Someone could bind the wound." }
      ]
    },
    "Template": {}, "Order": { "order": 0 }
  }
}
```

Checked against the wiki's validator: no errors. It warns only until the world defines a trait with the key
`Bleeding` and a resource with the key `health`. Conditions name a trait by its **key**.

A second trigger with an `action` condition (*"the player binds, bandages or treats a bleeding wound"*) removes
the trait with `player-traits` `remove`. **With Enhanced Combat** there is a second route that needs no trait: let the narrator write
`(Name — Bleeding | loses 1 health each turn | 3 turns left)`. Add a rule to your story instructions so the
narrator also applies the health loss each turn. The module already shows this tag. The trigger route is exact.
The tag route is narrated and may drift. Use the trigger if bleeding must always cost health.

### 3.3 Morale (a thematic tracker resource)

```json
"morale": { "id": "morale", "components": {
  "Resource": { "name": "morale", "initialValue": 6, "maxValue": 10, "rechargeRate": 0,
    "restRechargeMultiplier": 0, "gainPerLevel": 0, "color": "#c9a227", "isHealth": false,
    "description": "How much heart your creature has left. High morale strengthens abilities; low morale weakens them.",
    "usageInstructions": "### Morale\n…tiers…" },
  "Template": {}, "Order": { "order": 1 } } }
```

`usageInstructions` gives the gains and losses (+1 a shared memory at camp, +2 a victory, −1 a fallen ally seen,
−1 starving, −2 a companion's death) and the **tiers**: 8 to 10 *Steadfast* (abilities +2), 4 to 7 *Wary* (no
change), 1 to 3 *Shaken* (abilities −2, may flee), 0 *Broken* (acts only to escape). Make the tiers exact with
`player-resource` conditions that add or remove the traits `Steadfast` and `Shaken`, and tell the narrator in
`generateActionInfo` what those traits change. The module reads `morale` for the fern gauge and the colour drain.

### 3.4 Campsites

- **Native.** Locations or areas named with "camp", or a camp made anywhere. A trigger on the `action`
  *"the party makes camp"* sets `time-of-day` to `evening`, pins the music with `music-track-set` → `Campfire`,
  and injects a `story` instruction: *at camp the party eats, mends gear and, before sleep, one of them speaks
  of their past; let the others answer*. A second trigger (`action`: *break camp / move on*) runs
  `music-track-clear`.
- **Rewards** come through triggers: morale +1 for a shared memory (`action` query), and `item-add` for the
  forage the camp finds.
- **Module.** The strip turns to firelight, the campfire window and its buttons are ready, and the fire crackles.

### 3.5 The Dreambloom (dream sequence)

A rare plant item or location, the **Dreambloom** (original). A trigger on `action`: *"sleeps near the
Dreambloom"*, gated by `party-location` or a `player-item` condition, starts a **narrative event** "Shared Dream".
Its instruction: *the sleepers walk together into one party member's memory, chosen from those who have not
dreamed yet; they may speak to the past but not change it; it ends at dawn with +2 morale to all*. A
`write-array` of the characters who have already dreamed keeps it fair. The module switches to the dream palette
and pad.

### 3.6 The expedition loop (hub → woods → return or die)

| Stage | World side | Module side |
| :- | :- | :- |
| Village (Hearthroot) | the safe region; recruitable NPCs as `npcTypes`; a quest per expedition | the village window, the Memorial |
| Setting out | a `quest-init` per expedition; `storage` `expedition` +1 | the strip goes from village colours to the woods |
| The woods | region danger by `regions`; random encounters; supplies run down | danger from the place settings; eyes, drone, the crickets fall silent |
| **Light** (optional, a strong ambience hook) | a resource `light` (glowmoss/firefly lantern) that drops 1 each turn through a recurring trigger; low light = harder checks and more danger | the strip darkens with `light`; fewer fireflies; the eyes come closer |
| Return | `party-location` to the village; morale reset; loot banked | the village window opens, and the run's summary goes in the Memorial |
| Death | permadeath | the Memorial line; a bell |

Lasting progress between games, Darkest Dungeon style: Voyage has no cross-save state for worlds, and module
`settings` are per player and per browser. So keep lasting progress small and personal (the Memorial, unlocked
cards). Let each save be one expedition company.

---

## 4. Ambience in the world itself (no module needed)

- **Music** (`gameplayMusicSettings`). Families with `matchTags` such as `ominous`, `hunted`, `quiet`, `wonder`,
  and `cues` for `combat`, `near-death`, `dying`, `recovery`. Two pinned families: `Campfire` and `Dreambloom`.
  Since the module has no sound now, put the forest's ambience (wind, crickets, owls) into these tracks.
  Audio is self-hosted at HTTPS addresses.
- **Image prompts** (`imagePromptConfiguration`). Locations: *"macro photography scale, the world seen from 3
  cm above the forest floor, towering grass and mushrooms, shallow depth of field, dim green light, moss,
  dew drops the size of boulders, ominous"*. NPCs, with labelled sections `Creature:` and `Predator:`:
  predators always framed from below, enormous, half in shadow.
- **Narrator style.** Write *scale* into every scene: a raindrop is a hammer, an owl is the sky falling. Sound
  before sight. Silence is a warning ("the crickets stop"). 
- **Time.** Use `time-of-day` triggers on travel, so the strip's hour, and with it the crickets and owls, stay
  true.
- **Tips** (`tipSettings`). Teach the loop: *"Camp before your morale breaks."*

---

## 5. Roadmap

| Version | Adds | New tools (the player is asked again) |
| :- | :- | :- |
| 0.1 | strip, campfire and dream window, card, procedural sound | `save.read`, `panel`, `action`, `slots.bar`, `slots.window` |
| 0.2 (this build) | sound removed; Enhanced Combat condition chips with hover cards | none |
| 0.3 | the card hand (holds lines), the satchel in the strip, deck kept per save | `line`, `files` |
| 0.4 | the morale fern, the dream stage, the light meter, the village window, the Memorial | none |
| 0.5 | an update address (`update` block, `module_update.js`), so players update with one click | none |

## 6. Questions for you before v0.2

1. **The author name and id.** I used `wampus1` (your GitHub name) in `wampus1.forestAmbience`. Is that the name
   players should see? Changing the id later makes it a different module.
2. **Lock to your worlds?** Should `worlds` hold From The Forest's world id, so a remix does not get the module?
3. **Played alone or with friends?** The module runs on the host's screen only. Do joined players need to see
   the strip? (That needs `"joined": true`, which is not yet tested live.)
4. **The resource keys** for health and morale in your world. Is **Enhanced Combat** (Purplejump) the combat
   effects mod you use? If not, which one is it?
5. **Cards.** Fixed per creature kind (mouse, beetle, moth …) or drawn from one deck? Do cards cost anything to play?

## 7. Rebuilding Voyage's UI on top of itself: what it would take

You asked whether to recreate Voyage's whole UI and then change it freely. This is what I found.

**How Voyage+ really does it.** Voyage+ does not rebuild Voyage's UI. Its `hook.js` runs inside Voyage's page at
start-up and listens to Voyage's own network traffic (its WebSocket and fetch calls). That is how it reads turns,
holds lines and knows the save. What it draws (the side panel, its windows, the battle map page) sits *beside*
Voyage's screen. It never replaces it.

**What a module can do.** A module has none of that access. It gets two places (bar and window), the
tool list, and the page's DOM. It cannot see Voyage's network traffic, so it cannot run the game. The
Voyage+ rules for a shared module also say it must not change, hide or cover Voyage's own page, or pass itself
off as Voyage.

**The three ways to go:**

| | What it is | Gets you | Costs you |
| :- | :- | :- | :- |
| 1. Stay a module (now) | strip, window, card, chips | shareable with any Voyage+ player; survives Voyage's page changes | tags stay in the story text; cards live in the window and the strip |
| 2. Module plus a small story decorator | 1, plus a watcher that wraps tags (and played cards) in the story text as chips (design C in `cards.html`) | the inline look you want | breaks the Voyage+ rule on Voyage's elements, so not shareable as is; breaks whenever Voyage changes its story markup. Best route: ask the Voyage+ team for a "decorate the story text" tool and use it when it exists. |
| 3. Full rebuild as a separate extension | its own extension reimplementing Voyage's client: story, input, character sheet, journal, map, chat, multiplayer turns, combat, undo, character creation | total control | a very large and fragile job: Voyage's protocol is undocumented and changes often (it is in beta). It is no longer a Voyage+ module, so players install a second extension. It is unlikely to work "exactly like the old UI" for long. |

My recommendation is **1 now, and 2 through the Voyage+ team**. A rebuild (3) would cost far more than everything in
this document put together.

## 8. The forest style: the whole screen, redesigned

**See `preview/redesign.html`**: Voyage's game screen redrawn as a forest clearing, with an audit table of what breaks
the immersion now and what replaces it, and the palette. Every part keeps its job; only its look changes.

| Voyage now | In the forest |
| :- | :- |
| flat slate panels | trunks at both edges, a branch across the top with leaves, roots and leaf litter at the bottom, moving dappled light, dark corners |
| location label | a carved board hung on twine from the branch |
| nearby names | creatures in hanging seed pods; an unknown one shows only its eyes |
| story box | text on the forest floor with no box; a drop cap opens a scene; your actions are marked with a paw print and your creature's name in hand |
| Enhanced Combat tags | torn paper scraps tied into the line, a charcoal glyph and one scratch per turn left; hover: a note pinned with a thorn |
| played card | the card's corner tucked into the line |
| health bar | berries on a twig, one per point; lost ones are husks; a bleeding one drips |
| (morale) | a fern frond that curls as morale falls |
| skill, ability and item buttons | pebbles with the name scratched on |
| action box and send button | a strip of birch bark you write on; an acorn you drop |
| Character, Journal, Map | one satchel: pockets for items, the card hand, tabs for you, the journal and the map |
| chat panel | whispers in the hollow of a tree, on scraps and leaves |

Style rules for everything new:

- **Type:** an old cut serif for the story (IM Fell English), a hand for what creatures write (Caveat). No
  sans-serif on the game screen. A shipped module brings its own font files (both are open licence) and adds them
  under its own font names, so Voyage's page is untouched.
- **Colour:** loam, bark, moss, birch, old paper, amber light. Saturated red only for blood and danger.
- **Shape:** nothing machine-straight: clipped torn edges, wobbled outlines, slight rotations. No glows, no pills,
  no glossy shadows.
- **Icons:** hand-drawn glyphs in charcoal and sap, never emoji or an icon font.

What can ship as a module today: the styles of the strip and the window (scraps, berries, fern, satchel, pebbles,
planks). The full screen needs Voyage's page restyled: either through the Voyage+ team, or with an extension of
your own (section 7).

---

## 9. v0.3.0: the forest look on Voyage's own screen

The aim: keep Voyage's structure, so every part sits where players expect it and works as before, and change the
look moderately. The module changes colours, letters, edges and textures. It moves, hides and resizes nothing.

### 9.1 What the guides say, and how this follows them

| Guidance | Source | What the theme does |
| :- | :- | :- |
| UI parts are diegetic (in the world), non-diegetic, spatial or meta. Diegetic UI can deepen immersion, especially in RPGs, but too much of it costs clarity. | [Toptal: game UI](https://www.toptal.com/designers/ui/game-ui), [Educative](https://www.educative.io/answers/game-ui-design-principles-and-component-types), [IEEE study](https://ieeexplore.ieee.org/document/9616732) | The *frame* turns diegetic: bark, branch, satchel and paper scraps. The *text* stays plain and calm. Nothing that carries rules is hidden in a picture. |
| Keep one consistent style: a fantasy game should not wear a futuristic UI. | [Educative](https://www.educative.io/answers/game-ui-design-principles-and-component-types), [Wayline: UI killing immersion](https://www.wayline.io/blog/your-ui-is-killing-immersion-fix-it) | Voyage's cyan and slate (a "tech" look) become ember and wood. One accent only, used for what can be pressed or has focus. |
| Balance immersion with readability. Accessibility is not an afterthought. Let players choose. | [Unity: immersion and UI](https://unity.com/blog/games/how-to-immerse-your-players-through-effective-ui-and-game-design) | A "Plain Voyage look" switch and a "Plain letters" switch on the card, saved per player. Motion respects `prefers-reduced-motion`. |
| Measure text contrast against the worst part of a busy background; give text a plain backdrop. | [Xbox Accessibility Guideline 102](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/102), [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/use-simple-clear-text-formatting/) | Texture lives only on frame edges and the satchel leather. Text sits on calm dark panels: story ink #ece2c8 on #100c08 is about 15:1, labels about 8:1. |
| WCAG AA: 4.5:1 for body text, 3:1 for large text. Very high contrast can halo for some readers. | [Visa design: accessibility](https://design.visa.com/base-elements/typography/accessibility/), [WebAIM: fonts](https://webaim.org/techniques/fonts/) | Ink is parchment, not pure white, to soften halos. |
| Body lines of about 50–80 characters, line height of 130–150% or more. | [indieklem: typography in game UI](https://indieklem.substack.com/p/13-the-basics-of-typography-in-game), [Xbox XAG 101](https://learn.microsoft.com/da-dk/gaming/accessibility/xbox-accessibility-guidelines/101) | The story is 1.12× size with a line height of 1.62. Voyage's column width is kept, at about 70 characters. |

### 9.2 What changes, part by part

| Voyage part (its own name for it) | Forest look |
| :- | :- |
| `data-voyage-scene` (the whole game) | A dark forest floor with faint grain. A bark trunk at each edge and a leafy branch across the top, drawn in SVG behind everything and never taking a click. |
| `data-voyage-story-narrative` | IM Fell English (an old printed face), parchment ink, a soft shadow. |
| `data-voyage-dialogue-box` (someone speaking) | A dark bark panel with uneven corners and a small twig with leaves on its top edge. |
| `data-voyage-input-area` (the action box) | Stitched leather, like the player's satchel. A dark-stained writing field with a hand-written "What do you do?". Buttons in small capitals. |
| Anything painted Voyage's cyan | Found by its colour (not by class names, which change) and painted ember. Buttons become amber wood, lines and text ember. |
| Slate panels and pill buttons | Found by their cool grey-blue colour and painted dark wood. |
| `data-voyage-navigation` | Fades into dark soil. |
| Voyage's windows (`role=dialog`) and lists | Dark wood, a warm edge, headings in IM Fell SC. |
| Enhanced Combat tags in the story | Paper scraps (glyph, who and what, one scratch for each turn left). The hover or focus note gives the effect and how long it lasts. When the look is off, the tag text comes back. |

The letters ship inside the module (`fonts.json`, about 330 KB: IM Fell English, Fell SC and Caveat, all under the
SIL Open Font License, see `OFL.txt`). Nothing is loaded from the internet.

### 9.3 How it stays safe for Voyage

- Everything hangs on `html[data-ftf-theme]`. Stopping the module, or the "Plain Voyage look" button, removes the
  style sheets, the attributes it set and the scraps, and puts each tag's text back.
- The tag scraps never re-cut Voyage's text. The module changes the text of the one text node a tag was in, and
  puts the scraps right after it. When Voyage (React) rewrites that text (the story streams in), the module notices
  the change and starts that line again. So a scrap sits at the end of the text run its tag was in, not mid-sentence.
- Layers that are not positioned get `position: relative`, so they paint above the backdrop. Layers Voyage
  positioned are left alone.
- A watcher (MutationObserver, run at most every 450 ms) handles parts Voyage adds later. Each element's colour is
  checked once.

### 9.4 What is not known yet, and how to find out

The mock in `preview/index.html` copies Voyage's `data-voyage-*` names from your page dump. Voyage's deeper parts
are not mapped yet: the portrait row, the Character panel, and the action chips' own names. On the first game
start the module logs which screen parts it found and Voyage's colour names. To map the rest:

1. Turn the forest look off (card: "Plain Voyage look"), so the map shows Voyage's own colours.
2. On a game page, open the console (F12, Console), paste `tools/voyage-dom-map.js`, and press Enter. It reads
   the page only. It copies a map with no depth limit, repeated lines folded, colours and the page's colour names.
3. Paste the map back. With it, the Character panel, portraits and chips can get their own forest treatment
   (bark-framed portraits, a knothole for the character, berries for health, as in `preview/redesign.html`).

---

## 10. v0.4.0: the inked style (studied from *A Tale of Moss & Bone*)

[A Tale of Moss & Bone](https://blackthornprod-games.itch.io/a-tale-of-moss-bone) is a dark fairy-tale, turn-based
RPG by Blackthornprod and Owen Senior. Its itch.io screenshots were studied for their *style* only. No picture,
icon, font or layout of theirs is copied: every shape here is drawn in code, and the letters are open-licence fonts.

### 10.1 What makes their look

| What | In their screenshots | In From The Forest |
| :- | :- | :- |
| **One colour a scene** | Each area is nearly one hue: teal-blue night, grey-violet, sepia-rose. | Five palettes the module picks from the save: **night** (teal), **day** (grey-violet), **dusk** (rose, for evening and dawn), **dream** (violet), **camp** (umber, also the village). The strip's canvas is washed in the same hue. |
| **One bright accent** | Acid green, hot pink or red, only on health bars and status icons. | `--ftf-acc`: green at night, pink by day, red at dusk, lilac in dreams, amber at camp. It is used for condition glyphs, turns left, fireflies and the NPC's name, and nothing else. |
| **Blood is the only red** | Red is kept for blood on pale faces. | The Bleeding glyph stays blood red in every palette. The wound pulse and bleed drops in the strip stay red. |
| **Thick, wobbly ink** | Black outlines that shake like a dip pen, with swirling spiral grain in the trunks. | Every SVG goes through a displacement filter (the "wobble"). Trunks have long grain lines that swell around spiral knots. The branch is a heavy black line with spiral twig ends, pale seed pods and hanging moss. |
| **Depth by fog** | Lighter far away, darker close. | The scene is lightest at the top centre (far) and darkens to the edges and the floor, with a black vignette. |
| **Grit** | Charcoal grain and smudges everywhere. | A grain picture (fine grit plus large smudges) over the scene and panels. |
| **Carved pewter UI** | Slots and the portrait sit in grey engraved frames with a double inked border. | The dialogue box, the action tray and the hover notes get an inked double frame with a spiral in each corner (a 9-slice `border-image`). The send button becomes a framed pewter slot. |
| **Small boxed numbers** | Values sit in little bordered boxes ("1-3", "X2"). | Turns left show as a boxed "×3" on each tag. |
| **Hand-lettered capitals** | The title is in uneven hand-drawn capitals. | Amatic SC (bold) for labels, buttons, tag names, the strip and the placeholder. The story stays in IM Fell English so it reads well. |

### 10.2 What it means for the next pieces

- **Portraits** (once the DOM map is in): pale, gaunt faces in a carved frame. Small creatures drawn the same way,
  with wide eyes. Blood is shown on the portrait when health is low.
- **Health**: a thin flat bar in the palette's accent, with "14/20" above it, as in their combat screen.
- **Cards** (`preview/cards.html`): to be redrawn as pewter-framed slots with a single ink illustration each,
  instead of the coloured suits.
- **Image prompts for the world** (section 4): "dark fairy-tale ink illustration, thick wobbly black outlines,
  swirling wood grain, monochrome <hue> wash with one <accent> highlight, charcoal grain, fog, gaunt pale faces".


## 11. The ink tool (voyage/inktool)

Hand-placing SVG paths gave flat, clip-art pictures. `inktool` is a small drawing engine plus the
module's pictures, written as code so every asset shares one hand and one light.

- `ink.mjs`: the engine. Every mark is a filled, tapered brush shape, never an SVG stroke. It provides:
  - limbs that grow and coil (`growLimb`, `drawLimb`, `tree`);
  - form shading, from the pen-and-ink research below:
    - `shadeHatch`: straight tonal hatching clipped to a shape;
    - `shadeContour`: hatching that follows the contour;
    - `stipple`;
    - `outline`: heavy in shadow, broken where light hits;
    - `gouge`: linocut-style pale cuts on a dark surface.
- `art.mjs`: the pictures. It draws:
  - the backdrop, the band, the frame, the twig and the divider;
  - 13 condition icons;
  - a `specimens` sheet for close study of the mushrooms.
- `palettes.mjs`: the five scene palettes. Pictures use colour tokens (`{{k}}`, `{{v0}}`..`{{v4}}`, `{{acc}}`), so one drawing serves every palette.
- `render.mjs`: run `build` to write `wampus1.forestAmbience/art.json`. Run `review OUT.png [asset] [palettes]` to render a sheet in Chromium for a hard look. Always look before shipping.

What the research gave, and where it is used:

| Source idea | In the tool |
|---|---|
| Prioritised stroke textures (Winkenbach & Salesin, SIGGRAPH 1994): strokes added in priority order until the tone is reached; "indication" leaves lit areas bare | `priority()`, used by every shading function |
| Contour hatching follows the form; patch hatching is for texture | Mushroom caps hatch from the rim toward the crown; stems hatch across |
| Lost and found edges | `outline()`: weight follows the edge's normal against the light; the stroke breaks at the most lit point |
| Rough.js: bowing and a second, offset pass | `handLine()` bows; `outline()` adds a faint second pass |
| Linocut and white-line woodcut gouges | `gouge()`: pale lit cuts along the frame's sticks |
| Cel-style value under the ink (Don't Starve, Moss & Bone) | The icons' shadow crescent: the shape lit again, offset toward the light, clipped to itself |
| Render-in-the-loop (2026 work on LLM SVG drawing: models draw blind unless they see the result) | `render.mjs review` plus a zoom script; every change is looked at, at 1× and magnified |

Lessons from the critique passes:
- Shade by the edge's facing, not by distance from the centre. Otherwise a tall stem goes dark at the bottom, not on its shadow side.
- Hatch lines must be long enough to read as strokes, or they float like fish.
- Outlined dots on a cap read as eyes. A horizontal contour line under them reads as a mouth.
- A 9-slice edge must not hold a feature that repeats every tile (knots made it look like a bead chain). Grain runs as continuous periodic lines, and features go in the corners.
- Icons are objects (icicles, a bound stick, eyes in the dark), not symbols. They keep bold silhouettes so they still read at 18 px.

### 11.1 Icons, second pass: measured, not eyeballed

References: game-icons.net (CC BY 3.0; studied for shape language only, nothing copied). Read with small-icon guidance from Lucide, Figma, Wix, Streamline and Pixune.

`inktool/icontest.mjs OUT.png [palette]` renders each icon three ways:
- at 96 px;
- at 24 and 18 px, on dark ground and on paper;
- as a light-figure silhouette and as a blur test.

It also measures four things:
- **coverage**;
- **ink weight**;
- **contrast** of the light figure against the story ground;
- **the nearest other icon** by overlap of light figures (IoU at 24 px). Measured the same way, the game-icons.net set scores 16–47%.

| | First inked set | This set |
|---|---|---|
| Worst light-figure overlap | 72–86% (skull vs fear, shield vs stone, drop vs flame) | 25–57%, mostly under 45% |
| Contrast on the dark ground | 2.1–7.4 (drop 2.1, stone 2.5) | 4.3–12.6 |
| Coverage | 24–57% | 32–55% |

Tool changes:
- `Ink.track` and `Ink.fit`: every mark records its extent. Each icon is fitted to a keyline for its optical shape (round, tall, wide, square), so the set has one weight.
- Two levels of detail, after Salisbury et al.'s scale-dependent rendering:
  - `glyphs('detail')` keeps hatching, contour lines and catch lights;
  - `glyphs('small')` is for chips. It drops hatching, sets a minimum ink weight and widens cuts.
  - Both are in art.json (`glyphs`, `glyphsSmall`).
- `carve()`: detail is cut into the mass as negative space, never narrower than survives the size, as in the references and white-line woodcut.
- `Ink.halo`: a thin dark knock-out. A pale halo was tried and dropped: it grew every icon into the same blob, so overlaps rose to 70–86%.
- `IDENT`: one fixed colour per condition family, so the set scans by hue (blood stays the only red). The shape carries the meaning; colour only confirms it.

Redesigns, each with its own silhouette:

| Condition | Now drawn as |
|---|---|
| Bleeding | A drop over a splash |
| Poisoned | A flask with glowing liquid and rising bubbles |
| Cold | Icicles under snow |
| Burning | A three-tongued flame with a core |
| Bound | A rope noose |
| Stunned | Stars on an orbit |
| Afraid | A long screaming face that shivers |
| Blind | An eye struck through |
| Knocked down | A fall arrow arcing onto the ground |
| Hidden | Eyes peering from a bush |
| Guarded | A heater shield with a boss |
| Collapse | Falling rocks |
| Anything else | Three claw slashes |

Rejected along the way:
- A blindfold: at 18 px it read as a hat, then a bun.
- A down arrow on a slab: it overlapped the drop by 56%.
- The first noose loop, a spiral that closed up: an open ring reads as a loop.

## 12. v0.5.0: the drawn art on Voyage's own screen

The inktool art now is the module's art. `art.json` (built by `node inktool/render.mjs build`, about 1.3 MB) holds the
drawings as palette-token SVG; `main.js` paints them in the scene's palette and hands them to the page as blob: URLs
(Chromium refuses data: URLs over 2 MB), freed again at stop or on a palette change.

What goes where, written against the real screen map (`voyage/tools/voyage-dom-map.js`):

| Voyage part | Forest look |
|---|---|
| `[data-voyage-scene]` | the inked forest backdrop, fog and a vignette; the opaque layout greys made see-through |
| centre column | a calm wash under the story, fading to the trees at both sides |
| `#voyage-left-panel` | a slate in a lashed-branch frame; Fell SC headings over a thorned-vine rule; framed portrait |
| bars | black slots with a pale rim and hatched fills: health in the scene's accent, XP pale |
| small buttons, turn tabs | inked wooden tags; Voyage's white and cyan buttons become pale and accent tags |
| turn rule | the thorned vine |
| quest sections, player turns | framed slates; a paw print before the player's name, the name in Caveat |
| Abilities / Skills / Items | pebbles |
| input area | a framed slate; the placeholder in hand; Submit is an acorn |
| dialogue box | a framed slate with a twig laid across it |
| Enhanced Combat tags, strip | the 13 drawn icons (detail version above 28px, small version below) |

Voyage's colour names (`--color-aid-primary*`, `--color-voyage-*`, the glass backgrounds) are retuned to the palette,
so parts the theme does not name follow along. Nothing is moved or hidden; stop takes away every mark, style,
font and URL. Amatic SC is gone (Fell SC carries the capitals), which pays for some of the art's size.

### 12.1 Less clutter (after a second look at *Moss & Bone*)

Moss & Bone frames one thing, the bottom tray; everything else floats on the drawing, and its top row is a few faint
marks. Disco Elysium's story column works the same way: no boxes, only a rule beside what you said. So in 0.5.1:

- Two frames only: the character panel and the action box. The dialogue box is an unframed slate with the vine along its top.
- Quests and your turns lose their boxes: a soft wash and a single rule at the left (your turns in the accent).
- Turn tabs are plain spaced capitals on the vine. The top buttons and Abilities / Skills / Items are quiet
  letters with an underline on hover or when open (the pebbles read as wonky); the open panel's button is underlined, not white.
- The character panel loses the lines between rows.
- The strip drops its place and hour (Voyage's header already shows them) and lines its tags up on the left.
- The hover note's slate now runs under the frame's branches, so no gap shows at its edges.

## 13. v0.6.0: a living wood, and a cleaner screen

**The strip is gone.** What it carried moved into the wood behind the screen: fireflies (or dust, or dream spores),
eyes in the dark when the woods feel hunted, rain, a red pulse at the edges when hurt (stronger when bleeding),
grey when morale is low. All of it keeps to the outer quarters, away from the story.

**A new wood every turn.** The backdrop is no longer a picture in art.json (that saved 770 KB, and the band 170 KB).
`render.mjs build` bundles `ink.mjs` and `art.mjs` into main.js between its `<forest>` marks as `FOREST_GEN`;
at each turn the module asks it for `forestRig(seed)` with a fresh seed. Seeds vary the number and place of the far
and middle trees, which way the great trunks lean, how many arches curl in and where, the glow, the mushrooms.
The generator runs in a worker built from its own source (`FOREST_GEN.toString()`), or on the page in a quiet
moment if the page refuses workers (about 0.3 s). The new wood fades in over two seconds; a palette change
repaints the same wood.

**The rig (inktool).** `Ink.bone({ pivot, parent, amp, freq, phase, gust })` makes a bone; `ink.on(bone, fn)` binds
what `fn` draws to it. Marks fall into layers, one bone each; `ink.svg()` still gives the still picture, and
`ink.rig()` gives `{ bones, layers }` with each rigged layer cropped to its own box. `tree(..., { rig: { amp, levels, reach } })`
rigs a tree: the trunk turns at its foot, the first `levels` ranks of branches where they leave their parent, each
rank swaying `reach` times more; deeper branches and twiglets ride on the nearest rigged limb. `hangMoss` gives
each clump its own bone hanging from its limb. A typical wood: 45-60 bones, about 100 layers.
`SEED=n node inktool/render.mjs review OUT.png rig` draws the bones over the picture to tune them.

**The sway.** main.js rasterises the layers once, at the size they are shown, and draws them on one canvas under
the screen about 25 times a second, each rigged layer turned by its bone and its parents': a slow sway, a faster
flutter, and gusts that roll across the wood from left to right. Amplitudes are a fraction of a degree (a trunk
0.07°, an arch 0.3°, moss 2°): about 3% of the wood's pixels change in a second and a half. No sway under
reduced motion; nothing drawn while the tab is hidden.

**Calmer screen.** The wood is darkened by a third under the screen. The ideas (sparkles) and sound buttons are
hidden. Send is a plain arrow on a pale round button. Frames are the boxes' own border images, so they stay put
while the content scrolls under them; scrolling boxes never scroll sideways, and their scrollbar is a faint
thread until hovered.

## 14. v0.7.0: a wood for every scene, cards redrawn, and checked against Voyage's real screen

**A wood for every scene.** The wood behind the screen now has palettes of its own (`WOODS` in `inktool/palettes.mjs`), one per kind of scene. Each sits a hue away from the panels' palette, so the panels stand off the trees and still belong with them. The woods are low in saturation and darker than the panels.

| Scene | Wood | Panels it sits under |
|---|---|---|
| day | sage green | violet-grey day |
| night | deep blue | teal night |
| hunted (danger 2 or more) | cold indigo | night |
| wounded (health under 35%, or bleeding) | wine-dark | night |
| dusk | amber-brown | rose dusk |
| mist (rain or fog) | grey-blue | dusk |
| dream | ink-blue | violet dream |
| camp | dark olive | brown camp |
| village | moss green | camp |

`woodOf()` in `main.js` picks the wood from the scene. When the scene changes, the wood is redrawn in its new colours; on a turn, the new wood is drawn in them.

**Checked against Voyage's real screen.** `preview/replica.mjs` rebuilds Voyage's game screen from the screen map (`tools/voyage-screen-map.txt`): its elements, classes, data attributes, colours and fonts, though not its layout. `preview/audit.cjs [preset]` runs the module on that replica and counts what is left of Voyage's look:

- **ICON:** icon glyphs that lost their font.
- **FONT:** Voyage fonts left.
- **BG:** Voyage greys left.
- **INK:** cyan text.
- **HIDDEN:** what was hidden.

It then stops the module and checks that nothing is left behind. It found two faults, both now fixed:

- Voyage's icons are ligature words in the VoyageIcons font, so our letter font turned them into words such as `w_close`. Icons are now left out of the font rules, and a safety-net rule keeps them in VoyageIcons.
- Portrait backings and some boxes in Voyage are neutral grey, not slate, so they were missed. `isSlate` now takes neutral greys too.

All seven presets now read 0 / 0 / 0 / 0, with 2 hidden on purpose (the sound button and the ideas sparkles).

**Voyage's page rules.** voyage.io's game pages send only `frame-ancestors 'none'; object-src 'none'; base-uri 'self'` (read December 14 2026). Nothing limits `data:` pictures, `blob:` workers, fonts or canvases, so the frame images, the wood's worker and the fonts all work there. The worker still falls back to the main thread.

**Send.** The Send button's arrow now points right, as Voyage's own `w_arrow_right` does.

**Cards, redrawn** (a design board only; not in the module yet). `inktool/cards.mjs` draws the cards with the same kit as the icons; `kit()` was taken out of `glyphs()` for this, and the icons come out byte for byte the same. It draws:

- eight vignettes, 240 by 150;
- the suit marks (claw, leaf, flame, knotted roots, stitches);
- the boon (a sprout) and cost (a thorn) marks;
- the card back.

All of it is in the scene's colour tokens, so a card wears the scene it is played in. The vignettes share one plan: a dark field, a glow behind the subject, flat far trunks, the subject pale with heavy ink, and one touch of the accent.

`preview/cards.build.mjs` builds `preview/cards.html`, with a scene switcher, the lashed frame and the Fell fonts. The strip and its satchel are gone, so the quick "ready a card" row is now drawn as a fourth **Cards** tab beside Abilities, Skills and Items. If adding a tab to Voyage's page is unwelcome, a button in the bar place could open the same row instead.

### 14.1 An intro after character creation (feasibility, not built)

It can be done.

**When.** Voyage+ calls the `turn0` moment once character creation is done, on a new game, before the first action. With `env.late` false, that is the place. A module may make it wait up to 15 seconds, so the module answers at once and plays the intro on its own clock. Players who join a game in progress get `joinedStart` instead, and see no intro.

**Where.** Either Voyage+'s window place, or a full-screen layer over the game, as the theme already restyles the page. The second needs the Voyage+ team's blessing, as the rest of the restyle does.

**What.** Pictures and sound go in the module as text files (base64), or are drawn live, as the wood is. The player has clicked through character creation, so the browser lets sound play.

**Quieting Voyage.** Voyage+ has no tool for Voyage's audio. The module would:

1. press Voyage's own sound button (`Mute audio` / `Unmute audio`) and the narration-voices button in the dialogue box;
2. pause any `audio` or `video` on the page;
3. put all three back as they were when the intro ends or is skipped.

This rests on Voyage's button labels, which may change, and it does not reach sound Voyage plays through Web Audio, if it does.

**The first narration.** It still arrives while the intro plays; it waits on the screen, readable, when the intro ends.

**A world-side alternative.** The world's `character-creation` music cue and the `music-track-set` trigger can set the mood with no module at all.

### 14.2 v0.7.1: fixes from the first test in a live game

- **No flash of Voyage's look.** The module restyled new parts of the page 450 ms after Voyage drew them, so popups and speakers' names showed in Voyage's colours for a moment. It now restyles them in the MutationObserver's own callback. That runs after Voyage changes the page and before the browser paints it, so nothing new is ever painted in Voyage's look. The old slower pass stays as a safety net. The observer also watches for things that open (`data-state`, `hidden`, `aria-expanded`). A box that is not drawn yet (a closed tab or a folded list) is looked at again when it shows, because before that its size reads as 0. Before, such boxes were passed over for good, which is how an item card stayed grey.
- **Panels that float over the game** (the assistant, the map, the abilities list) are found by what they are: a big grey box outside the story column, or in the input area's panel anchor. They get the left panel's wood and frame (`data-ftf-accent="panel"`). Grey cards inside any panel get a tint of the scene's colour (`slate`); a panel's own full-size lining goes clear. These stay as they are:
  - a dark backdrop, or a box that fills nearly the whole screen;
  - anything outside the game, i.e. not inside the scene, Voyage's `t_voyage` theme, a dialog or menu, or a layer at the end of the page.
- **Letters in popups.** The font rules now also reach popups, dialogs, menus and panels, which Voyage may put outside the scene.
- **The left panel's frame** was cut to half its width: its holder clips, so the frame's outset was lost. It now draws with no outset, inside a 16px border.
- **Portraits** are arched windows, since Voyage's pictures are taller than wide. Before, they were ovals stretched by the pictures.
- **The incoming text** has the same lashed frame as the input. Before, it was a box with a ring and a twig inside a second box.
- **Hover notes on status tags** are found by where the pointer is, not by what the page says is under it, since something laid over the story text took the hover. Keyboard focus still shows them.

### 14.3 v0.7.2: second live test

- **Colours written as `color(srgb …)`** (what Voyage's mixed colours compute to) were not read at all, so those boxes were never seen as grey. That is how the item cards and the search field kept Voyage's grey. They are read now. Fields in panels take the cards' tint.
- **Hurt, without the pulse.** The red throb is gone. A still stain of old blood lies at the screen's edges, with dried splashes near the sides. It deepens as health falls below 80%, and a little more while bleeding. It comes only from this player's own character: `me()`, or the only character in the save. Bleeding is no longer taken from any creature while `me()` is unknown, so a friend's wounds never stain your screen. The module draws only on the host's page, so joined players see none of the theme.
- **Incoming text.** The frame is now the box's own border, with no outset. Voyage's fade at the bottom was a child laid over the box, and it covered the frame and rounded it off; a child cannot cover its parent's border. Fades and rounding inside the box are off.
- **Portraits** are moved down 9px, so their arched tops clear the header. They are cheaper to draw while they move: no filter on the pictures, and no blurred shadow, just solid rings.
- **Cheaper page watching.**
  - The story is read again only when the story or the speech box changed, not on every change to the page.
  - A box that is not drawn yet is looked at again only when something opens, or in the slow pass, so moving portraits never force a layout.
  - Measured with portraits re-ordered every frame: about 0.7 ms a frame.

### 14.4 v0.7.3: grafted wood, drawn wounds, gliding colours, depth

- **Grafts** (`graft()` and `exitIndex()` in `ink.mjs`).
  - Before, a branch began as a full-width, flat-ended shape at its parent's centre line, and the join showed as the parent's outline cut straight across it.
  - Now, once the parent is drawn, each branch gets a collar over the join. The collar starts just inside the parent's edge, so it covers the seam and not the parent's grain, and flares wide to meet it. Two grain lines run across the join, and the branch's outline grows out of nothing where it leaves the parent's edge.
  - The great arches lie over their trunks, so they skip their outline and body inside the trunk (`drawLimb` `from` and `bodyFrom`) and take a graft too.
- **Moss** is drawn before its limb, starting inside it, so the strands come out from under the limb's edge, as hanging moss does, with no join to hide.
- **Trees on the ground.** Far trees stood at 0.78H on a ground at 0.8H ± 14, and middle trees at 0.88H above the near ground, so where the ground dipped, their feet hung in the air. Each now roots below the lowest dip of the ground in front of it.
- **Parallax.** The wood is in three depths: far, middle and near. Each hangs from a still bone with a parallax factor `par` (0.22, 0.5 and 1), and each depth's ground moves with its trees.
  - The pointer slides the depths by up to `PAR` (16) px times `par` across, and less up and down, eased each frame toward the pointer.
  - The wood leans away from the pointer, as if seen from there. It is off with reduced motion.
- **Wounds, drawn** (`wounds()` in `art.mjs`, bundled with the forest generator).
  - One strip a side, in four levels that come in one after another as health falls below 85% (a little sooner while bleeding). There is no pulse.
  - The marks: inked blots with broken rims, dark hearts and a wet glint; drips that run and bead; flecks; and, from the second level, claw scratches.
  - They are drawn once, the first time they are needed, at the screen's height. The right strip is mirrored. As before, only this player's own character counts.
- **Colours glide.** The colour names are registered (`@property … syntax "<color>"`), so the browser can blend them; they change over the same FADE (2.2 s) as the wood.
  - When the wood is being redrawn, the screen waits for it (at most 4 s) and starts its change in the same moment the new wood starts to come in, so both glide together. Measured: they start together and finish together.
  - The framed pictures (frame, twig, divider) cannot blend, so they swap halfway, when the old and new colours are closest.

### 14.5 v0.7.4: moss that belongs to its branch, quieter wounds, honest nav underline

- **Moss** (`hangMoss`): no more clump. It finds a near-level stretch of the limb (30–110 px), and hangs a thin curtain of strands from the limb's real lower edge, tucked just inside it so they grow out of the wood. Strand length follows a sine envelope across the stretch, with a few forks. One sway bone per clump pivots at the middle of the stretch.
- **Wounds** (`wounds()`): soft, not scratched. Small spline-blob blots in layered washes (.22 / .4 / .85 and a .6 heart), a broken thin rim, a wet glint, one or two curving drips ending in a bead, and loose flecks. Blots are spread down the screen edge instead of banked together. In game the strongest level is capped at 0.6 alpha. v0.7.5 cut the blots by 40% (1, 1, 2, 2 per level: six a side at worst, was ten) and the flecks likewise.
- **Panel buttons** (Character, Journal, Settings, Map): Voyage marks the open panel by painting that button's background white. Our theme hid that background, so the old underline stuck to whichever button was marked first. Now the button background is clipped to the text, and `markOpen()` reads Voyage's real background on every mutation and click (at 0, 120 and 450 ms). It sets `data-ftf-open` only on the open button, so the underline follows the open panel and goes away when all panels are closed.

### 14.6 v0.7.6: fourth live test (inventory, traits, portraits)

- **Portrait health slots**: parents are marked before children, so a bar's grey slot was already marked `slate` (the card's own colour) when its fill was found, and the empty part vanished. The fill now always claims its slot as `track`; portrait tracks are near-black with a faint hatch and an inner rim (the card clips anything drawn outside).
- **Trait modifiers** (`evenSiblings`): when Voyage paints one tag in a row differently or too faintly for the module to see (the first modifier), it takes its boxed siblings' mark, and their border, corners and padding if it had none.
- **Filter rows** (`findRows`, `markRows`): three or more short buttons side by side in a panel are a filter row. Like the panel buttons, Voyage's colours are kept but clipped to the letters. The chosen filter is the one whose colours differ from the others' (or that says it is chosen: `aria-selected` and the like). It is read after every click and change (except streamed story words), and gets the accent underline and a soft wash.
- **Hover grey** (`onOver`, `hoverGrey`): Voyage greys an item, trait, skill or ability only while the pointer is over it, so the first marking never saw the grey. Under the pointer in a panel, anything that turns grey and is unmarked is marked `data-ftf-hov`. It takes the scene's tint on hover and stays clear otherwise.
- **Portrait tops** (`fitPortraits`): the fixed 9px padding sat on the wrong box in the live page. The slow pass now walks up from a portrait to the box that clips it and gives that box exactly as much room above as the arch and its rings need.

### 14.7 v0.7.7: portraits, again

`fitPortraits` (0.7.6) is gone. The portrait card is positioned absolutely, so the padding it added never moved the card. Every pass saw the same gap and added more, and the player's own portrait grew without end. The rings round each arch now sit inside the card instead: a `::after` overlay with inset rings over the picture. Nothing reaches above the card's own box, so the row that clips at the portraits' tops cannot cut them, whatever box does the clipping.

### 14.8 v0.7.8: the first modifier, boxed for real

0.7.6's `evenSiblings` only looked beside tags the module itself had marked `slate` or `line`, and never beside buttons. In the live page the first modifier stayed plain. `evenTags` replaces it and goes by what is drawn. For every row in a panel that holds two or more boxed tags (any background, border or image, whoever painted it), each plain short tag on the same line is given the boxed tag's computed look inline: background, borders, corners, padding and shadow. That covers a plain tag beside them, a tag in a wrapper, and a plain tag just before the boxes' own group. The same-line rule keeps headings above rows of boxed buttons plain, and filter rows are found first so they are never taken for tags.

### 14.9 v0.7.9: the side panels stay solid

The map and chat panels went see-through. The 0.7.6 hover fix (`hoverGrey`) walked up from whatever was under the pointer and took any grey box it met for a card that greys on hover, including the grey lining that *is* a panel's background, which it then kept clear. Now it only tints a box the module saw clear at rest (`firstBg`, kept when each element is first seen) and that turns grey under the pointer, and a marked box always wins over the hover rule. Also:

- a floating box first marked while it was still opening (too small to read as a panel) is looked at again until it has grown (`promotePanels`);
- a dialog that paints nothing itself has its full-size grey lining made the panel, rather than cleared.

### 14.10 v0.8.0: seamless joins; the wood made cheap

**Joins** (`joinFade` in ink.mjs). A branch's body and collar used to start at a cut across its parent, and the parent's grain stopped dead along that line. Now they start at the parent's centre line, under a mask that is opaque everywhere except over the parent's body. There it fades from clear (round the branch's root) to opaque (at the parent's edge), so the parent's grain fades away under the branch. Outside the parent the branch is simply itself, so nothing ghostly pokes out beside it. The collar's swell now sits just past the edge. This is used for the trees' own limbs and for the great arches.

**Speed.** Measured in headless Chrome (software canvas) on the preview, against 0.7.8:

| | 0.7.8 | 0.8.0 |
|---|---|---|
| main thread busy, at rest (wood swaying) | 59% | 21–25% |
| long tasks while a new wood comes in | 29, up to 111 ms | 9, about 55 ms |
| SVG text decoded per new wood | 85 MB (with the joins' masks) | 1.7 MB |
| short-lived DOM nodes per new wood | ~414,000 | ~16,000 |

- `Ink.rig()` gives each layer only the definitions it uses. Every layer used to carry all of them, which grew to 40,000 masks once each join had one.
- The layers are drawn into a few depth groups (`woodGroups`): the sky, far, middle and near trees, each taking the still layers (fog, light) that follow it. Each group picture is redrawn only when its time is up (near every 90 ms, middle 180, far 270) at its own sharpness (1, 0.75, 0.55), and darkened once as it is drawn (`source-atop`, the same as a wash over the whole). Each frame then lays four pictures down, slid by the pointer. That is 4 blits instead of 157 turned layers covering about 11 screens.
- Frames: 11 a second when only the sway moves, 25 while the pointer slides the wood or a new wood fades in. The outgoing wood holds still while it fades. The wood is drawn at 1× (it was 1.5×); it is dimmed and behind everything.
- A new wood is rasterised one layer per task, each at its group's size, yielding between them.
- Page side: status-tag hit tests run once a frame at most and only when there are tags; the hover check runs once per element entered, twice.

### 14.11 v0.8.1: no stutter at the story's edge

Scrolling boxes used to brighten their scrollbar on `:hover`. The story is one such box, so each time the pointer went in or out, the whole story was restyled and repainted. Over 40 crossings that was about 160 ms of style and paint, in bursts. The scrollbar now keeps one faint colour (a little stronger than the old resting one), and the same crossings cost about nothing.

### 14.12 v0.8.2: no stutter on clicks and hovers

`promotePanels` (0.7.9) read each floating box's own colour by taking the module's mark off, reading the colour and putting the mark back. Each of those made the browser restyle the whole page, once per floating box, after every page change. A click, or a part of Voyage that flips a state on hover, set it off. Measured on the replica with 14 clicks and a sweep of the pointer over the screen:

| | 0.8.1 | 0.8.2 |
|---|---|---|
| style recalculation | 5,394 ms (481 times) | 30 ms (172 times) |
| long tasks | 57, up to 162 ms | none |

- **Floating boxes:** `promotePanels` uses the colour kept when each box was first seen (`firstBg`), and looks again only when the box's size has changed.
- **Next frame:** only new things are marked at once, in the observer, so a popup never shows in Voyage's colours. Everything else waits for one gathered look in the next frame, before it is painted (`soon`): parts that showed, which panel and filter are chosen, boxes grown into panels. The same part is looked through again at most every 300 ms.
- **Idle:** the full look over the page waits for an idle moment (`requestIdleCallback`).

### 14.13 v0.9.0: modifiers, the card hand, character creation

**Modifiers.** Every modifier in the side panel and its popups gets the module's own tag, whatever Voyage drew. That covers a row with only one boxed tag beside a plain one, which `evenTags` (it needs two boxes to copy from) missed.
- **What counts:** text like `Strength (+5)`, `Mana (-10%)` or `+2 Stealth` (`MOD_RE`), 48 characters or fewer.
- **Which element:** the outermost element that holds just that text, so Voyage's own box inside it is hidden.
- **Marks:** `data-ftf-mod` = `pos` (a gain, green left bar) or `neg` (a loss, red). Plain notes on the same line (`Resists Shadow`) get `n`, the same box with no colour.
- **Scope:** the side panel, panels, dialogs and tooltips. Never the story.

**The card hand** (`uses` gains `line` and `files`). The design is §2.1.
- `gameStart` calls `line.hold(true)`. A typed action comes to `line`, which calls `line.keep(120 s)` and opens the window with the hand fanned out.
- **Controls:** click or press 1–5 to choose a card, Enter or a double-click to play it, Escape or **No card** to send the action unchanged.
- **Timer:** after 60 s (`handSeconds` in words.json) the action goes out unchanged. So does any error, the window being closed, or `lineGone`.
- **The tag:** a played card is added to the end of the action, e.g. `[Card: Kindle. Benefit: Light: fireflies, a spark, glowmoss. Cost: The light carries. Something sees it. Spend 1 morale.]`.
- **Deck, hand and discard:** kept in the save's file `cards-state.json`.
- **Hand size:** set by morale (5 / 4 / 3 / 2). The hand is drawn back up after each turn, and the discard is shuffled in when the deck runs out.
- **Camp** shuffles the discard back in and heals **Old Wound**. A new bleeding condition deals Old Wound into the deck.
- **Switches:** world setting `cards` (default true); side-panel button **Cards: on/off** (a player setting). The side panel lists the hand and the piles.
- **The card art** is in `cards.json` (deck plus pictures, 0.6 MB), read only when the first hand is dealt.
- **The frame** is new: `vines()` in `inktool/cards.mjs`. Two vines start from opposite corners and braid where they meet. They are drawn with the wood's own `drawLimb`. Tendrils are grafted on with `joinFade` and coil. Ivy leaves lie along the vines, and each vine's tip coils inward.
- **The background:** the card's colour fills it to the vines' outer edge (`.ftf-cbg`, inset 2 px, radius 20 px to match the vines' corners). No gap shows under the frame.

**World rule for the cards.** A module cannot change world instructions, so the world maker pastes this into the world's AI instructions:
> When a player's action ends with a tag `[Card: Name. Benefit: … Cost: … Spend N morale.]`, the player chose that card. Apply both halves: give the benefit to this action's check and outcome, and show the cost in the story this turn, never skipping it. If it says to spend morale, lower that character's morale by that much. Do not repeat the tag in the story.

**Character creation** (`lobby` moment, `lobby.css`). The creation screen has not been mapped, so the touch is light and found by size and colour:
- the dusk palette on Voyage's colour names;
- the old letters;
- the wood drawn behind the page;
- full-page dark backdrops made see-through (`data-ftf-lbg`);
- large dark boxes as slates (`data-ftf-lpanel`);
- Voyage's accent button in the scene's accent (`data-ftf-laccent`);
- inked buttons and fields.

Colours are read before a mark is set: a computed style is live. `gameStart` takes all of it away before the game's own look goes on. A screen map of the creation page (`tools/voyage-dom-map.js`) would let it be styled properly.

### 14.14 v0.10.0: cards from the inventory, a smooth wood, a new creation look each time

**The card hand of 0.9.0 is gone** (no held-action window, no deck file; `files` dropped from `uses`).

**How cards work now.**
- **What is a card:** any item in the player's inventory whose name says "card" (`Kindle Card`, `Card of the Hidden Path`, `Card: Old Wound`).
- **Reading the inventory:** `itemsOf` reads the character after every turn, whatever shape the save keeps items in: lists, objects keyed by name, or type ids looked up in `itemTypes`. The first read logs what it found.
- **A card's look:** a name matching one of the module's own cards (`cards.json`) gets its picture and two sides. Any other card gets its suit mark (guessed from its words) and the item's description.
- **The Cards button:** added beside Abilities, Skills and Items, with Voyage's own button classes and a count. It is put back if Voyage redraws the bar (checked every 1.5 s).
- **The tray:** the button opens a tray just above the action box, inside the story's footer, so the story moves up and stays at its newest lines. The tray holds the cards in the vine frame.
- **Laying a card:** clicking a card lays it on the next action. The action box glows and wears a tab with the card's name. Clicking the card again takes it back.
- **On send:** `line` (held only while cards are on) adds `[Card: <item name> — <what it does>]` to the action. Then the card is cleared.
- **In the story:** the tag shows as an inked card chip (`tagPass`). On hover, its note shows the card itself and its effect.

**World rule** (in the world's AI instructions):
> When a player's action ends with a tag `[Card: Name — effect]`, the player played that card from their inventory. Apply its effect to this action and show it in the story. Do not repeat the tag in the story.

If cards should be used up when played, add: *Then remove that card item from the character's inventory.*

**The wood, smooth.**
- Each depth group is now its own canvas in the page, inside a `div.ftf-wood`. The browser lays the groups together and slides them for the parallax (`translate3d`), so no picture is copied by script each frame.
- A new wood fades in by its group box's opacity.
- Weather (motes, rain, eyes, blood at the edges) is drawn on one canvas over the groups.
- Frames run at about 30 a second, up from 11. The near group is redrawn every frame, the middle every 60 ms and the far every 95 ms (they were 90, 180 and 270).
- Script time with the wood at rest (preview, headless): 101 ms in 5 s, down from 1438 ms. On the clicks-and-hover run: script 313 ms, down from about 2300 ms.

**Character creation, in the game's style, a new scene each visit.**
- **Scene:** each visit picks a palette other than the last one (kept in the player's settings) and a wood that fits it.
- **Choices** (scenarios, classes; found as clickable boxes with words in them): the side panel's slate, with the frame's room kept on every one. The chosen one gets the lashed-branch frame and its name in the accent. Which one is chosen is read from Voyage's accent edge or title after each click, with the module's look lifted for that moment.
- **Portraits:** the game's arched cards; empty seats are dark with a stitched edge.
- **Progress line:** the accent on a black thread.
- **Buttons:** inked tags. Only the way forward keeps the accent; Back is plain, as in the game.
- **Letters:** the game's own throughout.

### 14.15 Version 0.11.0: fanned hand, inventory from entities, card giver

- **Hand.** The tray box and its headings are gone. Cards sit in a radial fan above the Abilities/Skills/Items bar, rotating about a pivot 560 px below them (step up to 7.5°). Opening flies each card out of the Cards button with a 45 ms stagger; closing flies them back in reverse and removes the tray.
- **Rearrange.** Press and move a card more than 6 px to drag it; the hand reorders live by the nearest arc position, and the order is saved in the module's settings (`cardOrder`). A short press still readies the card for the next action.
- **Inventory.** Cards come from `entities.inventoryItem` (the same place the Voyage state editor shows), filtered to items whose owner key names the player's character. If nothing is found there it falls back to the old walk of the character.
- **Card giver.** The side panel's "Give me cards" button opens a window listing every deck card plus a form for a custom one. Giving copies one of the player's own inventory items, renames it, and writes it back with `save.edit` (a new permission in 0.11.0).

### 14.16 Version 0.11.1: character creation fixes

- **Icons.** Voyage draws icons with the VoyageIcons font through the class `font_icons` (underscore). The letter rules now leave it alone (lobby and game), and any leaf whose text is an icon word (`_checkmark`, `circle_question`) is marked `data-ftf-licon` and kept in that font.
- **Choice names.** The name of a choice is the first real text in it (`data-ftf-ltitle`), not its whole first child, so descriptions keep their own size.
- **No flash.** New parts of the form are marked in the MutationObserver callback, before they are painted; the full pass still runs 250 ms later.
- **Overlays.** Only the first full-page backdrop lets the wood through; a full-page box laid over it later (the race list, the summary) is solid (`data-ftf-lveil`).
- **More of the form.** Smaller dark boxes become slates (`lrow`); the picked half of a two-way switch is the accent (`lpick`, re-read after clicks); switches are restyled; choices with a picture but few words (starting locations) are choices; modifiers ("Dexterity +2") get the game's coloured boxes.

### 14.17 Version 0.11.2: no see-through, no flash

- **Layers.** A full-page layer lets the wood through only when nothing of the page is painted behind it (no shown earlier sibling of it or of its boxes covers a fifth of it). Any full-page layer over content, translucent ones too, is solid (`lveil`). Choices, panels, rows and buttons are fully opaque.
- **Flash.** The observer also watches `class`, `style`, `hidden`, `aria-hidden` and `data-state`, so a step shown by a change of class is dressed before its first paint; for 20 frames after any change, unmarked elements are looked at again each frame (only `:not([data-ftf-lmark])`, so it is cheap), for parts still opening.

### 14.18 Version 0.11.3: a stop in character creation waits

- If Voyage+ sends `stop` while the creation look is on, the teardown waits 1.5 s; a `lobby` in that time cancels it, so the look (and its scene) stays with no flash. The log notes each lobby moment and any such stop.
- `voyage/tools/creator-probe.js`: a read-only console script for the creation page. It lists the full-page layers, then records a step change frame by frame (what shows without the module's marks, animations, Voyage's DOM changes, the module's own root attributes and style sheets) and copies the report.

### 14.19 Version 0.11.4: from the first probe report

The real creator (probe report): `[data-testid="voyage-new-game-setup"]` > a second full-size backdrop > header (portraits, progress line) + a box of step panels (`[data-voyage-new-game-panel="invite|gameModes|story|playerStoryStart|storyLocation|character|review|description"]`, all absolute, the inactive ones slid off to the side) + the footer buttons; then an absolute `z-100` layer holding a dimmer (`bg-black/45`, pointer-events none, opacity 0 until used) and a sheet parked below the screen (`translateY`), which slides up for the race and class lists and the review.

- The sheet was marked while still below the screen, with nothing behind it, so it became a see-through backdrop. Now a full-page layer inside any absolute or fixed box under the page's backdrop is solid (`lveil`), whatever is behind it when it is first seen.
- Full-page layers that take no clicks or are less than 60% opaque (the dimmer) are left as Voyage drew them (0.11.2 had made the dimmer solid, a likely flash when it fades in).
- A wrapper with no size of its own (holding a fixed page) now counts as content behind a layer.
- Voyage reuses the full-width Next button as Back when the second button appears; the accent is taken off any button whose words become Back.

### 14.20 0.11.5: the flash between steps, and dimmed choices

The creator probe (on 0.11.4, picking a race) showed no part without the module's look in any frame, but it
showed every choice card in a background-colour and shadow transition after each click, its colour passing
through Voyage's own grey for about a second. The cause was the module itself: to find the chosen card,
`lobbySel` lifted its marks off every card, read Voyage's style, and put them back, four times per click, and
Voyage's own transitions turned each lift into a visible fade.

- `lobbyRaw(els, attrs, read)` now does every such read. It marks the parts `data-ftf-lraw` first, which holds
  all transitions off on them and inside them, so the lift is never painted.
- Choices that carry their own state (`data-selected`, `aria-pressed`, `aria-checked`, `aria-selected`,
  `data-state`) are taken at their word and are not lifted at all. The real creator's cards all do.
- The segmented-control read (`lobbyPick`) goes through the same helper.

The probe also showed Voyage dims the other choices to opacity 0.4 once the pick is full (race cards, and
the portrait pictures). With the module's backdrop behind them the page showed through: the see-through
boxes. A dimmed choice is now marked `data-ftf-ldim` and darkened with a filter instead, at full opacity.
The observer also watches `data-selected` and `aria-pressed`.

### 14.21 0.11.6: picks in the character sheet dressed before they are painted

Seen with the creator probe on the character sheet (race cards and portraits). When a choice was clicked,
Voyage marked it picked and faded the others to 40% at once. The module only noticed on its click timers.
So for a frame or more the new pick wore the old dress, and the unpicked cards showed see-through before
they were darkened. Now:
- a change to a choice or a portrait is read inside the page watcher, which runs before the browser paints;
- the picked look also follows Voyage's own state (`data-selected`, `aria-pressed`, ...) directly in CSS;
- choices and portrait images are kept at full opacity all the time (`data-ftf-lsolid`), lifted only while
  Voyage's own opacity is read;
- the darkening of unpicked choices is instant, with no fade.

### 14.22 0.11.7: entry names with a bonus are not modifier tags
An ability, skill, trait or item whose name ends in one bonus ("Answer The Oath (+10)") matched the modifier
pattern, so its name, and sometimes the whole list row, got the green modifier box. A modifier is now not
boxed when it holds a button, is 48 px or taller, or sits in a one-line row (up to four boxes out, under
72 px) that has a button of its own: the entry's open arrow or its + button. `evenTags` no longer takes
buttons as the tags whose look it copies, and it skips the same entry names.

### 14.23 0.11.8: the inventory as Voyage+ really shows it
Read from the Voyage+ 1.0.2 source (its save adapter, its own engine and its D&D module, deobfuscated) and the
module reference r5:
- **A module never sees `entities`.** Voyage+ turns a V38 save (one `entities` store of id -> components) into
  sections keyed by name: `characters['Bramble']`, `npcs[...]`, `parties[id]`, `itemTypes['Kindle Card']`,
  `locations`, `traits`, ... Asking `save.read(['entities'])` gets nothing, which is why 0.10–0.11.7 found no
  inventory to add to. (The State editor module is Voyage+'s own raw view, not what a module gets.)
- **Items:** `characters[me].inventory` is a map of item id -> the item: `{name, description, quantity, uuid,
  definitionId, equippedSlot, slot, category, ...}`, or `true` where the item could not be found.
- **Adding an item** (as the D&D module does): `save.edit(['characters'], [{op:'set', path:['characters', me,
  'inventory', KEY], value: ITEM}])`. Here KEY is 8 characters of `A-Za-z0-9_-`, which Voyage+ keeps as the
  item's id. ITEM is a copy of the world's item type of that name (its `id` taken out, and `uuid` set to KEY).
  Voyage+ links it to the definition by its `definitionId` or its name. One more of an item carried already:
  set its `quantity`, with `expect` as the old value. Voyage+'s own engine and the D&D module only give items the
  world defines ("the world has no item called X").
- **Removing:** `{op:'remove', path:['characters', me, 'inventory', KEY]}`, or lower `quantity`.
- **Who I am:** `T.me()` gives the key of the player's character in `characters`.

The card giver now gives one more of a card already carried. Otherwise it copies the world's item type of that
name or, failing that, any card item type the world defines, renamed. As a last resort it writes a plain item
and logs that the world should define card item types. **For the world:** add an item type for each deck card
("Kindle Card", "Reckless Lunge Card", ...; category Card) so given cards link to a definition.

### 14.24 0.11.9: new cards carry what Voyage requires

Voyage checks every `InventoryItem` it is given: `category` must be a string and `bonuses` an array (of `{type: resource|stat|attribute|skill, variable, value}`). 0.11.8 wrote a plain card with neither, and Voyage refused the edit ("category: Expecting string … bonuses: Expecting Array").

`giveCard` now always writes both:

- A card that is one of the world's item types is copied from that type; a missing `category` or `bonuses` is still filled in.
- Any other card is written as `{name, description, category, bonuses: [], quantity: 1, uuid}`. It no longer copies another card type's fields (its image, bonuses or tier would be wrong).
- Its category is, in order: the category of a card item type or carried card; else the first of Card, Cards, Consumable, Readable, Trinket, Tool, Misc, Miscellaneous, Item found in `itemSettings.itemCategories`; else the last listed category; else "Card". A category the world does not list only draws a warning from Voyage.

Best for the world: add a `Card` entry to `itemSettings.itemCategories`, and an item type per card (`"category": "Card", "bonuses": []`), so cards are named, described and pictured by the world itself.

The preview's mock now refuses an inventory item without these fields, as Voyage does.

### 14.25 0.11.10: playing cards, and holding the hand

- **A played card is spent.** When an action goes out with a card on it, the hand stops showing that card at once. When the turn is over (not while Voyage is writing the turn), one is taken from the inventory: its quantity goes down by one, or the item is removed at one.
- **Every play is laid on.** The hold on typed actions is asked for again at every turn's end and whenever a card is readied, in case Voyage+ let it go. The tag is always closed (`]`), however long the card's text. A tag that Voyage draws across several pieces of text (a word in italics in the card's effect) still becomes a chip, where the tag stood. The log says `line: played <card>` for each play, and says so when a ready card was not laid on.
- **Every card can be taken.** The slots all lie in the middle of the hand and only their arms turn, so the last slot caught every press in the middle. Now the card itself, as drawn, takes the press. The card under the pointer comes to the front, and the fan is wider for small hands (up to 10.5° between cards).
- **Dragging is steady.** The card stays where it was taken from the pointer, and no longer jumps when the others move round it. It is drawn once a frame, and it changes place only once it is past the middle between two places.

### 14.26 0.11.11: an entry's name and its one bonus are not one tag

In the Items and traits lists, an entry whose row is itself the button that opens it (name, one bonus under it, a chevron) read as one modifier: "Ring Of Faith divine channeling (+1)" matches the modifier pattern, and the 0.11.7 test looked only for buttons inside or beside the row, never for the row being one. Now a candidate is not a tag when:

- it holds a smaller modifier of its own ("divine channeling (+1)"). That one is boxed instead, even when it was drawn before its row.
- or its pieces of text lie in different blocks on different lines (a name heading over its bonus). One piece that wraps, or a bold name and its bonus in one block, is still one tag.

A bonus written as bare text beside the name in the same box is left plain: wrapping Voyage's own text in a box of ours could break its redraws.

The names of entries in the left panel (`voyage-heading` there) are 17px, down from 22px; the panel's own title, beside its close button, stays at 22px.

### 14.27 0.11.12: a lone bonus is as wide as its words

A bonus that stands alone under an entry's name ("Sword (+5)" under "Sword Specialty") is often a full-width block in Voyage's layout (a column, a grid cell, a `w-full` box), so its tag was stretched across the row. Every modifier tag, in the game and the lobby, now has `width: fit-content` (at most the row's width) and does not grow in a row.

### 14.28 0.12.0: the forest of rooms

**Authoring the world.**

- **Forest realms.** A realm named `The Forest` followed by its biomes in brackets: `The Forest (Swamp, Ruins)`, `The Forest (Meadow)`. Biomes: Swamp, Ruins, Meadow, Woodland, Deadwood, Blighted, Bramblewood, Ancient. With no brackets, all eight are used. Give each forest realm at least one region with one location: the room the party arrives in.
- **The tile realm.** A realm named `Forest Tiles` (keep it `initialKnown: false`, so players never reach it). Each of its regions is one room, with exactly one location (the room's single place; give it an area for the party to stand in). The region's **row** is its biome: y 0 Swamp, y 1 Ruins, y 2 Meadow, y 3 Woodland, y 4 Deadwood, y 5 Blighted, y 6 Bramblewood, y 7 Ancient. A row may go up (+y) or down (−y): only the distance from row 0 counts. Other rows can be named in the module's world setting `biomeRows`, e.g. `{"8": "Fungal"}`.
- **Chance.** A region whose description says `Chance: 40%` (or `40% chance`) is used only if a roll of 40 in 100 comes up. While it is in the forest, its description is shown without that phrase.
- **World settings** (in the trait's module config, all optional): `forestRealm` ("The Forest"), `tileRealm` ("Forest Tiles"), `biomeRows`, `forestLoops` (0.2: the chance of each extra path that makes a loop; 0 makes a tree), `forestEvents` and `forestEventKinds` (see 14.29), `forestTiles` (true; false turns the system off).

**What happens.**

- **Entering.** At the end of the turn in which the party's realm becomes a forest realm, the module rolls the chances of the tiles of that realm's biomes, and moves the tiles that pass into the forest realm, round the room the party is in. The rooms the realm already had stay where they are.
  - Each biome is grown as one patch. A free cell is weighted by how many cells of its own biome touch it, and only cells touching the patch are used while any are free, so a patch stays in one piece and grows round. Each new patch starts beside the one before, so biomes lie side by side.
  - The rooms are joined by paths: a spanning tree with random weights, paths inside a biome first (Kruskal's algorithm), so every room can be reached. Then each left-over neighbour pair gets a path with chance `forestLoops` (less across biomes), to make loops.
  - The room the party is in, and the rooms a path from it leads to, are known on Voyage's map; the rest are fog until a path from a room the party stands in leads to them.
  - `locationSettings.newRegionGenerationEnabled` is set to false, and its old value kept.
  - Each room's location gets a last line, `[Paths from here: north to …; east to … . The forest is closed every other way.]`, which every player sees under Map → Location and the narrator reads.
  - The forest's state is kept in the host character's `vp["wampus1.forestAmbience"].forest`, so a saved game resumes it.
- **While inside** (at the end of each turn):
  - In the wilderness of a room's region, or at another location of it, the party is put in that room's location (its first area) if a path leads there from the room it was in; otherwise it is put back in that room.
  - In a room with no path from the last one, it is put back.
  - The next action is told where the party is (`[Forest: the party is in … Paths from here: …]`).
- **Actions.** Typed actions are held while in the forest. An action that sets out (a movement word) or names a room is given a `[Forest: …]` note: the path it takes, or that no path leads that way and the party stays. It shows in the story as a small "Paths" / "No path" chip; its full text is shown on hover.
- **Display.** The side panel shows the forest's biomes, the room and its paths. **Forest map** opens a window with the rooms seen (named and coloured by biome), the rooms a path leads to (?), the paths between them, and the room the party is in.
- **Leaving.** At the end of the turn in which the party's realm is no longer that forest realm, every tile goes back to its place in the tile realm (realm, x, y, `initialKnown`, its description with the chance), the path lines are taken off, and `newRegionGenerationEnabled` gets its old value back. The next visit makes a new forest.

**Not checked in a live game:** that Voyage accepts regions moved between realms during play and redraws its map; that `locationSettings` can be changed by a module; and that a party moved by the module lands where the next narration expects. The log says what was done at each step (`forest: …`).

### 14.29 0.13.0: events in rooms, and trails from trigger variables

**Events.**

- **Premade.** A tile region can hold an event on a line of its own, in its hidden info (players never read it) or its description: `Event: A bell rings in the empty chapel and a robed figure steps out of the moss.` A chance can go with it: `Event 30%: …` or `Event (30%): …`. Several event lines may be given; each is rolled, and one of those that come up is the room's event. While the tile is in the forest, the event lines (and the `Chance:` phrase) are taken out of its text, so the narrator does not read them early; they go back when the party leaves.
- **Random.** A room with no premade event gets a random one with chance `forestEvents` (0.25). The kinds, by weight: combat 3, point of interest 3, loot 2, hazard 1, stranger 1. Each is a short instruction to the narrator (e.g. combat: "Something hostile that belongs in this part of the forest is here and attacks or bars the way. Begin a fight."). The world setting `forestEventKinds` changes them: `{"loot": {"weight": 4}, "shrine": {"weight": 2, "text": "…"}, "stranger": 0}` (0 or false removes a kind). The room the party starts in never gets a random event.
- **How the narrator is told (0.13.1).** The event is written into the hidden info (`Secrets`) of the room's location, which players never see and the narrator reads while the party is in that room: `[Forest event (narrator only): when the party comes into this room, this happens: … Do not hint at it before the party arrives.]`. It stays there while the party is in the room, so an event that takes several turns (a fight) keeps its guidance.
- **Played.** Once the party has been in the room at the end of a turn and then moves on, the line becomes `[Forest event, played: this already happened here, keep to it: …]`, so a later visit stays consistent and the event does not happen again. Leaving the forest takes the line off.
- **The action note (0.13.0's way)** is now off by default. The world setting `forestEventNote: true` turns it back on: an action setting out for a room with an event then also carries `Event in B (as the party arrives): …` in its `[Forest: …]` note, which reaches the narrator in the arrival turn for certain. The story chip never shows it.
- **Not checked in a live game:** whether the narrator reads the new room's hidden info in the very turn the party arrives, or from the turn after. If events come a turn late, turn on `forestEventNote`.

**Trails: `dungeon_length` and `dungeon_paths`.**

- These are trigger variables: values the world's triggers write with `write-number` effects (or `storage.dungeon_length = 6` in a trigger script). Voyage keeps them on the party, in `triggerWritable`; the module reads `parties[party].triggerWritable.dungeon_length` and `.dungeon_paths` when the party enters a forest. A number or a number in a string is accepted; 0 or missing means unset.
- When either is set, the forest is made as trails instead of biome patches: `dungeon_paths` trails, each `dungeon_length` rooms long, out from the room the party came in by (that room is not counted). Missing `dungeon_paths` counts as 1; missing `dungeon_length` shares all the tiles that came up between the trails.
  - The tiles are laid in biome order, so a trail keeps to one biome as long as it can.
  - Each step goes to a free neighbour cell, weighted to go outward and to keep away from other trails (and from itself). A trail with no free cell beside it branches off a room it has made already.
  - Each trail ends in a dead end. Trails are not joined, except where two trails touch: then that pair gets a path with chance `forestLoops` × 0.5. Rooms the forest realm already had are joined by the fewest paths needed.
  - If fewer tiles come up than `dungeon_paths × dungeon_length`, the trails are shortened evenly and the log says so; tiles beyond the trails are left in the tile realm.
- When neither is set, the forest is made as before (biome patches, `forestLoops`).
- The variables are read once, when the forest is made; changing them inside the forest takes effect on the next visit.

**Checked against Voyage, V+ and the wiki (December 2026).**

- Trigger variables: the wiki's Triggers page calls trigger storage `triggerWritable`; V+'s own D&D module reads and writes `parties[party].triggerWritable`, so that is where the module looks.
- A `story` effect from a trigger is the official way to give the narrator an instruction, and an `action-text` condition would put it in the planning phase, before the story. But only V+ itself makes runtime triggers (its `vp_move` trigger), so a module cannot rely on that; the action note is the route used.
- A party moved by a module goes through V+'s `vp_move` trigger (a state-phase trigger with `game-tick > 0`), so the move lands with Voyage's next turn, not at once.

