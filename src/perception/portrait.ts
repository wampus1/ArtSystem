// What still keeps a portrait from looking finished, said in terms of what to change.

import { ArtDocument } from "../core/document.js";
import { rgbToOklab } from "../core/color.js";
import { decodeLegend } from "../core/sprite.js";
import { Portrait, PortraitCast } from "../core/portrait.js";

export function reviewPortrait(doc: ArtDocument, props: Record<string, string>, m: Portrait, r: PortraitCast): string[] {
  const out: string[] = [], has = (k: string) => m.forms.filter((f) => f.kind === k), U = m.head / 20, lg = decodeLegend(props.legend), rgb = (l: string) => { const e = lg.get(l), p = doc.palette; return e ? rgbToOklab(p.entry(p.resolve(e.color))!.rgb) : null; }, far = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return x && y ? Math.hypot(x.L - y.L, x.a - y.a, x.b - y.b) : 1; };
  const face = has("face")[0], eyes = has("eyes")[0], all = r.rows.join(""), count = (l?: string) => (l ? all.split(l).length - 1 : 0);
  if (!face) out.push("there is no face: LETTER face is the skull everything else is placed on"); if (face) for (const k of ["eyes", "brows", "mouth"]) if (!has(k).length) out.push(`no ${k}: moods are read from brows, lids and mouth together`);
  if (Math.abs(m.turn[0]) < 8 && !m.turn[2]) out.push("the head looks straight ahead: seen from the front a face shows no depth and looks like a mask. Turn it 15 to 40 degrees, and the shoulders less or the other way");
  if (m.turn[0] === m.body && m.turn[0]) out.push("head and shoulders turn by the same amount: a stiff pose. Let the neck do something: another body=, a few degrees of pitch or roll");
  if (eyes) { if (!eyes.kv.white) out.push("eyes have no white=LETTER: without it one cannot see where they look"); if (!eyes.kv.iris) out.push("eyes have no iris=LETTER: they stay black dots"); if (face && eyes.kv.white && r.eyes.length && count(eyes.kv.white) + count(eyes.kv.iris) < U * U * 1.2 && !((m.mood.laugh ?? 0) + (m.mood.blink ?? 0) + (m.mood.pain ?? 0))) out.push("the eyes are nearly hidden: something lies over them (fringe, brim, helmet edge). They are what a portrait is looked at for"); }
  const hair = [...has("hair"), ...has("beard")][0]; if (hair && face && far(hair.letter, face.letter) < 0.085) out.push("hair and skin are almost one color: from a step away the head becomes one lump. Move the hair lighter, darker or to another hue");
  if (!has("garment").length) out.push("no garment: bare shoulders; clothes tell who this is"); else if (!has("panel").length && has("garment").length < 2 && !has("garment")[0].kv.open && !has("garment")[0].kv.trim) out.push("the clothes are one plain sheet: give the garment an opening (open=), an edge (trim=), a collar, a second layer or a strap");
  if (r.rows[0].replace(/\./g, "").length > 2) out.push("the top is cut off by the frame: a smaller head=, or at= lower down"); const e = r.eyes[0]; if (e && e[1] > m.h * 0.6) out.push("the eyes sit in the lower half of the frame: about 0.36 to 0.46 of its height looks natural");
  if (m.head > m.h * 0.72) out.push("the head fills the frame and leaves no room for shoulders: head= 0.45 to 0.62 of the height"); if (m.head < 26) out.push(`a head of ${m.head} px has room for two dots and a line: 36 px and more shows a mood`);
  if (new Set(m.forms.map((f) => f.letter)).size < 6) out.push("very few materials: decide on one thing only this person has (a scar, a clasp, a scarf, a pin, a strand of another color)"); return out;
}
