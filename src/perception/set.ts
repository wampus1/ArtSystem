// A set is judged side by side: icons, tiles, a cast. Each may be good and the set still look like it was
// collected from five games. Compared: size, how much of the cell is filled, camera, light side, darkest and
// lightest tone, color strength, and whether two outlines can be told apart as black shapes.
import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { lightness, rgbToOklab, oklabToOklch } from "../core/color.js";
import { readSculpt } from "../core/sculpt.js";
import { ArtError } from "../core/errors.js";

interface Member { name: string; w: number; h: number; cw: number; ch: number; px: number; lo: number; hi: number; chroma: number; side: number; up: number; cam?: string; ink?: string; mask: Uint8Array }
const M = 16, median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

export function measureSet(doc: ArtDocument, a?: string): string {
  const names = a ? a.split(/[,\s]+/).filter(Boolean) : [...doc.nodes.values()].filter((n) => n.parent === 0 && ["sprite", "path"].includes(n.kind) && (n.props.sculpt || n.props.rows)).map((n) => n.name);
  if (names.length < 2) throw new ArtError("measure what=set compares two or more things", { hint: "measure what=set a=NAME,NAME,NAME, or leave a= out for every sprite and sculpt on the canvas" });
  const r = render(doc), out: Member[] = [];
  for (const name of names) {
    const id = doc.find(name), l = r.nodes.get(id), n = doc.get(id); if (!l?.raster.w) throw new ArtError(`${name} has nothing drawn`);
    const { w, h, data } = l.raster; let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let i = 0; i < data.length; i++) if (data[i]) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (x1 < 0) throw new ArtError(`${name} has nothing drawn`);
    const W = x1 - x0 + 1, H = y1 - y0 + 1, ls: number[] = []; let c = 0, sx = 0, sy = 0, sl = 0, mx = 0, my = 0; const mask = new Uint8Array(M * M), S = Math.max(W, H);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const v = data[y * w + x]; if (!v) continue; mx += x; my += y; const edge = !x || !y || x === w - 1 || y === h - 1 || !data[y * w + x - 1] || !data[y * w + x + 1] || !data[(y - 1) * w + x] || !data[(y + 1) * w + x]; const L = lightness(doc.palette.entry(v)!.rgb); if (!edge) { ls.push(L); c += oklabToOklch(rgbToOklab(doc.palette.entry(v)!.rgb)).C; sx += L * x; sy += L * y; sl += L; } mask[Math.floor(((y - y0 + (S - H) / 2) / S) * M) * M + Math.floor(((x - x0 + (S - W) / 2) / S) * M)] = 1; }
    const inner = ls.length || 1; let px = 0, ix = 0, iy = 0; for (const v of data) if (v) px++; for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) if (data[y * w + x] && data[y * w + x - 1] && data[y * w + x + 1] && data[(y - 1) * w + x] && data[(y + 1) * w + x]) { ix += x; iy += y; } ls.sort((p, q) => p - q);
    const m = readSculpt(n.props); out.push({ name, w: W, h: H, cw: w, ch: h, px, lo: ls[Math.floor(ls.length * 0.03)] ?? 0, hi: ls[Math.floor(ls.length * 0.97)] ?? 0, chroma: c / inner, side: sl ? (sx / sl - ix / inner) / W : 0, up: sl ? (iy / inner - sy / sl) / H : 0, ...(m ? { cam: `pitch ${m.pitch}` } : {}), mask });
  }
  const long = out.map((q) => Math.max(q.w, q.h)), mid = median(long), say: string[] = [], dark = median(out.map((q) => q.lo)), light = median(out.map((q) => q.hi));
  const table = out.map((q) => `  ${q.name.padEnd(14)} ${`${q.w}x${q.h}`.padEnd(8)} fills ${String(Math.round((100 * q.px) / (q.cw * q.ch))).padStart(2)}% of its ${q.cw}x${q.ch}   dark ${q.lo.toFixed(2)}  light ${q.hi.toFixed(2)}  color ${q.chroma.toFixed(2)}  lit ${q.up > 0.008 ? "top" : q.up < -0.008 ? "below" : "from"}${q.side < -0.008 ? " left" : q.side > 0.008 ? " right" : ""}${q.cam ? `  ${q.cam}` : ""}`);
  out.forEach((q, i) => { if (long[i] < mid * 0.8) say.push(`${q.name} is small: ${long[i]} px where the others are about ${mid}. In a set every piece fills its cell about equally, whatever its size in life: a larger scale=`); else if (long[i] > mid * 1.25) say.push(`${q.name} is large: ${long[i]} px where the others are about ${mid}`); });
  out.forEach((q) => { if (q.lo < dark - 0.12 && q.lo < 0.22) say.push(`${q.name} has a black side (${q.lo.toFixed(2)}, the others ${dark.toFixed(2)}): the darkest tone inside a small thing is a color, only the outline is that dark`); if (q.hi < light - 0.15) say.push(`${q.name} has no light in it (${q.hi.toFixed(2)}, the others ${light.toFixed(2)}): one light accent on the edge toward the light`); });
  const cams = new Map<string, string[]>(); for (const q of out) if (q.cam) cams.set(q.cam, [...(cams.get(q.cam) ?? []), q.name]); const main = [...cams].sort((p, q) => q[1].length - p[1].length)[0];
  if (cams.size > 1 && Math.max(...[...cams.keys()].map((k) => +k.slice(6))) - Math.min(...[...cams.keys()].map((k) => +k.slice(6))) > 25 && !cams.has("pitch 0")) say.push(`seen from different heights (${[...cams].map(([k, v]) => `${k}: ${v.join(", ")}`).join("; ")}). One camera for the set${main[1].length > 1 ? `, for example ${main[0]}` : ""}; a flat thing that must be seen from above is tilted itself (tilt=)`);
  const lefts = out.filter((q) => q.side < -0.012).map((q) => q.name), rights = out.filter((q) => q.side > 0.012).map((q) => q.name); if (lefts.length && rights.length) { const few = lefts.length < rights.length ? lefts : rights; if (few.length <= 3) say.push(`brighter on the other side than the rest: ${few.join(", ")}. If that is the light and not a pale material, give all the same light`); }
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) { let both = 0, any = 0; for (let k = 0; k < M * M; k++) { both += out[i].mask[k] & out[j].mask[k]; any += out[i].mask[k] | out[j].mask[k]; } if (both / any > 0.86) say.push(`${out[i].name} and ${out[j].name} have nearly the same outline (${Math.round((100 * both) / any)}%): as black shapes nobody can tell them apart. Turn one, or give it a part that leaves the outline`); }
  return [`set of ${out.length}:`, ...table, ...(say.length ? ["what does not belong together:", ...say.map((t) => `  - ${t}`)] : ["they belong together: sizes, camera, light and tones agree, and every outline is its own"])].join("\n");
}
