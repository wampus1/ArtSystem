# AI Game Toolkit

Tools for **AI agents that make games**: pixel art, 3D models, and a 3D engine. An agent such as Claude uses them over MCP or from the command line. It writes everything as text, and the tools answer in words, measurements and pictures. (v0.68, formerly called *ArtSystem*.)

<img src="examples/engine/mechanics.png" width="800" alt="Four small test games: a stone room seen from above, a stream running through dug ground, a desert canyon, and a large ball with things stuck to it">

*Four test games made with it. Models, world and rules are all text files.*

It is built for an AI, not for a person at a keyboard: there is no editor to click in. It has no templates and no ready-made characters, levels or games, so an agent does not get pulled toward a given style.

## What it does

### Pixel art

An agent describes a thing by its parts and how they relate ("the hat sits on the head", "the lamp is the lightest thing") and the engine sets the pixels: light, shading, outline and palette. It then measures the result and lists what to repair.

- **Creatures, people and items** from 16 to 256 px, posed and animated, seen from any side
- **Character portraits** with moods, talking and blinking
- **Rooms, buildings and scenes**, with furniture placed by relation instead of coordinates
- **Effects** such as fire, smoke, sparks and rain
- **Export** as PNG, GIF, sprite sheets, or files for Godot, Unity, Phaser, PixiJS, Aseprite and Tiled

<img src="examples/sculpt/creatures-64.png" width="400" alt="A dragon, a knight, an archer, a troll, a rock golem and a wolf as pixel sprites"> <img src="examples/portrait/small.png" width="330" alt="Twelve pixel-art character portraits">

<img src="examples/places/mill.png" width="330" alt="A half-timbered watermill on a floating piece of land"> <img src="examples/sculpt/items.png" width="400" alt="Hats, helmets, clothes, bags and tools as pixel art">

### 3D models

The same creatures, people and buildings export as `.glb` files with a skeleton, animation clips, lamps and collision. A three.js runtime draws them as pixel art that stays still while the camera moves.

<img src="examples/ink/people-game.png" width="640" alt="Five characters standing in a 3D world, drawn in pixels">

### A 3D engine for whole games

A game is a folder of text: `game.js`, the sources of its models, and scripts that play it. It runs in any browser with WebGL2.

- **World:** terrain, caves, water, generated rooms, worlds larger than what is loaded at once
- **Things and people:** physics, ropes and hinges, characters that find their way, sight and hearing, and decide what matters most to them
- **Getting about:** vehicles, mounts, ladders, ledges, swimming, roads and rails, wind and gravity
- **Rules:** effects, stats, mana and abilities; things that break into real pieces
- **Around it:** panels, menus, saves, settings, cutscenes, sound and music, languages, several players over a network
- **Views:** first person, third person, from above, from the side, or a mouse-driven board; cameras that take over, mirrors, screens and portals

### Testing without a screen

An agent can't watch a game run, so the tools tell it what happened:

| Tool | What it answers |
|---|---|
| `game_play` | Plays the game from a script, without a browser, and says what happened. Also measures pacing, and which player actions get no response |
| `game_look` | Pictures of any moment, each one also with every object outlined, numbered and named |
| `game_check` | Errors, floating or unreachable things, missing files, failing tests, and what is not finished yet |
| `game_solve` | Whether a puzzle or level can be won, the shortest way, and where a player gets stuck |
| `game_brute` | A small neural network plays the game thousands of steps long and reports crashes, broken rules, shortcuts and things nobody needs, each with a test that repeats it |
| `game_playtest` | The game as a person meets it: whether text could be read, threats seen and keys known, and how many players with ordinary reactions get through. An agent can also play step by step with only what the screen shows |
| `game_lag` | What makes the game slow, where, and what to change first |
| `game_tune` | Plays many times with different values and compares the results |

### A guide from request to finished game

`help "engine process"` leads an agent through eight stages, with pages on game design, level design, game feel, art and polish. Each step names what to do, the tool that measures it, and when it is done.

## Install

You need Node.js 20 or later. Pictures of 3D games also need Chrome, Chromium or Edge.

**In a game or app project.** This finds your engine, makes an `art/` folder and adds the MCP server for Claude Code:

```bash
npm install github:wampus1/ArtSystem
```

```bash
npx ai-game-toolkit init
```

For Cursor, VS Code or Gemini, add `--client cursor`, `--client vscode` or `--client gemini`.

**As a server for all projects:**

```bash
git clone https://github.com/wampus1/ArtSystem.git ai-game-toolkit
```

```bash
cd ai-game-toolkit && npm install
```

```bash
claude mcp add ai-game-toolkit -- node "$PWD/dist/src/mcp/server.js"
```

Then ask the agent for what you want, for example "make a small 3D game about ...". The server tells it which help pages to read first.

## Use it by hand

Everything also works from the command line.

```bash
npx ai-game-toolkit game new my-game
```

```bash
npx ai-game-toolkit game serve my-game
```

```bash
npx ai-game-toolkit help engine
```

`npx ai-game-toolkit --help` lists all commands. As a library: `import { Session, bundle } from "ai-game-toolkit"`.

## Limits

- Games run in the browser on three.js. There is no gamepad or touch support.
- Multiplayer has been tried with four players on one computer, not over the real internet.
- A script can measure timing and pacing, but not whether a game is fun. Somebody still has to play it.
- The Godot export works but is no longer being developed.

[DESIGN.md](DESIGN.md) has the full list under "Remaining gaps".

## Documentation

- [docs/artscript.md](docs/artscript.md): reference of the art language
- [DESIGN.md](DESIGN.md): how it works, and why
- [CHANGELOG.md](CHANGELOG.md): what each version added, with pictures

## Working on it

```
src/core/        drawing, light, sculpts, rigs, materials
src/script/      the art language and all help pages
src/perception/  what describes, measures and criticizes the art
src/mesh/        3D models            src/plan/     interiors
src/render/      pictures and exports src/game/     tools for games
src/mcp/         the MCP server       src/cli.ts    the command line
runtime/         what runs inside a game; runtime/engine/ is the 3D engine
test/  bench/    tests and benchmarks
```

```bash
npm test
```

License: MIT.
