// Builds preview/replica.html: Voyage's real game screen, rebuilt element by element from a screen map
// (voyage/tools/voyage-screen-map.txt, made on voyage.io by voyage/tools/voyage-dom-map.js), with the real
// module running on it through the same Voyage+ mock as preview/index.html.
//
// The map keeps each element's tag, id, classes, attributes, text, colours and font, but not its size or
// layout. So the replica gets Voyage's structure, names and colours exactly, and a rough layout of its own.
// It is for checking that every selector in theme.css and main.js meets what it was written for, and
// that nothing of Voyage's is left unstyled or broken (see voyage/preview/audit.cjs).
// Voyage's colours are given as one class per element (specificity 0,1,0), like Voyage's atomic classes.
//   node voyage/preview/replica.mjs            (preview/build.mjs runs it too)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export function buildReplica() {
  const map = readFileSync(join(here, '..', 'tools', 'voyage-screen-map.txt'), 'utf8').split('\n');
  const end = map.findIndex((l, i) => i > 0 && l.startsWith('==='));
  const lines = map.slice(1, end);
  // ---- parse: indent, then  tag#id.class.class(+n) [attr="v"] {pos zN} bg:… border:… "text" color:… font:family size
  const nodes = [];
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const ind = raw.length - raw.trimStart().length, s = raw.trim();
    const more = /^… and (\d+) more like it/.exec(s);
    if (more) { nodes.push({ ind, more: +more[1] }); continue; }
    const m = /^([a-z0-9]+)((?:[#.][^\s\[{"]+)*)\s*(.*)$/i.exec(s);
    if (!m) continue;
    const n = { ind, tag: m[1].toLowerCase(), id: '', cls: [], attrs: [], text: null, kids: [], st: {} };
    for (const part of m[2].match(/[#.][^#.]+/g) || []) {
      const v = part.slice(1).replace(/\(\+\d+\)$/, '');
      if (part[0] === '#') n.id = v; else n.cls.push(v);
    }
    let rest = m[3];
    rest = rest.replace(/\[([\w-]+)(?:="([^"]*)")?\]/g, (x, k, v) => { n.attrs.push([k, (v ?? '').replace(/…$/, '')]); return ''; });
    rest = rest.replace(/\{([a-z]+)(?:\s+z(-?\d+))?\}/, (x, p, z) => { n.pos = p; n.z = z; return ''; });
    rest = rest.replace(/"((?:[^"\\]|\\.)*)"/, (x, t) => { n.text = t; return ''; });
    const bg = /bg:(\S+)/.exec(rest); if (bg) n.st.bg = fixColour(bg[1]);
    const bd = /border:(\S+)/.exec(rest); if (bd) n.st.border = fixColour(bd[1]);
    const co = /color:(\S+)/.exec(rest); if (co) n.st.color = fixColour(co[1]);
    const fo = /font:(.+?)\s(\d+)px/.exec(rest); if (fo) { n.st.font = fo[1].replace(/…$/, '').replace(/,\s*$/, ''); n.st.size = fo[2]; }
    nodes.push(n);
  }
  // ---- tree, with "… and n more like it" repeating the sibling before it
  const root = { ind: -1, kids: [] }, stack = [root];
  // The map prints two of a run of like siblings, then "… and n more like it" (at no indent). The run is
  // the deepest open element that has a like sibling just before it (same tag and attribute names).
  const sig = (n) => n.tag + n.attrs.map((a) => a[0]).join(',') + n.cls.filter((c) => !/^font/.test(c)).join('.');
  for (const n of nodes) {
    if (n.more) {
      for (let i = stack.length - 1; i > 0; i--) {
        const e = stack[i], par = stack[i - 1], j = par.kids.indexOf(e);
        if (j > 0 && sig(par.kids[j - 1]) === sig(e)) { for (let r = 0; r < n.more; r++) par.kids.push(e); break; }
      }
      continue;
    }
    while (stack.length > 1 && stack[stack.length - 1].ind >= n.ind) stack.pop();
    const parent = stack[stack.length - 1];
    parent.kids.push(n); stack.push(n);
  }
  // the game screen: from span.t_voyage down (the Next.js wrappers above it are left out)
  const find = (n) => (n.cls && n.cls.includes('t_voyage') ? n : n.kids.map(find).find(Boolean));
  const top = find(root);
  // ---- html, one class per element for Voyage's own colours
  const css = []; let k = 0;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const html = (n) => {
    const c = 'vx' + (k++), st = [];
    if (n.st.bg) st.push('background-color:' + n.st.bg);
    if (n.st.border) st.push('border:1px solid ' + n.st.border);
    if (n.st.color) st.push('color:' + n.st.color);
    if (n.st.font) st.push("font-family:" + (/VoyageIcons/.test(n.st.font) ? "'VoyageIcons', monospace" : n.st.font));
    if (n.st.size) st.push('font-size:' + n.st.size + 'px');
    // bars: a filled box with nothing in it is a fill or a track, 6 high (the map keeps no sizes)
    const leaf = !n.kids.length && n.text == null && n.tag === 'div';
    if (n.st.bg && (leaf || (n.kids.length === 1 && n.kids[0].st.bg && !n.kids[0].kids.length && n.kids[0].text == null))) st.push('height:6px;min-width:40px;border-radius:3px' + (leaf ? ';width:62%' : ''));
    if (n.tag === 'img') st.push('width:64px;height:64px;background:#555;display:block');
    if (st.length) css.push('.' + c + '{' + st.join(';') + '}');
    const attrs = n.attrs.map(([a, v]) => ' ' + a + (v === '' ? '' : '="' + esc(v) + '"')).join('');
    const cls = n.cls.concat([c]).join(' ');
    const open = '<' + n.tag + (n.id ? ' id="' + n.id + '"' : '') + ' class="' + cls + '"' + attrs + (n.pos ? ' data-rep-pos="' + n.pos + '"' : '') + '>';
    if (['img', 'input'].includes(n.tag)) return open;
    if (n.tag === 'textarea') return open + '</textarea>';
    if (n.tag === 'svg') return '<svg class="' + cls + '"' + attrs + ' width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="6" fill="currentColor"/></svg>';
    return open + (n.text != null ? esc(n.text.replace(/…$/, '')) : '') + n.kids.map(html).join('') + '</' + n.tag + '>';
  };
  const body = html(top);
  return { body, css: css.join('\n') };
}
// colours in the map are rgb(...) or rgba(...); Voyage's glass is written color(srgb … / 0.42), which the map
// prints without spaces, so it becomes the glass colour Voyage uses (#0d0d0d at 42%)
const fixColour = (c) => (/^color\(/.test(c) ? 'rgba(13,13,13,0.42)' : c);

// ---- the page: the replica on the left, the Voyage+ side panel (card, scenes, log) on the right
export function replicaPage(shell) {
  const { body, css } = buildReplica();
  const head = shell.slice(0, shell.indexOf('<body>'));
  const mock = shell.slice(shell.indexOf('<script>\n// ----- a mock of the Voyage+ module kernel'), shell.indexOf('<script>\n// ----- fake turns -----'));
  const layout = `<style>
  /* a rough layout for the replica: the map keeps no sizes */
  .rep { position: relative; height: 100vh; overflow: hidden; background: #000; font-family: 'adelle-sans', sans-serif; color: rgb(249,247,244); }
  .rep * { box-sizing: border-box; }
  .rep button { background: none; border: 0; color: inherit; font: inherit; padding: 4px 8px; cursor: pointer; }
  .rep [data-voyage-scene] { height: 100vh; display: flex; }
  .rep [data-voyage-foreground] { flex: 1; display: flex; min-width: 0; }
  .rep [data-voyage-foreground] > div { flex: 1; display: flex; gap: 8px; padding: 8px; min-width: 0; }
  .rep #voyage-left-panel { width: 290px; flex: none; display: flex; }
  .rep #voyage-left-panel > div { flex: 1; overflow: auto; padding: 10px 14px; border-radius: 12px; }
  .rep [data-voyage-center-column] { flex: 1; display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
  .rep [role="region"][aria-label="Story"] { flex: 1; overflow: auto; }
  .rep [data-voyage-story-narrative] { max-width: 720px; margin: 0 auto; padding: 8px 24px; }
  .rep [data-story-scroll-footer] { max-width: 760px; margin: 0 auto; width: 100%; }
  .rep [data-voyage-leading-panel-menu] > div, .rep [data-voyage-input-area] { display: flex; gap: 6px; align-items: flex-end; }
  .rep [data-voyage-input-area] { padding: 8px; border-radius: 16px; }
  .rep [data-voyage-input-area] > div:first-child { flex: 1; }
  .rep textarea { width: 100%; height: 48px; background: transparent; border: 0; color: inherit; resize: none; }
  .rep [data-voyage-dialogue-box] { display: flex; gap: 12px; padding: 10px; border-radius: 12px; max-width: 760px; margin: 6px auto; }
  .rep [data-voyage-nearby-portraits] { display: flex; gap: 10px; justify-content: center; }
  .rep [data-voyage-navigation] { display: none; }
  .rep .voyage-gameplay-glass-turn-separator { display: flex; align-items: center; gap: 10px; }
  .rep .voyage-gameplay-glass-turn-rule { flex: 1; height: 1px; background: rgba(255,255,255,.1); }
  .rep .voyage-gameplay-glass-turn-sections { padding: 10px 14px; border-radius: 12px; background: rgba(13,13,13,.48); }
  .rep [role="status"]:empty { display: none; }
  .rep [data-rep-pos="absolute"]:empty { display: none; }
  .wrap { display: grid; grid-template-columns: 1fr 300px; }
${css}
</style>`;
  const side = `<div class="side">
    <h3>Voyage+ side panel</h3>
    <div class="vpcard" id="card">(no card yet)</div>
    <div class="presets" id="presets"><h3>Try a scene (a fake turn)</h3></div>
    <h3 style="margin-top:14px">Voyage+ log</h3>
    <div class="log" id="log"></div>
    <textarea id="action" style="display:none"></textarea>
  </div>`;
  const driver = `<script>
// ----- fake turns on the replica: the save changes, a paragraph with Enhanced Combat tags is added
const PRESETS = ${JSON.stringify([
    ['Deep woods, afternoon', 'Bramblemoss Thicket', 'afternoon', 'calm', [18, 20], [7, 10], 'Sunlight falls in coins through the fern canopy.'],
    ['Night, something hunting', 'Thornwood Edge', 'night', 'apprehensive', [14, 20], [5, 10], 'A talon scrapes bark. (Shard — Shaken | disadvantage on careful tasks | 2 turns left) (Iorwerth — Hidden | cannot be seen while he stays still | until he moves)'],
    ['Wounded and bleeding', 'Owl Hollow', 'midnight', 'dread', [4, 20], [2, 10], 'The wound will not close. (Shard — Bleeding | loses 1 health each turn | 3 turns left)'],
    ['Campfire', 'Under the Old Root', 'evening', 'peaceful', [12, 20], [6, 10], 'You make camp beneath the old root and coax a small campfire to life.'],
    ['Dream at the Dreambloom', 'Camp in the Glimmer Fern', 'night', 'peaceful', [12, 20], [8, 10], 'At the campfire the strange flower opens, and you follow Old Gnarl into a dream.'],
    ['Misty dawn, rain', 'Puddle Fen', 'dawn', 'calm', [20, 20], [9, 10], 'Fog hangs over the fen. A cold rain begins.'],
    ['Back at the village', 'Hearthroot Village', 'morning', 'peaceful', [20, 20], [10, 10], 'The lanterns of Hearthroot sway.'],
  ])};
function turn(i) {
  const [name, loc, time, mood, hp, mo, story] = PRESETS[i];
  SAVE = {
    parties: { party1: { partyState: { currentLocation: loc, currentLocationArea: '', currentRegion: 'The Deepwood', timeOfDay: time, musicMood: mood, day: 3 } } },
    characters: { Bramble: { name: 'Bramble', resources: { health: { current: hp[0], max: hp[1] }, morale: { current: mo[0], max: mo[1] } } } },
  };
  const paras = document.querySelectorAll('[data-slot="voyage-story-reaction-paragraph"] span[data-slot="voyage-text"]');
  const last = paras[paras.length - 1];
  if (last) last.textContent = story;
  document.querySelectorAll('#presets button').forEach((b, j) => b.classList.toggle('on', j === i));
  return MOMENTS.turnEnd(ctx(), { story });
}
window.PREVIEW = { turn, presets: PRESETS };
PRESETS.forEach((p, i) => { const b = document.createElement('button'); b.textContent = p[0]; b.onclick = () => turn(i); $('presets').appendChild(b); });
(async () => { if (!MOMENTS) { logLine('its code did not load'); return; } await MOMENTS.gameStart(ctx()); await turn(1); })();
</script>`;
  return head + layout + '<body>\n<div class="wrap">\n<div class="rep">' + body + '</div>\n' + side + '\n</div>\n' + mock + '<script>\n/*MAIN*/\n</script>\n' + driver + '\n</body>\n</html>\n';
}
