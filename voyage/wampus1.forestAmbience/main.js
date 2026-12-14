// From The Forest: Ambience (wampus1.forestAmbience)
// A Voyage+ module (tools version 1). One classic script: no import/export, no top-level await.
// Reads the save only (never writes it). Draws only in the bar and window places Voyage+ hands out.
// All pictures are drawn in code on canvases: no image files. (Sound was taken out in 0.2.0.)
(function () {
  'use strict';
  const T = VP.tools;
  const ID = VP.info.id;

  // ---------------------------------------------------------------- words
  let W = {};
  try { W = JSON.parse(VP.file('words.json') || '{}'); } catch (e) { W = {}; }
  const w = (k, d) => (W[k] !== undefined ? W[k] : d);

  // ---------------------------------------------------------------- world settings (ctx.config), all with defaults
  const DEFAULTS = {
    healthKey: 'health',          // the resource key of health in the world
    moraleKey: 'morale',          // the resource key of morale
    safe: ['village'],            // words in a place's name that mean "safe" (the village hub)
    camp: ['camp', 'campfire', 'campsite', 'bonfire', 'make camp', 'set up camp'],
    dream: ['dream', 'dreambloom', 'memory of', 'remember', 'vision'],
    threat: ['blood', 'claw', 'fang', 'hunt', 'predator', 'hiss', 'stalk', 'ambush', 'scream', 'venom',
             'talon', 'web', 'shadow', 'watching', 'teeth', 'wound', 'bleed', 'attack', 'owl', 'snake'],
    rain: ['rain', 'storm', 'downpour', 'drizzle', 'thunder'],
    fog: ['fog', 'mist', 'haze'],
    danger: {},                   // place-name word -> base danger 0..3, e.g. {"Thornwood": 2}
    theme: true,                  // the forest look on Voyage's own screen (players can still turn it off)
    inlineTags: true,             // Enhanced Combat tags in the story become paper scraps
  };
  let CFG = Object.assign({}, DEFAULTS);
  function readConfig(config) {
    CFG = Object.assign({}, DEFAULTS);
    const c = config && typeof config === 'object' ? config : {};
    for (const k of Object.keys(DEFAULTS)) {
      if (c[k] === undefined) continue;
      const want = Array.isArray(DEFAULTS[k]) ? 'array' : typeof DEFAULTS[k];
      const got = Array.isArray(c[k]) ? 'array' : typeof c[k];
      if (want === got) CFG[k] = c[k];
      else T.log('world setting "' + k + '" should be ' + want + ', it is ' + got + ': using the default');
    }
  }

  // ---------------------------------------------------------------- state
  const S = {
    started: false,
    known: false,          // false until the first look at the save
    place: '', area: '', region: '', time: '',
    scene: 'wild',         // wild | village | camp | dream | combat
    danger: 1,             // 0..3
    hp: null, hpMax: null, morale: null, moraleMax: null,
    rain: false, fog: false,
    conds: [],             // condition tags of the Enhanced Combat mod: {who, what, effect, left}
    bleed: false,
    probed: false,
    me: null,
  };
  const P = { bar: true, theme: true, plain: false }; // player settings, every save
  let bar = null, win = null;   // the DOM we drew in our places
  let raf = 0, last = 0, tick = 0;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lc = (s) => String(s == null ? '' : s).toLowerCase();
  const has = (text, list) => list.some((k) => k && text.includes(lc(k)));
  const hpFrac = () => (S.hp != null && S.hpMax ? clamp(S.hp / S.hpMax, 0, 1) : null);
  const moraleFrac = () => (S.morale != null && S.moraleMax ? clamp(S.morale / S.moraleMax, 0, 1) : null);

  // ---------------------------------------------------------------- reading the save
  // A stat can sit in the save in several shapes. Look for the key, never guess one place.
  const CUR = ['current', 'value', 'cur', 'amount', 'currentValue'];
  const MAX = ['max', 'maxValue', 'maximum', 'cap'];
  function statFrom(v, parent, key) {
    if (typeof v === 'number') {
      let max = null;
      if (parent) for (const m of ['max' + key[0].toUpperCase() + key.slice(1), key + 'Max', 'maxValue', 'max'])
        if (typeof parent[m] === 'number') { max = parent[m]; break; }
      return { cur: v, max };
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      let cur = null, max = null;
      for (const c of CUR) if (typeof v[c] === 'number') { cur = v[c]; break; }
      for (const m of MAX) if (typeof v[m] === 'number') { max = v[m]; break; }
      if (cur != null) return { cur, max };
    }
    return null;
  }
  function findStat(obj, key, depth) {
    if (!obj || typeof obj !== 'object' || depth > 5) return null;
    const k = lc(key);
    if (Array.isArray(obj)) {
      for (const it of obj) {
        if (it && typeof it === 'object' && [it.resource, it.name, it.id, it.key].some((n) => lc(n) === k)) {
          const s = statFrom(it, null, key); if (s) return s;
        }
        const s = findStat(it, key, depth + 1); if (s) return s;
      }
      return null;
    }
    for (const name of Object.keys(obj)) {
      if (lc(name) === k) { const s = statFrom(obj[name], obj, key); if (s) return s; }
    }
    for (const name of Object.keys(obj)) {
      const v = obj[name];
      if (v && typeof v === 'object') { const s = findStat(v, key, depth + 1); if (s) return s; }
    }
    return null;
  }

  function pickParty(parties, pid) {
    if (!parties || typeof parties !== 'object') return null;
    if (pid && parties[pid]) return parties[pid];
    const ids = Object.keys(parties);
    return ids.length === 1 ? parties[ids[0]] : null;
  }

  async function look(body) {
    let save;
    try { save = await T.save.read(['parties', 'characters']); }
    catch (e) { T.log('read: ' + e.message); return false; }
    if (!save) return false;
    let pid = null;
    try { pid = await T.save.partyId(); } catch (e) { /* one party is enough */ }
    const party = pickParty(save.parties, pid);
    const ps = (party && party.partyState) || {};
    S.place = String(ps.currentLocation || '');
    S.area = String(ps.currentLocationArea || '');
    S.region = String(ps.currentRegion || '');
    S.time = lc(ps.timeOfDay || '');

    // Whose character? me(), or the only player character. Never "the first one".
    let me = null;
    try { me = await T.me(); } catch (e) { me = null; }
    const chars = save.characters || {};
    const names = Object.keys(chars);
    if (!me && names.length === 1) me = names[0];
    S.me = me;
    const ch = me ? chars[me] : null;
    const hp = ch ? findStat(ch, CFG.healthKey, 0) : null;
    const mo = ch ? findStat(ch, CFG.moraleKey, 0) : null;
    S.hp = hp ? hp.cur : null; S.hpMax = hp ? hp.max : null;
    S.morale = mo ? mo.cur : null; S.moraleMax = mo ? mo.max : null;

    if (!S.probed) {
      S.probed = true;
      T.log('partyState keys: ' + Object.keys(ps).join(', ').slice(0, 400));
      if (ch) T.log('character keys: ' + Object.keys(ch).join(', ').slice(0, 400));
      else T.log('no character of my own yet (me() is ' + me + ', ' + names.length + ' characters)');
      T.log('health ' + JSON.stringify(hp) + ', morale ' + JSON.stringify(mo));
      if (body && typeof body === 'object') T.log('turnEnd body keys: ' + Object.keys(body).join(', ').slice(0, 400));
    }
    S.known = true;
    judge(ps, body);
    return true;
  }

  // Condition tags written into the story by the Enhanced Combat mod (and worlds that copy its form):
  // (Vero — Pinned | cannot stand or move from the spot | until he breaks free)
  // The newest tag for each creature and condition wins. Text from the story: shown only as text.
  const TAG = /\(([^()|\n\\]{1,60}?)\s+[\u2014\u2013-]\s+([^()|\n\\]{1,40}?)\s*\|\s*([^()|\n\\]{1,140}?)\s*\|\s*([^()|\n\\]{1,60}?)\)/g;
  function conditions(raw) {
    const seen = new Map();
    let m;
    TAG.lastIndex = 0;
    while ((m = TAG.exec(raw))) {
      const c = { who: m[1].trim(), what: m[2].trim(), effect: m[3].trim(), left: m[4].trim() };
      const key = lc(c.who) + '|' + lc(c.what);
      seen.delete(key); seen.set(key, c);
    }
    return Array.from(seen.values()).filter((c) => !/^0 turns?|ended|over|gone|removed/i.test(c.left)).slice(-8);
  }

  // The mood: from the place, the hour, Voyage's own music mood, the wounds, and words in the turn.
  function judge(ps, body) {
    let raw = '';
    try { raw = typeof body === 'string' ? body : JSON.stringify(body || ''); } catch (e) { raw = ''; }
    raw = raw.slice(-60000);
    const text = lc(raw);
    S.conds = conditions(raw);
    const mine = S.conds.filter((c) => !S.me || lc(c.who).includes(lc(S.me).split(' ')[0]));
    S.bleed = mine.some((c) => /bleed|blood/i.test(c.what + ' ' + c.effect));
    const where = lc([S.place, S.area, S.region].join(' '));
    const mood = lc(ps.musicMood || '');
    const combat = /combat|battle|fight/.test(mood) ||
      Object.keys(ps).some((k) => /combat/i.test(k) && ps[k] && (ps[k] === true || (typeof ps[k] === 'object' && Object.keys(ps[k]).length)));

    let danger = 1;
    for (const k of Object.keys(CFG.danger)) if (where.includes(lc(k))) danger = clamp(Number(CFG.danger[k]) || 0, 0, 3);
    if (/ominous|apprehens|tense|dread|fear|horror|danger|dark/.test(mood)) danger += 1;
    if (/peace|calm|triumph|hope|joy|warm/.test(mood)) danger -= 1;
    const hits = CFG.threat.filter((k) => text.includes(lc(k))).length;
    if (hits >= 2) danger += 1;
    if (hits >= 5) danger += 1;
    if (S.time === 'night' || S.time === 'midnight') danger += 0.5;
    const h = hpFrac();
    if (h != null && h < 0.35) danger += 0.5;
    if (S.bleed) danger += 0.5;

    let scene = 'wild';
    if (has(where, CFG.safe)) { scene = 'village'; danger = Math.min(danger, 0.5); }
    if (has(where, CFG.camp) || has(text, CFG.camp)) { scene = 'camp'; danger = Math.min(danger, 1); }
    if (scene === 'camp' && has(text, CFG.dream)) scene = 'dream';
    if (combat) { scene = 'combat'; danger = Math.max(danger, 2.5); }
    S.scene = scene;
    S.danger = clamp(Math.round(danger * 2) / 2, 0, 3);
    S.rain = has(text, CFG.rain);
    S.fog = has(text, CFG.fog) || S.time === 'dawn';
  }

  // ---------------------------------------------------------------- colours
  const SKY = {
    dawn: ['#2b2338', '#b07a63'], morning: ['#1f3a2e', '#7fa27c'], noon: ['#24442f', '#93b37f'],
    afternoon: ['#2a3f28', '#ad9c62'], evening: ['#1d1828', '#8f4a35'], night: ['#05090c', '#122119'],
    midnight: ['#020405', '#0a130e'], '': ['#08110d', '#1c2e24'],
  };
  const sky = () => (S.scene === 'dream' ? ['#120a1f', '#4a2f6e'] : SKY[S.time] || SKY['']);
  const dark = () => ['night', 'midnight', 'evening', ''].includes(S.time) || S.scene === 'dream';

  function grad(g, h, a, b) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, a); gr.addColorStop(1, b); return gr; }
  // small deterministic noise
  const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

  // ---------------------------------------------------------------- the strip (bar place)
  function makeButton(text, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.className = 'ftf-btn';
    b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); try { onClick(); } catch (e) { T.log('click: ' + e.message); } });
    return b;
  }

  async function openBar() {
    if (!P.bar) return;
    let at;
    try { at = await T.slots.open('bar'); } catch (e) { T.log('bar: ' + e.message); return; }
    const root = at && document.querySelector(at.selector);
    if (!root) return;
    root.textContent = '';
    const box = document.createElement('div');
    box.style.cssText = 'position:relative;height:36px;width:100%;overflow:hidden;border-radius:8px;' +
      'box-shadow:inset 0 0 0 1px rgba(160,200,140,.18)';
    const cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    const label = document.createElement('div');
    label.className = 'ftf-bar-label';
    label.style.cssText = 'position:absolute;left:12px;top:0;bottom:0;display:flex;align-items:center;gap:8px;' +
      'text-shadow:0 1px 2px #000,0 0 8px #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:36%;pointer-events:none';
    const right = document.createElement('div');
    right.style.cssText = 'position:absolute;right:6px;top:0;bottom:0;display:flex;align-items:center';
    // the conditions rack: Enhanced Combat tags as chips, between the place and the buttons
    const rack = document.createElement('div');
    rack.style.cssText = 'position:absolute;left:38%;right:80px;top:0;bottom:0;display:flex;align-items:center;' +
      'gap:5px;overflow:hidden;justify-content:flex-end';
    const campBtn = makeButton(w('barCamp', 'Camp'), () => openWindow());
    right.appendChild(campBtn);
    box.appendChild(cv); box.appendChild(label); box.appendChild(rack); box.appendChild(right);
    root.appendChild(box);
    bar = { root, cv, label, campBtn, rack };
    drawBarText();
    loop();
  }
  function closeBar() { bar = null; T.slots.close('bar').catch(() => {}); }

  function drawBarText() {
    if (!bar) return;
    const place = S.place || (S.known ? w('unknownPlace', 'Somewhere under the canopy') : w('cardTitle', 'From The Forest'));
    const time = S.time || (S.known ? w('unknownTime', 'the hour is unclear') : '');
    bar.label.textContent = place + (time ? '  \u00B7  ' + time : '');
    drawRack();
  }

  // What a condition looks like: a torn paper scrap, a glyph drawn in charcoal, one scratch a turn.
  // No emoji, no glow: it should look made by small hands, not by a screen.
  const SVGNS = 'http://www.w3.org/2000/svg';
  const GLYPH = {
    drop: ['M10 2c3 6 6 8 6 12a6 6 0 0 1-12 0c0-4 3-6 6-12z', '#8e1f1b', '#3a0c08'],
    skull: ['M4 9a6 6 0 0 1 12 0c0 3-2 4-2 6H6c0-2-2-3-2-6zM7.5 9.5h1M11.5 9.5h1M8 17h4', '#9aa36a', '#2c3214'],
    flake: ['M10 2v16M3 6l14 8M3 14l14-8', 'none', '#2f5f78'],
    flame: ['M10 18c-5-2-6-7-2-12 1 3 3 3 3 0 4 3 5 10-1 12z', '#c0601e', '#4a1e08'],
    knot: ['M3 10c4-6 10-6 14 0M3 10c4 6 10 6 14 0M7 5c3 4 3 6 0 10M13 5c-3 4-3 6 0 10', 'none', '#3a3024'],
    spiral: ['M10 10c0-2 3-2 3 0s-3 4-5 2-1-7 3-7 6 4 5 8', 'none', '#6b5a1a'],
    eye: ['M2 10c4-5 12-5 16 0-4 5-12 5-16 0z', '#cfc6ae', '#2a2116'],
    down: ['M10 3v12M5 10l5 6 5-6', 'none', '#4a3018'],
    leaf: ['M3 17C3 8 9 3 17 3c0 8-5 14-14 14zM4 16 15 5', '#556b2a', '#243012'],
    star: ['M10 2l2 6h6l-5 4 2 6-5-4-5 4 2-6-5-4h6z', '#c9a25a', '#5a4210'],
    crack: ['M3 4l6 5-3 3 6 4M12 3l-2 6', 'none', '#5a3a12'],
    shake: ['M4 6c3-2 5 2 8 0s4 2 4 2M4 11c3-2 5 2 8 0s4 2 4 2M4 16c3-2 5 2 8 0', 'none', '#4a3a6a'],
    mark: ['M5 5l10 10M15 5 5 15', 'none', '#3a3024'],
  };
  const KINDS = [
    [/bleed|blood|wound|gash|cut/, 'drop', '#dcc3a4'], [/poison|venom|sick|toxin/, 'skull', '#c9cc9e'],
    [/frozen|freez|ice|cold|chill/, 'flake', '#c7d2cf'], [/burn|fire|flame|scorch/, 'flame', '#e0c09a'],
    [/pinned|trapped|stuck|grappl|caught|web|bound|restrain|crippl/, 'knot', '#cbc2ab'],
    [/stun|daze|dizzy|concuss/, 'spiral', '#dccf9e'], [/fear|afraid|fright|shaken|panic|terror/, 'shake', '#c9c0d6'],
    [/blind|dark|smoke/, 'eye', '#bdb6a6'], [/prone|knocked|fallen|down/, 'down', '#d0bfa0'],
    [/hidden|stealth|unseen|camouflag/, 'leaf', '#bcc792'], [/inspired|steady|brave|blessed|guard|shield|protect/, 'star', '#dfd0a0'],
    [/collaps|crumbl|flood|storm|rumbl/, 'crack', '#d2c19c'],
  ];
  function kindOf(c) {
    const t = lc(c.what + ' ' + c.effect);
    for (const [re, g, paper] of KINDS) if (re.test(t)) return { g, paper };
    return { g: 'mark', paper: '#d8c9a3' };
  }
  function glyphEl(name, size) {
    const [d, fill, stroke] = GLYPH[name] || GLYPH.mark;
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20'); svg.setAttribute('width', size); svg.setAttribute('height', size);
    svg.style.cssText = 'flex:none;display:block';
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', d); path.setAttribute('fill', fill); path.setAttribute('stroke', stroke);
    path.setAttribute('stroke-width', '1.6'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }
  const HAND = "'FTF Hand','Caveat','Segoe Print','Bradley Hand','Comic Neue',cursive";
  const SCRAP = 'polygon(0 12%,7% 0,30% 6%,55% 0,80% 5%,100% 0,97% 45%,100% 100%,70% 94%,40% 100%,15% 93%,0 100%,3% 55%)';
  const turnsLeft = (c) => { const m = /(\d+)\s*turns?/i.exec(c.left); return m ? Number(m[1]) : null; };

  const hideNote = () => { if (TH.note) TH.note.style.display = 'none'; };
  function drawRack() {
    hideNote();
    if (!bar || !bar.rack) return;
    bar.rack.textContent = '';
    S.conds.forEach((c, i) => bar.rack.appendChild(chipFor(c, i)));
  }

  function paintBar(t) {
    const cv = bar.cv, dpr = window.devicePixelRatio || 1;
    const W0 = cv.clientWidth, H0 = cv.clientHeight;
    if (!W0 || !H0) return;
    if (cv.width !== Math.round(W0 * dpr) || cv.height !== Math.round(H0 * dpr)) { cv.width = Math.round(W0 * dpr); cv.height = Math.round(H0 * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [top, bot] = sky();
    g.fillStyle = grad(g, H0, top, bot); g.fillRect(0, 0, W0, H0);

    // warm glow of a fire on the left at camp; violet bloom in a dream
    if (S.scene === 'camp' || S.scene === 'dream') {
      const fl = 0.75 + 0.25 * Math.sin(t * 9) * Math.sin(t * 3.7);
      const rg = g.createRadialGradient(40, H0, 2, 40, H0, 160);
      rg.addColorStop(0, S.scene === 'dream' ? 'rgba(200,140,255,' + 0.5 * fl + ')' : 'rgba(255,150,60,' + 0.55 * fl + ')');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(0, 0, W0, H0);
    }

    // trunks and stalks, giant to a mouse: scattered, of many widths, two depths, swaying a little
    for (let layer = 0; layer < 2; layer++) {
      const n = Math.ceil(W0 / (layer ? 70 : 45));
      for (let i = 0; i < n; i++) {
        const seed = i * 13.7 + layer * 101;
        const x = hash(seed) * (W0 + 40) - 20;
        const tw = layer ? 6 + hash(seed + 1) * 20 : 3 + hash(seed + 1) * 10;
        const lean = Math.sin(t * 0.3 + seed) * (layer ? 1.2 : 0.6) + (hash(seed + 2) - 0.5) * 8;
        g.fillStyle = layer ? 'rgba(5,10,7,' + (0.75 + hash(seed + 3) * 0.2) + ')' : 'rgba(14,26,19,' + (0.35 + hash(seed + 3) * 0.35) + ')';
        g.beginPath(); g.moveTo(x, H0); g.lineTo(x + lean, 0); g.lineTo(x + lean + tw * 0.8, 0); g.lineTo(x + tw, H0); g.fill();
      }
    }

    // drifting fog
    const fogA = (S.fog ? 0.22 : 0.08) + (S.scene === 'dream' ? 0.1 : 0);
    for (let i = 0; i < 6; i++) {
      const x = ((t * (6 + i * 2) + i * 173) % (W0 + 300)) - 150;
      const y = H0 * (0.45 + 0.3 * hash(i + 3));
      const eg = g.createRadialGradient(x, y, 1, x, y, 120);
      eg.addColorStop(0, S.scene === 'dream' ? 'rgba(190,160,230,' + fogA + ')' : 'rgba(170,190,175,' + fogA + ')');
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = eg; g.fillRect(x - 120, 0, 240, H0);
    }

    // one colour for the whole scene, like ink washed in a single hue: what follows keeps its own colour
    const pal = PALS[S.palette] || PALS.night;
    g.globalCompositeOperation = 'color'; g.globalAlpha = 0.9;
    g.fillStyle = pal.mid; g.fillRect(0, 0, W0, H0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;

    // eyes in the dark when the woods feel hunted
    if (S.danger >= 2 && dark()) {
      const pairs = S.danger >= 3 ? 3 : 1;
      for (let i = 0; i < pairs; i++) {
        const cyc = (t * 0.17 + i * 0.37) % 1;          // each pair lives a while, then moves
        const k = Math.floor(t * 0.17 + i * 0.37);
        const blink = Math.sin(t * 2.3 + i) > 0.96 ? 0 : 1;
        const a = Math.sin(cyc * Math.PI) * blink * 0.9;
        if (a < 0.05) continue;
        const x = 180 + hash(k * 7 + i) * Math.max(10, W0 - 380), y = 9 + hash(k * 3 + i) * 12;
        g.fillStyle = 'rgba(255,' + (S.danger >= 3 ? 60 : 190) + ',60,' + a + ')';
        g.beginPath(); g.ellipse(x, y, 1.8, 1.1, 0, 0, 7); g.ellipse(x + 7, y, 1.8, 1.1, 0, 0, 7); g.fill();
      }
    }

    // fireflies at dusk and night, pollen and dust by day, spores in a dream
    const motes = S.scene === 'dream' ? 40 : dark() ? (S.danger >= 2 ? 6 : 22) : 14;
    for (let i = 0; i < motes; i++) {
      const sx = hash(i * 9.1), sy = hash(i * 4.3);
      const x = (sx * W0 + Math.sin(t * 0.4 + i) * 30 + t * 4) % W0;
      const y = S.scene === 'dream' ? (H0 - ((t * (4 + sy * 6) + sy * H0) % H0)) : sy * H0 + Math.sin(t * 0.9 + i * 2) * 4;
      if (dark() && S.scene !== 'dream') {
        const glow = Math.max(0, Math.sin(t * (1 + sx) + i * 5));
        g.globalAlpha = glow * 0.9; g.fillStyle = pal.acc;
        g.beginPath(); g.arc(x, y, 1.2 + glow, 0, 7); g.fill();
        g.globalAlpha = glow * 0.15;
        g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
        g.globalAlpha = 1;
      } else {
        g.fillStyle = S.scene === 'dream' ? 'rgba(230,200,255,.7)' : 'rgba(255,245,200,.35)';
        g.fillRect(x, y, 1.2, 1.2);
      }
    }

    // rain
    if (S.rain) {
      g.strokeStyle = 'rgba(180,200,220,.35)'; g.lineWidth = 1; g.beginPath();
      for (let i = 0; i < W0 / 6; i++) {
        const x = (hash(i) * W0 + t * 40) % W0, y = (hash(i + 50) * H0 + t * 260) % (H0 + 10) - 10;
        g.moveTo(x, y); g.lineTo(x - 2, y + 7);
      }
      g.stroke();
    }

    // grass blades along the bottom, tall as trees to a beetle
    const n = Math.ceil(W0 / 4);
    for (let i = 0; i < n; i++) {
      const x = i * 4 + hash(i) * 3;
      const hgt = 8 + hash(i + 7) * 18;
      const sway = Math.sin(t * 1.3 + i * 0.25) * (2 + S.danger) + Math.sin(t * 0.37 + i) * 1.5;
      g.strokeStyle = hash(i + 2) > 0.5 ? '#000' : pal.ink;
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, H0); g.quadraticCurveTo(x + sway * 0.3, H0 - hgt * 0.6, x + sway, H0 - hgt); g.stroke();
    }

    // a vignette so the text reads
    const vg = g.createLinearGradient(0, 0, W0, 0);
    vg.addColorStop(0, 'rgba(0,0,0,.55)'); vg.addColorStop(0.45, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = vg; g.fillRect(0, 0, W0, H0);
    // wounds: a red pulse at the edges in time with the heartbeat
    const h = hpFrac();
    if (h != null && h < 0.5) {
      const rate = 1 + (0.5 - h) * 3;               // beats per second
      const ph = (t * rate) % 1;
      const beat = Math.exp(-ph * 9) + 0.6 * Math.exp(-Math.max(0, ph - 0.18) * 9) * (ph > 0.18 ? 1 : 0);
      const a = clamp(0.25 + (0.5 - h) * 1.6, 0, 0.85) * (0.45 + 0.55 * beat);
      const lg = g.createLinearGradient(0, 0, W0, 0);
      lg.addColorStop(0, 'rgba(150,10,10,' + a + ')'); lg.addColorStop(0.22, 'rgba(150,10,10,0)');
      lg.addColorStop(0.82, 'rgba(150,10,10,0)'); lg.addColorStop(1, 'rgba(150,10,10,' + a + ')');
      g.fillStyle = lg; g.fillRect(0, 0, W0, H0);
    }
    // bleeding: drops run down both edges of the strip
    if (S.bleed) {
      for (let i = 0; i < 6; i++) {
        const x = i < 3 ? 4 + i * 7 : W0 - 6 - (i - 3) * 7;
        const ph = (t * (0.35 + hash(i) * 0.25) + hash(i + 4)) % 1;
        const y = ph * (H0 + 8) - 4;
        g.fillStyle = 'rgba(215,25,30,' + (1 - ph * 0.4) + ')';
        g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.moveTo(x - 2.6, y); g.lineTo(x, y - 7); g.lineTo(x + 2.6, y); g.fill();
        g.fillStyle = 'rgba(160,15,20,.6)'; g.fillRect(x - 0.7, 0, 1.4, Math.max(0, y - 4));
      }
    }
    // low morale greys the strip
    const m = moraleFrac();
    if (m != null && m < 0.4) { g.fillStyle = 'rgba(40,40,40,' + (0.4 - m) * 0.9 + ')'; g.fillRect(0, 0, W0, H0); }
  }

  // ---------------------------------------------------------------- the campfire window
  async function openWindow() {
    const dream = S.scene === 'dream';
    let at;
    try { at = await T.slots.open('window', { title: dream ? w('windowTitleDream', 'The Dreambloom') : w('windowTitle', 'The fire') }); }
    catch (e) { T.log('window: ' + e.message); return; }
    const root = at && document.querySelector(at.selector);
    if (!root) return;
    root.textContent = '';
    const box = document.createElement('div');
    box.style.cssText = 'padding:0 12px;font:14px/1.45 Georgia,serif;color:#e7e2cf';
    const cv = document.createElement('canvas');
    cv.style.cssText = 'display:block;width:100%;height:260px;border-radius:8px;background:#050806';
    const line = document.createElement('p');
    line.style.cssText = 'margin:10px 2px 8px;font-style:italic;color:#d8cfb0';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px';
    for (const a of w('campActions', [])) {
      if (!a || !a.text) continue;
      const b = makeButton(a.text, async () => {
        try { const ok = await T.fillAction(String(a.action || a.text)); if (ok === false) T.log('the action box is closed now'); }
        catch (e) { T.log('fill: ' + e.message); }
      });
      b.style.marginLeft = '0';
      row.appendChild(b);
    }
    box.appendChild(cv); box.appendChild(line); box.appendChild(row);
    root.appendChild(box);
    win = { root, cv, line };
    win.line.textContent = dream ? w('dreamLine', '') : w('campLine', '');
    loop();
  }

  function creature(g, kind, x, y, s, t, lit) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = lit;
    if (kind === 'mouse') {
      g.beginPath(); g.ellipse(0, -10, 11, 9, 0, 0, 7); g.fill();               // body
      g.beginPath(); g.arc(9, -17, 6, 0, 7); g.fill();                           // head
      g.beginPath(); g.arc(7, -24, 4, 0, 7); g.arc(13, -23, 3.5, 0, 7); g.fill(); // ears
      g.strokeStyle = lit; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-10, -5);
      g.quadraticCurveTo(-22, 0 + Math.sin(t * 2) * 2, -26, -8); g.stroke();     // tail
    } else if (kind === 'beetle') {
      g.beginPath(); g.ellipse(0, -8, 12, 8, 0, Math.PI, 0); g.fill();
      g.beginPath(); g.arc(12, -6, 4, 0, 7); g.fill();
      g.strokeStyle = lit; g.lineWidth = 1.2; g.beginPath();
      for (const lx of [-7, 0, 7]) { g.moveTo(lx, -2); g.lineTo(lx - 3, 0); }
      g.moveTo(14, -9); g.quadraticCurveTo(20, -18, 22 + Math.sin(t * 3) * 1.5, -20); g.stroke();
    } else { // moth, wings breathing
      const f = 1 + Math.sin(t * 1.7) * 0.08;
      g.beginPath(); g.ellipse(0, -12, 3, 9, 0, 0, 7); g.fill();
      g.beginPath(); g.moveTo(0, -16); g.lineTo(-14 * f, -26); g.lineTo(-11 * f, -8); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(0, -16); g.lineTo(14 * f, -26); g.lineTo(11 * f, -8); g.closePath(); g.fill();
    }
    g.restore();
  }

  function paintWindow(t) {
    const cv = win.cv, dpr = window.devicePixelRatio || 1;
    const W0 = cv.clientWidth, H0 = cv.clientHeight;
    if (!W0 || !H0) return;
    if (cv.width !== Math.round(W0 * dpr) || cv.height !== Math.round(H0 * dpr)) { cv.width = Math.round(W0 * dpr); cv.height = Math.round(H0 * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dream = S.scene === 'dream';
    const cx = W0 / 2, gy = H0 - 34;
    const fl = 0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 4.3) + 0.05 * Math.sin(t * 23);

    g.fillStyle = grad(g, H0, dream ? '#0d0618' : '#020403', dream ? '#2a1840' : '#0b120d'); g.fillRect(0, 0, W0, H0);
    // stars through a gap in the canopy
    for (let i = 0; i < 40; i++) {
      const a = 0.3 + 0.7 * Math.max(0, Math.sin(t * (0.5 + hash(i)) + i));
      g.fillStyle = 'rgba(220,230,255,' + a * 0.6 + ')';
      g.fillRect(cx - 120 + hash(i * 3) * 240, 6 + hash(i * 5) * 40, 1, 1);
    }
    // giant stalks, mushrooms and a fern: the scale of small creatures
    g.fillStyle = dream ? '#160c24' : '#07100a';
    for (let i = 0; i < 7; i++) {
      const x = hash(i * 11) * W0, wd = 10 + hash(i) * 18, lean = Math.sin(t * 0.25 + i) * 3;
      g.beginPath(); g.moveTo(x, H0); g.lineTo(x + lean, 0); g.lineTo(x + lean + wd, 0); g.lineTo(x + wd, H0); g.fill();
    }
    const mush = (x, h, r) => { g.fillRect(x - 4, gy - h, 8, h); g.beginPath(); g.ellipse(x, gy - h, r, r * 0.55, 0, Math.PI, 0); g.fill(); };
    mush(W0 * 0.12, 70, 34); mush(W0 * 0.86, 52, 26); mush(W0 * 0.93, 30, 15);

    // the Dreambloom in a dream: a strange glowing flower that opens and breathes
    if (dream) {
      const bx = W0 * 0.78, by = gy - 70, open = 0.75 + 0.25 * Math.sin(t * 0.8);
      const rg = g.createRadialGradient(bx, by, 2, bx, by, 120);
      rg.addColorStop(0, 'rgba(230,170,255,.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(bx - 120, by - 120, 240, 240);
      g.strokeStyle = '#3b2a52'; g.lineWidth = 4; g.beginPath(); g.moveTo(bx, gy); g.quadraticCurveTo(bx - 14, gy - 35, bx, by); g.stroke();
      for (let p = 0; p < 7; p++) {
        const ang = p / 7 * Math.PI * 2 + t * 0.1;
        g.save(); g.translate(bx, by); g.rotate(ang);
        g.fillStyle = 'rgba(200,140,250,.75)';
        g.beginPath(); g.ellipse(0, -14 * open, 6, 16 * open, 0, 0, 7); g.fill();
        g.restore();
      }
      g.fillStyle = '#fff2b0'; g.beginPath(); g.arc(bx, by, 5, 0, 7); g.fill();
    }

    // firelight on the ground
    const lr = g.createRadialGradient(cx, gy, 4, cx, gy, 230 * fl);
    lr.addColorStop(0, dream ? 'rgba(190,140,255,.55)' : 'rgba(255,140,50,.6)');
    lr.addColorStop(0.5, dream ? 'rgba(120,70,200,.18)' : 'rgba(200,80,20,.18)');
    lr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lr; g.fillRect(0, 0, W0, H0);
    g.fillStyle = dream ? '#120a1c' : '#0a0705'; g.fillRect(0, gy, W0, H0 - gy);

    // creatures around the fire, lit on the side that faces it
    // each is drawn twice: a rim of firelight shifted toward the fire, then the dark body
    const rim = dream ? 'rgba(200,150,255,' + 0.8 * fl + ')' : 'rgba(255,150,60,' + 0.85 * fl + ')';
    const body = dream ? '#1c1328' : '#1a100a';
    const sit = (kind, x, s, flip) => {
      for (const [dx, col] of [[flip ? -2 : 2, rim], [0, body]]) {
        g.save();
        if (flip) { g.translate(x + dx, 0); g.scale(-1, 1); g.translate(-x, 0); creature(g, kind, x, gy, s, t, col); }
        else creature(g, kind, x + dx, gy, s, t, col);
        g.restore();
      }
    };
    sit('mouse', cx - 100, 2.1, false);
    sit('beetle', cx + 100, 1.9, true);
    sit('moth', cx + 46, 1.6, true);

    // stones and sticks
    g.fillStyle = '#1a1512';
    for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(cx - 30 + i * 10, gy + 2, 6, 4, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#2b1a0e'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx - 18, gy); g.lineTo(cx + 14, gy - 10); g.moveTo(cx + 18, gy); g.lineTo(cx - 12, gy - 10); g.stroke();

    // the flame: layered tongues that flicker
    const layers = dream
      ? [['rgba(120,60,200,.8)', 30, 46], ['rgba(190,130,255,.85)', 20, 34], ['rgba(250,230,255,.9)', 10, 20]]
      : [['rgba(200,50,10,.85)', 28, 50], ['rgba(255,140,30,.9)', 19, 36], ['rgba(255,230,140,.95)', 9, 20]];
    for (const [col, wd, ht] of layers) {
      g.fillStyle = col; g.beginPath(); g.moveTo(cx - wd / 2, gy - 6);
      const k = 5;
      for (let i = 0; i <= k; i++) {
        const x = cx - wd / 2 + (wd * i) / k;
        const tip = ht * fl * (0.6 + 0.4 * Math.abs(Math.sin(t * (6 + i) + i * 2)));
        g.quadraticCurveTo(x - wd / k / 2, gy - 6 - tip * 0.4, x, gy - 6 - (i % 2 ? tip : tip * 0.55));
      }
      g.lineTo(cx + wd / 2, gy - 6); g.closePath(); g.fill();
    }
    // embers, or spores in a dream
    for (let i = 0; i < 26; i++) {
      const life = (t * (0.25 + hash(i) * 0.3) + hash(i + 9)) % 1;
      const x = cx + (hash(i * 2) - 0.5) * 30 + Math.sin(t * 2 + i) * 10 * life;
      const y = gy - 10 - life * (dream ? 220 : 160);
      g.fillStyle = dream ? 'rgba(230,200,255,' + (1 - life) + ')' : 'rgba(255,' + Math.round(160 + 80 * (1 - life)) + ',60,' + (1 - life) + ')';
      g.fillRect(x, y, 1.6, 1.6);
    }
    // the dark presses in harder when the woods feel hunted
    const edge = 0.55 + S.danger * 0.1;
    const vg = g.createRadialGradient(cx, gy - 30, 60, cx, gy - 30, Math.max(W0, H0) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,' + edge + ')');
    g.fillStyle = vg; g.fillRect(0, 0, W0, H0);
  }

  // ---------------------------------------------------------------- the drawing loop (about 30 frames a second)
  function loop() {
    if (raf) return;
    const step = (now) => {
      raf = 0;
      if (bar && !bar.cv.isConnected) bar = null;
      if (win && !win.cv.isConnected) win = null;
      if (!bar && !win) return;
      raf = requestAnimationFrame(step);
      if (document.hidden || now - last < 33) return;
      last = now;
      const t = now / 1000;
      try { if (bar) paintBar(t); if (win) paintWindow(t); }
      catch (e) { T.log('draw: ' + e.message); cancelAnimationFrame(raf); raf = 0; }
    };
    raf = requestAnimationFrame(step);
  }

  function saveSettings() { T.settings.save({ bar: P.bar, theme: P.theme, plain: P.plain }).catch((e) => T.log('settings: ' + e.message)); }

  // ---------------------------------------------------------------- the forest look on Voyage's own screen
  // theme.css restyles Voyage's game screen through the data-voyage-* names Voyage gives its parts.
  // Nothing is moved, hidden or resized; every change hangs on html[data-ftf-theme] and goes at stop.
  // The only text change: Enhanced Combat tags in the story become paper scraps (the tag's words go
  // into the scrap and its note, and come back when the look is turned off).
  const TH = { marked: [], on: false, style: null, vars: null, base: null, palette: '', fonts: [], obs: null, timer: 0, tagged: new Map(), note: null, pos: [], told: false };
  const HOOKS = ['[data-voyage-scene]', '[data-voyage-foreground]', '[data-voyage-navigation]', '[data-voyage-center-column]',
    '[data-voyage-story-narrative]', '[data-voyage-dialogue-box]', '[data-voyage-input-area]', '[data-voyage-input-area] textarea'];

  // ---- the scene colours. Each scene is washed in nearly one hue, with one bright accent.
  // ink: darkest, mid: the wash, light: far fog and frame lines, text: story letters, acc: health, conditions.
  const PALS = {
    night: { ink: '#08131a', mid: '#2c5560', light: '#a6c8c2', text: '#dbe9e5', acc: '#a6e22e' },
    day:   { ink: '#16111e', mid: '#6c6577', light: '#e2dee6', text: '#eeebf0', acc: '#ff4f8b' },
    dusk:  { ink: '#1b0e12', mid: '#6b3e46', light: '#d9b1a6', text: '#f0dcd4', acc: '#ff5a3c' },
    dream: { ink: '#120920', mid: '#503479', light: '#d0bdf0', text: '#e9e0f8', acc: '#e7c2ff' },
    camp:  { ink: '#190f08', mid: '#6b4626', light: '#e6c9a0', text: '#f2e4cc', acc: '#ffb347' },
  };
  function paletteOf() {
    if (S.scene === 'dream') return 'dream';
    if (S.scene === 'camp' || S.scene === 'village') return 'camp';
    if (S.time === 'evening' || S.time === 'dawn') return 'dusk';
    if (['morning', 'noon', 'afternoon'].includes(S.time)) return 'day';
    return 'night';
  }
  function paletteCss() {
    return Object.keys(PALS).map((k) => {
      const p = PALS[k];
      return 'html[data-ftf-palette="' + k + '"]{--ftf-ink:' + p.ink + ';--ftf-mid:' + p.mid + ';--ftf-light:' + p.light +
        ';--ftf-text:' + p.text + ';--ftf-acc:' + p.acc + '}';
    }).join('\n');
  }

  // ---- pictures, drawn as ink: thick black lines made to wobble, spiral grain, cross-hatching.
  const svgUrl = (wd, ht, body, extra) => 'url("data:image/svg+xml,' + encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='" + wd + "' height='" + ht + "' viewBox='0 0 " + wd + ' ' + ht + "'" + (extra || '') + '>' + body + '</svg>') + '")';
  const f1 = (n) => n.toFixed(1);
  // the hand's wobble: every line drawn through this filter shakes a little, like a dip pen
  const WOBBLE = (id, scale, seed) => "<filter id='" + id + "' x='-5%' y='-5%' width='110%' height='110%'><feTurbulence type='fractalNoise' baseFrequency='.035' numOctaves='2' seed='" +
    seed + "'/><feDisplacementMap in='SourceGraphic' scale='" + scale + "' xChannelSelector='R' yChannelSelector='G'/></filter>";
  function spiral(cx, cy, r, turns, flat) {
    let d = '';
    const steps = Math.round(turns * 18);
    for (let i = 0; i <= steps; i++) {
      const a = i / 18 * Math.PI * 2, rr = r * i / steps;
      d += (i ? ' L' : 'M') + f1(cx + Math.cos(a) * rr) + ' ' + f1(cy + Math.sin(a) * rr * flat);
    }
    return d;
  }
  function trunk(p, wd, ht, flip, seed) {
    // grain: long lines that swell around two spiral knots; ends meet so the tile repeats
    const k1 = ht * (0.25 + hash(seed) * 0.15), k2 = ht * (0.62 + hash(seed + 1) * 0.15);
    let grain = '';
    for (let i = 0; i < 6; i++) {
      const x0 = wd * (0.12 + i * 0.13);
      let d = 'M' + f1(x0) + ' -4';
      for (let y = 0; y <= ht + 4; y += 8) {
        const push = 7 * Math.exp(-Math.pow((y - k1) / 30, 2)) * (x0 < wd * 0.5 ? -1 : 1) + 6 * Math.exp(-Math.pow((y - k2) / 26, 2)) * (x0 < wd * 0.6 ? -1 : 1);
        d += ' L' + f1(x0 + push + Math.sin(y / 33 + i) * 1.6) + ' ' + y;
      }
      grain += "<path d='" + d + "' stroke='" + (i % 2 ? '#000' : p.light) + "' stroke-opacity='" + (i % 2 ? 0.75 : 0.35) + "' stroke-width='" + (i % 2 ? 1.8 : 1) + "' fill='none'/>";
    }
    const knots = "<path d='" + spiral(wd * 0.42, k1, wd * 0.2, 2.6, 1.5) + "' stroke='#000' stroke-width='2' fill='none'/>" +
      "<path d='" + spiral(wd * 0.6, k2, wd * 0.16, 2.2, 1.6) + "' stroke='" + p.light + "' stroke-opacity='.45' stroke-width='1.2' fill='none'/>";
    // the trunk's own body: dark at the outer edge, the wash on the inside, an inked edge line
    const body = '<defs>' + WOBBLE('w', 5, seed) + "<linearGradient id='g' x1='0' x2='1'><stop offset='0' stop-color='#000'/><stop offset='.55' stop-color='" + p.ink +
      "'/><stop offset='.88' stop-color='" + p.mid + "'/><stop offset='1' stop-color='" + p.mid + "' stop-opacity='0'/></linearGradient></defs>" +
      "<g" + (flip ? " transform='translate(" + wd + ",0) scale(-1,1)'" : '') + "><g filter='url(#w)'>" +
      "<rect x='-6' y='-6' width='" + wd * 0.9 + "' height='" + (ht + 12) + "' fill='url(#g)'/>" + grain + knots +
      "<path d='M" + f1(wd * 0.9) + " -6 L" + f1(wd * 0.9) + ' ' + (ht + 6) + "' stroke='#000' stroke-width='3.5'/></g></g>";
    return svgUrl(wd, ht, body, " preserveAspectRatio='none'");
  }
  function branch(p) {
    const W2 = 1200, H2 = 96;
    const main = 'M-20 20 C 160 40 300 6 470 24 S 760 44 930 20 S 1130 12 1220 26';
    let twigs = '', pods = '';
    for (let i = 0; i < 13; i++) {
      const x = 40 + i * 92 + hash(i + 30) * 40, y = 24 + Math.sin(x / 140) * 8;
      const dx = (hash(i) - 0.5) * 60, dy = 22 + hash(i + 5) * 40;
      twigs += "<path d='M" + f1(x) + ' ' + f1(y) + ' q' + f1(dx * 0.3) + ' ' + f1(dy * 0.6) + ' ' + f1(dx) + ' ' + f1(dy) + "' stroke='#000' stroke-width='" + f1(2 + hash(i + 2) * 2.5) + "' fill='none' stroke-linecap='round'/>";
      if (i % 3 === 1) twigs += "<path d='" + spiral(x + dx, y + dy, 5, 1.6, 1) + "' stroke='#000' stroke-width='1.6' fill='none'/>";
      if (i % 4 === 2) pods += "<ellipse cx='" + f1(x + dx * 0.6) + "' cy='" + f1(y + dy * 0.75) + "' rx='3.6' ry='5' fill='" + p.light + "' fill-opacity='.85' stroke='#000' stroke-width='1.4'/>";
    }
    let moss = '';                                     // strands of moss hanging from the branch
    for (let i = 0; i < 18; i++) {
      const x = 30 + hash(i + 60) * (W2 - 60), y = 22 + Math.sin(x / 140) * 8, len = 10 + hash(i + 70) * 26;
      moss += "<path d='M" + f1(x) + ' ' + f1(y) + ' q2 ' + f1(len / 2) + ' -1 ' + f1(len) + "' stroke='" + p.mid + "' stroke-width='1.2' fill='none' stroke-opacity='.9'/>";
    }
    const body = '<defs>' + WOBBLE('w', 4, 9) + "</defs><g filter='url(#w)'>" + moss +
      "<path d='" + main + "' stroke='#000' stroke-width='15' fill='none' stroke-linecap='round'/>" +
      "<path d='" + main + "' stroke='" + p.ink + "' stroke-width='9' fill='none'/>" +
      "<path d='" + main + "' stroke='" + p.light + "' stroke-opacity='.45' stroke-width='1.2' fill='none' transform='translate(0,-2)'/>" +
      twigs + pods + '</g>';
    return svgUrl(W2, H2, body, " preserveAspectRatio='none'");
  }
  function twig(p) {
    const body = '<defs>' + WOBBLE('w', 2.5, 4) + "</defs><g filter='url(#w)'>" +
      "<path d='M2 17 C 30 9 62 19 98 10 S 128 6 138 9' stroke='#000' stroke-width='4' fill='none' stroke-linecap='round'/>" +
      "<path d='M2 16 C 30 8 62 18 98 9' stroke='" + p.light + "' stroke-opacity='.5' stroke-width='1' fill='none'/>" +
      "<path d='M44 14 l-3 -9 M70 15 l5 -8 M104 9 l2 9' stroke='#000' stroke-width='1.8' stroke-linecap='round'/>" +
      "<path d='" + spiral(128, 9, 5, 1.6, 1) + "' stroke='#000' stroke-width='1.6' fill='none'/></g>";
    return svgUrl(140, 26, body);
  }
  // the frame of a carved panel: two inked lines, a spiral in each corner (cut into a 48 square, 16 a side)
  function frame(p) {
    const c = (x, y) => "<path d='" + spiral(x, y, 5.5, 1.8, 1) + "' stroke='" + p.light + "' stroke-width='1.6' fill='" + p.ink + "'/>";
    const body = '<defs>' + WOBBLE('w', 2.2, 2) + "</defs><g filter='url(#w)' fill='none'>" +
      "<rect x='4' y='4' width='40' height='40' stroke='#000' stroke-width='4'/>" +
      "<rect x='4' y='4' width='40' height='40' stroke='" + p.light + "' stroke-width='1.8'/>" +
      "<rect x='9.5' y='9.5' width='29' height='29' stroke='" + p.light + "' stroke-opacity='.45' stroke-width='1'/>" +
      c(7, 7) + c(41, 7) + c(7, 41) + c(41, 41) + '</g>';
    return svgUrl(48, 48, body);
  }
  function grain(size) {                               // charcoal grit and smudges, over any colour
    const body = "<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.75' numOctaves='3' stitchTiles='stitch'/>" +
      "<feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.05'/></filter>" +
      "<filter id='s'><feTurbulence type='fractalNoise' baseFrequency='.018' numOctaves='2' stitchTiles='stitch' seed='5'/>" +
      "<feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.1'/></filter>" +
      "<rect width='100%' height='100%' filter='url(#s)' opacity='.35'/><rect width='100%' height='100%' filter='url(#n)' opacity='.5'/>";
    return svgUrl(size, size, body);
  }
  function artCss(name) {
    const p = PALS[name] || PALS.night;
    return 'html[data-ftf-palette]{' +
      '--ftf-grain-img:' + grain(240) + ';' +
      '--ftf-trunk-l-img:' + trunk(p, 64, 400, false, 7) + ';' +
      '--ftf-trunk-r-img:' + trunk(p, 56, 400, true, 11) + ';' +
      '--ftf-branch-img:' + branch(p) + ';' +
      '--ftf-twig-img:' + twig(p) + ';' +
      '--ftf-frame-img:' + frame(p) + ';}';
  }
  // The module's own pieces (tags, notes, the strip) are inked whether the forest look is on or not.
  function applyBase() {
    if (TH.base) return;
    TH.base = document.createElement('style');
    TH.base.id = 'ftf-ink';
    TH.base.textContent = (VP.file('ink.css') || '') + '\n' + paletteCss();
    TH.vars = document.createElement('style');
    TH.vars.id = 'ftf-ink-pictures';
    document.head.append(TH.base, TH.vars);
    setPalette();
    if (P.plain) document.documentElement.setAttribute('data-ftf-plain', '');
  }
  function setPalette() {
    const name = paletteOf();
    S.palette = name;
    if (!TH.vars || TH.palette === name) return;
    TH.palette = name;
    TH.vars.textContent = artCss(name);
    document.documentElement.setAttribute('data-ftf-palette', name);
  }
  function removeBase() {
    if (TH.base) TH.base.remove(); if (TH.vars) TH.vars.remove();
    TH.base = TH.vars = null; TH.palette = '';
    document.documentElement.removeAttribute('data-ftf-palette');
    document.documentElement.removeAttribute('data-ftf-plain');
  }

  function loadFonts() {
    if (TH.fonts.length || typeof FontFace === 'undefined') return;
    let F = null;
    try { F = JSON.parse(VP.file('fonts.json') || 'null'); } catch (e) { F = null; }
    if (!F) return;
    const list = [['FTF Fell', F.fell, {}], ['FTF Fell', F.fellItalic, { style: 'italic' }], ['FTF Fell SC', F.fellSC, {}], ['FTF Hand', F.hand, { weight: '400 700' }], ['FTF Letters', F.letters, { weight: '700' }]];
    for (const [name, b64, desc] of list) {
      if (!b64) continue;
      try {
        const bin = atob(b64), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const ff = new FontFace(name, bytes.buffer, desc);
        TH.fonts.push(ff);
        ff.load().then(() => { if (TH.fonts.includes(ff)) document.fonts.add(ff); }).catch((e) => T.log('font ' + name + ': ' + e.message));
      } catch (e) { T.log('font ' + name + ': ' + e.message); }
    }
  }

  // A layer that is not positioned paints under the backdrop picture: give it position: relative.
  // Only layers that have none, so nothing Voyage placed moves.
  function makePositioned(el) {
    if (!el || el.hasAttribute('data-ftf-pos')) return;
    if (getComputedStyle(el).position === 'static') { el.setAttribute('data-ftf-pos', ''); TH.pos.push(el); }
  }
  // Voyage's accent is a bright cyan. Rather than guess its class names, find what is painted cyan
  // and mark it, so theme.css can paint it ember instead. Each element is looked at once.
  let seen = new WeakSet();
  const rgb = (c) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c || ''); return m && (m[4] === undefined || +m[4] > 0.25) ? [+m[1], +m[2], +m[3]] : null; };
  function isAccent(c) {
    const v = rgb(c); if (!v) return false;
    const [r, g, b] = v.map((x) => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (mx < 0.35 || d / mx < 0.45) return false;               // dark or grey: not the accent
    let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    return h >= 175 && h <= 225;                                // cyan to sky blue
  }
  // Voyage's panels are a cool slate grey-blue; in the forest they are warm, dark wood.
  function isSlate(c) {
    const v = rgb(c); if (!v) return false;
    const [r, g, b] = v, mx = Math.max(r, g, b);
    return mx > 12 && mx < 80 && b >= r + 4 && b - r < 40;
  }
  function markAccents(root) {
    const els = root.querySelectorAll('*');
    for (let i = 0, n = 0; i < els.length && n < 600; i++) {
      const el = els[i];
      if (seen.has(el) || el.closest('.ftf-chip,[data-vpx-slot]')) continue;
      seen.add(el); n++;
      const cs = getComputedStyle(el);
      if (isAccent(cs.backgroundColor)) el.setAttribute('data-ftf-accent', 'bg');
      else if (isSlate(cs.backgroundColor) && !el.matches('[data-voyage-input-area],[data-voyage-dialogue-box],textarea,input'))
        el.setAttribute('data-ftf-accent', el.matches('button,[role="button"]') ? 'wood' : 'slate');
      else if (isAccent(cs.borderTopColor) && parseFloat(cs.borderTopWidth) > 0) el.setAttribute('data-ftf-accent', 'line');
      else if (isAccent(cs.color) && el.childElementCount < 3) el.setAttribute('data-ftf-accent', 'ink');
      else continue;
      TH.marked.push(el);
    }
  }
  function prepare() {
    document.querySelectorAll('[data-voyage-scene],[role="dialog"][data-state="open"]').forEach(markAccents);
    document.querySelectorAll('[data-voyage-scene]').forEach((sc) => {
      makePositioned(sc);
      for (const ch of sc.children) makePositioned(ch);
    });
    document.querySelectorAll('[data-voyage-dialogue-box],[data-voyage-input-area]').forEach(makePositioned);
  }

  function probePage() {
    if (TH.told) return;
    TH.told = true;
    T.log('screen parts found: ' + HOOKS.map((s) => s.replace(/\[data-voyage-|\]/g, '') + ' ' + document.querySelectorAll(s).length).join(', '));
    const names = new Set();
    for (const sh of Array.from(document.styleSheets)) {
      let rules; try { rules = sh.cssRules; } catch (e) { continue; }
      for (const r of Array.from(rules || [])) {
        if (!r.style || !r.selectorText || !/:root|t_voyage|t_dark|html/.test(r.selectorText)) continue;
        for (let i = 0; i < r.style.length; i++) if (r.style[i].startsWith('--')) names.add(r.style[i]);
      }
    }
    const all = Array.from(names);
    const ours = all.filter((n) => /voyage|aid|surface|accent|primary/i.test(n));
    T.log('page colour names: ' + all.length + ', voyage ones: ' + ours.join(' ').slice(0, 440));
  }

  // ---- Enhanced Combat tags, in the story text
  function noteEl() {
    if (TH.note && TH.note.isConnected) return TH.note;
    TH.note = document.createElement('div');
    TH.note.className = 'ftf-note';
    TH.note.style.display = 'none';
    TH.note.setAttribute('aria-hidden', 'true');
    document.body.appendChild(TH.note);
    return TH.note;
  }
  function chipFor(c, i) {
    const k = kindOf(c), n = turnsLeft(c);
    const ended = /^0 turns?|ended|over|gone|removed/i.test(c.left);
    const chip = document.createElement('span');
    chip.className = 'ftf-chip';
    chip.tabIndex = 0;
    chip.setAttribute('role', 'note');
    chip.setAttribute('aria-label', c.who + ', ' + c.what + ': ' + c.effect + ' (' + c.left + ')');
    chip.setAttribute('data-kind', k.g);
    if (ended) chip.classList.add('ftf-ended');
    chip.appendChild(glyphEl(k.g, 14));
    const tx = document.createElement('span');
    tx.textContent = c.who.split(' ')[0] + ', ' + lc(c.what);
    chip.appendChild(tx);
    if (n != null && !ended) {
      const no = document.createElement('span'); no.className = 'ftf-left'; no.textContent = '\u00D7' + n; chip.appendChild(no);
    }
    const show = () => { const t = noteEl(); showNote(chip, c, k, t); };
    const hide = () => { if (TH.note) TH.note.style.display = 'none'; };
    chip.addEventListener('mouseenter', show); chip.addEventListener('focus', show);
    chip.addEventListener('mouseleave', hide); chip.addEventListener('blur', hide);
    return chip;
  }
  function showNote(chip, c, k, tip) {
    tip.textContent = '';
    tip.setAttribute('data-kind', k.g);
    const h = document.createElement('div'); h.className = 'ftf-h';
    h.appendChild(glyphEl(k.g, 18)); h.appendChild(document.createTextNode(lc(c.what)));
    const who = document.createElement('div'); who.className = 'ftf-who'; who.textContent = c.who;
    const eff = document.createElement('div'); eff.textContent = c.effect;
    const left = document.createElement('div'); left.className = 'ftf-for'; left.textContent = c.left;
    tip.append(h, who, eff, left);
    tip.style.display = 'block';
    const r = chip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - 300, r.left - 10)) + 'px';
    const above = r.top - tip.offsetHeight - 10;
    tip.style.top = (above > 8 ? above : r.bottom + 10) + 'px';
  }
  function untag(node, rec) {
    hideNote();
    rec.chips.forEach((ch) => ch.remove());
    if (node.isConnected && node.nodeValue === rec.stripped) node.nodeValue = rec.original;
    TH.tagged.delete(node);
  }
  function tagPass() {
    if (TH.note && TH.note.style.display !== 'none' && !document.querySelector('.ftf-chip:hover,.ftf-chip:focus')) hideNote();
    // Voyage rewrote a line we changed (the story streams in): start that line again.
    for (const [node, rec] of Array.from(TH.tagged)) {
      if (!node.isConnected) { rec.chips.forEach((ch) => ch.remove()); TH.tagged.delete(node); }
      else if (node.nodeValue !== rec.stripped) { rec.chips.forEach((ch) => ch.remove()); TH.tagged.delete(node); }
    }
    if (!CFG.inlineTags) return;
    const todo = [];
    document.querySelectorAll('[data-voyage-story-narrative],[data-voyage-dialogue-box]').forEach((root) => {
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = tw.nextNode())) {
        const v = n.nodeValue;
        if (!v || v.indexOf('|') < 0 || TH.tagged.has(n)) continue;
        const p = n.parentElement;
        if (!p || p.closest('textarea,[contenteditable="true"],.ftf-chip')) continue;
        TAG.lastIndex = 0;
        if (TAG.test(v)) todo.push(n);
      }
    });
    for (const node of todo) {
      const original = node.nodeValue, found = [];
      TAG.lastIndex = 0;
      const stripped = original.replace(TAG, (m, a, b, c, d) => { found.push({ who: a.trim(), what: b.trim(), effect: c.trim(), left: d.trim() }); return ' '; })
        .replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;:!?])/g, '$1').replace(/[ \t]+$/, ' ');
      node.nodeValue = stripped;
      const ref = node.nextSibling, chips = found.map(chipFor);
      for (const ch of chips) node.parentNode.insertBefore(ch, ref);
      TH.tagged.set(node, { original, stripped, chips });
    }
  }
  function schedule() {
    if (!TH.on || TH.timer) return;
    TH.timer = setTimeout(() => {
      TH.timer = 0;
      try { prepare(); tagPass(); } catch (e) { T.log('look pass: ' + e.message); }
    }, 450);
  }

  function applyTheme() {
    if (TH.on || !CFG.theme || !P.theme) return;
    TH.on = true;
    loadFonts();
    const css = VP.file('theme.css') || '';
    TH.style = document.createElement('style');
    TH.style.id = 'ftf-theme';
    TH.style.textContent = css;
    document.head.append(TH.style);
    document.documentElement.setAttribute('data-ftf-theme', '');
    TH.obs = new MutationObserver(schedule);
    TH.obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    prepare(); tagPass();
    probePage();
  }
  function removeTheme(stopping) {
    if (TH.obs) TH.obs.disconnect(); TH.obs = null;
    if (TH.timer) clearTimeout(TH.timer); TH.timer = 0;
    for (const [node, rec] of Array.from(TH.tagged)) untag(node, rec);
    for (const el of TH.pos) el.removeAttribute('data-ftf-pos');
    for (const el of TH.marked) el.removeAttribute('data-ftf-accent');
    TH.marked = []; seen = new WeakSet();
    TH.pos = [];
    if (TH.style) TH.style.remove(); TH.style = null;
    if (stopping) {                     // the strip, tags and window use the letters too: they go only at stop
      for (const ff of TH.fonts) { try { document.fonts.delete(ff); } catch (e) { /* gone */ } }
      TH.fonts = [];
      if (TH.note) TH.note.remove(); TH.note = null;
      removeBase();
    }
    document.documentElement.removeAttribute('data-ftf-theme');
    TH.on = false;
  }
  function setPlain(on) {
    P.plain = on;
    if (on) document.documentElement.setAttribute('data-ftf-plain', '');
    else document.documentElement.removeAttribute('data-ftf-plain');
  }

  // ---------------------------------------------------------------- the side panel card
  function card() {
    const sc = w('scenes', {});
    const dw = w('danger', ['quiet', 'uneasy', 'hunted', 'deadly']);
    const rows = [];
    if (S.known) {
      rows.push({ label: w('rowPlace', 'Place'), value: [S.place, S.area].filter(Boolean).join(', ') || w('unknownPlace', '') });
      rows.push({ label: w('rowTime', 'Hour'), value: S.time || w('unknownTime', '') });
      rows.push({ label: w('rowScene', 'Scene'), value: sc[S.scene] || S.scene });
      rows.push({ label: w('rowDanger', 'The woods feel'), value: dw[Math.min(3, Math.floor(S.danger))] || '' });
      if (S.hp != null) rows.push({ label: w('rowHealth', 'Health'), value: S.hp + (S.hpMax ? ' / ' + S.hpMax : '') });
      if (S.morale != null) rows.push({ label: w('rowMorale', 'Morale'), value: S.morale + (S.moraleMax ? ' / ' + S.moraleMax : '') });
    }
    const text = [];
    if (!S.known) text.push(w('cardWaiting', ''));
    if (S.conds.length) {
      text.push(w('conditionsTitle', 'Conditions in the scene:'));
      for (const c of S.conds) text.push(('\u2022 ' + c.who + ': ' + c.what + ' (' + c.left + '). ' + c.effect).slice(0, 400));
    }
    return {
      title: w('cardTitle', 'From The Forest'),
      text: text.filter(Boolean),
      rows,
      buttons: [
        { id: 'camp', text: w('btnCamp', 'Campfire') },
        { id: 'bar', text: P.bar ? w('btnBarHide', 'Hide strip') : w('btnBarShow', 'Show strip') },
        { id: 'look', text: w('btnRefresh', 'Look around') },
      ].concat(CFG.theme ? [
        { id: 'theme', text: P.theme ? w('btnThemeOff', 'Plain Voyage look') : w('btnThemeOn', 'Forest look') },
      ].concat(P.theme ? [{ id: 'letters', text: P.plain ? w('btnLettersOld', 'Old letters') : w('btnLettersPlain', 'Plain letters') }] : []) : []),
    };
  }
  const draw = () => T.show(card()).catch((e) => T.log('card: ' + e.message));
  const redrawAll = () => { drawBarText(); draw(); };

  // ---------------------------------------------------------------- the moments
  VP.define({
    async gameStart(ctx) {
      try {
        readConfig(ctx.config);
        S.started = true;
        try {
          const st = (await T.settings.load()) || {};
          if (typeof st.bar === 'boolean') P.bar = st.bar;
          if (typeof st.theme === 'boolean') P.theme = st.theme;
          if (typeof st.plain === 'boolean') P.plain = st.plain;
        } catch (e) { T.log('settings: ' + e.message); }
        loadFonts();
        try { applyBase(); applyTheme(); } catch (e) { T.log('look: ' + e.message); }
        draw();
        await openBar();
      } catch (e) { T.log('gameStart: ' + e.message); }
    },

    async turnEnd(ctx, body) {
      try {
        await look(body);
        setPalette();
        if (P.bar && !bar) await openBar();
        if (win) win.line.textContent = S.scene === 'dream' ? w('dreamLine', '') : w('campLine', '');
        redrawAll();
        schedule();
      } catch (e) { T.log('turnEnd: ' + e.message); }
    },

    async panel(ctx, msg) {
      try {
        const b = msg && msg.button;
        if (b === 'camp') await openWindow();
        else if (b === 'bar') { P.bar = !P.bar; saveSettings(); if (P.bar) await openBar(); else closeBar(); }
        else if (b === 'look') { await look(null); setPalette(); }
        else if (b === 'theme') { P.theme = !P.theme; saveSettings(); if (P.theme) applyTheme(); else removeTheme(); }
        else if (b === 'letters') { setPlain(!P.plain); saveSettings(); }
        drawBarText();
      } catch (e) { T.log('panel: ' + e.message); }
      return card();
    },

    onEvent(ev) {
      try {
        if (ev && ev.slot === 'window' && ev.closed) win = null;
        if (ev && ev.slot === 'bar' && ev.closed) bar = null;
      } catch (e) { /* nothing to do */ }
    },

    stop() {
      try {
        if (raf) cancelAnimationFrame(raf); raf = 0;
        removeTheme(true);
        bar = null; win = null;
        S.known = false; S.probed = false;
      } catch (e) { /* closing anyway */ }
    },
  });
})();
