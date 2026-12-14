// Audits the forest look on the replica of Voyage's real screen (preview/replica.html, built by build.mjs).
//   node voyage/preview/audit.cjs [preset]
// For every element of Voyage's screen, after the module has run, it reports:
//   ICON   a Voyage icon (a ligature such as w_close in the VoyageIcons font) that lost its font: it would show as a word
//   FONT   text still in Voyage's own letters (adelle-sans, IBM Plex)
//   BG     a box still painted one of Voyage's colours (its cyan, white buttons, slate greys)
//   INK    text still in Voyage's cyan
//   HIDDEN what the theme hides on purpose
// and the same counts with the theme off, to show that stop gives Voyage back untouched.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const preset = process.argv[2] || '1';
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('file://' + path.join(__dirname, 'replica.html'));
  await pg.waitForTimeout(2500);
  await pg.evaluate((i) => window.PREVIEW.turn(+i), preset);
  await pg.waitForTimeout(3000);
  const audit = () => pg.evaluate(() => {
    const VOYAGE_BG = ['rgb(47, 182, 255)', 'rgb(254, 253, 253)', 'rgb(50, 49, 49)', 'rgb(56, 56, 56)', 'rgb(59, 68, 73)', 'rgb(25, 30, 33)', 'rgb(21, 25, 28)', 'rgb(26, 26, 26)', 'rgba(13, 13, 13, 0.42)', 'rgb(245, 158, 11)', 'rgb(77, 150, 255)', 'rgb(34, 197, 94)'];
    const name = (el) => {
      const a = (k) => el.getAttribute(k);
      const bits = [el.tagName.toLowerCase()];
      if (el.id) bits.push('#' + el.id);
      for (const k of ['data-slot', 'aria-label', 'role']) if (a(k)) bits.push('[' + k + '="' + a(k).slice(0, 30) + '"]');
      for (const k of el.getAttributeNames()) if (/^data-voyage|^data-story/.test(k)) bits.push('[' + k + ']');
      for (const c of el.classList) if (/^voyage-|^font-/.test(c)) bits.push('.' + c);
      return bits.join('');
    };
    const where = (el) => { const up = el.parentElement && el.parentElement.closest('[data-slot],[aria-label],[id],[data-voyage-dialogue-box],[data-voyage-input-area],[data-voyage-nearby-portraits]'); return up ? ' in ' + name(up) : ''; };
    const out = { ICON: [], FONT: [], BG: [], INK: [], HIDDEN: [] };
    const scene = document.querySelector('[data-voyage-scene]');
    for (const el of scene.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none') { if (!el.closest('[data-rep-pos="absolute"]:empty') && !(el.matches('[role="status"]:empty'))) out.HIDDEN.push(name(el)); continue; }
      if (el.closest('[style*="display: none"]')) continue;
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.nodeValue.trim());
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      if (own && /^w_[a-z_]+$/.test(el.textContent.trim())) { if (fam !== 'VoyageIcons') out.ICON.push(name(el) + ' "' + el.textContent.trim() + '" in ' + fam + where(el)); continue; }
      if (own && /adelle|IBMPlex|IBM Plex|system-ui|sans-serif/i.test(fam)) out.FONT.push(name(el) + ' "' + el.textContent.trim().slice(0, 24) + '" in ' + fam + where(el));
      if (VOYAGE_BG.includes(cs.backgroundColor) && el.offsetWidth > 0) out.BG.push(name(el) + ' ' + cs.backgroundColor + where(el));
      if (own && cs.color === 'rgb(47, 182, 255)') out.INK.push(name(el) + ' "' + el.textContent.trim().slice(0, 24) + '"' + where(el));
    }
    return out;
  });
  const on = await audit();
  for (const [k, v] of Object.entries(on)) {
    const uniq = [...new Set(v)];
    console.log('\n' + k + ' ' + v.length + (uniq.length ? ':' : ''));
    for (const l of uniq.slice(0, 40)) console.log('  ' + l + (v.filter((x) => x === l).length > 1 ? '  (x' + v.filter((x) => x === l).length + ')' : ''));
  }
  await pg.evaluate(() => MOMENTS.stop()); await pg.waitForTimeout(300);
  const off = await audit();
  console.log('\nwith the theme stopped: ' + Object.entries(off).map(([k, v]) => k + ' ' + v.length).join(', ') +
    '; module marks left: ' + await pg.evaluate(() => document.querySelectorAll('[data-ftf-accent],[data-ftf-bar],[data-ftf-scroll],[data-ftf-pos],canvas.ftf-wood').length));
  console.log(errs.length ? 'PAGE ERRORS: ' + errs.join(' | ') : 'no page errors');
  await b.close();
})();
