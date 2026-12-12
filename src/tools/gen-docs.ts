// Generates docs/artscript.md from the command registry: `npm run docs`.
import { REGISTRY } from "../script/commands.js";
import { CONVENTIONS } from "../script/help.js";
import { RULES } from "../perception/lint.js";

const out: string[] = [];
out.push("# ArtScript reference", "", "_Generated from the command registry by `npm run docs`. Do not edit by hand._", "");
out.push("## Conventions", "", "```", CONVENTIONS.replace(/^CONVENTIONS\n/, ""), "```", "");
const topics = new Map<string, typeof REGISTRY extends Map<string, infer V> ? V[] : never>();
for (const d of REGISTRY.values()) { const l = topics.get(d.topic) ?? []; l.push(d); topics.set(d.topic, l); }
for (const [t, defs] of topics) {
  out.push(`## ${t}`, "");
  for (const d of defs) {
    out.push(`### \`${d.verb}\``, "", d.summary, "", "```", d.syntax, "```", "");
    const keys = Object.entries(d.keys);
    if (keys.length) { out.push("| key | meaning |", "|---|---|"); for (const [k, v] of keys) out.push(`| \`${k}=\` | ${v.replace(/\|/g, "\\|")} |`); out.push(""); }
    if (d.flags?.length) out.push(`Flags: ${d.flags.map((f) => `\`${f}\``).join(", ")}`, "");
    out.push("Example:", "", "```", d.example, "```", "");
  }
}
out.push("## Lint rules", "", "| rule | detects |", "|---|---|");
for (const [k, v] of Object.entries(RULES)) out.push(`| \`${k}\` | ${v} |`);
console.log(out.join("\n"));
