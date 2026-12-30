// AI Game Toolkit as a library: `import { Session, bundle } from "ai-game-toolkit"`.
export { Session } from "./session.js";
export { ArtDocument } from "./core/document.js";
export { ArtError } from "./core/errors.js";
export { render } from "./core/render.js";
export { view, VIEW_KINDS } from "./render/views.js";
export { animNames, frames } from "./render/frames.js";
export { bundle, collect, TARGETS } from "./render/targets.js";
export { cutout } from "./render/cutout.js";
export type { RigData, RigPart } from "./render/cutout.js";
export { glowMap, normalMap } from "./render/maps.js";
export { fxRows, FX_KINDS } from "./core/fx.js";
export type { Fx, FxKind } from "./core/fx.js";
export { adviceFor } from "./perception/creature.js";
export { build, buildOne, config, init, watchBuild } from "./workflow.js";
export * as game from "./game/tools.js";
export { createServer } from "./mcp/server.js";
export { helpText } from "./script/help.js";
