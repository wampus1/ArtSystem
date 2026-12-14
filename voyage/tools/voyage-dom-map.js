// Voyage screen map: paste into the browser console (F12, Console) on a Voyage game page, press Enter.
// It copies a text map of the page to the clipboard (and prints it). Paste that map back to Claude.
// It only reads the page: it changes nothing and sends nothing anywhere.
// Story text is cut to 40 characters a line, so the map holds little of your game's words.
(() => {
  const MAX = 6000;                          // lines at most
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'META', 'TEMPLATE', 'path', 'g', 'defs', 'use', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'stop']);
  const out = [];
  const cut = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
  function label(el) {
    let s = el.tagName.toLowerCase();
    if (el.id && !/^(radix|:r)/.test(el.id)) s += '#' + el.id;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean) : [];
    if (cls.length) s += '.' + cls.slice(0, 4).join('.') + (cls.length > 4 ? '(+' + (cls.length - 4) + ')' : '');
    for (const a of Array.from(el.attributes)) {
      if (a.name.startsWith('data-') || ['role', 'aria-label', 'type', 'placeholder', 'title', 'name'].includes(a.name))
        s += '[' + a.name + (a.value ? '="' + cut(a.value, 40) + '"' : '') + ']';
    }
    const cs = getComputedStyle(el);
    if (cs.position !== 'static') s += ' {' + cs.position + (cs.zIndex !== 'auto' ? ' z' + cs.zIndex : '') + '}';
    if (cs.display === 'none') s += ' {hidden}';
    const bg = cs.backgroundColor;
    if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') s += ' bg:' + bg.replace(/\s/g, '');
    if (cs.backgroundImage && cs.backgroundImage !== 'none') s += ' bgimg';
    if (cs.borderTopWidth !== '0px' && cs.borderTopStyle !== 'none') s += ' border:' + cs.borderTopColor.replace(/\s/g, '');
    if (el.childElementCount === 0) {
      const t = (el.textContent || '').trim().replace(/\s+/g, ' ');
      if (t) s += ' "' + cut(t, 40) + '" color:' + cs.color.replace(/\s/g, '') + ' font:' + cut(cs.fontFamily, 30) + ' ' + cs.fontSize;
    }
    return s;
  }
  const sig = (el) => el.tagName + '|' + (typeof el.className === 'string' ? el.className : '') + '|' +
    Array.from(el.attributes).filter((a) => a.name.startsWith('data-')).map((a) => a.name).join(',');
  function walk(el, depth) {
    if (out.length >= MAX) return;
    out.push('  '.repeat(depth) + label(el));
    const kids = Array.from(el.children).filter((k) => !SKIP.has(k.tagName));
    for (let i = 0; i < kids.length; i++) {
      // runs of look-alike siblings (story lines, list items): show two, then count the rest
      let j = i; while (j + 1 < kids.length && sig(kids[j + 1]) === sig(kids[i])) j++;
      const run = j - i + 1;
      walk(kids[i], depth + 1);
      if (run > 1) walk(kids[i + 1], depth + 1);
      if (run > 2) out.push('  '.repeat(depth + 1) + '… and ' + (run - 2) + ' more like it');
      i = j;
    }
  }
  walk(document.body, 0);
  // the page's colour names (CSS custom properties) that Voyage defines
  const vars = new Map();
  for (const sh of Array.from(document.styleSheets)) {
    let rules; try { rules = sh.cssRules; } catch (e) { continue; }
    for (const r of Array.from(rules || [])) {
      if (!r.style || !r.selectorText) continue;
      for (let i = 0; i < r.style.length; i++) {
        const n = r.style[i];
        if (n.startsWith('--') && !vars.has(n)) vars.set(n, r.selectorText.slice(0, 30) + ' = ' + r.style.getPropertyValue(n).trim().slice(0, 40));
      }
    }
  }
  const varLines = Array.from(vars).filter(([n]) => /voyage|aid|color|background|surface|accent|border/i.test(n)).slice(0, 400).map(([n, v]) => n + '  ' + v);
  const text = '=== Voyage screen map (' + out.length + ' lines' + (out.length >= MAX ? ', cut at ' + MAX : '') + ') ===\n' + out.join('\n') +
    '\n\n=== colour names (' + varLines.length + ' of ' + vars.size + ') ===\n' + varLines.join('\n');
  console.log(text);
  try { copy(text); console.log('%cCopied to the clipboard (' + text.length + ' characters).', 'color:#e0954a;font-weight:bold'); }
  catch (e) { console.log('Could not copy: select the text above and copy it.'); }
})();
