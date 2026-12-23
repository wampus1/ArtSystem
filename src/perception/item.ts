// Advice for things: hats, clothes, bags, tools, bottles. They fail in other ways than creatures do:
// closed balls where a wall around a hollow should be, no edges, no seams, one color, no material.
import { ArtDocument } from "../core/document.js";
import { plainRows, Sculpt } from "../core/sculpt.js";
import { decodeLegend } from "../core/sprite.js";

const LIVING = /^(head|neck|hip|hips|pelvis|chest|spine|knee|foot|paw|leg|thigh|elb|elbow|shoulder|sho|hand|arm|wing|tail|jaw|eye|snout|body|torso|skull)(_?[lr])?\d*$/;
const FORMS = /^\S\s+(lathe|panel|strap)\b/, ALIVE = /^\S\s+(head|hair|torso|arm|leg|hand|foot|digits|wing)\b/;
const HOLLOW = /(^|_)(hat|cap|helm|helmet|hood|beret|bonnet|crown|tiara|coif|mask|boot|shoe|glove|gauntlet|cup|mug|bowl|pot|vase|bucket|basket|bell|bottle|flask|potion|barrel|tunic|shirt|coat|robe|dress|jacket|vest|skirt|sleeve|cape|cloak)s?(_|\d|$)/;
const THING = /(^|_)(item|icon|bag|satchel|pouch|backpack|belt|shield|sword|axe|hammer|bow|staff|wand|ring|amulet|goggles|glasses|scarf|book|scroll|key|coin|lantern|torch|quiver|armou?r|clothes|clothing)s?(_|\d|$)/;

/** A thing somebody made, and nobody who wears it. */
export function isItem(name: string, m: Sculpt): boolean {
  const lines = m.parts.flatMap((p) => p.lines.map((l) => l.text)); if (m.joints.some((j) => LIVING.test(j.name)) || lines.some((t) => ALIVE.test(t))) return false;
  const n = name.toLowerCase(); return HOLLOW.test(n) || THING.test(n) || (m.joints.length <= 6 && lines.some((t) => FORMS.test(t)));
}
export function reviewItem(doc: ArtDocument, id: number, m: Sculpt): string[] {
  const n = doc.get(id), out: string[] = [], text = m.parts.flatMap((p) => p.lines.map((l) => l.text)), L = plainRows(m, n.props.rows).split("/"), letters = L.join("").replace(/\./g, ""); if (!letters.length) return out;
  const used = L.map((r, y) => [r.search(/[^.]/), r.search(/\.*$/), y]).filter((q) => q[0] >= 0), size = Math.max(Math.max(...used.map((q) => q[1])) - Math.min(...used.map((q) => q[0])), used.length); if (size < 16) return out;
  const is = (r: RegExp) => text.filter((t) => r.test(t)), turned = is(/^\S\s+lathe\b/), flat = is(/^\S\s+panel\b/), hollow = HOLLOW.test(n.name.toLowerCase()), big = size >= 44, legend = decodeLegend(n.props.legend);
  if (!turned.length && hollow) out.push(`${text.length - is(/^\S\s+(dot|line)\b/).length} closed solids: something that is worn or filled is a thin WALL around a hollow. LETTER lathe (JOINT) profile=[(RADIUS,HEIGHT),...] thick=N lining=LETTER turns one line, crown to rim, into crown, brim and dark inside at once`);
  if (hollow && is(/^\S\s+disc\b/).length) out.push("a brim made of a disc is a lens laid through the crown: carry the lathe profile on outward instead, then curl= and wave= bend it");
  if (hollow && is(/^\.\s/).length) out.push("a cut leaves a crater in a solid. An opening for a face or a neck: lathe ... gap=[(ANGLE,WIDTH,TOP,LOW,ROUND)] lining=LETTER trim=LETTER");
  const open = turned.filter((t) => !/thick=0(\s|$)/.test(t)); if (open.length && !open.some((t) => /lining=/.test(t)) && big) out.push("no lining: give the inside a darker material of its own (lathe lining=LETTER), or it reads as a hole in the picture");
  if (big && (turned.length || flat.length || hollow) && turned.length < 2 && !text.some((t) => /\b(trim|band|stitch)=/.test(t))) out.push("no edge is finished: sewn and forged things end in a hem, a binding or a rolled rim. trim=LETTER w=N, and band=[(LETTER,TOP,LOW)] where two pieces meet");
  if (big && !text.some((t) => /\b(stitch|seams|vein)=/.test(t)) && !text.some((t) => /^\S\s+(dot|line)\b/.test(t))) out.push("nothing shows how it was made: seams=N (panels), stitch=LETTER (thread along the edge), dots for rivets, a buckle or a tie. One or two of these, at the focus");
  const of = [...legend.values()]; if (big && of.length && !of.some((e) => e.surface) && !of.some((e) => ["metal", "gem", "glass", "wet", "glow"].includes(e.finish))) out.push("no material: every part is lit like the same clay. A surface on the largest one (:knit :weave :straw :leather :quilt :rib :fur :wood) and a calm one beside it; metal, glass or a gem only for the small fittings");
  const count = new Map<string, number>(); for (const c of letters) count.set(c, (count.get(c) ?? 0) + 1); const [top, k] = [...count].sort((a, b) => b[1] - a[1])[0];
  if (k > 0.88 * letters.length) out.push(`"${top}" covers ${Math.round((100 * k) / letters.length)}% of it: a band, a trim, a lining or a fitting in another value makes the shape readable at a glance`);
  if (turned.length && size < 44 && m.pitch < 18 && turned.some((t) => /trim=/.test(t) && /(hat|brim)/.test(n.name + t))) out.push("so small and seen so level, a brim is only its edge, and the trim paints all of it: pitch=22 to 30, or no trim");
  if (big && turned.length && turned.every((t) => !/\b(curl|wave|lobes|tilt|gap|oval)=/.test(t)) && text.length <= turned.length + 1) out.push("as even as a machine part. If it is soft: curl= or wave= in the rim, lobes= for gathered cloth, a tilt, one thing off the middle");
  return out;
}
