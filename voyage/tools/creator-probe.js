// Voyage creator probe: paste into the browser console (F12, Console) on Voyage's CHARACTER CREATION page,
// with the From The Forest module on, and press Enter. Then, within 15 seconds, click Next (or Back) once.
// About 3 seconds after that click it copies a report to the clipboard (and prints it). Paste it back to Claude.
// It only reads the page: it changes nothing and sends nothing anywhere.
(() => {
  const VW = innerWidth, VH = innerHeight, t0 = performance.now();
  const short = (s, n) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const rgb = (c) => { const m = /rgba?\(([^)]*)\)/.exec(c || ''); if (!m) return c && c !== 'none' ? short(c, 40) : ''; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); if (p.length > 3 && p[3] === 0) return ''; return 'rgb(' + p.slice(0, 3).map(Math.round).join(',') + (p.length > 3 && p[3] < 1 ? ',' + p[3].toFixed(2) : '') + ')'; };
  const marks = (el) => Array.from(el.attributes).filter((a) => a.name.startsWith('data-ftf')).map((a) => a.name.slice(9) + (a.value ? '=' + a.value : '')).join(' ');
  const datas = (el) => Array.from(el.attributes).filter((a) => (a.name.startsWith('data-') && !a.name.startsWith('data-ftf')) || a.name === 'role' || a.name.startsWith('aria-')).map((a) => a.name + (a.value && a.value.length < 30 ? '="' + a.value + '"' : '')).slice(0, 4).join(' ');
  const cls = (el) => { const c = typeof el.className === 'string' ? el.className.split(/\s+/).filter((x) => x && !/^_|^is_/.test(x)).slice(0, 3) : []; return c.length ? '.' + c.join('.') : ''; };
  const own = (el) => Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' ').trim();
  function desc(el, cs) {
    cs = cs || getComputedStyle(el);
    const r = el.getBoundingClientRect(), bits = [];
    if (cs.position !== 'static') bits.push(cs.position + (cs.zIndex !== 'auto' ? ' z' + cs.zIndex : ''));
    const bg = rgb(cs.backgroundColor); if (bg) bits.push('bg:' + bg);
    if (cs.backgroundImage !== 'none') bits.push('img:' + short(cs.backgroundImage, 50));
    if (+cs.opacity < 1) bits.push('op:' + (+cs.opacity).toFixed(2));
    if (cs.transform !== 'none') bits.push('tf');
    if (cs.backdropFilter && cs.backdropFilter !== 'none') bits.push('blur:' + cs.backdropFilter);
    if (cs.visibility !== 'visible') bits.push(cs.visibility);
    if (cs.display === 'none') bits.push('NONE');
    if (cs.pointerEvents === 'none') bits.push('pe:none');
    const m = marks(el);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls(el) + (datas(el) ? ' [' + datas(el) + ']' : '') +
      ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top) +
      (bits.length ? ' {' + bits.join(' ') + '}' : '') + (m ? ' FTF<' + m + '>' : '') +
      (own(el) ? ' "' + short(own(el), 40) + '"' : '') + ' font:' + short(cs.fontFamily.split(',')[0], 18) + '/' + cs.fontSize;
  }
  const skip = (el) => el.matches('script,style,link,meta,noscript,template,svg *,canvas') || el.closest('.ftf-wood');
  // 1. the page now: every shown element with a box (depth-indented)
  function map(MAX) {
    const out = [];
    (function walk(el, d) {
      if (out.length >= MAX || skip(el)) return;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (cs.display === 'none') { if (d < 30) out.push(' '.repeat(d) + el.tagName.toLowerCase() + cls(el) + ' (display:none, ' + el.querySelectorAll('*').length + ' inside)'); return; }
      if (r.width || r.height || cs.display === 'contents') out.push(' '.repeat(d) + desc(el, cs));
      for (const k of el.children) walk(k, d + 1);
    })(document.body, 0);
    return out;
  }
  // 2. the full-page layers, in paint order at the middle of the screen
  function layers() {
    const out = [];
    for (const [x, y] of [[VW / 2, VH / 2], [VW * 0.25, VH * 0.6], [VW * 0.75, VH * 0.3]]) {
      out.push('-- at ' + Math.round(x) + ',' + Math.round(y) + ' (top first):');
      for (const el of document.elementsFromPoint(x, y).slice(0, 25)) out.push('   ' + desc(el));
    }
    const big = Array.from(document.querySelectorAll('body *')).filter((el) => { if (skip(el)) return false; const r = el.getBoundingClientRect(); return r.width >= VW * 0.8 && r.height >= VH * 0.8; });
    out.push('-- every element the size of the page (' + big.length + '):');
    big.slice(0, 60).forEach((el) => out.push('   ' + desc(el)));
    return out;
  }
  // 3. a step change: what Voyage does, frame by frame, and what shows without the module's look
  const log = [], muts = [];
  let clickAt = 0, frames = 0;
  const raw = () => {
    const list = [];
    for (const el of document.body.querySelectorAll('*:not([data-ftf-lmark])')) {
      if (skip(el)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > VH) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      if (rgb(cs.backgroundColor) || own(el)) list.push(el);
    }
    return list;
  };
  const mo = new MutationObserver((recs) => {
    if (!clickAt) return;
    const t = Math.round(performance.now() - clickAt);
    for (const r of recs.slice(0, 40)) {
      if (r.target.closest && r.target.closest('.ftf-wood')) continue;
      if (r.type === 'childList') muts.push(t + 'ms +' + r.addedNodes.length + ' -' + r.removedNodes.length + ' in ' + desc(r.target).slice(0, 110) + (r.addedNodes[0] && r.addedNodes[0].nodeType === 1 ? ' | first added: ' + desc(r.addedNodes[0]).slice(0, 120) : ''));
      else if (!r.attributeName.startsWith('data-ftf')) muts.push(t + 'ms attr ' + r.attributeName + ' on ' + desc(r.target).slice(0, 120));
    }
  });
  mo.observe(document.body, { childList: true, subtree: true, attributes: true });
  // the module's own switches: its marks on the page root, and its style sheets coming and going
  const mo2 = new MutationObserver((recs) => {
    if (!clickAt) return;
    const t = Math.round(performance.now() - clickAt);
    for (const r of recs) {
      if (r.type === 'attributes') muts.push(t + 'ms ROOT attr ' + r.attributeName + ' = ' + document.documentElement.getAttribute(r.attributeName));
      else { for (const n of r.addedNodes) muts.push(t + 'ms HEAD + ' + (n.id || n.tagName)); for (const n of r.removedNodes) muts.push(t + 'ms HEAD - ' + (n.id || n.tagName)); }
    }
  });
  mo2.observe(document.documentElement, { attributes: true });
  mo2.observe(document.head, { childList: true });
  let lastSig = '', same = 0;
  function frame() {
    const t = Math.round(performance.now() - clickAt), r = raw();
    const all = document.getAnimations().filter((a) => a.effect && a.effect.target && !(a.effect.target.closest && a.effect.target.closest('.ftf-wood')));
    const anims = all.filter((a) => a.effect.target !== document.documentElement && !(a.effect.target.matches && a.effect.target.matches('[data-slot="voyage-radio-button"],[data-slot="voyage-button"]')));
    // what is on screen at three points, top first, with how see-through each layer is
    const seen = [[VW / 2, VH * 0.45], [VW / 2, VH * 0.8], [VW * 0.2, VH * 0.25]].map(([x, y]) => document.elementsFromPoint(x, y).filter((e) => !e.closest('.ftf-wood')).slice(0, 4).map((e) => {
      const cs = getComputedStyle(e); return e.tagName.toLowerCase() + (e.getAttribute('data-voyage-new-game-panel') ? '[' + e.getAttribute('data-voyage-new-game-panel') + ']' : '') + cls(e).slice(0, 20) + (marks(e) ? '<' + marks(e).replace('lmark', '').trim() + '>' : '') + (+cs.opacity < 1 ? ' op' + (+cs.opacity).toFixed(2) : '') + (rgb(cs.backgroundColor) ? ' ' + rgb(cs.backgroundColor) : '');
    }).join(' / '));
    const fades = Array.from(document.querySelectorAll('body *')).filter((e) => { if (skip(e)) return false; const q = e.getBoundingClientRect(); if (q.width < VW * 0.8 || q.height < VH * 0.6) return false; const o = +getComputedStyle(e).opacity; return o > 0 && o < 1; }).map((e) => desc(e).slice(0, 110));
    const sig = r.length + '|' + anims.map((a) => (a.animationName || a.transitionProperty || 'js') + desc(a.effect.target).slice(0, 40)).join(',') + '|' + seen.join('||') + '|' + fades.join(',');
    if (sig !== lastSig || frames < 2) {
      if (same) log.push('  (' + same + ' frames the same)');
      same = 0; lastSig = sig;
      log.push('frame ' + frames + ' at ' + t + 'ms: ' + r.length + ' shown without the module look; ' + anims.length + ' animations' +
        (anims.length ? ' (' + anims.slice(0, 5).map((a) => (a.animationName || a.transitionProperty || 'js') + ' on ' + desc(a.effect.target).slice(0, 70)).join('; ') + ')' : ''));
      seen.forEach((x, i) => log.push('    at point ' + (i + 1) + ': ' + x));
      fades.slice(0, 5).forEach((x) => log.push('    fading page-size layer: ' + x));
      r.slice(0, 12).forEach((el) => log.push('    without the look: ' + desc(el).slice(0, 200)));
    } else same++;
    frames++;
    if (performance.now() - clickAt < 3000) requestAnimationFrame(frame); else { if (same) log.push('  (' + same + ' frames the same)'); finish(); }
  }
  const before = { map: null, layers: null };
  function onClick(e) {
    if (clickAt) return;
    clickAt = performance.now();
    log.push('clicked: ' + desc(e.target.closest('button,[role="button"],a') || e.target));
    requestAnimationFrame(frame);
  }
  document.addEventListener('click', onClick, true);
  before.map = map(700); before.layers = layers();
  console.log('Voyage creator probe: now click Next (or Back) once. The report comes about 3 seconds after.');
  const giveUp = setTimeout(() => { if (!clickAt) finish(); }, 15000);
  function finish() {
    clearTimeout(giveUp); mo.disconnect(); mo2.disconnect(); document.removeEventListener('click', onClick, true);
    const text = '=== Voyage creator probe, ' + VW + 'x' + VH + ', module look ' + (document.documentElement.hasAttribute('data-ftf-lobby') ? 'ON' : 'OFF') + ' ===\n' +
      '\n=== 1. full-page layers before the click ===\n' + before.layers.join('\n') +
      '\n\n=== 2. the step change ===\n' + (clickAt ? log.join('\n') : '(no click within 15 s)') +
      '\n\n=== 3. what Voyage changed (first 150) ===\n' + muts.slice(0, 150).join('\n') +
      '\n\n=== 4. full-page layers after ===\n' + layers().join('\n') +
      '\n\n=== 5. the page after (cut at 900 lines) ===\n' + map(900).join('\n') +
      '\n\n=== 6. the page before the click (cut at 700 lines) ===\n' + before.map.join('\n');
    console.log(text);
    try { if (typeof copy === 'function') { copy(text); console.log('Copied to the clipboard: paste it to Claude.'); } else navigator.clipboard.writeText(text).then(() => console.log('Copied to the clipboard: paste it to Claude.'), () => console.log('Could not copy: select the text above and copy it.')); }
    catch (e) { console.log('Could not copy: select the text above and copy it.'); }
  }
})();
