// Help text generated from the command registry (single source of truth for syntax).

import { REGISTRY } from "./commands.js";
import { suggest } from "../core/errors.js";
import { RULES } from "../perception/lint.js";

export const CONVENTIONS = `CONVENTIONS
- One command per line: verb positional... key=value... (no spaces inside a value unless quoted or inside () or []).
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
  Manual edits are applied last: effects (shade/outline) never overwrite them.
- Grid rows: space-separated keys, one token per cell. "_" keeps the existing pixel. Rows may keep the "y:" labels and the
  column ruler that inspect_region prints, so its output can be edited and pasted back.`;

export function helpText(topic?: string): string {
  if (!topic) {
    const byTopic = new Map<string, string[]>();
    for (const d of REGISTRY.values()) {
      const l = byTopic.get(d.topic) ?? [];
      l.push(`  ${d.verb.padEnd(8)} ${d.summary.split(". ")[0].replace(/\.$/, "")}`);
      byTopic.set(d.topic, l);
    }
    const parts = ["ARTSCRIPT COMMANDS (help VERB for syntax, keys and an example; help conventions; help lint)"];
    for (const [t, l] of byTopic) parts.push(`${t}:\n${l.join("\n")}`);
    return parts.join("\n");
  }
  if (topic === "conventions") return CONVENTIONS;
  if (topic === "lint") return "LINT RULES\n" + Object.entries(RULES).map(([k, v]) => `  ${k.padEnd(22)} ${v}`).join("\n");
  const d = REGISTRY.get(topic);
  if (!d) {
    const s = suggest(topic, [...REGISTRY.keys(), "conventions", "lint"]);
    return `no help for "${topic}"${s.length ? ` — did you mean ${s.join(" or ")}?` : ""}\n\n${helpText()}`;
  }
  const keys = Object.entries(d.keys).map(([k, v]) => `  ${(k + "=").padEnd(12)} ${v}`).join("\n");
  return `${d.verb}: ${d.summary}\n\nsyntax:\n  ${d.syntax.replace(/\n/g, "\n  ")}\n${keys ? `\nkeys:\n${keys}\n` : ""}${d.flags?.length ? `\nflags: ${d.flags.join(", ")}\n` : ""}\nexample:\n  ${d.example.replace(/\n/g, "\n  ")}`;
}
