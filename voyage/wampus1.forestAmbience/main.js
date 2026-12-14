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
    b.style.cssText = 'font:600 12px/1 system-ui,sans-serif;color:#e9f0d8;background:rgba(10,20,14,.55);' +
      'border:1px solid rgba(190,220,150,.35);border-radius:999px;padding:5px 10px;margin-left:6px;cursor:pointer;' +
      'text-shadow:0 1px 2px #000;backdrop-filter:blur(2px)';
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
      'font:600 13px/1 Georgia,serif;color:#eef3df;text-shadow:0 1px 3px #000,0 0 8px #000;white-space:nowrap;' +
      'overflow:hidden;text-overflow:ellipsis;max-width:36%;pointer-events:none;letter-spacing:.02em';
    const right = document.createElement('div');
    right.style.cssText = 'position:absolute;right:6px;top:0;bottom:0;display:flex;align-items:center';
    // the conditions rack: Enhanced Combat tags as chips, between the place and the buttons
    const rack = document.createElement('div');
    rack.style.cssText = 'position:absolute;left:38%;right:80px;top:0;bottom:0;display:flex;align-items:center;' +
      'gap:5px;overflow:hidden;justify-content:flex-end';
    const tip = document.createElement('div');
    tip.style.cssText = 'position:fixed;z-index:2147483001;display:none;max-width:280px;padding:10px 12px;' +
      'background:linear-gradient(#1d1a14,#14120d);color:#ece4cf;border:1px solid #6b5a3a;border-radius:8px;' +
      'box-shadow:0 8px 28px #000a;font:13px/1.4 Georgia,serif;pointer-events:none'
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
    const glyph = { wild: '\u{1F343}', village: '\u{1F3E1}', camp: '\u{1F525}', dream: '\u{1F338}', combat: '⚔️' }[S.scene] || '\u{1F343}';
    bar.label.textContent = glyph + '  ' + place + (time ? '  ·  ' + time : '');
    drawRack();
  }

  // What a condition looks like: an icon and a colour from words in its name and effect.
  const KINDS = [
    [/bleed|blood|wound|gash|cut/, '\u{1FA78}', '#c0392b'], [/poison|venom|sick|toxin/, '\u2620\uFE0F', '#6aa84f'],
    [/frozen|freez|ice|cold|chill/, '\u2744\uFE0F', '#6fb7d9'], [/burn|fire|flame|scorch/, '\u{1F525}', '#e07b24'],
    [/pinned|trapped|stuck|grappl|caught|web|bound|restrain/, '\u26D3\uFE0F', '#9b8f7a'],
    [/stun|daze|dizzy|concuss/, '\u{1F4AB}', '#d4b84a'], [/fear|afraid|fright|shaken|panic|terror/, '\u{1F628}', '#8e7cc3'],
    [/blind|dark|smoke/, '\u{1F441}\uFE0F', '#777'], [/prone|knocked|fallen|down/, '\u2B07\uFE0F', '#a67c52'],
    [/hidden|stealth|unseen|camouflag/, '\u{1F343}', '#4f8a5b'], [/inspired|steady|brave|blessed|guard|shield|protect/, '\u2728', '#c9a25a'],
    [/collaps|crumbl|flood|storm|rumbl/, '\u26A0\uFE0F', '#e0a34a'], [/drunk|ale|wine/, '\u{1F37A}', '#d9a441'],
  ];
  function kindOf(c) {
    const t = lc(c.what + ' ' + c.effect);
    for (const [re, icon, col] of KINDS) if (re.test(t)) return { icon, col };
    return { icon: '\u25C6', col: '#a9a39a' };
  }
  const turnsLeft = (c) => { const m = /(\d+)\s*turns?/i.exec(c.left); return m ? Number(m[1]) : null; };

  function drawRack() {
    if (!bar || !bar.rack) return;
    bar.rack.textContent = '';
    for (const c of S.conds) {
      const k = kindOf(c), n = turnsLeft(c);
      const chip = document.createElement('div');
      chip.style.cssText = 'display:flex;align-items:center;gap:4px;flex:none;height:24px;padding:0 8px 0 5px;' +
        'border-radius:12px;background:rgba(12,14,10,.72);border:1px solid ' + k.col + ';color:#eee;' +
        'font:600 11px/1 system-ui,sans-serif;box-shadow:0 0 8px ' + k.col + '55;cursor:help;white-space:nowrap';
      const ic = document.createElement('span'); ic.textContent = k.icon; ic.style.fontSize = '13px';
      const tx = document.createElement('span'); tx.textContent = c.who.split(' ')[0] + ' \u00B7 ' + c.what;
      chip.appendChild(ic); chip.appendChild(tx);
      if (n != null) {                                     // one pip a turn left, up to five
        const pips = document.createElement('span'); pips.style.cssText = 'display:flex;gap:2px;margin-left:2px';
        for (let i = 0; i < Math.min(n, 5); i++) {
          const d = document.createElement('i'); d.style.cssText = 'width:4px;height:4px;border-radius:50%;background:' + k.col; pips.appendChild(d);
        }
        chip.appendChild(pips);
      }
      chip.addEventListener('mouseenter', () => showTip(chip, c, k));
      chip.addEventListener('mouseleave', () => { bar.tip.style.display = 'none'; });
      bar.rack.appendChild(chip);
    }
  }
  function showTip(chip, c, k) {
    const tip = bar.tip;
    tip.textContent = '';
    const h = document.createElement('div');
    h.style.cssText = 'font-weight:700;font-size:14px;margin-bottom:4px;color:' + k.col;
    h.textContent = k.icon + ' ' + c.what;
    const who = document.createElement('div'); who.style.cssText = 'color:#b9ad8f;font-size:12px;margin-bottom:6px';
    who.textContent = c.who;
    const eff = document.createElement('div'); eff.textContent = c.effect;
    const left = document.createElement('div'); left.style.cssText = 'margin-top:6px;color:#d8c9a0;font-style:italic';
    left.textContent = '\u231B ' + c.left;
    tip.append(h, who, eff, left);
    tip.style.display = 'block';
    const r = chip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - 290, r.left)) + 'px';
    tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px';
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
        g.fillStyle = 'rgba(220,250,140,' + glow * 0.9 + ')';
        g.beginPath(); g.arc(x, y, 1.2 + glow, 0, 7); g.fill();
        g.fillStyle = 'rgba(220,250,140,' + glow * 0.15 + ')';
        g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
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
      g.strokeStyle = hash(i + 2) > 0.5 ? '#07100b' : '#0d1b12';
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
