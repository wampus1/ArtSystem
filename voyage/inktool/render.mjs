// inktool/render.mjs: build the module's art, and render review sheets to judge it.
//   node voyage/inktool/render.mjs build                 -> wampus1.forestAmbience/art.json
//   node voyage/inktool/render.mjs review OUT.png [asset] [palette,palette]
//       a sheet of one asset (or all) in the palettes, rendered by Chromium, for a hard look
import { writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { all, specimens } from './art.mjs';
import { PALETTES, paint } from './palettes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// Pictures go into the review page as blob: URLs (data: URLs stop at 2 MB in Chromium).
const BLOBS = [];
const uri = (svg) => { BLOBS.push(svg); return 'blob:' + (BLOBS.length - 1); };

const [cmd, out, only, pals] = process.argv.slice(2);
const art = all();
if (only === 'specimens') art.specimens = specimens();

if (cmd === 'build') {
  const file = join(here, '..', 'wampus1.forestAmbience', 'art.json');
  writeFileSync(file, JSON.stringify({ note: 'Drawn by voyage/inktool. Colour tokens {{k}} {{v0}}..{{v4}} {{acc}} are filled from palettes.', palettes: PALETTES, art }));
  const kb = (s) => (s.length / 1024).toFixed(0) + ' KB';
  console.log('art.json ' + (statSync(file).size / 1024).toFixed(0) + ' KB: ' + Object.entries(art).map(([k, v]) => k + ' ' + kb(typeof v === 'string' ? v : JSON.stringify(v))).join(', '));
} else if (cmd === 'review') {
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright');
  const names = (pals || 'night,dusk').split(',');
  const pick = only && only !== 'all' ? [only] : Object.keys(art);
  const cell = (name, svg, p) => {
    const big = name === 'backdrop', wide = ['band', 'divider', 'twig', 'specimens'].includes(name);
    const w = big ? 960 : wide ? 900 : 300, h = big ? 540 : wide ? (name === 'band' ? 72 : name === 'twig' ? 172 : name === 'specimens' ? 300 : 40) : 300;
    const bg = name === 'frame' ? "background:url('" + uri(paint(svg, p)) + "') 0 0/0 0;" : '';
    if (name === 'frame') return "<div style='width:300px;height:180px;margin:10px;background:" + p.v0 + ";border:32px solid transparent;border-image:url(\"" + uri(paint(svg, p)) + "\") 32 / 32px / 0 round;box-sizing:border-box;color:" + p.text + ";font:18px Georgia;padding:6px'>The carved frame, at 300 by 180</div>" +
      "<img src='" + uri(paint(svg, p)) + "' style='width:192px;height:192px;image-rendering:pixelated;margin:10px;background:#888'>";
    return "<img src='" + uri(paint(svg, p)) + "' style='width:" + w + 'px;height:' + h + "px;margin:6px;background:" + p.v1 + "'>";
  };
  let html = "<body style='margin:0;background:#222;font:14px system-ui;color:#ddd'>";
  for (const name of pick) {
    for (const pn of names) {
      const p = PALETTES[pn];
      html += "<div style='padding:6px'><div>" + name + ' / ' + pn + '</div>';
      if (name === 'glyphs') html += Object.entries(art.glyphs).map(([k, s]) => "<span style='display:inline-block;text-align:center;margin:4px;background:" + p.v0 + ";padding:6px'><img src='" + uri(paint(s, p)) + "' width=96 height=96><br>" + k + "<br><img src='" + uri(paint(s, p)) + "' width=20 height=20></span>").join('');
      else html += cell(name, art[name], p);
      html += '</div>';
    }
  }
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1000, height: 600 } });
  await pg.setContent(html + '</body>');
  await pg.evaluate((blobs) => {
    const urls = blobs.map((s) => URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' })));
    const fix = (v) => v.replace(/blob:(\d+)/g, (m, i) => urls[+i]);
    document.querySelectorAll('img').forEach((im) => { im.src = fix(im.getAttribute('src')); });
    document.querySelectorAll('[style*="blob:"]').forEach((el) => { el.setAttribute('style', fix(el.getAttribute('style'))); });
  }, BLOBS);
  await pg.waitForTimeout(800);
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: out, fullPage: true });
  await b.close();
  console.log('wrote ' + out);
} else {
  console.log('use: build | review OUT.png [asset|all] [palettes]');
}
