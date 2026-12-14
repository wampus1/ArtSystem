// inktool/icontest.mjs: hold the icons to the rules of small-icon design, by measurement.
//   node voyage/inktool/icontest.mjs OUT.png [palette]
// For every icon it renders:
//   * the working size (96), real chip sizes (24, 18) on the dark story ground and on pale paper;
//   * the SILHOUETTE at 24 (alpha only): does the shape alone say what it is?
//   * the BLUR test (Lucide's advice): blurred, too much detail turns into a dark smudge;
// and it measures, per icon:
//   * coverage: share of the 48 box the icon fills (the set should sit within a narrow band);
//   * ink weight: mean darkness inside the shape (busy icons get heavy);
//   * contrast: luminance contrast of the icon against the dark chip ground;
//   * the closest other icon by overlap of the light figure (IoU at 24). The game-icons.net set scores
//     16-47% on this measure; above ~50% two icons start to look alike.
import { createRequire } from 'node:module';
import { glyphs } from './art.mjs';
import { PALETTES, paint } from './palettes.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out = 'icons.png', pal = 'night'] = process.argv.slice(2);
const P = PALETTES[pal], G = glyphs(), GS = glyphs('small');
const names = Object.keys(G), svgs = names.map((n) => paint(GS[n], P)), big = names.map((n) => paint(G[n], P));
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1100, height: 400 }, deviceScaleFactor: 1 });
await pg.setContent("<body style='margin:0;background:#202020;color:#ccc;font:11px system-ui'></body>");
const stats = await pg.evaluate(async ({ names, svgs, big, P }) => {
  const load = (s) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' })); });
  const ims = await Promise.all(svgs.map(load)), bigs = await Promise.all(big.map(load));
  const px = (im, n) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.drawImage(im, 0, 0, n, n); return x.getImageData(0, 0, n, n).data; };
  const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const bgL = lum(...hex(P.v0));
  // the LIGHT FIGURE: what reads on the dark ground (black ink and carved cuts are holes, as in a woodcut)
  const masks = ims.map((im) => { const d = px(im, 24), m = []; for (let i = 0; i < 576; i++) m.push(d[i * 4 + 3] > 110 && lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 0.06 ? 1 : 0); return m; });
  const st = ims.map((im, k) => {
    const d = px(im, 48); let cov = 0, dark = 0, Lsum = 0, n = 0, lit = 0;
    for (let i = 0; i < 48 * 48; i++) { const a = d[i * 4 + 3] / 255; if (a > 0.4) { cov++; n++; const L = lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); if (L < 0.02) dark++; else if (L > 0.06) { Lsum += L; lit++; } } }
    const Lm = lit ? Lsum / lit : 0;                    // the light figure's mean luminance
    // contrast of the icon's lighter half against the ground (the part that has to read)
    let best = 0, sim = '';
    masks.forEach((m, j) => { if (j === k) return; let I = 0, U = 0; for (let i = 0; i < 576; i++) { I += m[i] & masks[k][i]; U += m[i] | masks[k][i]; } const iou = U ? I / U : 0; if (iou > best) { best = iou; sim = names[j]; } });
    return { name: names[k], cov: cov / 2304, ink: n ? dark / n : 0, contrast: (Math.max(Lm, bgL) + 0.05) / (Math.min(Lm, bgL) + 0.05), iou: best, like: sim };
  });
  // the sheet
  const row = document.createElement('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;padding:6px';
  ims.forEach((im, k) => {
    const s = st[k], cell = document.createElement('div');
    cell.style.cssText = 'width:200px;background:#2a2a2a;padding:5px';
    const u = im.src, flag = (bad, t) => "<span style='color:" + (bad ? '#ff7070' : '#9c9') + "'>" + t + '</span>';
    cell.innerHTML = "<b style='font-size:12px'>" + s.name + "</b><br><div style='display:flex;gap:5px;align-items:center'>" +
      "<img src='" + bigs[k].src + "' width=96 height=96 style='background:" + P.v0 + "'>" +
      "<div style='display:grid;gap:3px'>" +
      "<span style='background:" + P.v0 + ";padding:3px;display:flex;gap:4px;align-items:center'><img src='" + u + "' width=24 height=24><img src='" + u + "' width=18 height=18></span>" +
      "<span style='background:#e9dfc8;padding:3px;display:flex;gap:4px;align-items:center'><img src='" + u + "' width=24 height=24><img src='" + u + "' width=18 height=18></span>" +
      "<span style='background:#fff;padding:3px;display:flex;gap:4px'><img src='" + u + "' width=24 height=24 style='filter:brightness(0)'><img src='" + u + "' width=48 height=48 style='filter:blur(1.6px)'></span></div></div>" +
      flag(s.cov < 0.38 || s.cov > 0.72, 'cover ' + (s.cov * 100).toFixed(0) + '%') + ' · ' + flag(s.ink > 0.5, 'ink ' + (s.ink * 100).toFixed(0) + '%') + ' · ' + flag(s.contrast < 3, 'contr ' + s.contrast.toFixed(1)) + '<br>' + flag(s.iou > 0.5, 'like ' + s.like + ' ' + (s.iou * 100).toFixed(0) + '%');
    row.appendChild(cell);
  });
  document.body.appendChild(row);
  return st;
}, { names, svgs, big, P });
await pg.waitForTimeout(400);
await pg.screenshot({ path: out, fullPage: true });
await b.close();
for (const s of stats) console.log(s.name.padEnd(7), 'cover', (s.cov * 100).toFixed(0).padStart(3) + '%', ' ink', (s.ink * 100).toFixed(0).padStart(3) + '%', ' contrast', s.contrast.toFixed(1).padStart(4), ' like', s.like, (s.iou * 100).toFixed(0) + '%');
