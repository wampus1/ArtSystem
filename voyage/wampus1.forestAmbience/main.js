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
  const P = { bar: true }; // player settings, every save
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
    b.style.cssText = 'font:16px/1 ' + "'Caveat','Segoe Print','Bradley Hand','Comic Neue',cursive" + ';color:#f0dcb5;' +
      'background:linear-gradient(#6b5033,#4b3622);border:0;border-radius:4px 7px 5px 8px;padding:4px 12px 5px;margin-left:6px;' +
      'cursor:pointer;box-shadow:inset 0 1px 0 #8a6a45,inset 0 -2px 0 #2c1e12,0 2px 4px #000a;text-shadow:0 1px 0 #2c1e12';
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
    label.style.cssText = 'position:absolute;left:12px;top:0;bottom:0;display:flex;align-items:center;gap:8px;' +
      'font:15px/1 Georgia,serif;font-variant:small-caps;color:#eadfc2;text-shadow:0 1px 3px #000,0 0 8px #000;white-space:nowrap;' +
      'overflow:hidden;text-overflow:ellipsis;max-width:36%;pointer-events:none;letter-spacing:.02em';
    const right = document.createElement('div');
    right.style.cssText = 'position:absolute;right:6px;top:0;bottom:0;display:flex;align-items:center';
    // the conditions rack: Enhanced Combat tags as chips, between the place and the buttons
    const rack = document.createElement('div');
    rack.style.cssText = 'position:absolute;left:38%;right:80px;top:0;bottom:0;display:flex;align-items:center;' +
      'gap:5px;overflow:hidden;justify-content:flex-end';
    const tip = document.createElement('div');
    tip.style.cssText = 'position:fixed;z-index:2147483001;display:none;width:260px;padding:14px 16px 12px;' +
      'background:#e2d5b4;color:#2a1f14;font:19px/1.15 ' + "'Caveat','Segoe Print','Bradley Hand','Comic Neue',cursive" + ';' +
      'box-shadow:0 10px 24px #000c;transform:rotate(-1deg);pointer-events:none;' +
      'clip-path:polygon(0 3%,12% 0,40% 2%,70% 0,100% 3%,98% 40%,100% 97%,75% 100%,45% 97%,18% 100%,0 97%,2% 50%)';
    const campBtn = makeButton(w('barCamp', 'Camp'), () => openWindow());
    right.appendChild(campBtn);
    box.appendChild(cv); box.appendChild(label); box.appendChild(rack); box.appendChild(right);
    root.appendChild(box); root.appendChild(tip);
    bar = { root, cv, label, campBtn, rack, tip };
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
  const HAND = "'Caveat','Segoe Print','Bradley Hand','Comic Neue',cursive";
  const SCRAP = 'polygon(0 12%,7% 0,30% 6%,55% 0,80% 5%,100% 0,97% 45%,100% 100%,70% 94%,40% 100%,15% 93%,0 100%,3% 55%)';
  const turnsLeft = (c) => { const m = /(\d+)\s*turns?/i.exec(c.left); return m ? Number(m[1]) : null; };

  function drawRack() {
    if (!bar || !bar.rack) return;
    bar.rack.textContent = '';
    S.conds.forEach((c, i) => {
      const k = kindOf(c), n = turnsLeft(c);
      const chip = document.createElement('div');
      chip.style.cssText = 'display:flex;align-items:center;gap:4px;flex:none;height:22px;padding:0 9px 0 5px;' +
        'background:' + k.paper + ';clip-path:' + SCRAP + ';color:#2a1f14;cursor:help;white-space:nowrap;' +
        'font:600 15px/1 ' + HAND + ';transform:rotate(' + (i % 2 ? 1.5 : -1.5) + 'deg)';
      const tx = document.createElement('span'); tx.textContent = c.who.split(' ')[0] + ', ' + lc(c.what);
      chip.appendChild(glyphEl(k.g, 14)); chip.appendChild(tx);
      if (n != null) {                                     // one scratch a turn left, up to five
        const no = document.createElement('span');
        no.style.cssText = 'font:700 14px/1 ' + HAND + ';color:#5a1e14;letter-spacing:-1px;margin-left:2px';
        no.textContent = '|'.repeat(Math.min(n, 5));
        chip.appendChild(no);
      }
      chip.addEventListener('mouseenter', () => showTip(chip, c, k));
      chip.addEventListener('mouseleave', () => { bar.tip.style.display = 'none'; });
      bar.rack.appendChild(chip);
    });
  }
  function showTip(chip, c, k) {
    const tip = bar.tip;
    tip.textContent = '';
    const thorn = document.createElement('div');
    thorn.style.cssText = 'position:absolute;left:50%;top:4px;width:4px;height:15px;border-radius:2px;background:linear-gradient(#5b3b1f,#2a1a0c);transform:rotate(18deg)';
    const h = document.createElement('div');
    h.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:8px;font:700 21px/1.1 Georgia,serif;font-variant:small-caps;color:#5a1e14';
    h.appendChild(glyphEl(k.g, 18)); h.appendChild(document.createTextNode(lc(c.what)));
    const who = document.createElement('div'); who.style.cssText = 'font:italic 14px Georgia,serif;color:#6b5a3a;margin:2px 0 6px';
    who.textContent = c.who;
    const eff = document.createElement('div'); eff.textContent = c.effect;
    const left = document.createElement('div'); left.style.cssText = 'margin-top:7px;color:#5a3d22';
    left.textContent = c.left;
    tip.append(thorn, h, who, eff, left);
    tip.style.display = 'block';
    const r = chip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - 290, r.left - 10)) + 'px';
    tip.style.top = Math.max(8, r.top - tip.offsetHeight - 10) + 'px';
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

  function saveSettings() { T.settings.save({ bar: P.bar }).catch((e) => T.log('settings: ' + e.message)); }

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
      ],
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
        } catch (e) { T.log('settings: ' + e.message); }
        draw();
        await openBar();
      } catch (e) { T.log('gameStart: ' + e.message); }
    },

    async turnEnd(ctx, body) {
      try {
        await look(body);
        if (P.bar && !bar) await openBar();
        if (win) win.line.textContent = S.scene === 'dream' ? w('dreamLine', '') : w('campLine', '');
        redrawAll();
      } catch (e) { T.log('turnEnd: ' + e.message); }
    },

    async panel(ctx, msg) {
      try {
        const b = msg && msg.button;
        if (b === 'camp') await openWindow();
        else if (b === 'bar') { P.bar = !P.bar; saveSettings(); if (P.bar) await openBar(); else closeBar(); }
        else if (b === 'look') await look(null);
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
        bar = null; win = null;
        S.known = false; S.probed = false;
      } catch (e) { /* closing anyway */ }
    },
  });
})();
