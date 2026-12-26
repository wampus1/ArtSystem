// Is a person built with the forms for people, or from tubes and balls? The most frequent reason why a figure looks poor.
import { Sculpt } from "../core/sculpt.js";

const HEAD = /^(head|skull|face)(_[lr])?$/, HAND = /^(hand|wrist|palm|fist)(_[lr])?$/, FOOT = /^(foot|feet|ankle)(_[lr])?$/;
const FORMS: [string, RegExp, RegExp, string][] = [
  ["face", /head/, HEAD, "head (HEAD,R) eye= white= brows= lips="], ["hair", /hair/, HEAD, "hair (HEAD,R) len= fringe= [hat=1]"], ["hands", /hand/, HAND, "hand (HAND,R) dir= grip="],
  ["feet", /foot/, FOOT, "foot (FOOT,R) len= sole="], ["trunk", /torso|body|hull/, /./, "torso (HIP,R) (CHEST,R) (NECK,R) waist= belt= collar= skirt= folds="], ["arms", /arm|flesh/, /./, "arm (SHOULDER,R) (ELBOW,R) (HAND,R) loose= cuff="], ["legs", /leg|flesh/, /./, "leg (THIGH,R) (KNEE,R) (FOOT,R) boot= loose="],
];
/** Two feet, two hands, a head on top: a person. Undefined for everything else. */
export function plainPerson(s: Sculpt): string | undefined {
  const J = (re: RegExp) => s.joints.filter((j) => re.test(j.name)), head = J(HEAD)[0], feet = J(FOOT); if (!head || !feet.length || feet.length > 2 || !J(HAND).length || J(HAND).length > 2 || s.place) return undefined;
  const low = Math.min(...feet.map((j) => j.p[1])), tall = head.p[1] - low, long = Math.max(...s.joints.map((j) => Math.abs(j.p[0]))) ; if (tall <= 0 || tall < 0.6 * long || tall * s.scale < 30) return undefined;
  const lines = s.parts.flatMap((p) => p.lines.map((l) => l.text)), kind = (t: string) => t.trim().split(/\s+/)[1] ?? "", lack = FORMS.filter(([, k]) => !lines.some((t) => new RegExp(`^(${k.source})$`).test(kind(t)))).filter(([n]) => n !== "hair" || !lines.some((t) => /^(lathe|shell|coat)$/.test(kind(t)) && /\((head|skull)/.test(t)));
  const worn = lines.filter((t) => /^(lathe|panel|strap|wear|shell|cloth)$/.test(kind(t))).length, letters = new Set(lines.map((t) => t.trim()[0])).size;
  if (lack.length < 2 && (worn > 1 || lack.length === 0 && worn > 0)) return undefined;
  const out: string[] = []; if (lack.length) out.push(`${lack.map((l) => l[0]).join(", ")} ${lack.length > 1 ? "are" : lack[0][0].endsWith("s") ? "are" : "is"} made of tubes and balls. The forms for people: ${lack.map((l) => `LETTER ${l[3]}`).join(" · ")}`);
  if (worn < 2) out.push(`${worn ? "one thing" : "nothing"} is worn. A person is told by clothes and gear: a coat or vest (lathe with gap= lining= trim=), a hat, a belt pouch (panel), a strap, a cape (cloth): five or more, three of them in other values`);
  if (letters < 7) out.push(`${letters} materials: skin, hair, two cloths, leather and metal are six before any accent`);
  return `THIS PERSON IS A DUMMY, NOT YET A FIGURE: ${out.join(". ")}. No light and no shader makes up for it (help sculpt, help items)`;
}
