// From The Forest: Ambience (wampus1.forestAmbience)
// A Voyage+ module (tools version 1). One classic script: no import/export, no top-level await.
// Reads the save only (never writes it). Draws in the window place Voyage+ hands out, and, with the
// forest look on, restyles Voyage's game screen and draws a living wood behind it (see "the wood").
// The pictures are drawn by voyage/inktool: art.json, and the forest generator bundled into this file.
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
    cards: true,                  // the hand of cards laid on typed actions (players can still turn it off)
    forestTiles: true,            // the forest of rooms (see "the forest: one room to a tile")
    forestRealm: 'The Forest',    // realms named this, with the biomes in brackets: "The Forest (Swamp, Ruins)"
    tileRealm: 'Forest Tiles',    // the realm the rooms are taken from, one row (y) to a biome
    biomeRows: {},                // other names for rows, e.g. {"8": "Fungal"}; else y 0 Swamp, 1 (or -1) Ruins, ...
    forestLoops: 0.2,             // the chance of each extra path that makes a loop (0 = a tree: one way between rooms)
    forestEvents: 0.25,           // the chance a room with no event of its own is given a random one (0 = none)
    forestEventNote: false,       // true: an action setting out for a room also carries its event (besides the room's hidden info)
    forestEventKinds: {},         // more random events or other weights: {"name": {"weight": 2, "text": "..."}}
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
  const P = { theme: true, plain: false, cards: true }; // player settings, every save
  let win = null;   // the DOM we drew in our place
  let raf = 0, last = 0, tick = 0;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lc = (s) => String(s == null ? '' : s).toLowerCase();
  const has = (text, list) => list.some((k) => k && text.includes(lc(k)));
  // the wound pictures: drawn once (the first time they are needed), rasterised for the screen's height
  function woundArt(H0) {
    const want = Math.max(240, Math.round(Math.min(1080, H0 * Math.min(1.5, window.devicePixelRatio || 1))));
    if (WOOD.wnd && (WOOD.wnd.size === want || WOOD.wnd.busy)) return WOOD.wnd.ready ? WOOD.wnd : null;
    const prev = WOOD.wnd && WOOD.wnd.ready ? WOOD.wnd : null;
    WOOD.wnd = { size: want, busy: true, ready: false };
    const job = WOOD.wnd;
    setTimeout(async () => {
      try {
        if (!WOOD.gen) WOOD.gen = FOREST_GEN();
        const art = WOOD.gen.wounds(), k = want / art.h;
        const one = async (svg) => {
          const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
          try { const im = new Image(); im.src = url; await im.decode(); const c = document.createElement('canvas'); c.width = Math.ceil(art.w * k); c.height = want; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c; }
          finally { URL.revokeObjectURL(url); }
        };
        const left = await Promise.all(art.left.map(one)), right = await Promise.all(art.right.map(one));
        if (WOOD.wnd === job) Object.assign(job, { w: art.w, h: art.h, left, right, ready: true, busy: false });
      } catch (e) { T.log('wounds: ' + e.message); if (WOOD.wnd === job) WOOD.wnd = prev; }
    }, 30);
    return prev;
  }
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
    const mine = S.me ? S.conds.filter((c) => lc(c.who).includes(lc(S.me).split(' ')[0])) : [];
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
  const dark = () => ['night', 'midnight', 'evening', ''].includes(S.time) || S.scene === 'dream';

  function grad(g, h, a, b) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, a); gr.addColorStop(1, b); return gr; }
  // small deterministic noise
  const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

  // ---------------------------------------------------------------- buttons in the window
  function makeButton(text, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.className = 'ftf-btn';
    b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); try { onClick(); } catch (e) { T.log('click: ' + e.message); } });
    return b;
  }

  // What a condition looks like: an inked tag with an icon drawn by voyage/inktool (art.json):
  // a small object per condition (drop, flask, icicles, noose...), each with its own silhouette.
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
    const im = document.createElement('img');
    im.alt = ''; im.width = im.height = size; im.draggable = false;
    im.src = glyphUrl(name, size);
    im.style.cssText = 'flex:none;display:block';
    return im;
  }
  const HAND = "'FTF Hand','Caveat','Segoe Print','Bradley Hand','Comic Neue',cursive";
  const SCRAP = 'polygon(0 12%,7% 0,30% 6%,55% 0,80% 5%,100% 0,97% 45%,100% 100%,70% 94%,40% 100%,15% 93%,0 100%,3% 55%)';
  const turnsLeft = (c) => { const m = /(\d+)\s*turns?/i.exec(c.left); return m ? Number(m[1]) : null; };

  const hideNote = () => { if (TH.note) TH.note.style.display = 'none'; };
  // ---------------------------------------------------------------- the wood behind Voyage's screen
  // A new stretch of forest is drawn every turn by the inktool generator bundled below (FOREST_GEN):
  // forestRig(seed) gives still layers and rigged ones, each bound to a bone (a pivot that turns).
  // The layers are painted in the scene's palette, rasterised once, and drawn on one canvas behind the
  // screen, each rigged layer turned a hair about its pivot: trees and branches sway, moss swings.
  // The generator runs in a worker when the page allows one, else in a quiet moment on the page.
  const WOOD = { key: '', cv: null, gen: null, worker: null, jobs: new Map(), job: 0, rig: null, cur: null, prev: null, fadeAt: 0, raf: 0, last: 0, seed: 0, busy: 0, motion: true };
  const FADE = 2.2;                                       // seconds a new wood takes to come in
  const DARK = 0.34;                                      // how much the wood is darkened under the screen
  const PAR = 16;                                         // how far (px) the nearest trees move with the pointer
  const WOOD_DPR = 1;                                     // the wood sits dimmed under the screen: no sharper than 1x
  const MG = 24;                                          // the margin (px) each group picture has, for the parallax to slide into
  const REDUCED = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  WOOD.px = WOOD.py = WOOD.tx = WOOD.ty = 0;
  // the pointer, as -1..1 from the middle of the window; the wood leans the other way, as if seen from there
  const woodPointer = (e) => { WOOD.tx = -(e.clientX / innerWidth - 0.5) * 2; WOOD.ty = -(e.clientY / innerHeight - 0.5) * 2; };
  function woodGen(seed) {
    if (typeof FOREST_GEN !== 'function') return Promise.reject(new Error('no generator'));
    if (WOOD.worker === null) {
      try {
        const src = 'const G=(' + FOREST_GEN.toString() + ')();onmessage=(e)=>{try{postMessage({id:e.data.id,rig:G.forestRig(e.data.seed)})}catch(x){postMessage({id:e.data.id,err:String(x)})}};';
        const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        WOOD.worker = new Worker(url);
        URL.revokeObjectURL(url);
        WOOD.worker.onmessage = (e) => { const j = WOOD.jobs.get(e.data.id); if (!j) return; WOOD.jobs.delete(e.data.id); e.data.err ? j.no(new Error(e.data.err)) : j.ok(e.data.rig); };
        WOOD.worker.onerror = () => { WOOD.worker.terminate(); WOOD.worker = false; for (const [, j] of WOOD.jobs) j.redo(); WOOD.jobs.clear(); };
      } catch (e) { WOOD.worker = false; }
    }
    const here = () => new Promise((ok, no) => setTimeout(() => {
      try { if (!WOOD.gen) WOOD.gen = FOREST_GEN(); ok(WOOD.gen.forestRig(seed)); } catch (e) { no(e); }
    }, 60));
    if (!WOOD.worker) return here();
    return new Promise((ok, no) => {
      const id = ++WOOD.job;
      WOOD.jobs.set(id, { ok, no, redo: () => here().then(ok, no) });
      WOOD.worker.postMessage({ id, seed });
    });
  }
  // paint and rasterise a rig's layers; scale s is the size it will be shown at. Each layer is drawn at its
  // group's own sharpness (the far trees smaller), one at a time, giving the page its turn between them, so a
  // new wood never holds the page up.
  const breathe = () => new Promise((ok) => setTimeout(ok, 0));
  async function woodRaster(rig, pal, s) {
    const one = async (l, k) => {
      const url = URL.createObjectURL(new Blob([paint(l.svg, pal)], { type: 'image/svg+xml' }));
      try {
        const im = new Image(); im.src = url; await im.decode();
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(l.box[2] * k)); c.height = Math.max(1, Math.ceil(l.box[3] * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        return { bone: l.bone, box: l.box, img: c };
      } finally { URL.revokeObjectURL(url); }
    };
    const groups = woodGroups(rig.bones, rig.layers);
    for (const g of groups) {
      for (let i = 0; i < g.layers.length; i++) { g.layers[i] = await one(g.layers[i], s * g.res); await breathe(); }
    }
    return { W: rig.w, H: rig.h, bones: rig.bones, groups };
  }
  // The layers, back to front, in a few depth groups (the sky; the far, middle and near trees). Each group is
  // drawn into a picture of its own only now and then (the sway is slow), and the screen is made by laying
  // those few pictures on each other, slid by the pointer (parallax). A still layer between groups (fog, a
  // wash of light) is drawn into the group before it. The far groups are drawn smaller and less often.
  function woodGroups(bones, layers) {
    const root = (b) => { while (bones[b].parent != null) b = bones[b].parent; return b; };
    const groups = [];
    for (const l of layers) {
      const r = l.bone == null ? null : root(l.bone), par = r == null ? 0 : bones[r].par || 0;
      const last = groups[groups.length - 1];
      if (last && (r == null || last.root === r)) { last.layers.push(l); continue; }
      groups.push({ root: r, par, layers: [l], cv: null, at: -1e9 });
    }
    for (const g of groups) {
      g.still = g.layers.every((l) => l.bone == null);
      // the nearer, the sharper and the more often redrawn (ms)
      g.res = g.still ? 1 : g.par >= 0.9 ? 1 : g.par >= 0.4 ? 0.75 : 0.55;
      g.every = g.par >= 0.9 || g.still ? 30 : g.par >= 0.4 ? 60 : 95;   // the near wood every frame, the far a little less
    }
    return groups;
  }
  function woodScale() {
    const sc = document.querySelector('[data-voyage-scene]');
    const vw = (sc && sc.clientWidth) || innerWidth, vh = (sc && sc.clientHeight) || innerHeight;
    return Math.min(1, Math.max(vw / 1920, vh / 1080) * Math.min(WOOD_DPR, window.devicePixelRatio || 1));
  }
  // a new wood (seed) or the same one in new colours (no seed)
  async function woodRefresh(seed) {
    if (!TH.on && !LB.on) return;
    const job = ++WOOD.busy;
    try {
      if (seed != null || !WOOD.rig) { WOOD.seed = seed != null ? seed : WOOD.seed || 1 + Math.floor(Math.random() * 1e6); WOOD.rig = await woodGen(WOOD.seed); }
      WOOD.key = woodOf();
      const pic = await woodRaster(WOOD.rig, woodPal(WOOD.key), woodScale());
      pic.pal = woodPal(WOOD.key);
      if (job !== WOOD.busy || (!TH.on && !LB.on)) return;         // a newer one is on its way
      if (WOOD.prev && WOOD.prev.el) WOOD.prev.el.remove();          // a wood still fading out when the next came
      WOOD.prev = WOOD.cur; WOOD.cur = pic; WOOD.fadeAt = performance.now();
      applyPalette();                                              // the screen's colours start with the wood
      woodLoop();
    } catch (e) { T.log('wood: ' + e.message); }
  }
  function woodMount() {
    const sc = document.querySelector('[data-voyage-scene]');
    if (!sc) return;
    if (WOOD.cv && WOOD.cv.parentElement === sc) return;
    if (!WOOD.cv) WOOD.cv = woodEl();
    sc.prepend(WOOD.cv);
    document.addEventListener('pointermove', woodPointer, { passive: true });
    woodLoop();
  }
  function woodUnmount() {
    if (WOOD.raf) cancelAnimationFrame(WOOD.raf); WOOD.raf = 0;
    if (WOOD.cv) WOOD.cv.remove(); WOOD.cv = null; WOOD.fx = null;
    document.removeEventListener('pointermove', woodPointer);
    WOOD.wnd = null;
    if (WOOD.worker) WOOD.worker.terminate(); WOOD.worker = null;
    WOOD.jobs.clear(); WOOD.cur = WOOD.prev = WOOD.rig = WOOD.gen = null; WOOD.busy++;
  }
  // Frames: about 30 a second (a slower rate made the sway look stepped). Each frame lays the group pictures
  // down; a group is redrawn when its time is up: the near wood every frame, the far ones every second or third.
  function woodLoop() {
    if (WOOD.raf || !WOOD.cv) return;
    const step = (now) => {
      WOOD.raf = 0;
      if (!WOOD.cv || !WOOD.cv.isConnected) return;
      const fading = WOOD.prev && now - WOOD.fadeAt < FADE * 1000;
      const moving = WOOD.motion && !REDUCED.matches;
      const sliding = Math.abs(WOOD.tx - WOOD.px) + Math.abs(WOOD.ty - WOOD.py) > 0.004;
      if (moving || fading || sliding) WOOD.raf = requestAnimationFrame(step);
      if (document.hidden || (now - WOOD.last < 31 && WOOD.raf)) return;                  // about 30 frames a second
      const dt = Math.min(200, now - (WOOD.last || now));
      WOOD.last = now;
      try { woodDraw(moving ? now / 1000 : 0, now, dt); } catch (e) { T.log('wood draw: ' + e.message); }
    };
    WOOD.raf = requestAnimationFrame(step);
  }
  // each bone's turn: a slow sway of its own, a faster flutter, and gusts that roll across the wood
  function boneMats(bones, t, pdx = 0, pdy = 0) {
    const M = [];
    for (const b of bones) {
      const gust = 0.55 + 0.45 * Math.sin(t * 0.23 - b.pivot[0] / 650) * Math.sin(t * 0.071 + 1.3);
      const a = t ? b.amp * (Math.sin(6.283 * b.freq * t + b.phase) * (0.7 + 0.5 * gust * b.gust) + 0.25 * Math.sin(6.283 * b.freq * 2.7 * t + b.phase * 2)) : 0;
      const c = Math.cos(a), s = Math.sin(a), [px, py] = b.pivot;
      const own = [c, s, -s, c, px - c * px + s * py + (b.par || 0) * pdx, py - s * px - c * py + (b.par || 0) * pdy];   // turn about the pivot; slide with the pointer
      M.push(b.parent == null ? own : mul(M[b.parent], own));
    }
    return M;
  }
  const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
    A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
  // a group's picture: its layers at their sway (no parallax: that is where the picture is laid), dimmed
  function woodGroupDraw(pic, gr, t, W0, H0, k, ox, oy) {
    const r = gr.res * Math.min(WOOD_DPR, window.devicePixelRatio || 1);
    const w = Math.ceil((W0 + 2 * MG) * r), h = Math.ceil((H0 + 2 * MG) * r);
    if (!gr.cv) gr.cv = document.createElement('canvas');
    if (gr.cv.width !== w || gr.cv.height !== h) { gr.cv.width = w; gr.cv.height = h; }
    const g = gr.cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    if (gr === pic.groups[0] && pic.pal) { g.fillStyle = pic.pal.v0; g.fillRect(0, 0, w, h); }   // the sky's own colour under all
    const view = [k * r, 0, 0, k * r, (ox + MG) * r, (oy + MG) * r];
    const M = gr.still ? null : boneMats(pic.bones, t);
    for (const l of gr.layers) {
      const m = l.bone == null ? view : mul(view, M[l.bone]);
      g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
      g.drawImage(l.img, l.box[0], l.box[1], l.box[2], l.box[3]);
    }
    // the wood is kept back so the screen reads first: dimmed here, once, where it has paint (exactly as a
    // dark wash laid over the whole finished wood would be)
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(0,0,0,' + DARK + ')'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    gr.w0 = W0; gr.h0 = H0;
  }
  // The wood on the page: a box holding one layer per depth group (a canvas each, laid by the browser, which
  // also slides them for the parallax: no picture is copied by script each frame), and a canvas over them for
  // the weather. A new wood fades in over the old as a whole.
  function woodEl() {
    const box = document.createElement('div'); box.className = 'ftf-wood'; box.setAttribute('aria-hidden', 'true');
    WOOD.fx = document.createElement('canvas'); WOOD.fx.className = 'ftf-wood-fx';
    box.appendChild(WOOD.fx);
    return box;
  }
  function woodPicEl(pic) {
    if (!pic.el) { pic.el = document.createElement('div'); pic.el.className = 'ftf-wood-pic'; }
    return pic.el;
  }
  function woodDraw(t, now, dt = 40) {
    const box = WOOD.cv, fx = WOOD.fx, dpr = Math.min(WOOD_DPR, window.devicePixelRatio || 1);
    const W0 = box.clientWidth, H0 = box.clientHeight;
    if (!W0 || !H0 || !fx) return;
    const pal = palOf(S.palette);
    const ease = 1 - Math.exp(-dt / 550);                                          // ease toward the pointer
    WOOD.px += (WOOD.tx - WOOD.px) * ease; WOOD.py += (WOOD.ty - WOOD.py) * ease;
    const fade = WOOD.prev ? Math.min(1, (now - WOOD.fadeAt) / (FADE * 1000)) : 1;
    if (fade >= 1 && WOOD.prev) { if (WOOD.prev.el) WOOD.prev.el.remove(); WOOD.prev = null; }
    box.style.backgroundColor = WOOD.cur ? '' : pal.v0;
    for (const [pic, alpha] of [[WOOD.prev, 1], [WOOD.cur, fade]]) {
      if (!pic) continue;
      const el = woodPicEl(pic);
      if (el.parentElement !== box) box.insertBefore(el, fx);
      if (pic === WOOD.cur && WOOD.prev && WOOD.prev.el && WOOD.prev.el.nextSibling !== el) box.insertBefore(el, fx);
      const op = (alpha * alpha * (3 - 2 * alpha)).toFixed(3);
      if (el.style.opacity !== op) el.style.opacity = op;
      const k = Math.max(W0 / pic.W, H0 / pic.H), ox = (W0 - pic.W * k) / 2, oy = H0 - pic.H * k;   // cover, kept to the ground
      for (const gr of pic.groups) {
        const due = !gr.cv || gr.w0 !== W0 || gr.h0 !== H0 || (!gr.still && t && pic !== WOOD.prev && now - gr.at >= gr.every);
        if (due) {
          gr.at = now; woodGroupDraw(pic, gr, t, W0, H0, k, ox, oy);
          const cw = (W0 + 2 * MG) + 'px', ch = (H0 + 2 * MG) + 'px';
          if (gr.cv.style.width !== cw) { gr.cv.style.width = cw; gr.cv.style.height = ch; gr.cv.style.left = gr.cv.style.top = -MG + 'px'; }
          if (gr.cv.parentElement !== el) el.appendChild(gr.cv);
        }
        // slid where the pointer has moved it: the nearest depth up to PAR px, the far ones less
        const dx = gr.par * WOOD.px * PAR, dy = gr.par * WOOD.py * PAR * 0.45;
        const tf = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
        if (gr.tf !== tf) { gr.tf = tf; gr.cv.style.transform = tf; }
      }
    }
    if (fx.width !== Math.round(W0 * dpr) || fx.height !== Math.round(H0 * dpr)) { fx.width = Math.round(W0 * dpr); fx.height = Math.round(H0 * dpr); }
    const g = fx.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, fx.width, fx.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1;
    woodWeather(g, t, W0, H0, pal);
  }
  // what the strip used to carry, now in the wood: fireflies, dust or spores, eyes when hunted, rain,
  // a red pulse at the edges when hurt, grey when morale is low. All faint, all at the sides.
  function woodWeather(g, t, W0, H0, pal) {
    const side = (u) => (u < 0.5 ? u * 0.5 : 0.75 + (u - 0.5) * 0.5) * W0;   // the outer quarters
    if (S.danger >= 2 && dark()) {
      const pairs = S.danger >= 3 ? 3 : 1;
      for (let i = 0; i < pairs; i++) {
        const cyc = (t * 0.11 + i * 0.37) % 1, k = Math.floor(t * 0.11 + i * 0.37);
        const blink = Math.sin(t * 2.3 + i) > 0.96 ? 0 : 1, a = Math.sin(cyc * Math.PI) * blink * 0.75;
        if (a < 0.05) continue;
        const x = side(hash(k * 7 + i)), y = H0 * (0.35 + hash(k * 3 + i) * 0.4);
        g.fillStyle = 'rgba(255,' + (S.danger >= 3 ? 60 : 190) + ',60,' + a + ')';
        g.beginPath(); g.ellipse(x, y, 2.2, 1.3, 0, 0, 7); g.ellipse(x + 9, y, 2.2, 1.3, 0, 0, 7); g.fill();
      }
    }
    const motes = S.scene === 'dream' ? 34 : dark() ? (S.danger >= 2 ? 6 : 18) : 12;
    for (let i = 0; i < motes; i++) {
      const sx = hash(i * 9.1), sy = hash(i * 4.3);
      const x = side((sx + t * 0.004) % 1) + Math.sin(t * 0.4 + i) * 20;
      const y = S.scene === 'dream' ? H0 - ((t * (5 + sy * 8) + sy * H0) % H0) : H0 * (0.3 + sy * 0.65) + Math.sin(t * 0.7 + i * 2) * 8;
      if (dark() && S.scene !== 'dream') {
        const glow = Math.max(0, Math.sin(t * (0.8 + sx) + i * 5));
        g.globalAlpha = glow * 0.7; g.fillStyle = pal.acc;
        g.beginPath(); g.arc(x, y, 1.1 + glow, 0, 7); g.fill();
        g.globalAlpha = glow * 0.12; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill();
        g.globalAlpha = 1;
      } else {
        g.fillStyle = S.scene === 'dream' ? 'rgba(230,200,255,.55)' : 'rgba(255,245,200,.28)';
        g.fillRect(x, y, 1.3, 1.3);
      }
    }
    if (S.rain) {
      g.strokeStyle = 'rgba(180,200,220,.22)'; g.lineWidth = 1; g.beginPath();
      for (let i = 0; i < W0 / 9; i++) {
        const x = (hash(i) * W0 + t * 40) % W0, y = (hash(i + 50) * H0 + t * 420) % (H0 + 20) - 20;
        g.moveTo(x, y); g.lineTo(x - 3, y + 12);
      }
      g.stroke();
    }
    const h = hpFrac();
    // Hurt: blood drawn in ink at the screen's edges, in four levels that come in one after another as the
    // creature is hurt more; still, no pulse. Only this player's own character counts (me(), or the only one),
    // so a friend's wounds never mark your screen.
    const hurt = h == null ? 0 : clamp((0.85 - h) / 0.85, 0, 1) + (S.bleed ? 0.12 : 0);
    if (hurt > 0.02) {
      const wd = woundArt(H0);
      if (wd) for (let lv = 0; lv < 4; lv++) {
        const a = clamp((hurt - lv * 0.22) / 0.2, 0, 1) * 0.6;              // faint: it should be felt more than seen
        if (a <= 0) continue;
        const sw = wd.w * H0 / wd.h;
        g.globalAlpha = a;
        g.drawImage(wd.left[lv], 0, 0, sw, H0);
        g.save(); g.translate(W0, 0); g.scale(-1, 1); g.drawImage(wd.right[lv], 0, 0, sw, H0); g.restore();
      }
      g.globalAlpha = 1;
    }
    const m = moraleFrac();
    if (m != null && m < 0.4) { g.fillStyle = 'rgba(40,40,40,' + (0.4 - m) * 0.8 + ')'; g.fillRect(0, 0, W0, H0); }
  }

  // <forest> generated by voyage/inktool/render.mjs build from ink.mjs and art.mjs: do not edit here
  const FOREST_GEN = function () {
// inktool/ink.mjs: a small ink-illustration engine that writes SVG.
// The rule it is built on: every mark is a FILLED, TAPERED shape made by a brush, never an SVG stroke.
// Colours are tokens ({{k}} outline ink, {{v0}}..{{v4}} dark to light, {{acc}} accent) that the
// module swaps for a scene's palette, so one drawing serves every palette.

// ------------------------------------------------------------------ numbers
function rng(seed) {                       // mulberry32: the same seed draws the same picture
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + r() * (b - a);
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.sign = () => (r() < 0.5 ? -1 : 1);
  return r;
}
const fade = (t) => t * t * (3 - 2 * t);
function noise1(seed) {                    // smooth value noise, -1..1
  const r = rng(seed), v = Array.from({ length: 512 }, () => r() * 2 - 1);
  return (x) => { const i = Math.floor(x), f = fade(x - i); const a = v[((i % 512) + 512) % 512], b = v[(((i + 1) % 512) + 512) % 512]; return a + (b - a) * f; };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ paths
// Catmull-Rom through control points, resampled every `step` pixels.
function spline(ctrl, step = 3) {
  if (ctrl.length < 2) return ctrl.slice();
  const P = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]], out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}
function normals(pts) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
}
function lengths(pts) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return L;
}
function spiralPts(cx, cy, r, turns, start = 0, flat = 1, dir = 1) {
  const out = [], n = Math.round(turns * 28);
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = start + dir * t * turns * Math.PI * 2, rr = r * (1 - t) ** 1.15;
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * flat]);
  }
  return out;
}

// ------------------------------------------------------------------ the brush
// pts: a dense centre line. Returns SVG path data of the filled outline.
// w: width; taperIn / taperOut: share of the length that swells and thins; press: pressure wobble;
// rough: how much the two edges shake on their own (dry ink); min: thinnest share of w.
function brush(pts, o = {}) {
  const { w = 3, taperIn = 0.15, taperOut = 0.35, press = 0.25, rough = 0.12, min = 0.08, seed = 1, prec = 1 } = o;
  if (pts.length < 2) return '';
  const N = normals(pts), L = lengths(pts), total = L[L.length - 1] || 1;
  const nz = noise1(seed), ez = noise1(seed + 77);
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const t = L[i] / total;
    let k = 1;
    if (taperIn > 0 && t < taperIn) k = Math.min(k, fade(t / taperIn));
    if (taperOut > 0 && t > 1 - taperOut) k = Math.min(k, fade((1 - t) / taperOut));
    const width = w * Math.max(min, k) * (1 + press * nz(L[i] / 18));
    const hl = width / 2 * (1 + rough * ez(L[i] / 6)), hr = width / 2 * (1 + rough * ez(L[i] / 6 + 40));
    left.push([pts[i][0] + N[i][0] * hl, pts[i][1] + N[i][1] * hl]);
    right.push([pts[i][0] - N[i][0] * hr, pts[i][1] - N[i][1] * hr]);
  }
  return pathOf(left.concat(right.reverse()), prec, o.minD);
}
// Path data, small: drop points closer than minD, then write each step relative to the last.
function pathOf(ring, prec = 1, minD) {
  const md = minD ?? (prec ? 0.8 : 1.6), m = Math.pow(10, prec);
  const q = (n) => Math.round(n * m);
  const pts = [];
  for (const p of ring) {
    const last = pts[pts.length - 1];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < md) continue;
    pts.push(p);
  }
  if (pts.length < 3) return '';
  const fmt = (v) => { const s = (v / m).toFixed(prec).replace(/^(-?)0\./, '$1.').replace(/\.?0+$/, (z) => (z.includes('.') ? '' : z)); return s === '' || s === '-' || s === '-0' ? '0' : s; };
  let x = q(pts[0][0]), y = q(pts[0][1]), d = 'M' + fmt(x) + ' ' + fmt(y) + 'l';
  for (let i = 1; i < pts.length; i++) {
    const nx = q(pts[i][0]), ny = q(pts[i][1]), dx = nx - x, dy = ny - y;
    d += fmt(dx) + (dy < 0 ? '' : ' ') + fmt(dy) + ' ';
    x = nx; y = ny;
  }
  return d.trim() + 'z';
}
// a quick brush mark through control points
function mark(ctrl, o = {}) { return brush(spline(ctrl, o.step || 2.5), o); }

// ------------------------------------------------------------------ an SVG being drawn
class Ink {
  constructor(w, h, prec = 1) {
    this.w = w; this.h = h; this.prec = prec; this.defs = []; this.ids = 0; this.box = [Infinity, Infinity, -Infinity, -Infinity];
    // a rig: bones the drawing can be bound to. Marks go into layers; each layer belongs to one bone (or none).
    this.bones = []; this.cur = null; this.layers = []; this.parts = null; this.layer(null);
  }
  id(p = 'i') { return p + (this.ids++).toString(36); }
  // the drawing's extent, kept as marks are made, so a picture can be fitted to a keyline afterwards
  track(pts, pad = 0) {
    for (const b of [this.box, this.lay.box]) for (const [x, y] of pts) { b[0] = Math.min(b[0], x - pad); b[1] = Math.min(b[1], y - pad); b[2] = Math.max(b[2], x + pad); b[3] = Math.max(b[3], y + pad); }
    return this;
  }

  // ---- the rig. A bone is a pivot that turns, carrying everything bound to it and its child bones:
  //   const b = ink.bone({ pivot: [x, y], parent, amp, freq });  ink.on(b, () => { ...draw... });
  // amp: how far it sways (radians); freq: how fast (cycles a second); stiff: how much a gust moves it.
  // ink.svg() still gives the still picture; ink.rig() gives the layers and bones for an animator.
  bone(o) {
    const b = { id: this.bones.length, parent: o.parent === undefined ? this.cur : o.parent, pivot: o.pivot.map((v) => +v.toFixed(1)),
      amp: o.amp ?? 0.01, freq: o.freq ?? 0.15, phase: o.phase ?? 0, gust: o.gust ?? 1, par: o.par ?? 0 };
    this.bones.push(b); return b.id;
  }
  on(bone, fn) { const prev = this.cur; this.cur = bone; this.layer(bone); fn(); this.cur = prev; this.layer(prev); return this; }
  layer(bone) {                                   // consecutive marks on the same bone share a layer
    let last = this.layers[this.layers.length - 1];
    if (last && last.bone === bone) return;
    if (last && !last.parts.length) { this.layers.pop(); last = this.layers[this.layers.length - 1]; }
    if (last && last.bone === bone) { this.lay = last; this.parts = last.parts; return; }
    this.lay = { bone, parts: [], box: [Infinity, Infinity, -Infinity, -Infinity] };
    this.layers.push(this.lay); this.parts = this.lay.parts;
  }
  rig(pad = 6) {
    // each layer carries only the definitions it uses (and what those use): a forest has hundreds of joins,
    // each with a mask of its own, and every layer carrying all of them made the pictures huge to decode
    const owner = new Map();                       // id -> the def string that defines it
    this.defs.forEach((d) => { for (const m of d.matchAll(/\bid='([^']+)'/g)) owner.set(m[1], d); });
    const defsFor = (text) => {
      const use = new Set(), todo = [text];
      while (todo.length) for (const m of todo.pop().matchAll(/url\(#([^)]+)\)/g)) { const d = owner.get(m[1]); if (d && !use.has(d)) { use.add(d); todo.push(d); } }
      return use.size ? '<defs>' + this.defs.filter((d) => use.has(d)).join('') + '</defs>' : '';
    };
    const layers = this.layers.filter((l) => l.parts.length).map((l) => {
      const defs = defsFor(l.parts.join(''));
      let [x0, y0, x1, y1] = l.box;
      if (l.bone === null || !isFinite(x0)) { x0 = 0; y0 = 0; x1 = this.w; y1 = this.h; }   // still layers fill the picture
      else { x0 = Math.floor(x0 - pad); y0 = Math.floor(y0 - pad); x1 = Math.ceil(x1 + pad); y1 = Math.ceil(y1 + pad); }
      const w = x1 - x0, h = y1 - y0;
      return { bone: l.bone, box: [x0, y0, w, h], svg: "<svg xmlns='http://www.w3.org/2000/svg' width='" + w + "' height='" + h + "' viewBox='" + x0 + ' ' + y0 + ' ' + w + ' ' + h + "'>" + defs + l.parts.join('') + '</svg>' };
    });
    return { w: this.w, h: this.h, bones: this.bones, layers };
  }
  path(d, fill, extra = '') { if (d) this.parts.push("<path d='" + d + "' fill='" + fill + "'" + extra + '/>'); return this; }
  raw(s) { this.parts.push(s); return this; }
  def(s) { this.defs.push(s); return this; }
  group(fn, attrs = '') { this.parts.push('<g' + (attrs ? ' ' + attrs : '') + '>'); fn(); this.parts.push('</g>'); return this; }
  stroke(ctrl, fill, o = {}) { this.track(ctrl, (o.w || 3) / 2); return this.path(mark(ctrl, { prec: this.prec, ...o }), fill, o.op ? " fill-opacity='" + o.op + "'" : ''); }
  line(pts, fill, o = {}) { this.track(pts, (o.w || 3) / 2); return this.path(brush(pts, { prec: this.prec, ...o }), fill, o.op ? " fill-opacity='" + o.op + "'" : ''); }
  poly(pts, fill, extra = '') { this.track(pts); return this.path(pathOf(pts, this.prec, this.prec ? 0.5 : 1), fill, extra); }
  // wrap everything drawn so far in a transform that fits its extent into the box [x, y, w, h], centred
  fit(x, y, w, h) {
    const [x0, y0, x1, y1] = this.box; if (!isFinite(x0)) return this;
    const k = Math.min(w / (x1 - x0), h / (y1 - y0)), tx = x + w / 2 - k * (x0 + x1) / 2, ty = y + h / 2 - k * (y0 + y1) / 2;
    this.parts.unshift("<g transform='translate(" + tx.toFixed(2) + ' ' + ty.toFixed(2) + ') scale(' + k.toFixed(4) + ")'>"); this.parts.push('</g>');
    this.scale = k; return this;
  }
  // a knock-out halo: the drawing's own shape, grown by r and filled with colour, under it
  halo(r, colour, op = 1) {
    const id = this.id('h');
    this.def("<filter id='" + id + "' x='-20%' y='-20%' width='140%' height='140%'><feMorphology in='SourceAlpha' operator='dilate' radius='" + r + "'/><feComponentTransfer><feFuncA type='linear' slope='" + op + "'/></feComponentTransfer><feComponentTransfer><feFuncR type='discrete' tableValues='" + hexF(colour, 0) + "'/><feFuncG type='discrete' tableValues='" + hexF(colour, 1) + "'/><feFuncB type='discrete' tableValues='" + hexF(colour, 2) + "'/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in='SourceGraphic'/></feMerge></filter>");
    this.parts.unshift("<g filter='url(#" + id + ")'>"); this.parts.push('</g>');
    return this;
  }
  svg(extra = '') {
    return "<svg xmlns='http://www.w3.org/2000/svg' width='" + this.w + "' height='" + this.h + "' viewBox='0 0 " + this.w + ' ' + this.h + "'" + extra + '>' +
      (this.defs.length ? '<defs>' + this.defs.join('') + '</defs>' : '') + this.layers.map((l) => l.parts.join('')).join('') + '</svg>';
  }
}
const hexF = (h, i) => (parseInt(h.slice(1 + i * 2, 3 + i * 2), 16) / 255).toFixed(3);

// ------------------------------------------------------------------ limbs: trunks, branches, roots, vines
// A limb grows from a point along a heading. Curl grows toward the tip, so ends coil like old wood.
// Returns { pts, widths, len } and its children, which the drawer renders back to front.
function growLimb(r, o) {
  const { x, y, ang, len, w, curl = 0.6, curlDir = r.sign(), wander = 0.35, up = 0, step = 6, tipW = 0.08, taperPow = 1.15 } = o;
  const nz = noise1(Math.floor(r() * 1e6));
  const pts = [[x, y]], widths = [w];
  let a = ang, px = x, py = y;
  const n = Math.max(3, Math.ceil(len / step));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    // total turn of the curl is about 2 radians at curl 1, whatever the length (spread as 4t^3 over the steps)
    a += nz(i * 0.18) * wander * 0.12 * Math.sqrt(step / 6) + curlDir * curl * 2 * 4 * t ** 3 / n;
    if (up) a += Math.sin(-Math.PI / 2 - a) * up * 0.08 * (1 - t);           // trunks keep reaching up
    px += Math.cos(a) * step; py += Math.sin(a) * step;
    pts.push([px, py]);
    widths.push(w * Math.max(tipW, (1 - t) ** taperPow));
  }
  return { pts, widths, len: n * step, ang: a };
}
// body outline of a limb with varying width (no taper rules: the widths say it all)
function ribbon(pts, widths, prec = 1) {
  const N = normals(pts), left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    left.push([pts[i][0] + N[i][0] * widths[i] / 2, pts[i][1] + N[i][1] * widths[i] / 2]);
    right.push([pts[i][0] - N[i][0] * widths[i] / 2, pts[i][1] - N[i][1] * widths[i] / 2]);
  }
  return { left, right, N };
}

// Draw a limb as an inked, carved shape:
//   fill (tone), twisted grooves (light lines that wrap round the wood, like rope),
//   hatching on the shadow side, and a heavy brush outline that is thicker in shadow.
// light: direction the light comes from, -1 = from the left, 1 = from the right.
function drawLimb(ink, r, limb, o) {
  const { fill, line = '{{k}}', groove = '{{v3}}', grooveOp = 0.75, hatch = '{{k}}', outline = 3, grooves = 4, twist = 0.012, light = 1, hatchOn = true, grain = true, from = 0, bodyFrom = 0, fade = null } = o;
  const { pts, widths } = limb;
  const { left, right, N } = ribbon(pts, widths, ink.prec);
  // the body, with a round tip; a grafted limb's body starts inside its parent, faded in (see joinFade)
  const body = () => ink.poly(left.slice(bodyFrom).concat(right.slice(bodyFrom).reverse()), fill);
  if (fade) faded(ink, fade, body); else body();
  const L = lengths(pts);
  // grooves: each is a line at a phase around the trunk; it shows while it faces us (cos > 0)
  if (grain) {
    for (let g = 0; g < grooves; g++) {
      const ph = r() * Math.PI * 2, tw = twist * r.range(0.7, 1.3);
      let seg = [];
      const flush = () => {
        if (seg.length > 5) ink.line(seg, groove, { w: r.range(0.9, 1.9) * Math.max(1, outline / 3), taperIn: 0.3, taperOut: 0.3, press: 0.5, seed: Math.floor(r() * 1e5), op: grooveOp });
        seg = [];
      };
      for (let i = from; i < pts.length; i++) {
        const a = ph + L[i] * tw, u = Math.sin(a);
        if (Math.cos(a) > 0.15 && widths[i] > 5) {
          seg.push([pts[i][0] + N[i][0] * u * widths[i] * 0.42, pts[i][1] + N[i][1] * u * widths[i] * 0.42]);
        } else flush();
      }
      flush();
    }
  }
  // hatching: short strokes from the shadow edge inward
  if (hatchOn) {
    const edge = light > 0 ? right : left, sgn = light > 0 ? 1 : -1;
    for (let i = Math.max(4, from); i < pts.length - 3; i += 2) {
      if (widths[i] < 6 || r() < 0.35) continue;
      const e = edge[i], n = N[i], ln = widths[i] * r.range(0.18, 0.38);
      const tx = pts[i + 1][0] - pts[i][0], ty = pts[i + 1][1] - pts[i][1];
      const end = [e[0] + n[0] * sgn * ln + tx * 1.5, e[1] + n[1] * sgn * ln + ty * 1.5];
      ink.stroke([e, end], hatch, { w: r.range(0.8, 1.6) * Math.max(1, outline / 3), taperIn: 0, taperOut: 0.9, press: 0.2, seed: i, step: 2, op: 0.85 });
    }
  }
  // the outline: the shadow side heavier, both thinning at the tip
  const wl = light > 0 ? outline * 0.65 : outline * 1.35, wr = light > 0 ? outline * 1.35 : outline * 0.65;
  const tin = from ? 0.12 : 0.02;
  ink.line(left.slice(from), line, { w: wl, taperIn: tin, taperOut: 0.25, press: 0.35, rough: 0.2, seed: Math.floor(r() * 1e5) });
  ink.line(right.slice(from), line, { w: wr, taperIn: tin, taperOut: 0.25, press: 0.35, rough: 0.2, seed: Math.floor(r() * 1e5) });
}

// Where a limb leaves its parent: the first point of the limb outside the parent's body
function exitIndex(child, parent) {
  const { pts } = child;
  for (let j = 0; j < pts.length; j++) {
    let inside = false;
    for (let i = 0; i < parent.pts.length; i++) {
      const q = parent.pts[i];
      if (Math.hypot(pts[j][0] - q[0], pts[j][1] - q[1]) < parent.widths[i] * 0.5) { inside = true; break; }
    }
    if (!inside) return j;
  }
  return pts.length - 1;
}
// where a graft's collar used to start (kept for callers): a little inside the parent's edge
function graftStart(child, parent) {
  const L = lengths(child.pts), ex = exitIndex(child, parent), back = L[ex] - child.widths[0] * 0.55;
  let s = 0; while (s < ex && L[s] < back) s++;
  return s;
}
// A join with no seam: a limb grows from its parent's centre line, so its body and collar are drawn from there,
// under a mask that is opaque everywhere except over the parent's body, where it fades from clear (round the
// limb's root) to opaque (at the parent's edge). The parent's grain shows through and fades away under the limb;
// nowhere is there a cut edge, and outside the parent the limb is simply itself.
function joinFade(ink, child, parent) {
  const L = lengths(child.pts), ex = exitIndex(child, parent), w0 = child.widths[0], [cx, cy] = child.pts[0];
  const d = L[ex], r0 = Math.max(w0 * 0.45, d * 0.25), r1 = Math.max(d * 1.02, r0 + w0 * 0.4);
  const g = ink.id('jg'), m = ink.id('jm'), f = (v) => v.toFixed(1), B = "x='-9999' y='-9999' width='29999' height='29999'";
  const pr = ribbon(parent.pts, parent.widths);
  const body = 'M' + pr.left.concat(pr.right.slice().reverse()).map((q) => f(q[0]) + ' ' + f(q[1])).join('L') + 'Z';
  ink.def("<radialGradient id='" + g + "' gradientUnits='userSpaceOnUse' cx='" + f(cx) + "' cy='" + f(cy) + "' r='" + f(r1) + "'>" +
    "<stop offset='" + (r0 / r1).toFixed(3) + "' stop-color='#000' stop-opacity='1'/><stop offset='" + (r0 / r1 + (1 - r0 / r1) * 0.5).toFixed(3) + "' stop-color='#000' stop-opacity='.3'/>" +
    "<stop offset='1' stop-color='#000' stop-opacity='0'/></radialGradient>" +
    "<mask id='" + m + "' maskUnits='userSpaceOnUse' " + B + "><rect " + B + " fill='#fff'/><path d='" + body + "' fill='url(#" + g + ")'/></mask>");
  return "mask='url(#" + m + ")'";
}
// draw fn under a join's fade
function faded(ink, fade, fn) { ink.group(fn, fade); }
// A graft: where a limb grows out of its parent, a collar of wood that swells at the parent's edge, with a little
// grain crossing the join, all faded in (joinFade), and the limb's outline flowing out of the parent's edge.
// Drawn after (over) the parent.
function graft(ink, r, child, parent, o) {
  const { fill, line = '{{k}}', groove = '{{v3}}', grooveOp = 0.75, outline = 3, light = 1 } = o;
  const fade = o.fade || joinFade(ink, child, parent);
  const { pts, widths } = child, L = lengths(pts);
  const ex = exitIndex(child, parent), Le = L[ex], sw = widths[0] * 0.65;
  let m = L.findIndex((v) => v >= Math.min(L[L.length - 1] * 0.45, Le + widths[0] * 1.4)); if (m < 4) m = Math.min(pts.length - 1, 4);
  const cp = pts.slice(0, m + 1), cw = cp.map((_, j) => widths[j] * (1 + 0.6 * Math.exp(-(((L[j] - Le - sw * 0.35) / sw) ** 2))));
  const { left, right } = ribbon(cp, cw);
  faded(ink, fade, () => {
    ink.poly(left.concat(right.slice().reverse()), fill);
    const N = normals(cp);
    for (const v of [-0.22, 0.18]) {                   // grain carried across the join
      const gl = cp.map((p, j) => [p[0] + N[j][0] * v * cw[j], p[1] + N[j][1] * v * cw[j]]);
      if (gl.length > 3) ink.line(gl, groove, { w: Math.max(1, outline * 0.45), taperIn: 0.5, taperOut: 0.25, press: 0.4, seed: Math.floor(r() * 1e5), op: grooveOp });
    }
  });
  // the outline from where it leaves the parent's edge, swelling in from nothing so it joins the parent's line
  const wl = light > 0 ? outline * 0.65 : outline * 1.35, wr = light > 0 ? outline * 1.35 : outline * 0.65;
  const s0 = Math.max(0, ex - 1);
  for (const [edge, w] of [[left, wl], [right, wr]]) {
    const seg = edge.slice(s0);
    if (seg.length > 1) ink.line(seg, line, { w, taperIn: 0.55, taperOut: 0, press: 0.3, rough: 0.2, seed: Math.floor(r() * 1e5) });
  }
}

// A whole tree: trunk, roots, branches that coil; drawn back to front.
function tree(ink, r, o) {
  const { x, base, height, w, lean = 0, depth = 3, roots = 4, style, branchiness = 1, bend = 0.35 } = o;
  const limbs = [];
  const trunk = growLimb(r, { x, y: base + 4, ang: -Math.PI / 2 + lean, len: height, w, curl: bend, wander: 0.6, step: 7, tipW: 0.05, taperPow: 1.25, up: o.up ?? 0.6 });
  // the rig (o.rig = { amp, levels, parent }): the trunk turns at its foot, the first `levels` ranks of
  // branches at the point they leave their parent, each swaying a little more, and a little faster, than the last.
  // Deeper branches and the twiglets ride on the nearest rigged limb.
  const rig = o.rig, on = (b, fn) => (rig ? ink.on(b, fn) : fn());
  trunk.bone = rig ? ink.bone({ pivot: [x, base], parent: rig.parent ?? null, amp: rig.amp, freq: r.range(0.08, 0.13), phase: r() * 6.28 }) : null;
  const grow = (parent, lvl, pw) => {
    if (lvl <= 0) return;
    const n = Math.round(r.range(1, 3) * branchiness);
    for (let k = 0; k < n; k++) {
      const i = Math.floor(parent.pts.length * r.range(0.35, 0.85));
      const p = parent.pts[i], pa = Math.atan2(parent.pts[i + 1 > parent.pts.length - 1 ? i : i + 1][1] - parent.pts[Math.max(0, i - 1)][1], parent.pts[Math.min(parent.pts.length - 1, i + 1)][0] - parent.pts[Math.max(0, i - 1)][0]);
      const side = r.sign();
      const child = growLimb(r, { x: p[0], y: p[1], ang: pa + side * r.range(0.4, 0.95), len: parent.len * r.range(0.3, 0.55), w: parent.widths[i] * r.range(0.38, 0.55),
        curl: r.range(0.3, 1.1), curlDir: side, wander: 0.9, step: 5, tipW: 0.04, taperPow: 1.4 });
      const rank = depth - lvl + 1;
      child.bone = rig && rank <= (rig.levels ?? 1)
        ? ink.bone({ pivot: p, parent: parent.bone, amp: rig.amp * (rig.reach ?? 2.6) ** rank, freq: r.range(0.12, 0.2) * (1 + rank * 0.25), phase: r() * 6.28 })
        : parent.bone;
      child.parent = parent;
      limbs.push({ limb: child, lvl });
      grow(child, lvl - 1);
    }
  };
  grow(trunk, depth);
  const rootLimbs = [];
  for (let k = 0; k < roots; k++) {
    const side = k % 2 ? 1 : -1;
    const a = side > 0 ? r.range(-0.05, 0.5) : Math.PI - r.range(-0.05, 0.5);
    rootLimbs.push(growLimb(r, { x: x + side * w * 0.2, y: base - w * r.range(0.1, 0.5), ang: a, len: w * r.range(1.1, 2.2), w: w * r.range(0.4, 0.6), curl: r.range(0.3, 0.9), curlDir: side, wander: 0.5, step: 5, tipW: 0.05 }));
  }
  // twiglets: fine forked ink at the end of every thin limb, where ink drawings get their lace
  const twiglets = [];
  for (const { limb } of limbs.concat([{ limb: trunk }])) {
    const n = Math.round(r.range(2, 4) * (o.twigs ?? 1));
    for (let k = 0; k < n; k++) {
      const i = Math.floor(limb.pts.length * r.range(0.6, 0.97)), p = limb.pts[i];
      if (!p || limb.widths[i] > 14) continue;
      const pa = Math.atan2(limb.pts[Math.min(limb.pts.length - 1, i + 1)][1] - p[1], limb.pts[Math.min(limb.pts.length - 1, i + 1)][0] - p[0]);
      const t = growLimb(r, { x: p[0], y: p[1], ang: pa + r.sign() * r.range(0.3, 0.9), len: r.range(14, 46) * (o.twigScale ?? 1), w: Math.max(1.2, limb.widths[i] * 0.6), curl: r.range(0.2, 1.4), wander: 1.5, step: 3, tipW: 0.1 });
      t.bone = limb.bone; twiglets.push(t);
      if (r() < 0.5) { const j = Math.floor(t.pts.length * 0.5), q = t.pts[j]; const u = growLimb(r, { x: q[0], y: q[1], ang: pa + r.sign() * r.range(0.4, 1), len: r.range(8, 20) * (o.twigScale ?? 1), w: Math.max(1, t.widths[j] * 0.7), curl: 0.8, wander: 1.5, step: 3, tipW: 0.1 }); u.bone = limb.bone; twiglets.push(u); }
    }
  }
  twiglets.forEach((t) => on(t.bone, () => ink.line(t.pts, style.line || '{{k}}', { w: Math.max(1.1, t.widths[0]), taperIn: 0, taperOut: 0.9, press: 0.3, seed: Math.floor(r() * 1e5) })));
  // back to front: branches (deepest first, and those on one bone together), roots, trunk
  limbs.sort((a, b) => a.lvl - b.lvl || (a.limb.bone ?? -1) - (b.limb.bone ?? -1))
    .forEach(({ limb }) => on(limb.bone, () => {
      limb.fade = joinFade(ink, limb, limb.parent);
      drawLimb(ink, r, limb, { ...style, grooves: Math.max(1, Math.round(style.grooves / 2)), outline: style.outline * 0.8, from: exitIndex(limb, limb.parent), fade: limb.fade });
    }));
  on(trunk.bone, () => {
  rootLimbs.forEach((l) => drawLimb(ink, r, l, { ...style, grooves: 2 }));
  drawLimb(ink, r, trunk, style);
  // a knot or two: a coil cut into the bark
  for (let k = 0; k < (style.knots ?? 1); k++) {
    const i = Math.floor(trunk.pts.length * r.range(0.25, 0.6)), p = trunk.pts[i], rr = trunk.widths[i] * r.range(0.14, 0.22);
    ink.line(spiralPts(p[0] + r.range(-0.15, 0.15) * trunk.widths[i], p[1], rr, 2.3, r() * 6, 1.6), style.line || '{{k}}', { w: Math.max(1.4, style.outline * 0.7), taperIn: 0.1, taperOut: 0.5, press: 0.3, seed: i });
  }
  });
  // grafts, outermost first: each branch's collar over its parent, on the branch's own bone
  limbs.slice().sort((a, b) => b.lvl - a.lvl).forEach(({ limb }) => {
    const w = limb.parent === trunk ? style.outline : style.outline * 0.8;
    on(limb.bone, () => graft(ink, r, limb, limb.parent, { ...style, outline: w, fade: limb.fade }));
  });
  return { trunk, limbs, rootLimbs };
}

// A thorned vine or bramble: thin, coiling, with thorns along it.
function bramble(ink, r, o) {
  const { x, y, ang, len, w = 4, fill = '{{k}}', thorns = 0.12 } = o;
  const l = growLimb(r, { x, y, ang, len, w, curl: r.range(1.5, 3), curlDir: r.sign(), wander: 1.2, step: 4, tipW: 0.15 });
  const { N } = ribbon(l.pts, l.widths);
  ink.line(l.pts, fill, { w, taperIn: 0.05, taperOut: 0.6, press: 0.3, seed: Math.floor(r() * 1e5) });
  for (let i = 3; i < l.pts.length - 3; i++) {
    if (r() > thorns) continue;
    const s = r.sign(), p = l.pts[i], n = N[i], tl = l.widths[i] * r.range(1.2, 2.2);
    const t = [l.pts[i + 1][0] - p[0], l.pts[i + 1][1] - p[1]];
    ink.poly([[p[0] - t[0] * 0.9, p[1] - t[1] * 0.9], [p[0] + t[0] * 0.9, p[1] + t[1] * 0.9], [p[0] + n[0] * s * tl + t[0] * 1.6, p[1] + n[1] * s * tl + t[1] * 1.6]], fill);
  }
  return l;
}

// ------------------------------------------------------------------ form: shading a shape like an ink illustrator
// These follow pen-and-ink practice and the Winkenbach & Salesin "prioritized stroke texture" idea:
//   * tone comes from where a point sits against the light, not from flat fills;
//   * strokes are added in priority order, so light areas get none, mid tones a few, shadow many
//     ("indication": texture only where the form turns away, the lit side left bare);
//   * hatching on round things follows the contour; on flat things it runs straight;
//   * the outline is heavy in shadow and breaks where light hits ("lost edges");
//   * lines bow and overshoot a little, like a hand (as rough.js does).
// A shape is a closed list of points. light is a unit-ish vector pointing TOWARD the light.

function centroid(poly) { let x = 0, y = 0; for (const p of poly) { x += p[0]; y += p[1]; } return [x / poly.length, y / poly.length]; }
function radius(poly, c = centroid(poly)) { let m = 0; for (const p of poly) m = Math.max(m, Math.hypot(p[0] - c[0], p[1] - c[1])); return m || 1; }
// half-extents of a shape, so a tall thin stem shades side to side, not top to bottom
function extent(poly, c = centroid(poly)) { let x = 1, y = 1; for (const p of poly) { x = Math.max(x, Math.abs(p[0] - c[0])); y = Math.max(y, Math.abs(p[1] - c[1])); } return [x, y]; }
// shadow amount 0 (lit) .. 1 (deep) for a point inside a shape centred at c with half-extents E
// (E may be one number, a radius). Positions are scaled per axis, like a normal on a rounded form.
function toneAt(p, c, E, light, bias = 0) {
  const [ex, ey] = Array.isArray(E) ? E : [E, E];
  const l = Math.hypot(light[0], light[1]) || 1, ux = (p[0] - c[0]) / ex, uy = (p[1] - c[1]) / ey, ul = Math.hypot(ux, uy);
  const s = ul > 1e-6 ? -(ux * light[0] + uy * light[1]) / l / Math.max(1, ul) * Math.min(1, ul) : 0;
  return clamp((s + 1) / 2 + bias, 0, 1);
}
// how much an edge faces away from the light: from its outward normal (for outlines)
function edgeTone(n, light) { const l = Math.hypot(light[0], light[1]) || 1; return clamp((1 - (n[0] * light[0] + n[1] * light[1]) / l) / 2, 0, 1); }
// cut a polyline into the runs where keep(point, index) holds
function runs(pts, keep, minLen = 3) {
  const out = []; let cur = [];
  pts.forEach((p, i) => { if (keep(p, i)) cur.push(p); else { if (cur.length >= minLen) out.push(cur); cur = []; } });
  if (cur.length >= minLen) out.push(cur);
  return out;
}
// a hand line between two points: bowed in the middle, sampled densely
function handLine(a, b, r, bow = 0.04, step = 2) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.ceil(L / step));
  const off = r.range(-1, 1) * bow * L, nx = -dy / L, ny = dx / L, out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, k = 4 * t * (1 - t) * off; out.push([a[0] + dx * t + nx * k, a[1] + dy * t + ny * k]); }
  return out;
}
// straight hatching clipped to a shape: returns segments inside it, a line every gap at angle
function hatchSegs(poly, angle, gap, r, jitter = 0.25) {
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const rot = poly.map(([x, y]) => [x * c - y * s, x * s + y * c]);
  let y0 = Infinity, y1 = -Infinity; for (const p of rot) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const segs = [], ci = Math.cos(angle), si = Math.sin(angle), back = ([x, y]) => [x * ci - y * si, x * si + y * ci];
  let k = 0;
  for (let y = y0 + gap * 0.5; y < y1; y += gap * (1 + r.range(-jitter, jitter)), k++) {
    const xs = [];
    for (let i = 0; i < rot.length; i++) {
      const a = rot[i], b = rot[(i + 1) % rot.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) { const inset = Math.min(gap * 0.4, (xs[i + 1] - xs[i]) * 0.2); segs.push({ k, a: back([xs[i] + inset, y]), b: back([xs[i + 1] - inset, y]) }); }
  }
  return segs;
}
// priority of the k-th line of a texture: the threshold of shadow it needs before it is drawn.
// lines 0,4,8.. come first; 2,6.. next; odd lines only in deep shadow. So tone builds up evenly.
const PRI = [0.42, 0.78, 0.58, 0.86];
const priority = (k) => PRI[k % 4];

// straight tonal hatching across a shape
function shadeHatch(ink, r, poly, o = {}) {
  const { light = [-0.6, -0.8], angle = 0.9, gap = 3, w = 1, fill = '{{k}}', op = 0.9, bias = 0, cross = 0.9, seed = 1 } = o;
  const c = centroid(poly), R = extent(poly, c);
  const pass = (ang, extra) => {
    for (const sg of hatchSegs(poly, ang, gap, r)) {
      const pts = handLine(sg.a, sg.b, r, 0.03, 1.5);
      for (let run of runs(pts, (p) => toneAt(p, c, R, light, bias) > priority(sg.k) + extra, 3)) {
        // start heavy at the dark end and lift off toward the light, as a hand hatches
        if (toneAt(run[0], c, R, light) < toneAt(run[run.length - 1], c, R, light)) run = run.slice().reverse();
        ink.line(run, fill, { w: w * r.range(0.85, 1.2), taperIn: 0.04, taperOut: 0.75, press: 0.25, rough: 0.12, seed: seed + sg.k, op });
      }
    }
  };
  pass(angle, 0);
  if (cross < 1) pass(angle + 1.15, cross - 0.42);   // cross-hatching only in the darkest part
}
// contour hatching: rings that shrink toward a point, kept only on the shadow side
function shadeContour(ink, r, poly, o = {}) {
  const { light = [-0.6, -0.8], rings = 5, w = 1, fill = '{{k}}', op = 0.9, bias = 0, center, seed = 1, spread = 0.85 } = o;
  const c = centroid(poly), R = extent(poly, c), Rr = radius(poly, c), cc = center || [c[0] - light[0] * Rr * 0.15, c[1] - light[1] * Rr * 0.15];
  for (let k = 1; k <= rings; k++) {
    const t = 1 - (k / (rings + 1)) * spread;
    const ring = poly.map((p) => [cc[0] + (p[0] - cc[0]) * t + r.range(-0.3, 0.3), cc[1] + (p[1] - cc[1]) * t + r.range(-0.3, 0.3)]);
    const dense = spline(ring.concat([ring[0]]), 1.5);
    for (const run of runs(dense, (p) => toneAt(p, c, R, light, bias) > priority(k - 1), 6))
      ink.line(run, fill, { w: w * r.range(0.8, 1.15) * (1 - k / (rings + 2) * 0.4), taperIn: 0.25, taperOut: 0.4, press: 0.3, rough: 0.15, seed: seed + k, op });
  }
}
// stipple: dots, thicker where darker (for soft things: caps, moss, fog edges)
function stipple(ink, r, poly, o = {}) {
  const { light = [-0.6, -0.8], n = 60, size = 0.8, fill = '{{k}}', op = 0.85, bias = 0 } = o;
  const c = centroid(poly), R = extent(poly, c);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  let d = '';
  for (let i = 0, made = 0; i < n * 8 && made < n; i++) {
    const p = [r.range(x0, x1), r.range(y0, y1)];
    if (!inside(p, poly)) continue;
    const t = toneAt(p, c, R, light, bias);
    if (r() > t * t * 1.3) continue;
    const s = size * (0.6 + t * 0.8);
    d += 'M' + (p[0] - s).toFixed(1) + ' ' + p[1].toFixed(1) + 'a' + s.toFixed(1) + ' ' + (s * 0.85).toFixed(1) + ' 0 1 0 ' + (2 * s).toFixed(1) + ' 0a' + s.toFixed(1) + ' ' + (s * 0.85).toFixed(1) + ' 0 1 0 ' + (-2 * s).toFixed(1) + ' 0';
    made++;
  }
  if (d) ink.path(d, fill, op < 1 ? " fill-opacity='" + op + "'" : '');
}
function inside(p, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins;
  }
  return ins;
}
// the outline of a shape: width follows shadow (heavy) and light (thin, broken: lost edges),
// with a faint second pass a hair off, as a quick hand draws twice.
function outline(ink, r, poly, o = {}) {
  const { light = [-0.6, -0.8], w = 2.4, fill = '{{k}}', lost = 0.16, second = true, seed = 1, min = 0.35, max = 1.25 } = o;
  const c = centroid(poly);
  const ring = spline(poly.concat([poly[0], poly[1]]), 1.5);
  const Nn = normals(ring);
  // outward normals: flip the set if they point inward on average
  let dot = 0; ring.forEach((p, i) => { dot += (p[0] - c[0]) * Nn[i][0] + (p[1] - c[1]) * Nn[i][1]; });
  const out = dot < 0 ? Nn.map(([x, y]) => [-x, -y]) : Nn;
  const tones = out.map((n) => edgeTone(n, light));
  // start the stroke at the most lit point so the break falls there
  let best = 0; tones.forEach((t, i) => { if (t < tones[best]) best = i; });
  const order = ring.map((_, i) => (i + best) % ring.length);
  const rot = order.map((i) => ring[i]), rt = order.map((i) => tones[i]);
  const L = lengths(rot);
  const widths = rot.map((p, i) => w * clamp(0.3 + rt[i] * rt[i] * 1.1, min, max) * (1 + 0.2 * Math.sin(L[i] / 9 + seed)));
  const cut = Math.max(0, Math.min(rot.length - 1, Math.round(rot.length * lost / 2)));
  const body = rot.slice(cut, rot.length - cut), bw = widths.slice(cut, widths.length - cut);
  if (body.length > 3) {
    // a ribbon with tapered ends where the edge is lost in light
    const n = body.length; const tw = bw.map((v, i) => v * fade(Math.min(1, Math.min(i, n - 1 - i) / Math.max(1, n * 0.06))));
    const { left, right } = ribbon(body, tw);
    ink.poly(left.concat(right.reverse()), fill);
  }
  if (second) {
    const off = rot.map(([x, y], i) => [x + Math.sin(i / 11 + seed) * 0.7, y + Math.cos(i / 13 + seed) * 0.7]);
    const half = off.slice(Math.round(off.length * 0.3), Math.round(off.length * 0.75));
    ink.line(half, fill, { w: w * 0.4, taperIn: 0.3, taperOut: 0.3, press: 0.4, seed: seed + 5, op: 0.55 });
  }
}
// a linocut gouge: a pale wedge cut into a dark surface, wide at the start, sharp at the end
function gouge(ink, a, b, w, fill = '{{v3}}', op = 0.9, seed = 1) {
  const r = rng(seed);
  ink.line(handLine(a, b, r, 0.06, 1), fill, { w, taperIn: 0.05, taperOut: 0.85, press: 0.15, rough: 0.25, seed, op });
}

// inktool/art.mjs: the pictures of From The Forest, drawn with ink.mjs.
// Each function returns an SVG string with colour tokens ({{k}}, {{v0}}..{{v4}}, {{acc}}).
// Value plan (from the study of the style): far things light and flat, near things dark with heavy
// lines and light grooves; fog between layers; the light comes from behind, high in the middle.


const STYLE = {
  far: { fill: '{{v3}}', line: '{{v2}}', groove: '{{v4}}', grooveOp: 0.35, outline: 1.6, grooves: 3, twist: 0.010, hatchOn: false, knots: 0 },
  mid: { fill: '{{v2}}', line: '{{k}}', groove: '{{v3}}', grooveOp: 0.7, outline: 2.6, grooves: 4, twist: 0.012, hatch: '{{v1}}', knots: 1 },
  near: { fill: '{{v0}}', line: '{{k}}', groove: '{{v3}}', grooveOp: 0.85, outline: 6, grooves: 7, twist: 0.009, hatch: '{{k}}', knots: 2 },
};

function grad(ink, id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
  ink.def("<linearGradient id='" + id + "' x1='" + x1 + "' y1='" + y1 + "' x2='" + x2 + "' y2='" + y2 + "'>" +
    stops.map(([o, c, a]) => "<stop offset='" + o + "' stop-color='" + c + "' stop-opacity='" + a + "'/>").join('') + '</linearGradient>');
}
function rgrad(ink, id, cx, cy, r, stops) {
  ink.def("<radialGradient id='" + id + "' gradientUnits='userSpaceOnUse' cx='" + cx + "' cy='" + cy + "' r='" + r + "'>" +
    stops.map(([o, c, a]) => "<stop offset='" + o + "' stop-color='" + c + "' stop-opacity='" + a + "'/>").join('') + '</radialGradient>');
}

// ground: a lumpy silhouette with grass and brambles, from x0 to x1
function ground(ink, r, o) {
  const { y, amp = 24, fill = '{{k}}', W = ink.w, H = ink.h, tufts = 40, brambles = 8, bias = 0 } = o;
  const nz = noise1(Math.floor(r() * 1e6)), pts = [];
  for (let x = -20; x <= W + 20; x += 12) {
    const edge = bias ? Math.abs(x - W / 2) / (W / 2) : 0;                 // rises toward the sides
    pts.push([x, y + nz(x / 140) * amp - edge * edge * bias]);
  }
  ink.poly(pts.concat([[W + 20, H + 20], [-20, H + 20]]), fill);
  const yAt = (x) => { const i = Math.max(0, Math.min(pts.length - 1, Math.round((x + 20) / 12))); return pts[i][1]; };
  for (let i = 0; i < tufts; i++) {                                           // grass: tapered blades in fans
    const x = r() * W, by = yAt(x) + 3, n = 3 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const h = r.range(14, 46) * (1 + (bias ? Math.abs(x - W / 2) / W : 0)), lean = r.range(-0.6, 0.6);
      ink.stroke([[x + k * 2, by], [x + k * 2 + lean * h * 0.4, by - h * 0.55], [x + k * 2 + lean * h, by - h]], fill, { w: r.range(2, 4), taperIn: 0, taperOut: 0.9, press: 0.2, seed: i * 9 + k });
    }
  }
  for (let i = 0; i < brambles; i++) {
    const side = i % 2 ? 1 : -1, x = side > 0 ? W - r() * W * 0.3 : r() * W * 0.3;
    bramble(ink, r, { x, y: yAt(x) + 4, ang: -Math.PI / 2 + side * r.range(-0.9, 0.3), len: r.range(60, 160), w: r.range(2.5, 5), fill });
  }
  return yAt;
}
// pale mushrooms: the "bone" in the moss. Drawn as an illustrator would:
//   a gaunt stem that bends, a cap with a real profile (bell, dome or shelf), the dark gill
//   fringe under the rim, contour hatching on the shadow side of the cap, cross-hatching down
//   the stem's shadow side, a few pale spots, a heavy broken outline, and a cast shadow.
const LIGHT = [-0.55, -0.85];                    // the light: high, a little left
const closed = (ctrl, step = 1.5) => { const s = spline(ctrl.concat([ctrl[0]]), step); s.pop(); return s; };
function mushroom(ink, r, o) {
  const { x, y, h, cw, kind = 'bell', lean = 0, sc = 1, seed = 1 } = o;
  const rr = rng(seed);
  // the stem: a curve with an S in it; thick bulb at the foot, thin under the cap
  const top = [x + lean * h, y - h];
  const stemC = [[x, y], [x + lean * h * 0.15 + rr.range(-2, 2) * sc, y - h * 0.35], [x + lean * h * 0.7, y - h * 0.75], top];
  const stem = spline(stemC, 1.5), n = stem.length;
  const sw = cw * (kind === 'shelf' ? 0.34 : 0.24);
  const widths = stem.map((_, i) => { const t = i / (n - 1); return sw * (1.35 - t * 0.55 + Math.exp(-t * 9) * 0.6); });
  const N = stem.map((p, i) => { const a = stem[Math.max(0, i - 1)], b = stem[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
  const L = stem.map((p, i) => [p[0] + N[i][0] * widths[i] / 2, p[1] + N[i][1] * widths[i] / 2]);
  const R = stem.map((p, i) => [p[0] - N[i][0] * widths[i] / 2, p[1] - N[i][1] * widths[i] / 2]);
  const stemPoly = L.concat(R.slice().reverse());
  // the cast shadow, then the moss it stands in
  ink.raw("<ellipse cx='" + (x + 3 * sc).toFixed(1) + "' cy='" + (y + 1).toFixed(1) + "' rx='" + (cw * 0.9).toFixed(1) + "' ry='" + (2.6 * sc).toFixed(1) + "' fill='{{k}}' fill-opacity='.45'/>");
  ink.poly(stemPoly, '{{v4}}');
  shadeHatch(ink, rr, stemPoly, { light: LIGHT, angle: 0.2, gap: 1.9 * sc, w: 0.6 * sc, bias: 0.22, cross: 0.95, seed });
  outline(ink, rr, stemPoly, { light: LIGHT, w: 1.5 * sc, seed: seed + 2, lost: 0.12 });
  // the cap, in the stem's frame (tilted with the stem's last heading)
  const ang = Math.atan2(stem[n - 1][1] - stem[n - 4][1], stem[n - 1][0] - stem[n - 4][0]) + Math.PI / 2;
  const ca = Math.cos(ang), sa = Math.sin(ang), at = ([u, v]) => [top[0] + u * ca - v * sa, top[1] + u * sa + v * ca];
  // profile: u across (-1..1)*cw, v up (negative); rim droops on bells, lifts on shelves
  const prof = {
    bell:  (u) => -cw * 1.05 * Math.pow(Math.max(0, 1 - u * u), 0.55) * (1 - 0.18 * u * u) ,
    dome:  (u) => -cw * 0.62 * Math.pow(Math.max(0, 1 - u * u), 0.6),
    shelf: (u) => -cw * 0.32 * Math.pow(Math.max(0, 1 - u * u), 0.9) - cw * 0.06,
  }[kind];
  const rim = { bell: cw * 0.18, dome: cw * 0.08, shelf: -cw * 0.05 }[kind];
  const topEdge = [], under = [];
  for (let i = 0; i <= 16; i++) { const u = -1 + i / 8; topEdge.push(at([u * cw, prof(u) + rim * (Math.abs(u) ** 3) + rr.range(-0.4, 0.4) * sc])); }
  for (let i = 15; i >= 1; i--) { const u = -1 + i / 8; under.push(at([u * cw * 0.98, rim * (Math.abs(u) ** 3) - cw * 0.06 * (1 - u * u)])); }
  const cap = topEdge.concat(under);
  // gill fringe: a dark crescent under the rim, ribbed with pale gill lines
  const gill = []; for (let i = 0; i <= 12; i++) { const u = -0.95 + i / 12 * 1.9; gill.push(at([u * cw, rim * (Math.abs(u) ** 3) - cw * 0.04])); }
  for (let i = 12; i >= 0; i--) { const u = -0.95 + i / 12 * 1.9; gill.push(at([u * cw * 0.7, cw * (kind === 'shelf' ? 0.1 : 0.14) * (1 - u * u * 0.5)])); }
  ink.poly(gill, '{{k}}');
  for (let i = 1; i < 9; i++) { const u = -0.85 + i / 9 * 1.7; ink.stroke([at([u * cw * 0.75, cw * 0.1 * (1 - u * u * 0.5)]), at([u * cw * 0.95, rim * (Math.abs(u) ** 3) - cw * 0.02])], '{{v2}}', { w: 0.7 * sc, taperIn: 0.2, taperOut: 0.6, press: 0, seed: i, op: 0.8 }); }
  ink.poly(cap, '{{v4}}');
  // a soft value under the hatching so the cap has a body even at small sizes
  const capC = centroid(cap), capR = extent(cap, capC);
  ink.poly(cap.filter((p) => toneAt(p, capC, capR, LIGHT) > 0.55), '{{v3}}', " fill-opacity='.5'");
  // hatching that runs from the rim up toward the crown, longer and closer where the cap turns away
  for (let i = 0; i <= 26; i++) {
    const u = -0.96 + i / 26 * 1.92 + rr.range(-0.02, 0.02);
    const base = at([u * cw * 0.97, prof(u) * 0.08 + rim * (Math.abs(u) ** 3) - cw * 0.03]);
    const t = toneAt(base, capC, capR, LIGHT, 0.08);
    const reach = (t - priority(i)) * 1.6;                     // how far up the line climbs
    if (reach <= 0.05) continue;
    const pts = []; for (let k = 0; k <= 8; k++) { const f = k / 8 * Math.min(0.85, reach); pts.push(at([u * cw * (1 - f * 0.55), prof(u * (1 - f * 0.55)) * f + rim * (Math.abs(u) ** 3) * (1 - f) - cw * 0.03 * (1 - f)])); }
    ink.line(spline(pts, 1.2), '{{k}}', { w: 0.95 * sc * rr.range(0.85, 1.15), taperIn: 0.04, taperOut: 0.8, press: 0.25, seed: seed + i, op: 0.9 });
  }
  // spots: soft, irregular, a shade off the cap, no outline (outlined dots read as eyes)
  if (kind !== 'shelf') for (let i = 0; i < 5; i++) {
    const u = rr.range(-0.75, 0.6), v = prof(u) * rr.range(0.3, 0.75), s = cw * rr.range(0.05, 0.1) * (1 - Math.abs(u) * 0.4), [px, py] = at([u * cw, v]);
    const blot = []; for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, q = s * rr.range(0.7, 1.2); blot.push([px + Math.cos(a) * q, py + Math.sin(a) * q * 0.7]); }
    ink.poly(spline(blot.concat([blot[0]]), 1), toneAt([px, py], capC, extent(cap, capC), LIGHT) > 0.5 ? '{{v2}}' : '{{v3}}', " fill-opacity='.8'");
  }
  outline(ink, rr, cap, { light: LIGHT, w: 2 * sc, seed: seed + 6, lost: 0.2 });
  // a lit catch along the top of the cap, where the light lands
  const lit = runs(spline(topEdge, 1.5).map((p) => [p[0] + (capC[0] - p[0]) * 0.12, p[1] + (capC[1] - p[1]) * 0.12]), (p) => toneAt(p, capC, capR, LIGHT) < 0.3, 4);
  for (const run of lit) ink.line(run, '#fff', { w: 1.2 * sc, taperIn: 0.4, taperOut: 0.4, seed, op: 0.35 });
}
function mushrooms(ink, r, x, y, n, scale = 1) {
  // a cluster: one tall, the rest smaller and leaning away; drawn back to front, small first
  const kinds = ['bell', 'dome', 'bell', 'shelf', 'dome'];
  const list = [];
  for (let i = 0; i < n; i++) {
    const big = i === 0, h = (big ? r.range(34, 46) : r.range(12, 28)) * scale;
    list.push({ x: x + (big ? 0 : r.sign() * r.range(8, 30)) * scale, y: y + r.range(-2, 3) * scale, h, cw: (big ? r.range(12, 15) : r.range(6, 11)) * scale, kind: r.pick(kinds), lean: (big ? r.range(-0.15, 0.15) : r.range(-0.35, 0.35)), sc: scale, seed: Math.floor(r() * 1e5) });
  }
  list.sort((a, b) => a.h - b.h || a.y - b.y);
  // moss under the cluster: low cushions of curved hairs, dark with a few pale tips
  for (let c = 0; c < 5; c++) {
    const cx = x + r.range(-34, 34) * scale, cy = y + r.range(0, 3) * scale;
    for (let i = 0; i < 9; i++) {
      const mx = cx + r.range(-7, 7) * scale, hh = r.range(2.5, 6.5) * scale, bend = r.range(-3, 3) * scale;
      ink.stroke([[mx, cy], [mx + bend * 0.4, cy - hh * 0.6], [mx + bend, cy - hh]], i % 4 ? '{{k}}' : '{{v3}}', { w: r.range(0.8, 1.5) * scale, taperIn: 0, taperOut: 0.85, press: 0.2, seed: c * 9 + i });
    }
  }
  for (const m of list) mushroom(ink, r, m);
}
// moss hanging from a limb; with a bone (the limb's), each clump gets its own, swinging from where it hangs
function hangMoss(ink, r, limb, n, fill = '{{v2}}', bone = null) {
  // Moss draped along its limb: each clump takes a stretch where the limb runs near level, and hangs a curtain
  // of strands from the limb's real lower edge, longest in the middle of the stretch and shorter to its ends.
  // The strands start a little inside the limb, which is drawn over them, so they come out from under its edge.
  const { pts, widths } = limb, N = normals(pts), L = lengths(pts), total = L[L.length - 1];
  const under = (i) => {                        // the lower edge at point i, and how level the limb is there
    const a = [pts[i][0] + N[i][0] * widths[i] / 2, pts[i][1] + N[i][1] * widths[i] / 2];
    const b = [pts[i][0] - N[i][0] * widths[i] / 2, pts[i][1] - N[i][1] * widths[i] / 2];
    const j = Math.min(pts.length - 1, i + 1), k = Math.max(0, i - 1);
    const tx = pts[j][0] - pts[k][0], ty = pts[j][1] - pts[k][1], tl = Math.hypot(tx, ty) || 1;
    return { e: a[1] > b[1] ? a : b, level: Math.abs(tx / tl) };
  };
  for (let c = 0; c < Math.ceil(n / 4); c++) {
    // a stretch of the limb, 30 to 110 long, where it is fairly level and not too thin
    let i0 = -1;
    for (let tries = 0; tries < 12 && i0 < 0; tries++) {
      const i = Math.floor(r.range(0.12, 0.85) * pts.length);
      if (under(i).level > 0.6 && widths[i] > 5) i0 = i;
    }
    if (i0 < 0) continue;
    const span = r.range(30, 110), i1 = Math.max(i0 + 2, L.findIndex((v) => v >= Math.min(total, L[i0] + span)));
    const mid = pts[Math.floor((i0 + i1) / 2)], len0 = r.range(50, 130) + widths[i0] * 0.4, sway = r.range(-10, 10);
    const k = 5 + Math.floor(r() * 6);
    const draw = () => {
      for (let s2 = 0; s2 < k; s2++) {
        const u = (s2 + r.range(0.1, 0.9)) / k, i = Math.min(pts.length - 1, Math.round(i0 + (i1 - i0) * u)), { e, level } = under(i);
        if (level < 0.45) continue;
        const env = 0.35 + 0.65 * Math.sin(Math.PI * u), len = len0 * env * r.range(0.75, 1.1), thick = r() < 0.35;
        const sx = e[0], sy = e[1] - Math.min(4, widths[i] * 0.25);           // tucked just under the edge
        const curl = r.range(-6, 6);
        const strand = [[sx, sy], [sx + sway * 0.2, sy + len * 0.35], [sx + sway * 0.6 + curl * 0.4, sy + len * 0.72], [sx + sway + curl, sy + len]];
        ink.stroke(strand, thick ? '{{k}}' : fill, { w: thick ? r.range(2.6, 4) : r.range(1.2, 2.2), taperIn: 0, taperOut: 0.9, press: 0.5, rough: 0.3, seed: c * 17 + s2 });
        if (!thick && r() < 0.4) {                                             // a short fork partway down
          const t = r.range(0.35, 0.6), fx = sx + sway * t * 0.6, fy = sy + len * t;
          ink.stroke([[fx, fy], [fx + r.range(-6, 6), fy + len * 0.18], [fx + r.range(-8, 8), fy + len * 0.32]], fill, { w: 1.1, taperIn: 0.1, taperOut: 0.9, press: 0.4, seed: c * 31 + s2 });
        }
      }
    };
    if (bone === null) draw();
    else ink.on(ink.bone({ pivot: [mid[0], mid[1]], parent: bone, amp: r.range(0.02, 0.035), freq: r.range(0.18, 0.3), phase: r() * 6.28, gust: 1.4 }), draw);
  }
}

// ------------------------------------------------------------------ the scene behind Voyage
// Every seed is a different stretch of the same wood: how many far trees and where, which side the
// great trunks lean, how the arches curl, where the mushrooms grow. The middle third stays calm for the story.
// The trees are rigged (see Ink.bone): forest(seed).rig() gives layers an animator can sway.
function forest(seed = 3, W = 1920, H = 1080) {
  const r = rng(seed), ink = new Ink(W, H, 0);
  rgrad(ink, 'glow', W / 2 + r.range(-200, 200), H * r.range(0.22, 0.34), W * 0.62, [[0, '{{v4}}', 0.75], [0.45, '{{v3}}', 0.35], [1, '{{v1}}', 0]]);
  grad(ink, 'fogA', [[0, '{{v3}}', 0], [1, '{{v3}}', 0.7]]);
  grad(ink, 'fogB', [[0, '{{v2}}', 0], [1, '{{v2}}', 0.6]]);
  rgrad(ink, 'calm', W / 2, H * 0.58, W * 0.34, [[0, '{{v0}}', 0.55], [1, '{{v0}}', 0]]);
  rgrad(ink, 'vig', W / 2, H / 2, W * 0.75, [[0.55, '#000', 0], [1, '#000', 0.75]]);
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='{{v1}}'/><rect width='" + W + "' height='" + H + "' fill='url(#glow)'/>");
  // Three depths, each hung from a still bone: the pointer slides them by different amounts (par), so the
  // wood has depth. A depth's trees and its ground move together, so no tree ever lifts off its ground.
  const FAR = ink.bone({ pivot: [W / 2, H], parent: null, amp: 0, par: 0.22 });
  const MID = ink.bone({ pivot: [W / 2, H], parent: null, amp: 0, par: 0.5 });
  const NEAR = ink.bone({ pivot: [W / 2, H], parent: null, amp: 0, par: 1 });
  // far: thin pale trees in the glow, each one bone, rooted well under the far ground's lowest dip
  const nFar = 8 + Math.floor(r() * 6);
  ink.on(FAR, () => {
    for (let i = 0; i < nFar; i++) {
      const x = lerp(120, W - 120, i / (nFar - 1)) + r.range(-60, 60);
      tree(ink, r, { x, base: H * 0.8 + 26, height: r.range(H * 0.52, H * 0.82), w: r.range(12, 26), lean: r.range(-0.1, 0.1), depth: 3, roots: 2, style: STYLE.far, branchiness: 1, bend: r.range(0.1, 0.4), twigScale: 0.8,
        rig: { amp: 0.004, levels: 0, parent: FAR } });
    }
  });
  ink.raw("<rect y='" + H * 0.35 + "' width='" + W + "' height='" + H * 0.5 + "' fill='url(#fogA)'/>");
  ink.on(FAR, () => ground(ink, r, { y: H * 0.8, amp: 14, fill: '{{v2}}', tufts: 30, brambles: 0 }));
  // middle: darker trees, kept out of the middle third so the story has calm behind it
  const nMid = 2 + Math.floor(r() * 2);
  const midX = [];
  for (let i = 0; i < nMid; i++) { midX.push(lerp(150, 560, (i + r.range(0.1, 0.9)) / nMid)); midX.push(W - lerp(150, 560, (i + r.range(0.1, 0.9)) / nMid)); }
  // their feet go below the near ground (its highest bump is about 0.965H - 22), which hides them
  ink.on(MID, () => midX.forEach((x0) => tree(ink, r, { x: x0, base: H + 10, height: r.range(H * 0.8, H * 1.1), w: r.range(36, 70), lean: r.range(-0.15, 0.15), depth: 3, roots: 3, style: STYLE.mid, bend: r.range(0.15, 0.5),
    rig: { amp: 0.0025, levels: 1, parent: MID } })));
  ink.raw("<rect y='" + H * 0.5 + "' width='" + W + "' height='" + H * 0.5 + "' fill='url(#fogB)'/>");
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='url(#calm)'/>");
  // near: two great twisted trunks framing the screen, branches arching in over the top
  const near = { depth: 2, roots: 4, style: STYLE.near, branchiness: 1, twigScale: 1.6, rig: { amp: 0.0012, levels: 1, reach: 3, parent: NEAR } };
  ink.on(NEAR, () => {
  const L = tree(ink, r, { ...near, x: r.range(40, 130), base: H + 30, height: H * r.range(1.15, 1.3), w: r.range(170, 230), lean: r.range(0.02, 0.1), bend: r.range(0.2, 0.5) });
  const R = tree(ink, r, { ...near, x: W - r.range(40, 130), base: H + 30, height: H * r.range(1.15, 1.3), w: r.range(160, 220), lean: -r.range(0.02, 0.1), bend: r.range(0.2, 0.5) });
  // arching limbs from each trunk toward the middle, coiling at the ends; each arch a bone, its moss clumps too
  for (const [T, side] of [[L, 1], [R, -1]]) {
    const nArch = 1 + Math.floor(r() * 2.4);
    for (let k = 0; k < nArch; k++) {
      const p = T.trunk.pts[Math.floor(T.trunk.pts.length * (0.5 + k * 0.15 + r.range(0, 0.06)))];
      const limb = growLimb(r, { x: p[0], y: p[1], ang: side > 0 ? -0.3 - k * 0.25 : Math.PI + 0.3 + k * 0.25, len: W * r.range(0.24, 0.36), w: 62 - k * 16,
        curl: r.range(0.5, 1.1), curlDir: side, wander: 0.6, step: 7, tipW: 0.03, taperPow: 1.3 });
      const bone = ink.bone({ pivot: p, parent: T.trunk.bone, amp: r.range(0.004, 0.006), freq: r.range(0.1, 0.16), phase: r() * 6.28 });
      hangMoss(ink, r, limb, 12 + Math.floor(r() * 8), '{{v3}}', bone);
      ink.on(bone, () => {
        // the arch lies over its trunk: no outline inside the trunk, and a graft where it leaves it
        const fade = joinFade(ink, limb, T.trunk);
        drawLimb(ink, r, limb, { ...STYLE.near, outline: 4.5, grooves: 4, from: exitIndex(limb, T.trunk), fade });
        graft(ink, r, limb, T.trunk, { ...STYLE.near, outline: 4.5, fade });
        for (let j = 0; j < 5; j++) {               // twigs off the arch
          const q = limb.pts[Math.floor(limb.pts.length * r.range(0.35, 0.95))];
          const t = growLimb(r, { x: q[0], y: q[1], ang: r.range(-2.6, -0.5), len: r.range(30, 90), w: r.range(4, 9), curl: r.range(0.4, 1.4), wander: 1.2, step: 4, tipW: 0.08, taperPow: 1.3 });
          ink.line(t.pts, '{{k}}', { w: t.widths[0], taperIn: 0, taperOut: 0.9, press: 0.3, seed: j });
        }
      });
    }
  }
  const yAt = ground(ink, r, { y: H * 0.965, amp: 22, fill: '{{k}}', tufts: 70, brambles: 16, bias: 80 });
  const mx = [r.range(220, 360), W - r.range(240, 380), r.range(480, 620)];
  mushrooms(ink, r, mx[0], yAt(mx[0]) + 6, 3 + Math.floor(r() * 2), r.range(1.9, 2.4));
  mushrooms(ink, r, mx[1], yAt(mx[1]) + 6, 2 + Math.floor(r() * 2), r.range(1.7, 2.1));
  if (r() < 0.7) mushrooms(ink, r, mx[2], yAt(mx[2]) + 8, 2, 1.2);
  });
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='url(#vig)'/>");
  return ink;
}
// ------------------------------------------------------------------ wounds: blood at the screen's edges
// Drawn like everything else: inked blots with broken outlines, drips that run and bead, flecks, and claw
// scratches. One strip a side (480 by 1080, the screen edge at x 0), in four levels that appear in turn as
// the creature is hurt more. Colours are fixed (blood is blood in every scene).
function wounds(seed = 13) {
  // Soft, not rigid: round blots built of feathered layers (a faint halo, the body, a darker heart), a thin rim
  // inked only in places, drips that curve as they run and end in a bead, and a few flecks. Small, and kept
  // close to the edge; the module shows it faintly.
  const Wd = 480, Hd = 1080, BLOOD = '#6e0b12', DEEP = '#3d0308', WET = '#a51e27', K = '#1a0205';
  const blob = (r, cx, cy, R, squash = 0.85) => {
    const ctrl = [], n = 9, ph = r() * 6;
    for (let j = 0; j < n; j++) {
      const a = j / n * Math.PI * 2, wob = 1 + 0.16 * Math.sin(a * 2 + ph) + 0.07 * Math.sin(a * 3 + ph * 1.7) + r.range(-0.05, 0.05);
      ctrl.push([cx + Math.cos(a) * R * wob * squash, cy + Math.sin(a) * R * wob]);
    }
    const sm = spline(ctrl.concat([ctrl[0], ctrl[1]]), 2); return sm.slice(0, sm.length - 6);
  };
  const scale = (pts, cx, cy, k, dx = 0, dy = 0) => pts.map(([x, y]) => [cx + (x - cx) * k + dx, cy + (y - cy) * k + dy]);
  const side = (sd) => {
    const r = rng(seed * 10 + sd), levels = [];
    for (let lv = 0; lv < 4; lv++) {
      const ink = new Ink(Wd, Hd, 1), reach = 34 + lv * 16;
      const nb = 1 + Math.floor(lv * 0.5);                                               // 1,1,2,2: six a side at worst
      for (let i = 0; i < nb; i++) {
        const cy = lerp(90, Hd - 170, ((i + r.range(0.15, 0.85)) / nb + lv * 0.27) % 1), cx = r.range(-22, reach * 0.45), R = r.range(14, 30) * (1 + lv * 0.1);
        const body = blob(r, cx, cy, R);
        ink.poly(scale(body, cx, cy, 1.35), BLOOD, " fill-opacity='0.22'");                 // the feathered edge
        ink.poly(scale(body, cx, cy, 1.15), BLOOD, " fill-opacity='0.4'");
        ink.poly(body, BLOOD, " fill-opacity='0.85'");
        ink.poly(scale(body, cx, cy, 0.55, R * 0.06, R * 0.1), DEEP, " fill-opacity='0.6'");
        const from = Math.floor(body.length * r.range(0.05, 0.4)), arc = body.slice(from, from + Math.floor(body.length * 0.35));
        if (arc.length > 3) ink.line(arc, K, { w: r.range(1.1, 1.8), taperIn: 0.5, taperOut: 0.5, press: 0.3, rough: 0.15, seed: i, op: 0.55 });
        ink.stroke([[cx - R * 0.35, cy - R * 0.4], [cx - R * 0.18, cy - R * 0.55]], WET, { w: 2.2, taperIn: 0.5, taperOut: 0.7, press: 0.2, op: 0.5 });
        for (let d = 0; d < (r() < 0.6 ? 1 : 2); d++) {                                   // a drip that wanders as it runs
          const x = cx + r.range(-R * 0.4, R * 0.3), y0 = cy + R * 0.55, len = r.range(30, 90) * (1 + lv * 0.2), wd = r.range(2.6, 4.2);
          const run = [[x, y0], [x + r.range(-3, 3), y0 + len * 0.35], [x + r.range(-5, 5), y0 + len * 0.7], [x + r.range(-4, 4), y0 + len]];
          ink.stroke(run, BLOOD, { w: wd, taperIn: 0.1, taperOut: 0.15, press: 0.3, seed: d + i * 3, op: 0.85 });
          ink.poly(blob(r, run[3][0], run[3][1] + wd * 0.5, wd * 1.05, 0.9), BLOOD, " fill-opacity='0.85'");
        }
      }
      for (let i = 0; i < Math.round((5 + lv * 4) * 0.6); i++) {                                              // a few flecks
        const x = r.range(0, reach * 1.1), y = r.range(0, Hd), R = r.range(1.2, 3.2) * (1 - x / (reach * 1.5));
        if (R < 1) continue;
        ink.poly(blob(r, x, y, R, 1), i % 3 ? BLOOD : DEEP, " fill-opacity='0.7'");
      }
      levels.push(ink.svg());                                                                // the right strip is mirrored when drawn
    }
    return levels;
  };
  return { w: Wd, h: Hd, left: side(0), right: side(1) };
}

const backdrop = (seed = 3, W = 1920, H = 1080) => forest(seed, W, H).svg(" preserveAspectRatio='xMidYMax slice'");
const forestRig = (seed = 3, W = 1920, H = 1080) => forest(seed, W, H).rig();
// the rig made visible, to tune it: the still picture dimmed, each bone a ring at its pivot (sized by
// how far it sways) joined to its parent's; rings go pale to accent from trunks to moss
function rigOverlay(seed = 3, W = 1920, H = 1080) {
  const ink = forest(seed, W, H), B = ink.bones, depth = (b) => (b.parent == null ? 0 : 1 + depth(B[b.parent]));
  const marks = B.map((b) => {
    const d = depth(b), col = ['{{v4}}', '#ffd166', '#ff6b6b', '{{acc}}'][Math.min(3, d)], [x, y] = b.pivot;
    const up = b.parent == null ? '' : "<line x1='" + B[b.parent].pivot[0] + "' y1='" + B[b.parent].pivot[1] + "' x2='" + x + "' y2='" + y + "' stroke='" + col + "' stroke-width='2' stroke-dasharray='6 4'/>";
    return up + "<circle cx='" + x + "' cy='" + y + "' r='" + (6 + b.amp * 600).toFixed(1) + "' fill='none' stroke='" + col + "' stroke-width='3'/><circle cx='" + x + "' cy='" + y + "' r='3' fill='" + col + "'/>";
  }).join('');
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='#000' fill-opacity='.45'/>" + marks +
    "<text x='24' y='48' fill='#fff' font-family='Georgia' font-size='34'>seed " + seed + ': ' + B.length + ' bones, ' + ink.rig().layers.length + " layers</text>");
  return ink.svg(" preserveAspectRatio='xMidYMax slice'");
}

// ------------------------------------------------------------------ the strip: a band of the same woods
function band(seed = 5, W = 1600, H = 72) {
  const r = rng(seed), ink = new Ink(W, H, 1);
  for (let i = 0; i < 16; i++) {
    const x = i * 100 + r.range(-30, 30);
    const l = growLimb(r, { x, y: H + 6, ang: -Math.PI / 2 + r.range(-0.1, 0.1), len: H + 20, w: r.range(5, 12), curl: 0.2, wander: 0.6, step: 4, tipW: 0.6 });
    drawLimb(ink, r, l, { ...STYLE.far, outline: 0.9, grooves: 1 });
  }
  for (let i = 0; i < 7; i++) {
    const x = i * 240 + r.range(0, 120);
    const l = growLimb(r, { x, y: H + 6, ang: -Math.PI / 2 + r.range(-0.12, 0.12), len: H + 30, w: r.range(14, 30), curl: 0.3, wander: 0.7, step: 4, tipW: 0.7 });
    drawLimb(ink, r, l, { ...STYLE.near, outline: 2.2, grooves: 3, twist: 0.03 });
  }
  ground(ink, r, { y: H - 8, amp: 4, fill: '{{k}}', tufts: 120, brambles: 0, W, H });
  return ink.svg(" preserveAspectRatio='none'");
}

// ------------------------------------------------------------------ a frame of lashed branches (9-slice, 32 a side)
// Four barked sticks, one a side, crossing at the corners and bound there with cord, their cut ends
// showing growth rings. The middle 32 of each side repeats, so every mark along a stick is drawn
// from a pattern that repeats every 32 pixels (the same seed each period), and the seams vanish.
function frame(seed = 2) {
  const S = 96, P = 32, ink = new Ink(S, S, 1);
  const LIGHT = [-0.55, -0.85];
  const TAU = Math.PI * 2;
  const cy = (x) => 13 + Math.sin(x / P * TAU) * 0.9 + Math.sin(x / P * TAU * 2 + 1) * 0.35;   // centre line
  const wd = (x) => 12 + Math.sin(x / P * TAU + 2) * 1.3;                                       // thickness
  // one stick along the top, x from x0 to x1, in local space; `shadeDown` says which side faces away from light
  const stick = (x0, x1, shadeDown) => {
    const top = [], bot = [];
    for (let x = x0; x <= x1; x += 1) { top.push([x, cy(x) - wd(x) / 2]); bot.push([x, cy(x) + wd(x) / 2]); }
    ink.poly(top.concat(bot.slice().reverse()), '{{v2}}');
    // bark grain: continuous lines down the whole stick, broken where a periodic gap function says,
    // so the repeating tiles share them and no bead pattern shows. Brush noise is off (it is not periodic).
    const per = (x, n, ph) => Math.sin(x / P * TAU * n + ph);
    for (let g = 0; g < 4; g++) {
      const v = [-0.3, -0.08, 0.12, 0.32][g], ph = g * 1.7;
      let run = [];
      const flush = () => { if (run.length > 4) ink.line(run, '{{k}}', { w: g === 1 || g === 2 ? 1.1 : 0.8, taperIn: 0.35, taperOut: 0.35, press: 0, rough: 0, seed: g, op: 0.85 }); run = []; };
      for (let x = x0 + 4; x <= x1 - 4; x += 1) {
        if (per(x, 1, ph) + 0.5 * per(x, 3, ph * 2) > 0.55) { flush(); continue; }
        run.push([x, cy(x) + v * wd(x) + 0.5 * per(x, 2, ph)]);
      }
      flush();
    }
    // lit cuts on the light side, and shadow hatching on the dark side, both periodic
    for (let k = Math.floor(x0 / P) - 1; k <= Math.ceil(x1 / P); k++) {
      const r = rng(seed * 100 + 7), ox = k * P;                 // identical every period
      const inRange = (x) => x > x0 + 3 && x < x1 - 3;
      for (let g = 0; g < 2; g++) {
        const a = ox + r.range(0, P), v = shadeDown ? -0.3 : 0.3;
        if (inRange(a) && inRange(a + 7)) gouge(ink, [a, cy(a) + v * wd(a)], [a + r.range(5, 8), cy(a) + v * wd(a) + r.range(-0.6, 0.6)], 1.4, '{{v4}}', 0.45, g + 11);
      }
      for (let h = 0; h < 10; h++) {
        const a = ox + h * (P / 10) + r.range(-0.6, 0.6);
        if (!inRange(a)) continue;
        const e = cy(a) + (shadeDown ? 1 : -1) * wd(a) / 2, l = r.range(2.2, 4.6) * (shadeDown ? -1 : 1);
        ink.stroke([[a, e], [a + 1.2, e + l]], '{{k}}', { w: 0.85, taperIn: 0, taperOut: 0.8, press: 0, seed: h });
      }
    }
    // knots only near the ends, inside the corner tiles, which do not repeat
    for (const kx of [x0 + 22, x1 - 20]) {
      ink.raw("<ellipse cx='" + kx + "' cy='" + (cy(kx) + 0.5).toFixed(1) + "' rx='3' ry='1.9' fill='{{v1}}' stroke='{{k}}' stroke-width='1.1'/>");
      ink.line(spiralPts(kx, cy(kx) + 0.5, 2, 1.2, 0, 0.6, 1), '{{k}}', { w: 0.8, taperIn: 0, taperOut: 0.6, seed: 5 });
    }
    // the outline: periodic widths, heavy on the shadow side, thin on the lit side
    const edge = (pts, heavy) => {
      const ws = pts.map(([x]) => (heavy ? 2.6 : 1.1) * (1 + 0.25 * Math.sin(x / P * TAU * 3 + (heavy ? 1 : 2))));
      const { left, right } = ribbon(pts, ws);
      ink.poly(left.concat(right.reverse()), '{{k}}');
    };
    edge(top, !shadeDown); edge(bot, shadeDown);
    // cut ends: a pale disc with growth rings, at both ends
    for (const ex of [x0, x1]) {
      const ey = cy(ex), rx = 2.4, ry = wd(ex) / 2 - 0.5;
      ink.raw("<ellipse cx='" + ex + "' cy='" + ey.toFixed(1) + "' rx='" + rx + "' ry='" + ry.toFixed(1) + "' fill='{{v2}}' stroke='{{k}}' stroke-width='1.5'/>");
      ink.raw("<ellipse cx='" + ex + "' cy='" + ey.toFixed(1) + "' rx='" + (rx * 0.55).toFixed(1) + "' ry='" + (ry * 0.55).toFixed(1) + "' fill='none' stroke='{{k}}' stroke-width='.6' stroke-opacity='.6'/>");
    }
  };
  // the four sides, each in its own turned space; the shadow side follows the one light
  const sides = [[0, 0], [90, 1], [180, 2], [270, 3]];
  const order = [0, 2, 1, 3];                         // across the top and bottom first, then the uprights over them
  for (const i of order) {
    const [deg] = sides[i], a = deg * Math.PI / 180;
    const down = [-Math.sin(a), Math.cos(a)];          // local +y in page space
    const shadeDown = down[0] * -LIGHT[0] + down[1] * -LIGHT[1] > 0;
    ink.group(() => stick(3, S - 3, shadeDown), "transform='rotate(" + deg + " 48 48)'");
  }
  // lashing at each corner: cord wound across the joint both ways, bowed as it wraps the wood
  for (const [cx, cyy] of [[13, 13], [S - 13, 13], [S - 13, S - 13], [13, S - 13]]) {
    const r = rng(cx * 3 + cyy);
    const wrap = (a, b, k) => {
      const pts = handLine(a, b, r, 0.12, 0.8);
      ink.line(pts, '{{k}}', { w: 3.4, taperIn: 0.08, taperOut: 0.08, press: 0, rough: 0.1, seed: k });
      ink.line(pts, '{{v3}}', { w: 1.8, taperIn: 0.15, taperOut: 0.15, press: 0.2, seed: k + 5 });
      ink.line(pts.slice(2, -3).map(([x, y]) => [x - 0.4, y - 0.5]), '{{v4}}', { w: 0.6, taperIn: 0.3, taperOut: 0.3, seed: k + 9, op: 0.8 });
    };
    for (let k = -1; k <= 1; k++) wrap([cx - 7.5 + k * 2.6, cyy - 7.5 - k * 2.6 * 0], [cx + 7.5 + k * 2.6 * 0, cyy + 7.5 - k * 2.6], k + 20);
    for (let k = -1; k <= 1; k += 2) wrap([cx + 7.5 + k * 2.2, cyy - 7.5 + k * 2.2], [cx - 7.5 + k * 2.2, cyy + 7.5 + k * 2.2], k + 40);
  }
  return ink.svg();
}

// ------------------------------------------------------------------ a thorned twig for the top of a panel
function twig(seed = 4) {
  const W = 240, H = 46, ink = new Ink(W, H, 1), r = rng(seed);
  const main = spline([[4, 32], [60, 22], [120, 30], [180, 20], [214, 22]], 2);
  ink.line(main, '#050505', { w: 6, taperIn: 0.05, taperOut: 0.25, press: 0.3, seed: 1 });
  ink.line(main.slice(0, -10), '{{v3}}', { w: 1.2, taperIn: 0.2, taperOut: 0.3, press: 0.4, seed: 2, op: 0.6 });
  // the coil starts where the stem ends, so they are one line
  const end = main[main.length - 1], cx = 224, cy = 15, a0 = Math.atan2(end[1] - cy, end[0] - cx), r0 = Math.hypot(end[0] - cx, end[1] - cy);
  ink.line(spiralPts(cx, cy, r0, 1.6, a0, 1, 1), '#050505', { w: 4, taperIn: 0, taperOut: 0.75, press: 0.2, seed: 3 });
  for (const [x, up] of [[40, 1], [78, -1], [110, 1], [150, -1], [176, 1]]) {
    const i = Math.round(x / W * main.length), p = main[Math.min(main.length - 1, i)];
    ink.poly([[p[0] - 4, p[1]], [p[0] + 4, p[1]], [p[0] + up * 2 + 5, p[1] - up * r.range(8, 12)]], '#050505');
  }
  for (let k = 0; k < 3; k++) {                                  // moss
    const x = 70 + k * 45, p = main[Math.round(x / W * main.length)];
    ink.stroke([p, [p[0] + 2, p[1] + 8], [p[0] - 1, p[1] + 14]], '{{v2}}', { w: 2, taperIn: 0, taperOut: 0.9, seed: k + 5 });
  }
  return ink.svg();
}

// ------------------------------------------------------------------ a divider: a thorned vine between turns
function divider(seed = 6) {
  const W = 600, H = 28, ink = new Ink(W, H, 1), r = rng(seed);
  const pts = []; for (let x = 10; x <= W - 10; x += 6) pts.push([x, H / 2 + Math.sin(x / 47) * 3.5 + Math.sin(x / 13) * 1]);
  ink.line(pts, '#050505', { w: 3.2, taperIn: 0.25, taperOut: 0.25, press: 0.3, seed: 2 });
  ink.line(pts.slice(8, -8), '{{v3}}', { w: 0.9, taperIn: 0.3, taperOut: 0.3, press: 0.3, seed: 3, op: 0.5 });
  for (let x = 40; x < W - 40; x += r.range(26, 44)) {
    const p = pts[Math.round((x - 10) / 6)], up = r.sign();
    ink.poly([[p[0] - 3, p[1]], [p[0] + 3, p[1]], [p[0] + 3, p[1] - up * r.range(5, 8)]], '#050505');
  }
  ink.line(spiralPts(W / 2, H / 2, 8, 1.6, 0, 1, 1), '#050505', { w: 2.6, taperIn: 0, taperOut: 0.6, seed: 9 });
  return ink.svg(" preserveAspectRatio='none'");
}

// ------------------------------------------------------------------ icons for conditions
// Rules (from a study of game-icons.net and small-icon guidance, checked by icontest.mjs):
//   * SILHOUETTE FIRST: each concept has its own outline shape (round, tall, wide, scattered, comb),
//     so no two icons overlap much even in solid black at 24 px;
//   * one bold mass fitted to a keyline for its shape, so the set has one visual weight;
//   * detail is CARVED: thick negative cuts (carve) rather than thin added lines; nothing thinner
//     than the size it must survive at;
//   * two levels of detail: 'detail' (48 px and up: hatching, catch lights) and 'small' (chips,
//     18-24 px: no hatching, heavier ink, wider cuts);
//   * light values on the dark story ground, a pale knock-out halo, and one identifying colour
//     per family, so the set scans by hue too. Colour supports the shape; it never carries it.
const IDENT = {
  drop: '#de3a3a', skull: '#8fd14f', flake: '#d3f0fb', flame: '#ff9d3e', knot: '#d6ab6c', spiral: '#ffd84a',
  shake: '#d9cbf6', eye: '#eadcc2', down: '#c4b08f', leaf: '#77b552', star: '#c4935a', crack: '#b3aca2', mark: '#efe6d3',
};
// the glyph hand: shaded bodies, carved cuts, glints. Shared by the icons and the cards.
function kit(lod = 'detail') {
  const K = '#050505', LIGHT = [-0.55, -0.85], small = lod === 'small';
  const HALO = '#efe6d2';
  const closed = (ctrl, step = 1.2) => { const s = spline(ctrl.concat([ctrl[0]]), step); s.pop(); return s; };
  const OW = small ? 1.15 : 1;                         // ink weight
  const MINCUT = small ? 3.2 : 2.2;                    // narrowest cut that survives the size
  // keylines for optical size: a round shape sits smaller than a tall or wide one
  const KEY = { round: [5, 5, 38, 38], tall: [7, 3, 34, 42], wide: [3, 7, 42, 34], square: [6, 6, 36, 36] };
  const g = (shape, fn) => {
    const ink = new Ink(48, 48, 1); fn(ink, rng(7)); ink.fit(...KEY[shape]);
    ink.halo(small ? 1.1 : 0.9, K, 0.85);              // a thin dark knock-out, so it sits on any ground
    return ink.svg();
  };
  const crescent = (ink, poly, fill, k = 0.38, op = 0.5) => {
    const id = ink.id('c'), c = centroid(poly), [ex, ey] = extent(poly, c);
    ink.def("<clipPath id='" + id + "'><path d='" + pathOf(poly, 1, 0.4) + "'/></clipPath>");
    const dx = LIGHT[0] * ex * k, dy = LIGHT[1] * ey * k;
    ink.group(() => {
      ink.path(pathOf(poly, 1, 0.4), K, " fill-opacity='" + op + "'");
      ink.path(pathOf(poly.map(([x, y]) => [c[0] + (x - c[0]) * 1.02 + dx, c[1] + (y - c[1]) * 1.02 + dy]), 1, 0.4), fill);
    }, "clip-path='url(#" + id + ")'");
  };
  // a shaded body: fill, shadow crescent, (detail) tone strokes, broken outline
  const body = (ink, r, poly, fill, o = {}) => {
    ink.poly(poly, fill);
    if (o.crescent !== false) crescent(ink, poly, fill, o.k ?? 0.38, o.op ?? 0.5);
    if (!small && o.contour) shadeContour(ink, r, poly, { light: LIGHT, rings: o.rings || 3, w: 0.9, fill: K, op: 0.8, center: o.center, seed: o.seed || 1 });
    if (!small && o.hatch) shadeHatch(ink, r, poly, { light: LIGHT, angle: o.angle ?? 0.8, gap: 2.4, w: 0.85, fill: K, bias: o.bias ?? 0, cross: 0.92, seed: o.seed || 1 });
    outline(ink, r, poly, { light: LIGHT, w: (o.w || 2.8) * OW, fill: K, lost: small ? 0.06 : (o.lost ?? 0.12), second: !small, seed: o.seed || 1, min: small ? 0.55 : 0.35 });
  };
  // a carved cut: negative space, never thinner than survives
  const carve = (ink, ctrl, w, o = {}) => ink.stroke(ctrl, K, { w: Math.max(w, MINCUT), taperIn: o.tin ?? 0.15, taperOut: o.tout ?? 0.4, press: 0.15, rough: 0.12, seed: o.seed || 3 });
  const glint = (ink, ctrl, w = 2) => { if (!small || w >= 2) ink.stroke(ctrl, '#fff', { w: small ? w * 1.2 : w, taperIn: 0.3, taperOut: 0.6, press: 0.2, op: 0.9 }); };
  const disc = (cx, cy, rx, ry = rx, n = 20, rot = 0) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; const x = Math.cos(a) * rx, y = Math.sin(a) * ry; p.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]); } return p; };
  const star5 = (cx, cy, R, rot = 0, inner = 0.45) => { const p = []; for (let i = 0; i < 10; i++) { const a = rot - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? R * inner : R; p.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } return p; };
  return { K, LIGHT, small, HALO, closed, OW, MINCUT, KEY, g, crescent, body, carve, glint, disc, star5 };
}

function glyphs(lod = 'detail') {
  const out = {};
  const { K, small, closed, OW, g, body, carve, glint, disc, star5 } = kit(lod);
  const C = IDENT;

  // BLEEDING: a fat drop and two following it: a clustered, falling silhouette
  out.drop = g('square', (ink, r) => {
    const d = closed([[22, 1], [27, 10], [32, 18], [33, 25], [29.5, 31], [22, 33], [14.5, 31], [11, 25], [12, 18], [17, 10]]);
    body(ink, r, d, C.drop, { contour: true, seed: 2, center: [19, 23] });
    glint(ink, [[16, 17], [15, 23], [17, 27]], 2.6);
    // the splash it lands in: a wide crown, low and flat
    const sp = closed([[3, 44], [6, 40], [10, 41], [9, 36], [14, 39], [22, 38], [30, 39], [35, 35], [36, 40], [41, 39], [45, 43], [40, 46.5], [24, 47.5], [8, 46.5]], 1);
    body(ink, r, sp, C.drop, { seed: 3, w: 2.4, k: 0.25 });
    for (const [x, y, s] of [[40, 30, 2.6], [5, 31, 2]]) body(ink, r, disc(x, y, s, s, 12), C.drop, { seed: x, w: 1.8, crescent: false });
  });
  // POISONED: a flask, liquid glowing, bubbles leaving the neck: tall with a round foot
  out.skull = g('tall', (ink, r) => {
    const flask = closed([[19, 15], [19, 21], [10, 28], [8, 35], [12, 43], [24, 46], [36, 43], [40, 35], [38, 28], [29, 21], [29, 15]]);
    ink.poly(flask, '#2a3a2e');
    const liquid = closed([[9.5, 31], [16, 29.5], [24, 31.5], [32, 29.5], [38.5, 31], [39.5, 36], [36, 43], [24, 46], [12, 43], [8.5, 36]]);
    body(ink, r, liquid, C.skull, { seed: 4, w: 1.2, crescent: true, k: 0.3 });
    glint(ink, [[13, 28], [16, 24]], 2.2);
    // a skull mark on the glass, big enough to read, carved as three holes
    if (!small) { for (const [x, y] of [[21, 37], [27, 37]]) ink.poly(disc(x, y, 2.1), K); ink.poly(closed([[23, 41], [25, 41], [24, 43]]), K); }
    outline(ink, r, flask, { light: LIGHT, w: 3 * OW, fill: K, lost: 0.04, second: !small, seed: 5, min: 0.6 });
    const cork = closed([[17, 8], [31, 8], [30, 15], [18, 15]]);
    body(ink, r, cork, '#b08a5a', { seed: 6, w: 2.2, hatch: true, angle: 0.4 });
    for (const [x, y, s] of [[33, 6, 3.4], [38, 1.5, 2.4], [27, 1, 1.8]]) body(ink, r, disc(x, y, s, s, 14), C.skull, { seed: x, w: 1.6, crescent: false });
  });
  // COLD: icicles under a snowy ledge: a comb
  out.flake = g('wide', (ink, r) => {
    const ledge = closed([[3, 8], [45, 7], [45, 14], [3, 14]]);
    body(ink, r, ledge, '#6b8a96', { hatch: true, angle: 0.3, w: 2.4, seed: 4, crescent: false });
    for (const [x, len, w] of [[11, 26, 9], [24, 36, 11], [37, 22, 8]]) {
      const ice = closed([[x - w / 2, 13], [x + w / 2, 13], [x + w * 0.22, 13 + len * 0.6], [x + 0.6, 13 + len], [x - w * 0.25, 13 + len * 0.55]], 1);
      body(ink, r, ice, C.flake, { hatch: true, angle: 1.5, bias: 0.1, w: 2.3, seed: x, k: 0.45 });
      glint(ink, [[x - w * 0.22, 16], [x - w * 0.1, 13 + len * 0.42]], 1.8);
    }
    const snow = closed([[2, 9], [8, 3.5], [15, 5.5], [21, 2.5], [30, 5], [37, 3], [46, 6.5], [45, 10], [3, 11]]);
    body(ink, r, snow, '#ffffff', { w: 2, seed: 41, k: 0.5, op: 0.3 });
  });
  // BURNING: a crown of three tongues around a hot core: wide at the base, ragged on top
  out.flame = g('square', (ink, r) => {
    const f = closed([[24, 2], [30, 12], [33, 20], [37, 10], [43, 22], [43, 33], [37, 42], [24, 46], [11, 42], [5, 33], [5, 22], [11, 12], [15, 21], [18, 12]]);
    body(ink, r, f, C.flame, { contour: true, rings: 3, seed: 5, center: [24, 34] });
    const core = closed([[24, 20], [30, 30], [30, 38], [24, 42], [18, 38], [18, 30]]);
    body(ink, r, core, '#ffe9a6', { seed: 6, w: 1.8, crescent: false });
    carve(ink, [[24, 41], [23.5, 34], [25, 28]], 2.4, { tin: 0, tout: 0.9 });
  });
  // BOUND: a noose of rope: a tall line ending in a loop
  out.knot = g('tall', (ink, r) => {
    const ropeLine = (pts, w) => {
      ink.line(pts, K, { w: w + 3.4 * OW, taperIn: 0, taperOut: 0, press: 0, rough: 0.08, seed: 1 });
      ink.line(pts, C.knot, { w, taperIn: 0, taperOut: 0, press: 0.1, seed: 2 });
      // the twist: short diagonal carved cuts along the rope
      const L = lengths(pts), step = small ? 7 : 5;
      for (let d = step / 2; d < L[L.length - 1] - 2; d += step) {
        const i = L.findIndex((v) => v >= d), p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)];
        const tx = q[0] - p[0], ty = q[1] - p[1], tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl;
        ink.stroke([[p[0] + nx * w * 0.45 - tx / tl * 1.5, p[1] + ny * w * 0.45 - ty / tl * 1.5], [p[0] - nx * w * 0.45 + tx / tl * 1.5, p[1] - ny * w * 0.45 + ty / tl * 1.5]], K, { w: small ? 1.8 : 1.3, taperIn: 0.2, taperOut: 0.2, press: 0 });
      }
    };
    ropeLine(spline([[24, 1], [24.5, 10], [24, 18]], 1), 7);
    const loop = disc(24, 34.5, 12.5, 11.5, 48, 0); const k0 = 36; ropeLine(loop.slice(k0).concat(loop.slice(0, k0 + 1)), 7.5);   // the loop, open in the middle
    const wraps = closed([[17, 15], [31, 15], [31.5, 25], [16.5, 25]]);
    body(ink, r, wraps, C.knot, { seed: 9, w: 2.6, crescent: true });
    for (const y of [18.3, 21.6]) carve(ink, [[17.5, y], [30.5, y + 0.4]], 1.8, { tin: 0.1, tout: 0.1 });
  });
  // STUNNED: stars on an orbit: wide and flat
  out.spiral = g('wide', (ink, r) => {
    const orbit = disc(24, 25, 20, 8.5, 48, -0.18); orbit.push(orbit[0]);
    ink.line(orbit, K, { w: 6 * OW, taperIn: 0, taperOut: 0, press: 0, rough: 0.1 });
    ink.line(orbit, C.spiral, { w: 2.6, taperIn: 0, taperOut: 0, press: 0.2, seed: 3 });
    for (const [x, y, R] of [[24, 33, 9.5], [6, 25, 6], [41, 18, 6.5]]) body(ink, r, star5(x, y, R, (x - 24) * 0.02), C.spiral, { seed: x, w: 2.4, k: 0.3 });
  });
  // AFRAID: a long pale face, screaming: a tall egg with three holes, and shivers either side
  out.shake = g('wide', (ink, r) => {
    const face = closed([[24, 4], [33, 8], [36, 20], [34, 35], [29, 44], [24, 46], [19, 44], [14, 35], [12, 20], [15, 8]]);
    body(ink, r, face, C.shake, { contour: true, seed: 7, center: [20, 16] });
    for (const x of [19, 29]) ink.poly(closed([[x - 3, 15], [x + 3, 15.5], [x + 2.6, 22], [x, 24], [x - 2.6, 22]], 0.8), K);
    ink.poly(closed([[24, 27], [28, 31], [27.5, 40], [24, 42], [20.5, 40], [20, 31]], 0.8), K);
    for (const sx of [-1, 1]) for (const k of [0, 1]) {
      const x = 24 + sx * (17 + k * 5);
      ink.stroke([[x, 16 + k * 3], [x + sx * 2.2, 24], [x, 32 - k * 3]], K, { w: (small ? 3 : 2.4), taperIn: 0.2, taperOut: 0.2, press: 0 });
    }
  });
  // BLIND: an almond eye under a tied rag: wide, with tails
  out.eye = g('wide', (ink, r) => {
    const e = closed([[3, 24], [13, 13], [24, 10], [35, 13], [45, 24], [35, 35], [24, 38], [13, 35]]);
    body(ink, r, e, C.eye, { seed: 9, crescent: true, k: 0.25 });
    ink.poly(disc(24, 24, 8.5), '#6e8fa6'); ink.poly(disc(24, 24, 4), K);
    glint(ink, [[20, 20.5], [22, 19.5]], 1.8);
    // struck through: a carved slash with a pale lip on its lit side
    ink.stroke([[7, 42], [41, 6]], '#f4efe4', { w: small ? 9.5 : 8.5, taperIn: 0.08, taperOut: 0.08, press: 0 });
    ink.stroke([[7.5, 41.5], [40.5, 6.5]], K, { w: small ? 5.5 : 5, taperIn: 0.1, taperOut: 0.1, press: 0.1 });
  });
  // KNOCKED DOWN: a heavy arrow slamming onto a slab, dust kicked out: an anvil-like T upside down
  out.down = g('square', (ink, r) => {
    // a heavy arrow arcing over and down: the path of a fall, a diagonal shape no other icon has
    const arc = spline([[4, 34], [7, 17], [18, 6], [30, 8], [34, 18]], 1);
    const N = normals(arc), n = arc.length, ws = arc.map((_, i) => 3 + 6 * (i / (n - 1)));
    const L = arc.map((p, i) => [p[0] + N[i][0] * ws[i] / 2, p[1] + N[i][1] * ws[i] / 2]);
    const R = arc.map((p, i) => [p[0] - N[i][0] * ws[i] / 2, p[1] - N[i][1] * ws[i] / 2]);
    const tip = arc[n - 1], dir = [tip[0] - arc[n - 4][0], tip[1] - arc[n - 4][1]], dl = Math.hypot(...dir), ux = dir[0] / dl, uy = dir[1] / dl;
    const head = [[tip[0] - uy * 13, tip[1] + ux * 13], [tip[0] + ux * 17, tip[1] + uy * 17], [tip[0] + uy * 13, tip[1] - ux * 13]];
    const shape = L.concat(head[0] && [head[2], head[1], head[0]], R.slice().reverse());
    body(ink, r, shape, C.down, { hatch: true, angle: 0.8, seed: 11, w: 2.8, k: 0.3 });
    const slab = closed([[18, 41], [46, 40], [46, 46.5], [18, 46.5]]);
    body(ink, r, slab, '#7d6c55', { seed: 12, w: 2.4, crescent: false });
    for (const [a, b] of [[[29, 38], [24, 33]], [[45, 36], [47, 30]]]) ink.stroke([a, b], K, { w: 2.6 * OW, taperIn: 0, taperOut: 0.8, press: 0 });
  });
  // HIDDEN: two eyes peering out of a bush: lumpy, wide, eyes as the only light
  out.leaf = g('wide', (ink, r) => {
    const bush = []; const lumps = [[6, 34, 6], [10, 22, 8], [20, 14, 9], [31, 14, 9], [40, 22, 8], [43, 34, 6]];
    for (const [cx, cy, R] of lumps) for (let i = 0; i <= 8; i++) { const a = Math.PI * (1 + i / 8) - 0.6 + (cx - 24) * 0.02; bush.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
    bush.push([44, 42], [4, 42]);
    const B = closed(bush.filter((_, i) => i % 2 === 0), 1);
    body(ink, r, B, C.leaf, { hatch: true, angle: 2.4, seed: 12, bias: 0.05 });
    // leaf cuts round the edge
    if (!small) for (const [x, y, a] of [[12, 20, -0.8], [33, 14, 0.4], [40, 28, 1.2], [8, 33, -1.4]]) carve(ink, [[x, y], [x + Math.cos(a) * 4, y + Math.sin(a) * 4]], 1.4, { tin: 0, tout: 0.9 });
    // the gap the eyes look out of
    const gap = closed([[11, 28], [24, 24], [37, 28], [24, 34]], 1);
    ink.poly(gap, K);
    for (const x of [18.5, 29.5]) { ink.poly(closed([[x - 4, 29], [x, 26.6], [x + 4, 29], [x, 31.2]], 0.6), '#ffe266'); ink.poly(closed([[x - 0.9, 27.3], [x + 0.9, 27.3], [x + 0.9, 30.6], [x - 0.9, 30.6]], 0.5), K); }
  });
  // GUARDED: a heater shield: flat top, point below, iron rim, boss: tall, pointed
  out.star = g('tall', (ink, r) => {
    const s = closed([[5, 5], [24, 2], [43, 5], [42, 22], [35, 36], [24, 46], [13, 36], [6, 22]]);
    body(ink, r, s, C.star, { hatch: true, angle: 1.57, seed: 13, k: 0.35 });
    for (const x of [17, 31]) carve(ink, [[x, 5.5], [x + 0.4, 22], [x - 0.6 * Math.sign(x - 24), 36]], 1.5, { tin: 0.05, tout: 0.3 });
    const rim = closed([[5, 5], [24, 2], [43, 5], [42, 22], [35, 36], [24, 46], [13, 36], [6, 22]]).map(([x, y]) => [x, y]);
    rim.push(rim[0]);
    ink.line(rim, '#d5dadb', { w: small ? 2.6 : 2.2, taperIn: 0, taperOut: 0, press: 0.1, op: 0.95 });
    body(ink, r, disc(24, 20, 6.5, 6.5, 18), '#e6c25c', { seed: 14, w: 2.2, k: 0.4 });
    glint(ink, [[21, 17.5], [23.5, 16]], 1.8);
  });
  // COLLAPSE: rocks falling, a big one landing: scattered
  out.crack = g('square', (ink, r) => {
    const big = closed([[4, 34], [10, 26], [21, 24], [28, 31], [27, 43], [15, 46], [5, 43]]);
    const mid = closed([[27, 12], [36, 9], [42, 15], [40, 23], [31, 24], [26, 19]]);
    const sm = closed([[33, 32], [40, 30], [44, 35], [41, 41], [34, 40]]);
    for (const [p, s] of [[big, 15], [mid, 16], [sm, 17]]) body(ink, r, p, C.crack, { hatch: true, angle: 0.7, seed: s, k: 0.4 });
    carve(ink, [[14, 26], [16, 34], [13, 40]], 1.6, { tin: 0.1, tout: 0.6 });
    glint(ink, [[8, 31], [12, 27.5], [19, 26]], 1.8);
    // fall lines behind the rocks
    for (const [x, y, l] of [[24, 3, 7], [30, 1, 5], [43, 25, 4]]) ink.stroke([[x - l * 0.5, y], [x, y + l]], K, { w: 2.4 * OW, taperIn: 0, taperOut: 0.85, press: 0 });
  });
  // ANYTHING ELSE: three claw slashes, each a filled crescent
  out.mark = g('square', (ink, r) => {
    for (const k of [-1, 0, 1]) {
      const x0 = 12 + k * 11, w = 6.5 - Math.abs(k) * 1.2;
      const outer = spline([[x0, 3 + Math.abs(k) * 3], [x0 + 6, 18], [x0 + 9, 30], [x0 + 6, 45 - Math.abs(k) * 3]], 1);
      const N = normals(outer), n = outer.length;
      const ws = outer.map((_, i) => w * Math.sin(Math.PI * Math.min(1, (i + 1) / n)) ** 0.8);
      const left = outer.map((p, i) => [p[0] + N[i][0] * ws[i] / 2, p[1] + N[i][1] * ws[i] / 2]);
      const right = outer.map((p, i) => [p[0] - N[i][0] * ws[i] / 2, p[1] - N[i][1] * ws[i] / 2]);
      body(ink, r, left.concat(right.reverse()), C.mark, { seed: k + 20, w: 2.4, k: 0.45 });
    }
  });
  // ---- two pieces of the screen, drawn with the same hand (not conditions)
  // a paw print: marks what your creature did
  out.paw = g('round', (ink, r) => {
    const pad = closed([[24, 24], [32, 28], [35, 36], [31, 43], [24, 41], [17, 43], [13, 36], [16, 28]]);
    body(ink, r, pad, '#e9dfc8', { seed: 51, k: 0.3 });
    for (const [x, y, rx, ry, a] of [[10, 22, 4.2, 5.6, -0.5], [18, 12, 4.4, 6, -0.2], [30, 12, 4.4, 6, 0.2], [38, 22, 4.2, 5.6, 0.5]])
      body(ink, r, disc(x, y, rx, ry, 16, a), '#e9dfc8', { seed: x + 52, w: 2.2, k: 0.3 });
  });
  // an acorn: the send button
  out.acorn = g('tall', (ink, r) => {
    const nut = closed([[12, 20], [36, 20], [37, 30], [31, 41], [24, 46], [17, 41], [11, 30]]);
    body(ink, r, nut, '#cf9a55', { contour: true, seed: 61, center: [19, 28] });
    glint(ink, [[15, 25], [16, 33]], 2.2);
    const cap = closed([[8, 21], [12, 12], [24, 8], [36, 12], [40, 21], [24, 24]]);
    body(ink, r, cap, '#6e4a2a', { seed: 62, k: 0.3 });
    if (!small) for (let i = 0; i < 5; i++) carve(ink, [[11 + i * 6, 12 + Math.abs(i - 2) * 1.5], [15 + i * 6, 21]], 1.2, { tin: 0.1, tout: 0.2 });
    else for (let i = 0; i < 3; i++) carve(ink, [[13 + i * 9, 13 + Math.abs(i - 1) * 1.5], [17 + i * 9, 21]], 1.6, { tin: 0.1, tout: 0.2 });
    ink.stroke([[24, 9], [25, 4], [29, 1.5]], K, { w: 3.6 * OW, taperIn: 0, taperOut: 0.5, press: 0 });
  });
  return out;
}

function all() {
  // the backdrop is not shipped as a picture: the module draws a new one (forestRig) each turn, from the bundled generator
  return { frame: frame(), twig: twig(), divider: divider(), glyphs: glyphs(), glyphsSmall: glyphs('small') };
}

// a sheet of specimens to judge the drawing helpers up close (not shipped)
function specimens() {
  const ink = new Ink(900, 300, 1), r = rng(11);
  ink.raw("<rect width='900' height='300' fill='{{v1}}'/>");
  mushrooms(ink, r, 130, 250, 4, 2.4);
  mushrooms(ink, r, 430, 250, 3, 1.6);
  mushrooms(ink, r, 640, 250, 5, 1.2);
  mushrooms(ink, r, 820, 250, 3, 0.8);
  return ink.svg();
}

return { forestRig, wounds };
  };
  // </forest>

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
      if (win && !win.cv.isConnected) win = null;
      if (!win) return;
      raf = requestAnimationFrame(step);
      if (document.hidden || now - last < 33) return;
      last = now;
      const t = now / 1000;
      try { if (win) paintWindow(t); }
      catch (e) { T.log('draw: ' + e.message); cancelAnimationFrame(raf); raf = 0; }
    };
    raf = requestAnimationFrame(step);
  }

  function saveSettings() { T.settings.save({ theme: P.theme, plain: P.plain, cards: P.cards, lobby: P.lobby || '', cardOrder: P.cardOrder || [] }).catch((e) => T.log('settings: ' + e.message)); }

  // ---------------------------------------------------------------- the forest look on Voyage's own screen
  // theme.css restyles Voyage's game screen through the data-voyage-* names Voyage gives its parts.
  // Nothing is moved, hidden or resized; every change hangs on html[data-ftf-theme] and goes at stop.
  // The only text change: Enhanced Combat tags in the story become paper scraps (the tag's words go
  // into the scrap and its note, and come back when the look is turned off).
  const TH = { marked: [], inl: [], on: false, style: null, vars: null, base: null, palette: '', fonts: [], obs: null, timer: 0, tagged: new Map(), note: null, pos: [], told: false };
  const HOOKS = ['[data-voyage-scene]', '[data-voyage-foreground]', '[data-voyage-navigation]', '[data-voyage-center-column]',
    '[data-voyage-story-narrative]', '[data-voyage-dialogue-box]', '[data-voyage-input-area]', '[data-voyage-input-area] textarea'];

  // ---- the pictures and colours, drawn by voyage/inktool and shipped in art.json.
  // Each picture holds colour tokens ({{k}} outline ink, {{v0}}..{{v4}} dark to light, {{acc}} accent);
  // a scene's palette fills them in, so one drawing serves every scene. Pictures become blob: URLs
  // (a data: URL stops at 2 MB in some browsers, and blobs are decoded once).
  let ART = null;
  const NIGHT = { k: '#03080b', v0: '#071319', v1: '#0e2930', v2: '#1f4b53', v3: '#3f7672', v4: '#a2cdc2', acc: '#a6e22e', text: '#dbe9e5' };
  function art() {
    if (ART) return ART;
    try { ART = JSON.parse(VP.file('art.json') || 'null'); } catch (e) { T.log('art: ' + e.message); }
    if (!ART || !ART.palettes) ART = { palettes: { night: NIGHT }, art: {} };
    return ART;
  }
  const palOf = (name) => art().palettes[name] || art().palettes.night || NIGHT;
  const paint = (svg, p) => svg.replace(/\{\{(\w+)\}\}/g, (m, k) => p[k] || m);
  const hexA = (h, a) => 'rgba(' + [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',') + ',' + a + ')';
  const URLS = new Map();
  function blobUrl(key, make) {
    if (!URLS.has(key)) { const svg = make(); URLS.set(key, svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : ''); }
    return URLS.get(key);
  }
  function freeUrls() { for (const u of URLS.values()) if (u) URL.revokeObjectURL(u); URLS.clear(); }
  const pic = (name, pn) => blobUrl(name + '/' + pn, () => { const a = art().art[name]; return a ? paint(a, palOf(pn)) : ''; });
  // icons: 'small' drawings for tags (heavier ink, no hatching), 'detail' ones for the note
  function glyphUrl(kind, size) {
    const big = size > 28, set = (big ? art().art.glyphs : art().art.glyphsSmall) || {};
    return blobUrl('g/' + (big ? 'd/' : 's/') + kind, () => set[kind] || set.mark || '');
  }
  function paletteOf() {
    if (LB.on && LB.pal) return LB.pal;                 // character creation: its own scene, new each time
    if (S.scene === 'dream') return 'dream';
    if (S.scene === 'camp' || S.scene === 'village') return 'camp';
    if (S.time === 'evening' || S.time === 'dawn') return 'dusk';
    if (['morning', 'noon', 'afternoon'].includes(S.time)) return 'day';
    return 'night';
  }
  // the colours of every palette, as CSS names (the old names kept for what still uses them)
  const TOKENS = ['k', 'v0', 'v1', 'v2', 'v3', 'v4', 'acc', 'text'];
  function paletteCss() {
    const reg = TOKENS.map((t) => '@property --ftf-' + t + '{syntax:"<color>";inherits:true;initial-value:#000}').join('\n');
    const glide = 'html[data-ftf-palette]{transition:' + TOKENS.map((t) => '--ftf-' + t + ' ' + FADE + 's ease-in-out').join(',') +
      ';--ftf-ink:var(--ftf-v0);--ftf-mid:var(--ftf-v2);--ftf-light:var(--ftf-v4)}\n' +
      '@media (prefers-reduced-motion: reduce){html[data-ftf-palette]{transition:none}}';
    return reg + '\n' + glide + '\n' + Object.entries(art().palettes).map(([k, p]) => 'html[data-ftf-palette="' + k + '"]{' +
      TOKENS.map((t) => '--ftf-' + t + ':' + p[t] + ';').join('') + '}').join('\n');
  }
  function artCss(name) {
    const u = (n) => 'url("' + pic(n, name) + '")';
    return 'html[data-ftf-palette]{--ftf-frame-img:' + u('frame') + ';--ftf-twig-img:' + u('twig') +
      ';--ftf-divider-img:' + u('divider') + ';--ftf-paw-img:url("' + glyphUrl('paw', 48) + '");--ftf-acorn-img:url("' + glyphUrl('acorn', 48) + '")}';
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
  // the wood's own colours: a hue apart from the screen's, chosen by the kind of scene (see inktool/palettes.mjs)
  function woodOf() {
    if (LB.on && LB.wood) return LB.wood;
    const h = hpFrac();
    if (S.scene === 'dream') return 'dream';
    if (S.scene === 'village') return 'village';
    if (S.scene === 'camp') return 'camp';
    if ((h != null && h < 0.35) || S.bleed) return 'wounded';
    if (S.rain || S.fog) return 'mist';
    if (paletteOf() === 'dusk') return 'dusk';
    if (paletteOf() === 'day') return 'day';
    return S.danger >= 2 ? 'hunted' : 'night';
  }
  const woodPal = (name) => (art().woods && art().woods[name]) || palOf(S.palette);
  // A new palette for the screen. When the wood is being drawn anew too, the screen waits for it and changes
  // in the same moment the new wood starts to come in, so both glide over the same FADE seconds: the colours
  // by CSS transitions (registered colour properties, see paletteCss), the framed pictures (which cannot
  // glide) swapped halfway, when old and new colours are closest. quiet: the caller draws the wood itself.
  function setPalette(quiet) {
    const name = paletteOf(), wood = woodOf();
    S.palette = name; TH.wantPal = name;
    const redraw = WOOD.rig && WOOD.key !== wood && !quiet;
    if (redraw) { WOOD.key = wood; woodRefresh(); }                                      // the same wood, in its new colours
    if (!TH.vars || TH.palette === name) return;
    if (TH.palette && TH.on && WOOD.cv && (redraw || quiet)) {          // wait for the wood (but never long)
      clearTimeout(TH.palTimer); TH.palTimer = setTimeout(applyPalette, 4000);
      return;
    }
    applyPalette();
  }
  function applyPalette() {
    clearTimeout(TH.palTimer); TH.palTimer = 0;
    const name = TH.wantPal;
    if (!TH.vars || !name || TH.palette === name) return;
    const first = !TH.palette;
    TH.palette = name;
    document.documentElement.setAttribute('data-ftf-palette', name);
    clearTimeout(TH.imgTimer);
    const swap = () => { if (TH.vars && TH.palette === name) TH.vars.textContent = artCss(name); };
    if (first) swap(); else TH.imgTimer = setTimeout(swap, FADE * 500);
  }
  function removeBase() {
    if (TH.base) TH.base.remove(); if (TH.vars) TH.vars.remove();
    TH.base = TH.vars = null; TH.palette = ''; clearTimeout(TH.palTimer); clearTimeout(TH.imgTimer);
    freeUrls();
    document.documentElement.removeAttribute('data-ftf-palette');
    document.documentElement.removeAttribute('data-ftf-plain');
  }

  function loadFonts() {
    if (TH.fonts.length || typeof FontFace === 'undefined') return;
    let F = null;
    try { F = JSON.parse(VP.file('fonts.json') || 'null'); } catch (e) { F = null; }
    if (!F) return;
    const list = [['FTF Fell', F.fell, {}], ['FTF Fell', F.fellItalic, { style: 'italic' }], ['FTF Fell SC', F.fellSC, {}], ['FTF Hand', F.hand, { weight: '400 700' }]];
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
  const rgb = (c) => {
    let m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c || '');
    if (m) return m[4] === undefined || +m[4] > 0.25 ? [+m[1], +m[2], +m[3]] : null;
    m = /color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.]+%?))?/.exec(c || '');   // color-mix() and newer colours
    if (!m) return null;
    const a = m[4] === undefined ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4];
    return a > 0.25 ? [m[1], m[2], m[3]].map((v) => Math.round(clamp(+v, 0, 1) * 255)) : null;
  };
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
    // a bluish slate, or a neutral grey (portrait backings, the dialogue box's portrait box)
    return mx > 12 && mx < 80 && ((b >= r + 4 && b - r < 40) || mx - Math.min(r, g, b) < 6);
  }
  // Voyage paints its layout boxes an opaque near-black slate (rgb 25,30,33 and the like). Large ones
  // are cleared so the forest shows through; the story keeps a calm wash of its own (theme.css).
  function isLayoutGrey(c, el) {
    const v = rgb(c); if (!v) return false;
    const mx = Math.max(...v);
    return mx < 40 && Math.max(...v) - Math.min(...v) < 14 && el.offsetWidth > 120 && el.offsetHeight > 30;
  }
  const OURS = '.ftf-chip,.ftf-note,.ftf-wood,.ftf-tray,.ftf-cardsbtn,[data-vpx-slot]';
  // What one of Voyage's grey boxes becomes:
  //   panel  a big box that floats over the game (the assistant, the map, the abilities list): wood and the frame
  //   slate  a card inside a panel or the left panel (an item, a quest): a tint of the scene's colour
  //   clear  a layout box in the centre, or a panel's own full-size lining: see-through
  //   wood   a grey button
  function greyRole(el, cs) {
    const w = el.offsetWidth, h = el.offsetHeight, button = el.matches('button,[role="button"]');
    const host = el.parentElement && el.parentElement.closest('[data-ftf-accent="panel"],#voyage-left-panel,[role="dialog"]');
    if (host) {
      if (button) return 'wood';
      const fills = w >= host.offsetWidth * 0.9 && h >= host.offsetHeight * 0.8;
      // a dialog that paints nothing itself (the chat): its grey lining is the panel, so it gets the wood
      if (fills && host.matches('[role="dialog"]') && !host.hasAttribute('data-ftf-accent') && w >= 220 && h >= 140) return 'panel';
      return fills ? 'clear' : 'slate';
    }
    const floating = el.closest('[data-voyage-input-area-panel-anchor]') || !el.closest('[data-voyage-center-column],[data-voyage-nearby-portraits],[data-voyage-navigation]');
    const v = rgb(cs.backgroundColor);
    // a backdrop that dims the whole page (black, or nearly the whole screen) is left as it is
    if (v && Math.max(...v) < 9) return null;
    if (w > window.innerWidth * 0.9 && h > window.innerHeight * 0.9) return isLayoutGrey(cs.backgroundColor, el) ? 'clear' : null;
    if (floating && !button && w >= 220 && h >= 140 && v &&
        !el.querySelector('[data-voyage-center-column],[data-voyage-story-narrative],#voyage-left-panel,[data-voyage-input-area],[data-voyage-nearby-portraits]')) return 'panel';
    if (isLayoutGrey(cs.backgroundColor, el) && !button) return 'clear';
    return button ? 'wood' : 'slate';
  }
  // The game, and what it puts over itself: never the website round it (its header, its menus)
  function inGame(el) {
    if (el.closest('[data-voyage-scene],.t_voyage,[class*="t_voyage"],[role="dialog"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper]')) return true;
    let top = el; while (top.parentElement && top.parentElement !== document.body) top = top.parentElement;
    const sc = document.querySelector('[data-voyage-scene]');
    return !!sc && !top.contains(sc);       // a layer at the end of the page, beside the game: a popup's
  }
  let unseenHidden = new WeakSet(), firstBg = new WeakMap(), floaters = new Set();
  function markAccents(root, retry = false) {
    if (!root || root.nodeType !== 1 || root.closest(OURS) || !inGame(root)) return;
    const list = root.querySelectorAll('*'), els = [root];
    for (let i = 0; i < list.length; i++) els.push(list[i]);
    const fresh = [];
    for (let i = 0, n = 0; i < els.length && n < 6000; i++) {
      const el = els[i];
      if (seen.has(el) || (!retry && unseenHidden.has(el)) || el.closest(OURS) || el.closest('[data-ftf-segitem]')) continue;
      // not drawn yet (a closed tab, a folded list): look again when it shows, or its size reads as 0
      if (!el.getClientRects().length) { unseenHidden.add(el); continue; }
      seen.add(el); n++;
      const cs = getComputedStyle(el), h = el.offsetHeight;
      if (h < 48) fresh.push(el);               // every small thing newly seen: its row is checked for tags
      const bg = rgb(cs.backgroundColor);
      if (!el.matches(':hover')) firstBg.set(el, cs.backgroundColor);   // its colour at rest, for hoverGrey
      // a scrolling box: its scrollbar is kept faint, and it never scrolls sideways
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.tagName !== 'TEXTAREA') { el.setAttribute('data-ftf-scroll', ''); TH.marked.push(el); }
      // a thin coloured bar inside a track: health, mana, XP, a portrait's health
      if (bg && h > 0 && h <= 12 && el.childElementCount === 0 && Math.max(...bg) > 90 && el.parentElement && el.parentElement.offsetHeight <= 14) {
        el.setAttribute('data-ftf-accent', 'fill');
        // which bar, by Voyage's colour: amber is health, green an ally's health, cyan experience, blue the rest
        const [r0, g0, b0] = bg;
        el.setAttribute('data-ftf-bar', r0 > 200 && g0 > 120 && b0 < 80 ? 'health' : g0 > 170 && r0 < 80 && b0 < 140 ? 'ally' : isAccent(cs.backgroundColor) && g0 > 160 ? 'xp' : 'other');
        // its slot: Voyage's grey was marked a slate a moment ago (parents come first), which hid the empty part
        const slot = el.parentElement, was = slot.getAttribute('data-ftf-accent');
        if (was !== 'track' && was !== 'fill') { slot.setAttribute('data-ftf-accent', 'track'); if (!was) TH.marked.push(slot); }
      } else if (isAccent(cs.backgroundColor)) el.setAttribute('data-ftf-accent', 'bg');
      else if (bg && Math.min(...bg) > 240 && el.matches('button')) el.setAttribute('data-ftf-accent', 'white');
      else if ((isLayoutGrey(cs.backgroundColor, el) || isSlate(cs.backgroundColor)) && !el.matches('[data-voyage-scene],[data-voyage-foreground],[data-voyage-input-area],[data-voyage-dialogue-box],textarea,input')) {
        const role = greyRole(el, cs);
        if (!role) continue;
        el.setAttribute('data-ftf-accent', role);
        if ((role === 'clear' || role === 'slate') && !el.matches('button,[role="button"]') && !el.closest('[data-voyage-center-column],[data-voyage-nearby-portraits],[data-voyage-navigation],#voyage-left-panel,[data-ftf-accent="panel"],[role="dialog"]')) floaters.add(el);
      }
      else if (isAccent(cs.borderTopColor) && parseFloat(cs.borderTopWidth) > 0) el.setAttribute('data-ftf-accent', 'line');
      else if (isAccent(cs.color) && el.childElementCount < 3) el.setAttribute('data-ftf-accent', 'ink');
      else continue;
      TH.marked.push(el);
    }
    const pars = new Set();
    for (const e of fresh) if (e.parentElement && e.closest('#voyage-left-panel,[data-ftf-accent="panel"],[role="dialog"]')) { pars.add(e.parentElement); if (e.parentElement.parentElement) pars.add(e.parentElement.parentElement); }
    findRows(root);                             // first: a row of filters is no row of tags
    markMods(fresh);                            // then modifiers, each boxed and coloured by its sign
    evenTags(pars);
  }
  // A modifier ("Strength (+5)", "Mana (-10%)", "+2 Stealth"): whatever Voyage drew (a box, or plain text),
  // each gets the module's own tag, its sign in colour; the plain notes beside it ("Resists Shadow") get the
  // same tag, uncoloured. The outermost element holding just that text is the tag.
  const MOD_RE = /^[^()\n]{1,34}\(\s*([+\-\u2212\u2013])\s*\d+(?:[.,]\d+)?\s*%?\s*\)$|^([+\-\u2212\u2013])\s*\d+(?:[.,]\d+)?\s*%?\s+[^\d\s()][^()\n]{0,30}$/;
  const MODSCOPE = '#voyage-left-panel,[data-ftf-accent="panel"],[role="dialog"],[role="tooltip"],[data-radix-popper-content-wrapper]';
  const ENTRYBTN = 'button,[role="button"],[aria-expanded],[data-state="open"],[data-state="closed"]';
  // up to four boxes out, while still one line high: does the row around it hold a button of its own?
  const entryName = (e) => { for (let a = e.parentElement, k = 0; a && k < 4 && a.offsetHeight < 72; a = a.parentElement, k++) for (const b of a.querySelectorAll(ENTRYBTN)) if (!e.contains(b) && !b.contains(e)) return true; return false; };
  const modText = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim();
  const modInside = (e, t) => { for (const d of e.querySelectorAll('*')) { const dt = modText(d); if (dt && dt !== t && MOD_RE.test(dt)) return true; } return false; };
  // a tag's pieces of text (in elements or bare) run on from one another: each shares a line with those
  // before it. A name with its bonus on the line below does not. (One piece of text may wrap: it is one piece.)
  // Text that wraps inside one block (a bold name, then its bonus) is still one tag.
  const lineRange = document.createRange();
  const blockOf = (n, top) => { for (let a = n.parentElement; a && a !== top; a = a.parentElement) if (!getComputedStyle(a).display.startsWith('inline')) return a; return top; };
  function oneLine(e) {
    const mids = [];
    let blk = null;
    const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n, k = 0; (n = tw.nextNode()) && k < 24; k++) {
      if (!n.nodeValue.trim()) continue;
      lineRange.selectNodeContents(n);
      const own = Array.from(lineRange.getClientRects()).filter((r) => r.height).map((r) => [r.top + r.height / 2, Math.max(6, r.height * 0.45)]);
      if (!own.length) continue;
      const b = blockOf(n, e);
      if (mids.length && b !== blk && !own.some(([m, tol]) => mids.some((x) => Math.abs(x - m) <= tol))) return false;
      blk = b;
      for (const [m] of own) mids.push(m);
    }
    return true;
  }
  function markMods(list) {
    const rows = new Set(), queue = Array.from(list);
    for (let qi = 0; qi < queue.length; qi++) {
      const e0 = queue[qi];
      if (!e0.isConnected || e0.hasAttribute('data-ftf-mod')) continue;
      const t = modText(e0), m = t.length <= 48 && MOD_RE.exec(t);
      if (!m || !e0.closest(MODSCOPE) || e0.closest('[data-voyage-center-column],[data-ftf-seg],[role="tablist"],' + OURS)) continue;
      let e = e0;
      while (e.parentElement && e.parentElement.offsetHeight < 48 && modText(e.parentElement) === t) e = e.parentElement;
      if (e.hasAttribute('data-ftf-mod') || e.querySelector('[data-ftf-mod]') || e.closest('[data-ftf-mod]')) continue;
      // the name of an entry in a list (an ability, skill, trait or item with one bonus: "Answer The Oath (+10)")
      // is no modifier tag: it sits in a row with the entry's own buttons (open it, use it), or holds one itself
      if (e.offsetHeight >= 48 || e.querySelector(ENTRYBTN) || entryName(e)) continue;
      // an entry's name with its one bonus under or beside it ("Ring Of Faith" over "divine channeling (+1)"):
      // the whole reads as one modifier, but the bonus is a tag of its own inside it, or the two are not on one line
      if (modInside(e, t)) { for (const d of e.querySelectorAll('*')) if (MOD_RE.test(modText(d)) && !queue.includes(d)) queue.push(d); continue; }
      if (!oneLine(e)) continue;
      // a parent that is itself a modifier wins (the walk above stops at the first that holds more text)
      const sign = m[1] || m[2];
      setMod(e, sign === '+' ? 'pos' : 'neg');
      let item = e; while (item.parentElement && item.parentElement.childElementCount === 1 && item.parentElement.offsetHeight < 48) item = item.parentElement;
      if (item.parentElement) rows.add(item.parentElement);
    }
    // the notes in a row of modifiers
    for (const row of rows) {
      if (!row.isConnected || row.childElementCount < 2) continue;
      const kids = Array.from(row.children), mods = kids.filter((k) => k.hasAttribute('data-ftf-mod') || k.querySelector('[data-ftf-mod]'));
      if (!mods.length) continue;
      const mr = mods[0].getBoundingClientRect(), mid = mr.top + mr.height / 2;
      for (const k of kids) {
        if (mods.includes(k) || k.hasAttribute('data-ftf-mod')) continue;
        const r = k.getBoundingClientRect(), t = modText(k);
        if (!r.height || r.height >= 48 || Math.abs(r.top + r.height / 2 - mid) > 8 || !t || t.length > 40 || k.childElementCount > 4) continue;
        setMod(k, 'n');
      }
    }
  }
  function setMod(e, kind) {
    e.setAttribute('data-ftf-mod', kind); TH.marked.push(e);
    // a plain tag given an earlier tag's look: its own look goes, the module's comes
    if (e.hasAttribute('data-ftf-tag')) { for (const k of TAGLOOK) e.style.removeProperty(k); e.removeAttribute('data-ftf-tag'); }
  }
  // A floating box first seen while it was still opening (small, or not yet its size) was marked as a plain
  // box; when it has grown to a panel's size, it becomes one (wood and the frame).
  function promotePanels() {
    for (const el of floaters) {
      if (!el.isConnected) { floaters.delete(el); continue; }
      if (el.getAttribute('data-ftf-accent') === 'panel') { floaters.delete(el); continue; }
      // only when its size has changed, and by its colour as first seen: the page is never restyled to read it
      const w = el.offsetWidth, h = el.offsetHeight, key = w + 'x' + h;
      if (el._ftfSize === key || !w || !h) continue;
      el._ftfSize = key;
      const bg = firstBg.get(el);
      if (!bg || greyRole(el, { backgroundColor: bg }) !== 'panel') continue;
      el.setAttribute('data-ftf-accent', 'panel'); floaters.delete(el); markAccents(el, true);
    }
  }
  // A row of small tags (a trait's or item's modifiers): Voyage draws the first one plain, beside boxed ones.
  // Whatever the boxes are (marked by the module or Voyage's own), when a row has two or more, each plain short
  // tag beside them, or just before their group, is given their look, copied from what is drawn.
  const TAGLOOK = ['background-color', 'background-image', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'padding', 'box-shadow'];
  const boxed = (e) => { const c = getComputedStyle(e), v = rgba4(c.backgroundColor);
    return (v && v[3] > 0.2) || parseFloat(c.borderLeftWidth) > 0 || parseFloat(c.borderTopWidth) > 0 || c.backgroundImage !== 'none'; };
  const tagLike = (e, h) => { const r = e.getBoundingClientRect(), t = (e.textContent || '').trim();
    return r.height > 0 && r.height < 48 && Math.abs(r.height - h) <= 8 && t.length > 0 && t.length <= 48 && e.childElementCount <= 4 && !e.closest(OURS); };
  // a tag, or the one box inside its wrapper
  const boxOf = (e) => { for (let x = e, k = 0; x && k < 3; x = x.childElementCount === 1 ? x.firstElementChild : null, k++) if (boxed(x)) return x; return null; };
  function evenTags(parents) {
    for (const par of parents) {
      if (!par.isConnected || par.closest('[data-ftf-seg],[role="tablist"],[data-slot="line-header-menu-item"]') || par.childElementCount < 2) continue;
      const kids = Array.from(par.children), boxes = kids.map((k) => (tagLike(k, k.getBoundingClientRect().height) && !k.matches(ENTRYBTN) && !k.querySelector(ENTRYBTN) ? boxOf(k) : null));   // buttons are no tags
      const ref = boxes.filter(Boolean);
      if (ref.length < 2) continue;
      const h = ref[0].getBoundingClientRect().height, look = getComputedStyle(ref[0]);
      const tops = ref.map((x) => x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2);
      const onLine = (e) => { const r = e.getBoundingClientRect(), m = r.top + r.height / 2; return tops.some((t) => Math.abs(t - m) < 7); };
      const plain = kids.filter((k, n) => !boxes[n] && tagLike(k, h) && onLine(k));
      // their group may sit beside the plain tag: "Charisma (+2)" [ Constitution (+1) ][ Leadership (+5) ]
      if (ref.length === kids.length && par.parentElement) {
        const before = par.previousElementSibling;
        if (before && !boxOf(before) && tagLike(before, h) && onLine(before)) plain.push(before);
      }
      for (const e of plain) {
        if (e.hasAttribute('data-ftf-tag') || e.hasAttribute('data-ftf-mod') || e.querySelector('[data-ftf-mod]') || e.closest('[data-ftf-mod]') || e.querySelector(ENTRYBTN) || entryName(e)) continue;
        for (const k of TAGLOOK) e.style.setProperty(k, look.getPropertyValue(k), 'important');
        e.setAttribute('data-ftf-tag', ''); TH.marked.push(e); TH.inl.push(e);
      }
    }
  }
  // A row of filters (All, Equipped, Armor ...) inside a panel: Voyage shows the chosen one by its colour, which
  // the theme hides (clipped to the letters, like the panel buttons) and reads after every click and change,
  // so the underline moves with the choice.
  const CLICKY = 'button,[role="button"],[role="radio"],[role="tab"],[role="option"]';
  let rowsSeen = new WeakSet();
  function findRows(root) {
    const scope = root.closest('#voyage-left-panel,[data-ftf-accent="panel"],[role="dialog"]') ? [root] : [];
    if (!scope.length) for (const host of root.querySelectorAll('#voyage-left-panel,[data-ftf-accent="panel"],[role="dialog"]')) scope.push(host);
    for (const sc of scope) {
      const btns = sc.matches(CLICKY) ? [sc] : Array.from(sc.querySelectorAll(CLICKY));
      for (const b of btns) {
        // the row: the buttons' parent, or their wrappers' parent
        let item = b, row = b.parentElement;
        if (row && row.childElementCount === 1 && row.parentElement) { item = row; row = row.parentElement; }
        if (!row || rowsSeen.has(row)) continue;
        rowsSeen.add(row);
        if (row.closest('[role="tablist"],[data-slot="line-header-menu-item"],[data-voyage-leading-panel-menu],[data-voyage-center-column],[id$="-panel-trigger"],#voyage-settings-trigger')) continue;
        const items = Array.from(row.children).filter((c) => c.matches(CLICKY) || (c.childElementCount === 1 && c.firstElementChild.matches(CLICKY)));
        if (items.length < 3 || items.length !== row.childElementCount) continue;
        const top = items[0].getBoundingClientRect().top;
        const ok = items.every((c) => { const r = c.getBoundingClientRect(), t = (c.textContent || '').trim();
          return r.height > 0 && r.height <= 48 && Math.abs(r.top - top) < 6 && t.length > 0 && t.length <= 24; });
        if (!ok) continue;
        row.setAttribute('data-ftf-seg', ''); TH.marked.push(row);
        for (const c of items) {
          const bt = c.matches(CLICKY) ? c : c.firstElementChild;
          for (const e of [bt, ...bt.querySelectorAll('*')]) if (e.hasAttribute('data-ftf-accent')) e.removeAttribute('data-ftf-accent');
          bt.setAttribute('data-ftf-segitem', ''); TH.marked.push(bt);
        }
      }
    }
    markRows();
  }
  // which filter is chosen: the one whose colours differ from all the others (or that says it is chosen)
  function markRows() {
    for (const row of document.querySelectorAll('[data-ftf-seg]')) {
      const items = Array.from(row.querySelectorAll('[data-ftf-segitem]'));
      const key = (b) => [b, ...b.querySelectorAll('*')].slice(0, 8).map((e) => { const c = getComputedStyle(e); return c.backgroundColor + c.borderTopColor + c.fontWeight; }).join('|') + getComputedStyle(b).color;
      const keys = items.map(key), count = {};
      for (const k of keys) count[k] = (count[k] || 0) + 1;
      let sel = items.find((b) => b.matches('[aria-selected="true"],[aria-pressed="true"],[aria-checked="true"],[data-state="active"],[data-state="on"],[data-state="checked"]'));
      if (!sel) { const odd = keys.map((k, i) => (count[k] === 1 ? i : -1)).filter((i) => i >= 0); if (odd.length === 1) sel = items[odd[0]]; }
      for (const b of items) {
        const on = b === sel;
        if (on !== b.hasAttribute('data-ftf-sel')) { if (on) b.setAttribute('data-ftf-sel', ''); else b.removeAttribute('data-ftf-sel'); }
      }
    }
  }
  // Voyage greys a card while the pointer is over it (an item, a trait, an ability). Whatever turns grey
  // under the pointer and was not marked is marked now, and the theme gives it the scene's own hover tint.
  function rgba4(c) {
    let m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c || '');
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    m = /color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.]+%?))?/.exec(c || '');
    if (!m) return null;
    const a = m[4] === undefined ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4];
    return [m[1], m[2], m[3]].map((v) => Math.round(clamp(+v, 0, 1) * 255)).concat(a);
  }
  function hoverGrey(start) {
    let n = 0;
    for (let el = start; el && el !== document.body && n < 8; el = el.parentElement, n++) {
      if (el.matches('#voyage-left-panel,[data-ftf-accent="panel"],[role="dialog"],[data-voyage-scene]')) break;
      if (el.hasAttribute('data-ftf-accent') || el.hasAttribute('data-ftf-hov') || el.closest('[data-ftf-segitem]') || el.closest(OURS)) continue;
      // only a box that was clear at rest (as first seen) and is grey now; never a panel's own lining
      const rest = rgba4(firstBg.get(el));
      if (!firstBg.has(el) || (rest && rest[3] >= 0.02)) continue;
      const v = rgba4(getComputedStyle(el).backgroundColor);
      if (!v || v[3] < 0.02 || Math.max(v[0], v[1], v[2]) - Math.min(v[0], v[1], v[2]) > 24) continue;
      el.setAttribute('data-ftf-hov', ''); TH.marked.push(el);
    }
  }
  let lastOver = null;
  function onOver(e) {
    const t = e.target;
    if (!TH.on || !t || t.nodeType !== 1 || !t.closest('#voyage-left-panel,[data-ftf-accent="panel"],[role="dialog"]')) return;
    hoverGrey(t);
    if (t === lastOver) return;                       // the same thing again: already looked at
    lastOver = t;
    for (const ms of [60, 300]) setTimeout(() => { if (TH.on && t.isConnected && t.matches(':hover')) hoverGrey(t); }, ms);
  }

  function prepare() {
    document.querySelectorAll('[data-voyage-scene],[role="dialog"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper]').forEach((el) => markAccents(el, true));
    for (const el of document.body.children) if (!el.contains(document.querySelector('[data-voyage-scene]'))) markAccents(el, true);
    document.querySelectorAll('[data-voyage-scene]').forEach((sc) => {
      makePositioned(sc);
      for (const ch of sc.children) if (ch !== WOOD.cv) makePositioned(ch);
    });
    document.querySelectorAll('[data-voyage-dialogue-box],[data-voyage-input-area]').forEach(makePositioned);
    woodMount();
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
    chip._ftf = { c, k };
    chip.addEventListener('focus', () => showNote(chip, c, k, noteEl()));
    chip.addEventListener('blur', hideNote);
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
  // Hover: by where the pointer is, not by what Voyage says is under it (it may lay a clear layer over the story)
  // the pointer is looked at once a frame at most, and only when there are tags to find
  let pointerAt = null, pointerRaf = 0;
  function onPointer(e) {
    pointerAt = e;
    if (pointerRaf || (!TH.tagged.size && !TH.noteFor)) return;
    pointerRaf = requestAnimationFrame(() => { pointerRaf = 0; if (TH.on && pointerAt) pointerHit(pointerAt); });
  }
  function pointerHit(e) {
    let hit = null;
    for (const rec of TH.tagged.values()) for (const ch of rec.chips) {
      const r = ch.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { hit = ch; break; }
    }
    if (hit && hit._ftf) {
      if (TH.noteFor !== hit || !TH.note || TH.note.style.display === 'none') { if (hit._ftf.card) showCardNote(hit, hit._ftf.card, noteEl()); else if (hit._ftf.forest) showForestNote(hit, hit._ftf.forest, noteEl()); else showNote(hit, hit._ftf.c, hit._ftf.k, noteEl()); }
      TH.noteFor = hit; hit.classList.add('ftf-hover');
    } else if (TH.noteFor) {
      TH.noteFor.classList.remove('ftf-hover'); TH.noteFor = null;
      if (!document.querySelector('.ftf-chip:focus')) hideNote();
    }
  }
  function untag(node, rec) {
    hideNote();
    rec.chips.forEach((ch) => ch.remove());
    if (node.isConnected && node.nodeValue === rec.stripped) node.nodeValue = rec.original;
    TH.tagged.delete(node);
  }
  function cardAcross(root, first) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    tw.currentNode = first;
    const nodes = [first], at = first.nodeValue.lastIndexOf('[Card:');
    let text = first.nodeValue.slice(at), n, m = null;
    while (nodes.length < 12 && (n = tw.nextNode())) {
      if (TH.tagged.has(n) || (n.parentElement && n.parentElement.closest('.ftf-chip'))) return;
      nodes.push(n); text += n.nodeValue;
      CARDTAG.lastIndex = 0; m = CARDTAG.exec(text);
      if (m && m.index === 0) break;
      m = null;
      if (text.length > 700) return;
    }
    if (!m) return;
    const last = nodes[nodes.length - 1], tail = text.length - m[0].length;   // what follows the tag, in the last piece
    const recs = nodes.map((x) => ({ node: x, original: x.nodeValue }));
    first.nodeValue = first.nodeValue.slice(0, at).replace(/[ \t]+$/, ' ');
    for (const x of nodes.slice(1, -1)) x.nodeValue = '';
    const rest = tail > 0 ? last.nodeValue.slice(last.nodeValue.length - tail) : '';
    last.nodeValue = '';
    // the chip where the tag stood, and what followed it after the chip (both ours: gone again with it)
    const chip = cardChip(m[1].trim(), (m[2] || '').trim()), ours = [chip];
    last.parentNode.insertBefore(chip, last.nextSibling);
    if (rest) { const t = document.createTextNode(rest); chip.after(t); ours.push(t); }
    recs.forEach((r, i) => TH.tagged.set(r.node, { original: r.original, stripped: r.node.nodeValue, chips: i === recs.length - 1 ? ours : [] }));
  }
  function tagPass() {
    if (TH.note && TH.note.style.display !== 'none' && !TH.noteFor && !document.querySelector('.ftf-chip:focus')) hideNote();
    // Voyage rewrote a line we changed (the story streams in): start that line again.
    for (const [node, rec] of Array.from(TH.tagged)) {
      if (!node.isConnected) { rec.chips.forEach((ch) => ch.remove()); TH.tagged.delete(node); }
      else if (node.nodeValue !== rec.stripped) { rec.chips.forEach((ch) => ch.remove()); TH.tagged.delete(node); }
    }
    if (!CFG.inlineTags) return;
    const todo = [], split = [];
    document.querySelectorAll('[data-voyage-story-narrative],[data-voyage-dialogue-box]').forEach((root) => {
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = tw.nextNode())) {
        const v = n.nodeValue;
        if (!v || (v.indexOf('|') < 0 && v.indexOf('[Card:') < 0 && v.indexOf('[Forest:') < 0) || TH.tagged.has(n)) continue;
        const p = n.parentElement;
        if (!p || p.closest('textarea,[contenteditable="true"],.ftf-chip')) continue;
        TAG.lastIndex = 0; CARDTAG.lastIndex = 0; FORESTTAG.lastIndex = 0;
        if (TAG.test(v) || CARDTAG.test(v) || FORESTTAG.test(v)) todo.push(n);
        else if (v.indexOf('[Card:') >= 0) split.push([root, n]);
      }
    });
    // a card tag Voyage drew across several pieces of text (a word in italics, a quote in its effect)
    for (const [root, first] of split) cardAcross(root, first);
    for (const node of todo) {
      const original = node.nodeValue, found = [];
      TAG.lastIndex = 0;
      const played = [], ways = [];
      const stripped = original.replace(TAG, (m, a, b, c, d) => { found.push({ who: a.trim(), what: b.trim(), effect: c.trim(), left: d.trim() }); return ' '; })
        .replace(CARDTAG, (m, a, b) => { played.push([a.trim(), (b || '').trim()]); return ' '; })
        .replace(FORESTTAG, (m, a) => { ways.push(a.trim()); return ' '; })
        .replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;:!?])/g, '$1').replace(/[ \t]+$/, ' ');
      node.nodeValue = stripped;
      const ref = node.nextSibling, chips = found.map(chipFor).concat(played.map(([a, b]) => cardChip(a, b))).concat(ways.map(forestChip));
      for (const ch of chips) node.parentNode.insertBefore(ch, ref);
      TH.tagged.set(node, { original, stripped, chips });
    }
  }
  // A MutationObserver's callback runs after Voyage changes the page and before the browser paints it,
  // so whatever is marked here never shows in Voyage's own colours, not even for one frame.
  // Which panel is open: Voyage paints its button white. The theme hides that colour without changing it, so
  // it can be read here, after every change to the page and every click.
  const TRIGGERS = '[id$="-panel-trigger"],#voyage-settings-trigger';
  function markOpen() {
    for (const b of document.querySelectorAll(TRIGGERS)) {
      const v = rgb(getComputedStyle(b).backgroundColor), open = !!v && Math.min(...v) > 200;
      if (open === b.hasAttribute('data-ftf-open')) continue;
      if (open) { b.setAttribute('data-ftf-open', ''); TH.marked.push(b); } else b.removeAttribute('data-ftf-open');
    }
  }
  // What follows a change on the page and is not needed before Voyage's next frame is drawn (which panel or
  // filter is chosen, a box that has grown into a panel, a part that showed): gathered, and done once, in the
  // next frame before it is painted. Many changes in one frame cost one look.
  const SOON = { raf: 0, opened: new Set(), rows: false };
  function soon(opened, rows) {
    if (opened) for (const el of opened) SOON.opened.add(el);
    if (rows) SOON.rows = true;
    if (SOON.raf) return;
    SOON.raf = requestAnimationFrame(() => {
      SOON.raf = 0;
      if (!TH.on) { SOON.opened.clear(); return; }
      try {
        const opened = Array.from(SOON.opened); SOON.opened.clear();
        const now = performance.now();
        for (const el of opened) {
          // Voyage flips some states on hover; the same part is looked through again at most every 300 ms
          if (!el.isConnected || now - (el._ftfLook || 0) < 300 || !el.getClientRects().length || el.closest(OURS)) continue;
          el._ftfLook = now; markAccents(el, true);
        }
        markOpen();
        if (SOON.rows || opened.length) { SOON.rows = false; if (floaters.size) promotePanels(); markRows(); }
      } catch (e) { T.log('look soon: ' + e.message); }
    });
  }
  function onClick() { for (const ms of [0, 120, 450]) setTimeout(() => soon(null, true), ms); }
  function onMutations(recs) {
    if (!TH.on) return;
    try {
      const roots = new Set(), opened = new Set(); let story = false;
      const inStory = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; return !!(e && e.closest('[data-voyage-story-narrative],[data-voyage-dialogue-box]')); };
      for (const r of recs) {
        if (r.type === 'childList') {
          for (const n of r.addedNodes) if (n.nodeType === 1) roots.add(n);
          if (!story && (r.addedNodes.length || r.removedNodes.length) && inStory(r.target)) story = true;
        } else if (r.type === 'characterData') { if (!story && inStory(r.target)) story = true; }
        else if (r.type === 'attributes' && r.target.nodeType === 1) opened.add(r.target);   // something opened or showed
      }
      // new things are marked at once (a popup must never show in Voyage's colours, not for one frame)
      for (const el of roots) if (el.isConnected && !el.closest(OURS)) markAccents(el);
      if (story) tagPass();
      soon(opened, Array.from(roots).some((n) => !inStory(n)));   // the rest in the next frame; not for each streamed word
    } catch (e) { T.log('look now: ' + e.message); }
    schedule();
  }
  // the full look over the page: in a quiet moment, after the page has been still a little while
  function schedule() {
    if (!TH.on || TH.timer) return;
    const run = () => { TH.timer = 0; if (!TH.on) return; try { prepare(); promotePanels(); tagPass(); markRows(); } catch (e) { T.log('look pass: ' + e.message); } };
    TH.timer = setTimeout(() => {
      if (window.requestIdleCallback) { TH.timer = -1; requestIdleCallback(run, { timeout: 1500 }); } else run();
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
    TH.obs = new MutationObserver(onMutations);
    TH.obs.observe(document.body, { childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ['data-state', 'hidden', 'open', 'aria-hidden', 'aria-expanded', 'data-expanded'] });
    document.addEventListener('pointermove', onPointer, { capture: true, passive: true });
    document.addEventListener('click', onClick, true);
    document.addEventListener('pointerover', onOver, { capture: true, passive: true });
    prepare(); tagPass(); markOpen();
    woodRefresh();
    probePage();
  }
  function removeTheme(stopping) {
    if (TH.obs) TH.obs.disconnect(); TH.obs = null;
    document.removeEventListener('pointermove', onPointer, { capture: true });
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('pointerover', onOver, { capture: true });
    TH.noteFor = null;
    if (TH.timer > 0) clearTimeout(TH.timer); TH.timer = 0;
    if (SOON.raf) cancelAnimationFrame(SOON.raf); SOON.raf = 0; SOON.opened.clear();
    for (const [node, rec] of Array.from(TH.tagged)) untag(node, rec);
    for (const el of TH.pos) el.removeAttribute('data-ftf-pos');
    for (const el of TH.marked) for (const a of ['data-ftf-accent', 'data-ftf-bar', 'data-ftf-scroll', 'data-ftf-open', 'data-ftf-seg', 'data-ftf-segitem', 'data-ftf-sel', 'data-ftf-hov', 'data-ftf-tag', 'data-ftf-mod']) el.removeAttribute(a);
    for (const el of TH.inl) for (const k of TAGLOOK) el.style.removeProperty(k);
    TH.marked = []; TH.inl = []; seen = new WeakSet(); unseenHidden = new WeakSet(); firstBg = new WeakMap(); floaters = new Set(); rowsSeen = new WeakSet();
    TH.pos = [];
    if (TH.style) TH.style.remove(); TH.style = null;
    woodUnmount();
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
    rows.push(...forestRows());
    if (cardsOn()) rows.push({ label: w('rowCards', 'Cards'), value: CS.list.map((c) => c.title).join(', ').slice(0, 200) || '—' });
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
        { id: 'look', text: w('btnRefresh', 'Look around') },
      ].concat(FS.inside ? [{ id: 'forestmap', text: w('btnForestMap', 'Forest map') }] : []).concat(CFG.cards ? [{ id: 'cards', text: P.cards ? w('btnCardsOff', 'Cards: on') : w('btnCardsOn', 'Cards: off') }] : [])
        .concat(CFG.cards && P.cards ? [{ id: 'give', text: w('btnGive', 'Give me cards') }] : []).concat(CFG.theme ? [
        { id: 'theme', text: P.theme ? w('btnThemeOff', 'Plain Voyage look') : w('btnThemeOn', 'Forest look') },
      ].concat(P.theme ? [{ id: 'letters', text: P.plain ? w('btnLettersOld', 'Old letters') : w('btnLettersPlain', 'Plain letters') }] : []) : []),
    };
  }
  const draw = () => T.show(card()).catch((e) => T.log('card: ' + e.message));
  const redrawAll = () => { hideNote(); draw(); };


  // ---------------------------------------------------------------- character creation (the lobby moment)
  // The page is not the game's: no scene, no panels. A light touch (lobby.css): the scene's colours on Voyage's
  // colour names, the letters, the wood behind, and marks on what is found by size and colour, looked at again
  // as the steps of the form change: the full-page backdrops (made to show the wood), large boxes (slates), the
  // accent-coloured button, scrolling boxes.
  const LB = { on: false, style: null, obs: null, timer: 0, pal: '', wood: '', selT: [], follow: 0, raf: 0, chose: false, stopT: 0, n: 0 };
  // each visit to character creation is a different scene: a palette (never the last one) and a wood for it
  const LOBBY_WOODS = { night: ['night', 'hunted', 'mist'], day: ['day', 'mist', 'village'], dusk: ['dusk'], dream: ['dream'], camp: ['camp', 'village'] };
  function lobbyScene() {
    const pals = Object.keys(art().palettes).filter((k) => k !== P.lobby);
    LB.pal = pals[Math.floor(Math.random() * pals.length)] || 'dusk';
    const ws = (LOBBY_WOODS[LB.pal] || [LB.pal]).filter((x) => art().woods && art().woods[x]);
    LB.wood = ws[Math.floor(Math.random() * ws.length)] || LB.pal;
    P.lobby = LB.pal; saveSettings();
  }
  // which choice is picked: Voyage edges it (or colours its title) in its accent. Read with the module's look
  // lifted for that moment, all at once (one restyle), after a click.
  // Voyage's own look, read with the module's marks lifted: transitions are held off on those parts while
  // they are read, so lifting and putting back the marks never shows (it had faded every card through
  // Voyage's grey and back on each click: the flash between steps)
  function lobbyRaw(els, attrs, read) {
    els.forEach((el) => el.setAttribute('data-ftf-lraw', ''));
    const lift = els.map((el) => (typeof attrs === 'function' ? attrs(el) : attrs));
    const kept = els.map((el, i) => lift[i].map((a) => el.getAttribute(a)));
    els.forEach((el, i) => lift[i].forEach((a) => el.removeAttribute(a)));
    const out = els.map(read);
    els.forEach((el, i) => lift[i].forEach((a, j) => { if (kept[i][j] !== null) el.setAttribute(a, kept[i][j]); }));
    els.forEach((el) => void getComputedStyle(el).backgroundColor);
    els.forEach((el) => el.removeAttribute('data-ftf-lraw'));
    return out;
  }
  const STATE = '[aria-checked],[aria-selected],[aria-pressed],[data-selected],[data-state]';
  const STATE_ON = '[aria-checked="true"],[aria-selected="true"],[aria-pressed="true"],[data-state="checked"],[data-state="on"],[data-state="active"],[data-selected="true"]';
  const DIMS = '[data-ftf-lchoice],[data-slot="voyage-character-portrait"] button > div';
  const PICKED = '[data-ftf-lchoice],[data-slot="voyage-character-portrait"]';
  function lobbySel() {
    const list = Array.from(document.querySelectorAll('[data-ftf-lchoice]'));
    const dims = Array.from(document.querySelectorAll(DIMS));
    if (!list.length && !dims.length) return;
    // a choice that says whether it is picked is taken at its word; the rest are read with the marks lifted
    const told = new Map();
    list.forEach((el) => { if (el.matches(STATE)) told.set(el, el.matches(STATE_ON)); });
    const ask = list.filter((el) => !told.has(el));
    const read = lobbyRaw(Array.from(new Set([...ask, ...dims])), (el) => (ask.includes(el) ? ['data-ftf-lchoice', 'data-ftf-lsel', 'data-ftf-ldim', 'data-ftf-lsolid'] : ['data-ftf-ldim', 'data-ftf-lsolid']), (el) => {
      const cs = getComputedStyle(el);
      let on = false;
      if (ask.includes(el)) {
        if (isAccent(cs.borderTopColor) && parseFloat(cs.borderTopWidth) > 0) on = true;
        else {
          const kids = el.querySelectorAll('*');
          for (let i = 0; i < kids.length && i < 8; i++) if (isAccent(getComputedStyle(kids[i]).color)) { on = true; break; }
        }
      }
      return { el, on, dim: parseFloat(cs.opacity) < 0.9 };
    });
    read.forEach((r) => { if (!told.has(r.el)) told.set(r.el, r.on); r.el.toggleAttribute('data-ftf-ldim', r.dim); if (dims.includes(r.el)) r.el.setAttribute('data-ftf-lsolid', ''); });
    list.forEach((el) => el.toggleAttribute('data-ftf-lsel', !!told.get(el)));
  }
  // the picked half of a two-way switch follows the clicks: each half read again, with the module's look off it
  const BACKWORD = /^\s*(back|cancel|previous|prev)\b/i;
  function lobbyBack() { document.querySelectorAll('[data-ftf-laccent]').forEach((el) => { if (BACKWORD.test(el.textContent || '')) el.removeAttribute('data-ftf-laccent'); }); }
  function lobbyPick() {
    const groups = new Set(Array.from(document.querySelectorAll('[data-ftf-lpick]'), (el) => el.parentElement).filter(Boolean));
    const kids = []; groups.forEach((g) => kids.push(...g.children));
    const on = lobbyRaw(kids, ['data-ftf-lpick'], (el) => {
      const cs = getComputedStyle(el), gv = /gradient/.test(cs.backgroundImage) ? rgbIn(cs.backgroundImage) : null, v = gv && gv[3] > 0.5 ? gv : rgba4(cs.backgroundColor);
      return !!v && v[3] > 0.5 && Math.max(v[0], v[1], v[2]) > 95 && Math.max(v[0], v[1], v[2]) - Math.min(v[0], v[1], v[2]) < 30;
    });
    kids.forEach((el, i) => el.toggleAttribute('data-ftf-lpick', on[i]));
  }
  const lobbyClick = () => { LB.selT.forEach(clearTimeout); LB.selT = [0, 30, 200, 600].map((ms) => setTimeout(() => { if (LB.on) { lobbyMark(); lobbySel(); lobbyPick(); lobbyBack(); } }, ms)); };
  // Voyage's icons are words drawn by a font of pictures (_checkmark, circle_question): kept in that font
  const ICONWORD = /^_?[a-z]+(?:_[a-z0-9]+)*$/;
  const isIconWord = (t) => ICONWORD.test(t) && (t.includes('_') || t.length <= 14);
  // a modifier as creation shows it: "Dexterity +2", "Stealth +5", "Strength -1", or the game's own forms
  const LMOD_RE = /^[A-Za-z][^()\n\d]{0,30}?\s([+\-−–])\s*\d+(?:[.,]\d+)?\s*%?$/;
  const rgbIn = (s) => { const m = /rgba?\([^)]*\)/.exec(s || ''); return m ? rgba4(m[0]) : null; };
  // the name of a choice: the first words in it that are not an icon or a picture
  function lobbyTitle(box) {
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.trim(), el = n.parentElement;
      if (!t || !el || el === box || isIconWord(t) || el.closest('[data-ftf-licon],.font_icons,[class*="font-icons"]')) continue;
      el.setAttribute('data-ftf-ltitle', ''); return;
    }
  }
  function lobbyMarkOne(el, vw, vh) {
    if (el.closest(OURS) || el === WOOD.cv || el.hasAttribute('data-ftf-lmark')) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // read before the mark lets the look in (a computed style is live: read it now, as text)
    const cs = getComputedStyle(el), bgc = cs.backgroundColor, oy = cs.overflowY, pos = cs.position;
    const gv = /gradient/.test(cs.backgroundImage) ? rgbIn(cs.backgroundImage) : null, v = gv && gv[3] > 0.5 ? gv : rgba4(bgc);   // a solid gradient's own colour
    const cursor = cs.cursor, bw = parseFloat(cs.borderTopWidth) || 0, bstyle = cs.borderTopStyle;
    el.setAttribute('data-ftf-lmark', '');
    if ((oy === 'auto' || oy === 'scroll') && el.tagName !== 'TEXTAREA') el.setAttribute('data-ftf-scroll', '');
    const text = el.childElementCount === 0 ? (el.textContent || '').trim() : '';
    if (text && isIconWord(text)) { el.setAttribute('data-ftf-licon', ''); return; }
    // a modifier: its own small box, green for a gain, red for a loss
    if (el.childElementCount <= 2 && r.height < 48) {
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim(), m = t.length <= 44 && (LMOD_RE.exec(t) || MOD_RE.exec(t));
      if (m && !el.closest('[data-ftf-mod]') && !el.querySelector('[data-ftf-mod]')) { el.setAttribute('data-ftf-mod', (m[1] || m[2]) === '+' ? 'pos' : 'neg'); return; }
    }
    if (el.matches('[role="switch"]')) return;
    // Voyage paints Back in the accent too: only the way forward keeps it, as in the game
    if (el.matches('[data-slot="voyage-button"]') && isAccent(bgc)) { if (!/^\s*(back|cancel|previous|prev)\b/i.test(el.textContent || '')) el.setAttribute('data-ftf-laccent', ''); return; }
    // the thin progress line across the page: the accent, on a dark thread
    if (r.height <= 6 && r.width >= 120 && isAccent(bgc)) {
      el.setAttribute('data-ftf-lbar', '');
      if (el.parentElement && el.parentElement.offsetHeight <= 8) el.parentElement.setAttribute('data-ftf-ltrack', '');
      return;
    }
    const clicky = el.matches('button,a,label,[role="button"],[role="radio"],[role="option"],[role="tab"],[role="checkbox"]') || cursor === 'pointer';
    const hi = v ? Math.max(v[0], v[1], v[2]) : 0, lo = v ? Math.min(v[0], v[1], v[2]) : 0;
    // the picked half of a switch of two or three (Invite Only | Friends, Live | Async): white or grey in Voyage
    if (clicky && v && v[3] > 0.5 && hi > 95 && hi - lo < 30 && r.height <= 64 && r.width <= 420) { el.setAttribute('data-ftf-lpick', ''); return; }
    // a choice (a starting scenario, a class, a place, an origin): a box you click, with words or a picture in it
    const words = (el.textContent || '').trim().length;
    if (clicky && r.width >= 220 && r.height >= 56 && r.height <= 420 && (words >= 12 || el.querySelector('img')) && (bw > 0 || (v && v[3] > 0.08) || el.querySelector('img')) &&
        !el.matches('[data-slot="voyage-button"],textarea,input') && !el.parentElement.closest('[data-ftf-lchoice]')) { el.setAttribute('data-ftf-lchoice', ''); lobbyTitle(el); LB.chose = true; return; }
    // a portrait slot: about square, with a picture or a dashed edge
    if (r.width >= 80 && r.width <= 240 && Math.abs(r.width - r.height) < r.width * 0.25 && (bstyle === 'dashed' || el.querySelector(':scope > img, :scope > div > img'))) {
      el.setAttribute('data-ftf-lslot', bstyle === 'dashed' ? 'empty' : 'full'); return;
    }
    if (!v || el.matches('button,[role="button"],input,textarea,select,img,canvas,svg')) return;
    const full = r.width >= vw * 0.85 && r.height >= vh * 0.85;
    // a full-page layer: the wood shows through it only when nothing of the page lies behind it; one laid over
    // the page (a list that opens over the form, a step sliding over the last) stays solid
    if (full) {
      // a dimmer (Voyage's black at 45% that fades in under a sheet; it takes no clicks) is left as Voyage drew it
      if (cs.pointerEvents === 'none' || v[3] < 0.6 || hi >= 70) return;
      if (lobbyOver(el) || lobbyBehind(el, r)) el.setAttribute('data-ftf-lveil', '');
      else el.setAttribute('data-ftf-lbg', '');
      return;
    }
    if (v[3] < 0.6) return;
    const dark = hi < 70 && hi - lo < 22;
    if (!dark) return;
    if (full) el.setAttribute('data-ftf-lbg', '');
    else if (r.width >= 220 && r.height >= 120) el.setAttribute('data-ftf-lpanel', '');
    else if (r.width >= 160 && r.height >= 36) el.setAttribute('data-ftf-lrow', '');
  }
  // a layer inside a box laid over the page (a sheet that slides up from below: marked while it is still off
  // the screen, when nothing is behind it yet): any box between it and the page's backdrop placed by hand
  function lobbyOver(el) {
    const bg = el.parentElement && el.parentElement.closest('[data-ftf-lbg]');
    if (!bg) return false;
    for (let e = el; e && e !== bg; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'absolute' || p === 'fixed') return true; }
    return false;
  }
  // is any of the page painted under this layer? (an earlier sibling of it, or of any box it sits in, that is
  // shown and covers a fair part of it)
  function lobbyBehind(el, r) {
    const area = r.width * r.height;
    for (let e = el; e && e.parentElement && e !== document.body; e = e.parentElement) {
      for (let sib = e.previousElementSibling; sib; sib = sib.previousElementSibling) {
        if (sib === WOOD.cv || sib.matches('script,style,link,meta,template') || sib.closest(OURS)) continue;
        // a wrapper with no size of its own can hold a page placed by hand: its boxes a few levels down count
        let box = sib, best = 0;
        for (const c of [sib, ...sib.querySelectorAll(':scope > *, :scope > * > *, :scope > * > * > *')].slice(0, 60)) {
          const q = c.getBoundingClientRect();
          const w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
          if (w > 0 && h > 0 && w * h > best) { best = w * h; box = c; }
        }
        if (best < area * 0.2) continue;
        if (box !== sib && +getComputedStyle(box).opacity < 0.05) continue;
        const cs = getComputedStyle(sib);
        if (cs.visibility === 'hidden' || +cs.opacity < 0.05 || !(sib.textContent || '').trim() && !sib.querySelector('img,canvas,svg,video')) continue;
        return true;
      }
    }
    return false;
  }
  const UNMARKED = '*:not([data-ftf-lmark]):not(.ftf-wood):not(.ftf-wood *)';
  function lobbyMark(roots) {
    if (!roots) LB.timer = 0;
    if (!LB.on) return;
    const vw = innerWidth, vh = innerHeight;
    LB.chose = false;
    for (const root of roots || [document.body]) {
      if (!root.isConnected) continue;
      if (root !== document.body && !root.hasAttribute('data-ftf-lmark')) lobbyMarkOne(root, vw, vh);
      const list = root.querySelectorAll(UNMARKED);
      for (let i = 0; i < list.length && i < 8000; i++) lobbyMarkOne(list[i], vw, vh);
    }
    if (LB.chose && roots) lobbySel();
  }
  const lobbySoon = () => { if (LB.on && !LB.timer) LB.timer = setTimeout(() => { lobbyMark(); lobbySel(); }, 250); };
  // new parts of the form, and parts shown by a change of class or style, are dressed before they are first
  // painted (no flash of Voyage's own look); then looked at again each frame for a moment, for anything that
  // was still opening (no size yet), and the whole page a little later
  function lobbyMut(recs) {
    const roots = new Set();
    for (const r of recs) {
      if (r.type === 'childList') { for (const n of r.addedNodes) if (n.nodeType === 1 && !n.closest(OURS)) roots.add(n); }
      else if (r.target.nodeType === 1 && r.target !== document.documentElement && !r.target.closest(OURS)) roots.add(r.target);
    }
    if (!roots.size) return;
    lobbyMark(Array.from(roots));
    // a pick changed (or choices came in): read it now, before the browser paints, so no frame shows the
    // new pick in the old dress or an unpicked choice faded see-through (Voyage fades it to 40%)
    for (const el of roots) if (el.matches(DIMS) || el.closest(PICKED) || (recs.length < 400 && el.querySelector && el.querySelector(DIMS))) { lobbySel(); break; }
    lobbyBack();
    LB.follow = 20;
    if (!LB.raf) LB.raf = requestAnimationFrame(lobbyFollow);
    lobbySoon();
  }
  function lobbyFollow() {
    LB.raf = 0;
    if (!LB.on) return;
    lobbyMark([document.body]);
    if (--LB.follow > 0) LB.raf = requestAnimationFrame(lobbyFollow);
  }
  function lobbyOn() {
    if (LB.stopT) { clearTimeout(LB.stopT); LB.stopT = 0; T.log('lobby again right after a stop: look kept'); }
    if (LB.on || !CFG.theme || !P.theme) return;
    LB.on = true;
    lobbyScene();
    loadFonts(); applyBase();
    LB.style = document.createElement('style'); LB.style.id = 'ftf-lobby';
    LB.style.textContent = VP.file('lobby.css') || '';
    document.head.append(LB.style);
    document.documentElement.setAttribute('data-ftf-lobby', '');
    lobbyMark(); lobbySel();
    document.addEventListener('click', lobbyClick, true);
    LB.obs = new MutationObserver(lobbyMut);
    LB.obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'data-state', 'data-selected', 'aria-pressed'] });
    addEventListener('resize', lobbySoon);
    // the wood behind the page: a still stretch at dusk, swaying
    if (!WOOD.cv) WOOD.cv = woodEl();
    document.body.prepend(WOOD.cv);
    document.addEventListener('pointermove', woodPointer, { passive: true });
    woodRefresh(1 + Math.floor(Math.random() * 1e6));
    woodLoop();
  }
  function lobbyOff() {
    clearTimeout(LB.stopT); LB.stopT = 0;
    if (!LB.on) return;
    LB.on = false;
    if (LB.obs) LB.obs.disconnect(); LB.obs = null;
    clearTimeout(LB.timer); LB.timer = 0; cancelAnimationFrame(LB.raf); LB.raf = 0;
    removeEventListener('resize', lobbySoon);
    document.removeEventListener('click', lobbyClick, true);
    LB.selT.forEach(clearTimeout); LB.selT = [];
    if (LB.style) LB.style.remove(); LB.style = null;
    document.querySelectorAll('[data-ftf-lmark][data-ftf-mod]').forEach((el) => el.removeAttribute('data-ftf-mod'));
    for (const a of ['data-ftf-lmark', 'data-ftf-lbg', 'data-ftf-lpanel', 'data-ftf-laccent', 'data-ftf-lchoice', 'data-ftf-lsel', 'data-ftf-lslot', 'data-ftf-lbar', 'data-ftf-ltrack', 'data-ftf-licon', 'data-ftf-ltitle', 'data-ftf-lveil', 'data-ftf-lrow', 'data-ftf-lpick', 'data-ftf-ldim', 'data-ftf-lsolid', 'data-ftf-lraw']) document.querySelectorAll('[' + a + ']').forEach((el) => el.removeAttribute(a));
    document.querySelectorAll('[data-ftf-scroll]').forEach((el) => { if (!TH.on) el.removeAttribute('data-ftf-scroll'); });
    document.documentElement.removeAttribute('data-ftf-lobby');
    if (!TH.on) woodUnmount(); else if (WOOD.cv && WOOD.cv.parentElement === document.body) WOOD.cv.remove();
  }

  // ---------------------------------------------------------------- the cards
  // Cards are items in the player's inventory whose name says "card" (Kindle Card, Card of Courage, Card: Root
  // Kin). A Cards button sits beside Abilities, Skills and Items; it opens a tray above the action box (the
  // story moves up to make room) with the cards drawn in the vine frame. Clicking one lays it on the next
  // action: the action box shows it, and when the action is sent (line) a tag goes on its end:
  //   [Card: Kindle Card — what it does]
  // which the world's narrator rule reads, and which shows in the story as an inked card chip.
  let CD = null;
  const CS = { list: [], ready: null, open: false, btn: null, tray: null, told: false, timer: 0, spent: [] };
  function cardData() {
    if (CD) return CD;
    try { CD = JSON.parse(VP.file('cards.json') || 'null'); } catch (e) { T.log('cards: ' + e.message); }
    if (!CD || !Array.isArray(CD.deck)) CD = { deck: [], art: {} };
    return CD;
  }
  const cardsOn = () => CFG.cards && P.cards;
  function cardPic(kind, key) {
    const a = cardData().art || {}, pn = S.palette || 'night';
    const svg = kind === 'vines' || kind === 'back' ? a[kind] : (a[kind] || {})[key];
    return blobUrl('card/' + kind + '/' + (key || '') + '/' + pn, () => (svg ? paint(svg, palOf(pn)) : ''));
  }
  const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
  // The items in a character, whatever shape the save keeps them in: lists of objects or of names, objects keyed
  // by name, an item type's id looked up in itemTypes for its name and description.
  const ITEMKEYS = /item|inventor|equip|gear|bag|pack|satchel|belonging|possession|card/i;
  function itemsOf(ch, types) {
    const out = [], seen = new Set();
    const tv = types && typeof types === 'object' ? types : {};
    const typeOf = (id) => (id == null || typeof id === 'object' ? null : tv[id] || Object.values(tv).find((t) => t && (t.id === id || t.name === id)) || null);
    const add = (o, key) => {
      let name = '', desc = '';
      if (typeof o === 'string') name = o;
      else if (o && typeof o === 'object') {
        const t = typeOf(o.itemTypeId || o.typeId || o.itemType || o.typeName || o.type);
        name = str(o.name || o.itemName || o.title || o.label) || str(t && (t.name || t.title)) || key;
        desc = str(o.description || o.desc || o.effect || o.effects || o.details || o.text) || str(t && (t.description || t.desc || t.effect || t.effects));
      } else if (typeof o === 'number' || o === true) name = key;
      if (!name || seen.has(name)) return;
      seen.add(name); out.push({ name, desc });
    };
    const takeAll = (x) => {
      if (Array.isArray(x)) { x.forEach((e) => add(e, '')); return; }
      if (!x || typeof x !== 'object') return;
      if (str(x.name || x.itemName)) { add(x, ''); return; }
      for (const [k, e] of Object.entries(x)) {
        if (Array.isArray(e)) e.forEach((z) => add(z, ''));
        else if (e && typeof e === 'object' && !str(e.name || e.itemName) && ITEMKEYS.test(k)) takeAll(e);
        else add(e, k);
      }
    };
    const walk = (v, depth) => {
      if (!v || typeof v !== 'object' || depth > 3) return;
      for (const [k, x] of Object.entries(v)) {
        if (ITEMKEYS.test(k)) takeAll(x);
        else if (x && typeof x === 'object' && !Array.isArray(x)) walk(x, depth + 1);
      }
    };
    walk(ch, 0);
    return out;
  }
  const SUITS = [[/fire|flame|light|ember|spark|burn|courage|brave|sun/i, 'ember'], [/hide|sneak|shadow|leaf|stealth|unseen|quiet|escape|forag/i, 'leaf'],
    [/strike|attack|blade|claw|fang|lunge|rage|might|hunt|bite/i, 'fang'], [/ally|friend|kin|heal|root|together|others|help/i, 'root'], [/wound|blood|curse|scar|pain|old/i, 'scar']];
  function cardModel(item) {
    const title = item.name.replace(/\bcards?\b\s*(of|:|-|\u2014)?\s*/i, ' ').replace(/^[\s:\u2013\u2014-]+|[\s:\u2013\u2014-]+$/g, '').replace(/\s{2,}/g, ' ').replace(/^the\s+/i, 'The ') || item.name;
    const lt = title.toLowerCase();
    const m = cardData().deck.find((d) => { const dn = d.name.toLowerCase(); return lt === dn || lt.includes(dn) || dn.includes(lt) || lt.includes(d.id); }) || null;
    const suit = m ? m.suit : ((SUITS.find(([re]) => re.test(item.name + ' ' + item.desc)) || [0, 'root'])[1]);
    const effect = item.desc || (m ? 'Benefit: ' + m.boon + '. Cost: ' + m.bane + '.' : '');
    return { key: item.key || item.name, qty: item.qty || 1, name: item.name, title, desc: item.desc, effect, suit, id: m ? m.id : null, cost: m ? m.cost : 0, boon: m && !item.desc ? m.boon : '', bane: m && !item.desc ? m.bane : '', flav: m ? m.flav : '' };
  }
  const cardTag = (c) => '[Card: ' + c.name.replace(/[\[\]\n\u2014\u2013]+/g, ' ').trim().slice(0, 80) + (c.effect ? ' \u2014 ' + c.effect.replace(/[\[\]\n]+/g, ' ').trim().slice(0, 500) : '') + ']';
  const CARDTAG = /\[Card:\s*([^\]\n\u2014\u2013]{1,80}?)\s*(?:[\u2014\u2013]\s*([^\]\n]{0,560}))?\]/g;
  // one card, drawn: the scene's colour all the way out under the vines, the picture, what it does
  function cardEl(c) {
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const img = (src, cls) => { const i = el('img', cls); i.alt = ''; i.draggable = false; if (src) i.src = src; return i; };
    const d = el('div', 'ftf-card' + (c.suit === 'scar' ? ' ftf-scar' : ''));
    d.title = c.name + (c.effect ? '\n' + c.effect : '');
    const cost = el('div', 'ftf-cost'); for (let i = 0; i < (c.cost || 0); i++) cost.appendChild(img(cardPic('marks', 'cost')));
    const rules = el('div', 'ftf-rules');
    if (c.boon) {
      const boon = el('div', 'ftf-boon'); boon.append(img(cardPic('marks', 'boon')), el('span', '', c.boon));
      const bane = el('div', 'ftf-bane'); bane.append(img(cardPic('marks', 'cost')), el('span', '', c.bane));
      rules.append(boon, bane);
    } else rules.appendChild(el('div', 'ftf-desc', (c.effect || '').slice(0, 170)));
    const art = c.id ? img(cardPic('vignettes', c.id), 'ftf-art') : el('div', 'ftf-art ftf-artmark');
    if (!c.id) art.appendChild(img(cardPic('marks', c.suit)));
    d.append(el('div', 'ftf-cbg'), art, img(cardPic('vines'), 'ftf-vines'),
      img(cardPic('marks', c.suit), 'ftf-suit'), cost, el('div', 'ftf-name', c.title), rules, el('div', 'ftf-flav', c.boon ? c.flav || '' : ''));
    return d;
  }
  // ---- the inventory, as Voyage+ shows it to a module (and as its own D&D module reads and writes it).
  // Voyage+ never hands a module the raw `entities` store: a save reads as sections keyed by name. The player's
  // items are `characters[me].inventory`, a map of item id -> the item ({name, description, quantity, uuid,
  // equippedSlot, definitionId, ...}; `true` where the item could not be found). The world's item definitions
  // are `itemTypes`, keyed by name. An older save (V37) keeps items inside the character in other shapes, which
  // `itemsOf` still reads.
  const ITEMNAME = ['name', 'itemName', 'title', 'label'], ITEMDESC = ['description', 'desc', 'effect', 'effects', 'details', 'text'];
  const pick = (o, keys) => { for (const k of keys) if (o && typeof o[k] === 'string' && o[k].trim()) return o[k].trim(); return ''; };
  const lcName = (v) => String(v || '').trim().toLowerCase();
  // the world's definition of an item, by its definition id or its name
  function typeFor(types, item) {
    if (!types || typeof types !== 'object' || !item || typeof item !== 'object') return null;
    if (item.name && types[item.name]) return types[item.name];
    const n = lcName(item.name), id = item.definitionId;
    for (const [k, t] of Object.entries(types)) {
      if (!t || typeof t !== 'object') continue;
      if ((id && (t.id === id || k === id)) || (n && (lcName(k) === n || lcName(t.name) === n))) return t;
    }
    return null;
  }
  // who the player is: the key of their character in `characters` (Voyage+'s me())
  function whoAmI(chars) {
    const names = Object.keys(chars || {});
    if (S.me && chars[S.me]) return S.me;
    if (S.me) { const k = names.find((n) => lcName(n) === lcName(S.me) || lcName(chars[n] && chars[n].name) === lcName(S.me)); if (k) return k; }
    return names.length === 1 ? names[0] : null;
  }
  // [{key, item, name, desc}] of the player's inventory, or null when the save keeps none in that shape
  function invOf(save, me) {
    const ch = me && save && save.characters && save.characters[me];
    const inv = ch && ch.inventory;
    if (!inv || typeof inv !== 'object' || Array.isArray(inv)) return null;
    const types = (save && save.itemTypes) || {};
    return Object.entries(inv).filter(([, it]) => it && typeof it === 'object').map(([key, item]) => {
      const t = typeFor(types, item);
      return { key, item, name: pick(item, ITEMNAME) || pick(t, ITEMNAME), desc: pick(item, ITEMDESC) || pick(t, ITEMDESC) };
    });
  }
  async function readSave(sections) {
    if (!S.me) { try { S.me = await T.me(); } catch (e) { /* not known yet */ } }
    return T.save.read(sections);
  }
  async function cardsRead() {
    if (!cardsOn()) return;
    let save = null;
    try { save = await readSave(['characters', 'itemTypes']); } catch (e) {
      try { save = await readSave(['characters']); } catch (e2) { if (!CS.told) { CS.told = true; T.log('inventory: the save could not be read: ' + (e2 && e2.message)); } return; }
    }
    const chars = (save && save.characters) || {}, me = whoAmI(chars);
    const inv = invOf(save, me);
    const items = inv ? inv.map((e) => ({ name: e.name, desc: e.desc, key: String(e.key), qty: Math.max(1, Math.round(+(e.item && e.item.quantity)) || 1) })).filter((x) => x.name)
      : me && chars[me] ? itemsOf(chars[me], save.itemTypes) : [];
    if (!CS.told) {
      CS.told = true;
      T.log('inventory: me = ' + (me || '(not found among ' + Object.keys(chars).slice(0, 6).join(', ') + ')') + '; ' +
        (inv ? 'characters[me].inventory has ' + inv.length : 'no characters[me].inventory') + '; items: ' + items.slice(0, 8).map((x) => x.name).join(', '));
      if (inv && inv[0]) T.log('an inventory item: ' + JSON.stringify(inv[0].item).slice(0, 380));
    }
    const list = items.filter((it) => /\bcards?\b/i.test(it.name)).map(cardModel).filter((c) => CS.spent.filter((x) => x.key === c.key).length < c.qty);
    const order = Array.isArray(P.cardOrder) ? P.cardOrder : [];
    const at = (c) => { const k = order.indexOf(c.name); return k < 0 ? 1e6 : k; };
    CS.list = list.map((c, k) => [c, k]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map((x) => x[0]);
    if (CS.ready && !CS.list.some((c) => sameCard(c, CS.ready))) CS.ready = null;
    if (CS.tray && CS.open) fanBuild(false);
    cardsUI();
  }
  // ---- a played card leaves the hand: one fewer of it in the inventory, written when the turn is over
  // (not while Voyage is writing the turn itself). Until then the hand does not show it.
  async function spendCards() {
    if (!CS.spent.length) return;
    const todo = CS.spent.splice(0);
    let save;
    try { save = await readSave(['characters']); } catch (e) { T.log('spend: ' + e.message); CS.spent.unshift(...todo); return; }
    const chars = (save && save.characters) || {}, me = whoAmI(chars), inv = me && chars[me] && chars[me].inventory;
    if (!inv || typeof inv !== 'object') { T.log('spend: no inventory for ' + me); return; }
    const edits = [], qty = {};
    for (const x of todo) {
      const k = inv[x.key] && typeof inv[x.key] === 'object' ? x.key : Object.keys(inv).find((k2) => inv[k2] && typeof inv[k2] === 'object' && lcName(inv[k2].name) === lcName(x.name));
      if (!k) continue;
      const q = k in qty ? qty[k] : Math.round(+inv[k].quantity) || 1;
      qty[k] = q - 1;
    }
    for (const k of Object.keys(qty)) {
      if (qty[k] > 0) edits.push({ op: 'set', path: ['characters', me, 'inventory', k, 'quantity'], value: qty[k], expect: inv[k].quantity });
      else edits.push({ op: 'remove', path: ['characters', me, 'inventory', k] });
    }
    if (!edits.length) return;
    try {
      const res = await T.save.edit(['characters'], edits);
      if (res && res.ok === false) T.log('spend refused: ' + res.error); else T.log('spent: ' + todo.map((x) => x.name).join(', '));
    } catch (e) { T.log('spend: ' + e.message); }
  }
  // a new id for an item: 8 letters, digits, - or _ (the shape Voyage+ keeps as the item's id)
  const newItemKey = (taken) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
    for (;;) { let k = ''; for (let i = 0; i < 8; i++) k += A[Math.floor(Math.random() * 64)]; if (!taken[k]) return k; } };
  // ---- giving yourself a card, the way Voyage+'s D&D module gives items: one more of it if it is carried
  // already; else a copy of the world's item of that name (an item type "Kindle Card"), or of any card item
  // the world defines, renamed; else a plain item. Written into characters[me].inventory under a new id.
  // Voyage checks every InventoryItem: category must be a string and bonuses an array.
  // A card that is not one of the world's item types takes the category the world gives
  // cards (another card type, else a "Card" category, else a non-equipment one).
  const CARDCATS = ['Card', 'Cards', 'Consumable', 'Readable', 'Trinket', 'Tool', 'Misc', 'Miscellaneous', 'Item'];
  function cardCategory(types, settings, inv) {
    const isCard = (t) => t && typeof t === 'object' && typeof t.category === 'string' && t.category && /\bcards?\b/i.test((t.name || '') + ' ' + t.category);
    const fromType = Object.values(types || {}).find(isCard) || Object.values(inv || {}).find(isCard);
    if (fromType) return fromType.category;
    const cats = settings && Array.isArray(settings.itemCategories) ? settings.itemCategories.filter((c) => typeof c === 'string' && c) : [];
    for (const want of CARDCATS) { const hit = cats.find((c) => lcName(c) === lcName(want)); if (hit) return hit; }
    return cats.length ? cats[cats.length - 1] : 'Card';
  }
  async function giveCard(name, desc) {
    let save;
    try { save = await readSave(['characters', 'itemTypes', 'itemSettings']); } catch (e) { save = await readSave(['characters', 'itemTypes']); }
    const chars = (save && save.characters) || {}, me = whoAmI(chars);
    if (!me) return w('giveNoMe', 'Your character was not found in the save. Take a turn first.');
    const ch = chars[me], inv = ch.inventory && typeof ch.inventory === 'object' && !Array.isArray(ch.inventory) ? ch.inventory : null;
    const types = (save && save.itemTypes) || {};
    const path = ['characters', me, 'inventory'];
    const edits = [];
    if (!inv) edits.push({ op: 'merge', path, value: {} });
    const have = inv && Object.keys(inv).find((k) => inv[k] && typeof inv[k] === 'object' && lcName(inv[k].name) === lcName(name));
    if (have) {
      const q = Math.round(+inv[have].quantity) || 1;
      edits.push({ op: 'set', path: path.concat([have, 'quantity']), value: q + 1, expect: inv[have].quantity });
    } else {
      const own = typeFor(types, { name });
      const key = newItemKey(inv || {});
      const item = own ? JSON.parse(JSON.stringify(own)) : {};
      delete item.id; delete item.equippedSlot;
      item.name = own ? item.name || name : name;
      if (!own || !pick(item, ITEMDESC)) item.description = desc || '';
      if (typeof item.category !== 'string' || !item.category) item.category = cardCategory(types, save && save.itemSettings, inv);
      if (!Array.isArray(item.bonuses)) item.bonuses = [];
      item.quantity = 1; item.uuid = key;
      if (!own) T.log('give: the world has no item type "' + name + '": written as a plain item, category "' + item.category + '", no bonuses');
      edits.push({ op: 'set', path: path.concat([key]), value: item });
    }
    let res;
    try { res = await T.save.edit(['characters'], edits); } catch (e) { return e.message || String(e); }
    if (res && res.ok === false) { T.log('give refused: ' + res.error); return res.error || 'refused'; }
    T.log('give: ' + name + ' -> ' + me + (have ? ' (one more)' : ''));
    await cardsRead();
    return '';
  }
  async function openGiver() {
    let at;
    try { at = await T.slots.open('window', { title: w('giveTitle', 'Give yourself cards') }); } catch (e) { T.log('window: ' + e.message); return; }
    const root = at && document.querySelector(at.selector);
    if (!root) return;
    win = null;
    root.textContent = '';
    const box = document.createElement('div'); box.className = 'ftf-giver';
    const note = document.createElement('p'); note.className = 'ftf-giver-note'; note.textContent = w('giveNote', 'Click a card to put it in your inventory, or make your own below.');
    const grid = document.createElement('div'); grid.className = 'ftf-giver-grid';
    const say = (t) => { note.textContent = t; };
    const give = async (name, desc) => {
      say(w('giveWorking', 'Adding ') + name + '…');
      try { const err = await giveCard(name, desc); say(err ? w('giveFailed', 'Not added: ') + err : w('giveDone', 'Added to your inventory: ') + name + '.'); }
      catch (e) { say(w('giveFailed', 'Not added: ') + e.message); }
    };
    for (const d of cardData().deck) {
      const c = cardModel({ name: d.name + ' Card', desc: '' }), el = cardEl(c);
      el.tabIndex = 0; el.setAttribute('role', 'button');
      el.addEventListener('click', () => give(c.name, 'Benefit: ' + bare(d.boon) + '. Cost: ' + bare(d.bane) + '.'));
      grid.appendChild(el);
    }
    const form = document.createElement('div'); form.className = 'ftf-giver-form';
    const nm = document.createElement('input'); nm.placeholder = w('giveName', 'Card name, e.g. Moonlit Path'); nm.maxLength = 60;
    const ef = document.createElement('input'); ef.placeholder = w('giveEffect', 'What it does'); ef.maxLength = 300;
    const add = makeButton(w('giveAdd', 'Add card'), () => {
      const n = nm.value.trim(); if (!n) { nm.focus(); return; }
      give(/\bcards?\b/i.test(n) ? n : n + ' Card', ef.value.trim()); nm.value = ef.value = '';
    });
    for (const x of [nm, ef]) x.addEventListener('keydown', (e) => e.stopPropagation());
    form.append(nm, ef, add);
    box.append(note, grid, form);
    root.appendChild(box);
  }
  function scrollerOf(el) {
    for (let x = el && el.parentElement; x && x !== document.body; x = x.parentElement) {
      const oy = getComputedStyle(x).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && x.scrollHeight > x.clientHeight) return x;
    }
    return null;
  }
  // ---- the hand: the cards fanned above the action box, nothing round them. They fly out of the Cards
  // button into the fan when it opens, and back into it when it closes. Drag one to move it in the hand
  // (the order is kept in the player's settings); click one to lay it on the next action.
  const sameCard = (a, b) => !!a && !!b && a.key === b.key;
  const bare = (t) => String(t || '').trim().replace(/[.!\s]+$/, '');
  const FAN = { cw: 108, ch: 161, pivot: 560, h: 196 };       // a card at 0.64; the fan turns about a point far below
  const fanAngle = (i, n) => { const step = n > 1 ? Math.min(10.5, 48 / (n - 1)) : 0; return (i - (n - 1) / 2) * step; };
  function fanFrom(slot) {               // where a card starts and ends: the Cards button, small
    const b = CS.btn && CS.btn.getBoundingClientRect(), t = CS.tray.getBoundingClientRect();
    if (!b || !b.width) return 'translate(0px, 60px) scale(.2)';
    const dx = b.left + b.width / 2 - (t.left + t.width / 2), dy = b.top + b.height / 2 - (t.bottom - 8 - FAN.ch / 2);
    return 'translate(' + dx.toFixed(0) + 'px,' + dy.toFixed(0) + 'px) rotate(-24deg) scale(.18)';
  }
  function fanLayout(skip) {
    const slots = Array.from(CS.tray.querySelectorAll('.ftf-slot')), n = slots.length;
    slots.forEach((sl, i) => {
      sl.style.zIndex = String(10 + i);
      if (sl === skip) return;
      sl._i = i; sl.firstChild.style.transform = 'rotate(' + fanAngle(i, n).toFixed(2) + 'deg)';
    });
  }
  function fanBuild(animate) {
    const t = CS.tray; t.textContent = '';
    const list = CS.list.length ? CS.list : [null];
    list.forEach((c, i) => {
      const sl = document.createElement('div'); sl.className = 'ftf-slot';
      const arm = document.createElement('div'); arm.className = 'ftf-arm';
      let d;
      if (c) {
        d = cardEl(c);
        if (sameCard(CS.ready, c)) d.classList.add('ftf-sel');
        d.tabIndex = 0; d.setAttribute('role', 'button');
        d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); readyCard(sameCard(CS.ready, c) ? null : c); } });
        d.addEventListener('pointerdown', (e) => fanDrag(e, sl, c));   // the card, turned, takes the press: not its slot, which all lie in the middle
      } else {                                         // no cards: the back of one, dim
        d = document.createElement('div'); d.className = 'ftf-card ftf-none'; d.title = w('cardsNone', 'No cards in your inventory.');
        const im = document.createElement('img'); im.src = cardPic('back'); im.alt = ''; d.appendChild(im);
      }
      arm.appendChild(d); sl.appendChild(arm); t.appendChild(sl);
      sl.style.transitionDelay = arm.style.transitionDelay = (animate ? i * 45 : 0) + 'ms';
      if (animate) { sl.style.transform = fanFrom(sl); sl.style.opacity = '0'; arm.style.transform = 'rotate(0deg)'; }
    });
    if (animate) {
      void t.offsetWidth;                          // the start is drawn, then everything moves to the fan
      requestAnimationFrame(() => {
        t.classList.add('ftf-open');
        for (const sl of t.querySelectorAll('.ftf-slot')) { sl.style.transform = ''; sl.style.opacity = ''; }
        fanLayout();
        setTimeout(() => { for (const sl of t.querySelectorAll('.ftf-slot')) sl.style.transitionDelay = sl.firstChild.style.transitionDelay = '0ms'; }, 400 + list.length * 45);
      });
    } else { t.classList.add('ftf-open'); fanLayout(); }
  }
  function fanClose() {
    const t = CS.tray; if (!t) return;
    CS.tray = null;
    const slots = Array.from(t.querySelectorAll('.ftf-slot')), n = slots.length;
    slots.forEach((sl, i) => {
      const dl = (n - 1 - i) * 35 + 'ms';
      sl.style.transitionDelay = sl.firstChild.style.transitionDelay = dl;
      sl.firstChild.style.transform = 'rotate(0deg)';
      const tmp = CS.tray; CS.tray = t; sl.style.transform = fanFrom(sl); CS.tray = tmp;
      sl.style.opacity = '0';
    });
    t.classList.remove('ftf-open');
    setTimeout(() => t.remove(), 420 + n * 35);
  }
  function fanDrag(e, sl, c) {
    if (e.button !== 0 || !CS.tray) return;
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, t = CS.tray, n = CS.list.length;
    let moved = false;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (er) { /* the window still hears it */ }
    // where the card stood when it was taken up: it follows the pointer from there, and does not jump
    // when the others move round it
    const R = FAN.pivot - FAN.ch / 2, a0 = fanAngle(sl._i, n) * Math.PI / 180;
    const hx = R * Math.sin(a0), hy = R * (1 - Math.cos(a0));
    const xs = Array.from({ length: n }, (_, j) => R * Math.sin(fanAngle(j, n) * Math.PI / 180));
    let raf = 0, last = null;
    const draw = () => {
      raf = 0; const ev = last, dx = ev.clientX - x0, dy = ev.clientY - y0;
      sl.style.transform = 'translate(' + (hx + dx).toFixed(1) + 'px,' + (hy + dy - 18).toFixed(1) + 'px)';
      // its place in the hand: the nearest one to its middle, and only once it is past half way to the next
      const x = hx + dx, cur = sl._i;
      let best = cur;
      for (let j = 0; j < n; j++) if (Math.abs(xs[j] - x) < Math.abs(xs[best] - x) - (n > 1 ? Math.abs(xs[1] - xs[0]) * 0.1 : 0)) best = j;
      if (best !== sl._i) {
        const [it] = CS.list.splice(sl._i, 1); CS.list.splice(best, 0, it);
        const others = Array.from(t.querySelectorAll('.ftf-slot')).filter((x) => x !== sl);
        others.splice(best, 0, sl);
        others.forEach((x) => t.appendChild(x));     // the DOM in the hand's order (later ones lie over earlier ones)
        sl._i = best; fanLayout(sl);
      }
    };
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!moved) { moved = true; sl.classList.add('ftf-drag'); sl.style.zIndex = '99'; sl.firstChild.style.transform = 'rotate(0deg)'; }
      last = ev; if (!raf) raf = requestAnimationFrame(draw);
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (!moved) { readyCard(sameCard(CS.ready, c) ? null : c); return; }
      sl.classList.remove('ftf-drag'); sl.style.transform = '';
      fanLayout();
      P.cardOrder = CS.list.map((x) => x.name); saveSettings();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  function readyCard(c) {
    CS.ready = c;
    if (c) T.line.hold(true).catch((e) => T.log('hold: ' + e.message));
    if (CS.tray) for (const sl of CS.tray.querySelectorAll('.ftf-card')) sl.classList.remove('ftf-sel');
    if (CS.tray && c) {
      const k = CS.list.findIndex((x) => sameCard(x, c)), sl = CS.tray.querySelectorAll('.ftf-slot')[k];
      if (sl) sl.querySelector('.ftf-card').classList.add('ftf-sel');
    }
    cardsUI();
    const ta = document.querySelector('[data-voyage-input-area] textarea');
    if (ta && c) ta.focus();
  }
  function toggleTray(on) {
    CS.open = on == null ? !CS.open : !!on;
    if (CS.open && !CS.list.length) cardsRead();
    if (!CS.open) fanClose();
    cardsUI();
  }
  // the button, the hand and the mark on the action box: put back whenever Voyage redraws its bar
  function cardsUI() {
    const ia = document.querySelector('[data-voyage-input-area]');
    if (!cardsOn()) {
      if (CS.btn) CS.btn.remove(); if (CS.tray) CS.tray.remove(); CS.btn = CS.tray = null; CS.open = false; CS.ready = null;
      if (ia) ia.removeAttribute('data-ftf-cardready');
      return;
    }
    const menu = document.querySelector('[data-voyage-leading-panel-menu]');
    if (menu) {
      const ref = menu.querySelector('button[aria-label="Items"]') || Array.from(menu.querySelectorAll('button:not(.ftf-cardsbtn)')).pop() || null;
      const host = ref ? ref.parentElement : menu;
      if (!CS.btn) {
        const b = CS.btn = document.createElement('button');
        b.type = 'button';
        b.setAttribute('data-slot', 'voyage-button'); b.setAttribute('data-size', 'sm'); b.setAttribute('aria-label', 'Cards');
        const ic = document.createElement('span'); ic.className = 'ftf-cardsico'; ic.setAttribute('aria-hidden', 'true');
        const tx = document.createElement('span'); tx.className = 'ftf-cardstx'; tx.textContent = w('btnCards', 'Cards');
        const n = document.createElement('span'); n.className = 'ftf-cardsn';
        b.append(ic, tx, n);
        b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleTray(); });
      }
      CS.btn.className = (ref ? ref.className + ' ' : '') + 'ftf-cardsbtn';
      if (CS.btn.parentElement !== host) host.insertBefore(CS.btn, ref ? ref.nextSibling : null);
      CS.btn.setAttribute('aria-pressed', CS.open ? 'true' : 'false');
      CS.btn.querySelector('.ftf-cardsn').textContent = CS.list.length ? String(CS.list.length) : '';
      CS.btn.toggleAttribute('data-ftf-cardon', !!CS.ready);
    }
    if (CS.open) {
      const grp = document.querySelector('[aria-label="Action input"]') || (ia && ia.parentElement);
      if (grp && grp.parentElement) {
        const fresh = !CS.tray;
        if (fresh) { CS.tray = document.createElement('div'); CS.tray.className = 'ftf-tray'; CS.tray.setAttribute('aria-label', w('cardsTitle', 'Your cards')); }
        if (CS.tray.parentElement !== grp.parentElement || CS.tray.nextSibling !== grp) {
          grp.parentElement.insertBefore(CS.tray, grp);
          if (fresh) fanBuild(true);
          // the story moves up to make room: kept at its newest lines while the hand opens
          const sc = scrollerOf(CS.tray), keep = () => { if (sc) sc.scrollTop = sc.scrollHeight; };
          requestAnimationFrame(keep); setTimeout(keep, 160); setTimeout(keep, 340);
        }
      }
    }
    if (ia) { if (CS.ready) ia.setAttribute('data-ftf-cardready', CS.ready.title); else ia.removeAttribute('data-ftf-cardready'); }
  }
  // the card chip in the story, and its note: the card itself, and what it does
  function cardChip(name, effect) {
    const c = CS.list.find((x) => x.name === name) || cardModel({ name, desc: effect || '' });
    const chip = document.createElement('span');
    chip.className = 'ftf-chip ftf-cardchip'; chip.tabIndex = 0; chip.setAttribute('role', 'note');
    chip.setAttribute('aria-label', name + (effect ? ': ' + effect : ''));
    const i = document.createElement('img'); i.alt = ''; i.src = cardPic('marks', c.suit);
    const tx = document.createElement('span'); tx.textContent = c.title;
    chip.append(i, tx);
    chip._ftf = { card: c };
    chip.addEventListener('focus', () => showCardNote(chip, c, noteEl()));
    chip.addEventListener('blur', hideNote);
    return chip;
  }
  function showCardNote(chip, c, tip) {
    tip.textContent = '';
    tip.setAttribute('data-kind', 'card');
    const h = document.createElement('div'); h.className = 'ftf-h'; h.textContent = w('cardPlayed', 'Card played');
    const fig = document.createElement('div'); fig.className = 'ftf-notecard'; fig.appendChild(cardEl(c));
    const eff = document.createElement('div'); eff.textContent = c.effect || '';
    tip.append(h, fig, eff);
    tip.style.display = 'block';
    const r = chip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - 300, r.left - 10)) + 'px';
    const above = r.top - tip.offsetHeight - 10;
    tip.style.top = (above > 8 ? above : r.bottom + 10) + 'px';
  }

  // ---------------------------------------------------------------- the forest: one room to a tile
  // In a realm named "The Forest (Swamp, Ruins)" (CFG.forestRealm, then the biomes in brackets), each region is one
  // room: its one location. When the party first comes into such a realm, the rooms are drawn from the regions of
  // the "Forest Tiles" realm (CFG.tileRealm): each row (y) of that realm is one biome, y 0 Swamp, 1 (or -1) Ruins,
  // and so on (BIOMES; CFG.biomeRows can name others). Only tiles of the realm's biomes are used; a tile whose text
  // says "Chance: 40%" (or "40% chance") is used only if that roll comes up. The tiles are moved into the forest
  // realm round the party's room (each biome grown into one compact patch, the patches side by side), and joined
  // by paths: a random spanning tree (every room can be reached), then a few more paths to make loops. They go back
  // to the tile realm, where they were, when the party leaves the forest; the next visit makes a new forest.
  // While in the forest: Voyage may not make new regions; a party left in the wilderness, or in a room with no path
  // from the one it came from, is put in the room it may be in; actions that set out somewhere are told the paths.
  const BIOMES = ['Swamp', 'Ruins', 'Meadow', 'Woodland', 'Deadwood', 'Blighted', 'Bramblewood', 'Ancient'];
  const DIRS = [['north', 0, 1], ['east', 1, 0], ['south', 0, -1], ['west', -1, 0]];
  const FS = { st: null, inside: false, busy: false, note: '', pending: false };
  const PATHLINE = /\s*\[Paths from here:[^\]]*\]\s*$/;
  // a room's event, in its location's hidden info (the narrator reads it while the party is there; players never do)
  const EVLINE = /\s*\[(?:Forest event|Forest event, played)[^\]]*\]\s*$/;
  const evBlock = (ev) => ev.spent
    ? '[Forest event, played: this already happened here, keep to it: ' + String(ev.text).replace(/[\[\]]/g, '') + ']'
    : '[Forest event (narrator only): when the party comes into this room, this happens: ' + String(ev.text).replace(/[\[\]]/g, '') + ' Do not hint at it before the party arrives.]';
  const withEvent = (info, ev) => String(info || '').replace(EVLINE, '') + '\n\n' + evBlock(ev);
  const CHANCE = /(?:\bchance\b\s*(?:of\s+appearing\s*)?[:=-]?\s*(\d{1,3}(?:\.\d+)?)\s*%|(\d{1,3}(?:\.\d+)?)\s*%\s*(?:chance\b|odds\b))[.;,]?/i;
  // an event in a tile's text, on a line of its own: "Event: Wolves wait in the reeds." or "Event 30%: ..."
  // (in its hidden info best, which the players never read); while the tile is in the forest the line is taken out
  const EVENT = /^[ \t]*\[?[ \t]*Event(?:[ \t]*\(?[ \t]*(\d{1,3}(?:\.\d+)?)[ \t]*%[ \t]*\)?)?[ \t]*:[ \t]*([^\n]+?)[ \t]*\]?[ \t]*$/gim;
  const EVENTKINDS = {
    combat: { weight: 3, text: 'Something hostile that belongs in this part of the forest is here and attacks or bars the way. Begin a fight.' },
    'point of interest': { weight: 3, text: 'Something here is worth stopping for: an odd landmark, a shrine, remains, a sign of who passed before. Describe it and let the party look closer.' },
    loot: { weight: 2, text: 'Something of use or value is hidden or lying here for the party to find if they look: a cache, a lost pack, a treasure in a hollow.' },
    hazard: { weight: 1, text: 'The ground or the forest itself is dangerous here: a pit, a snare, bad air, rotten footing. The party must deal with it.' },
    stranger: { weight: 1, text: 'Someone else is here: a traveller, a hermit, a lost soul or a creature that talks. They are not at once a friend or a foe.' },
  };
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cellKey = (x, y) => x + ',' + y;
  const nameOfKey = (sec, k) => (sec && sec[k] && sec[k].name) || String(k).replace(/~+$/, '');
  // a reference as the save holds it (a key, an id or a name) -> the key of that entry in the section
  function keyOf(sec, ref) {
    if (!sec || ref == null || ref === '') return null;
    if (Object.prototype.hasOwnProperty.call(sec, ref) && sec[ref] && typeof sec[ref] === 'object') return String(ref);
    for (const k of Object.keys(sec)) { const v = sec[k]; if (v && typeof v === 'object' && (v.id === ref || v.name === ref)) return k; }
    return null;
  }
  function forestBiomes(realmName) {
    const m = new RegExp('^\\s*' + esc(CFG.forestRealm) + '\\s*(?:\\(([^)]*)\\))?\\s*$', 'i').exec(String(realmName || ''));
    if (!m) return null;
    const want = (m[1] || '').split(/[,/&+]|\band\b/i).map((s) => s.trim()).filter(Boolean);
    const got = want.map((s) => BIOMES.concat(Object.values(CFG.biomeRows || {})).find((b) => lc(b) === lc(s))).filter(Boolean);
    if (want.length && got.length < want.length) T.log('forest: unknown biome in "' + realmName + '": ' + want.filter((s) => !got.some((b) => lc(b) === lc(s))).join(', '));
    return got.length ? Array.from(new Set(got)) : BIOMES.slice();
  }
  function biomeOfRow(y) {
    const rows = CFG.biomeRows || {}, k = String(Math.round(+y));
    if (rows[k]) return rows[k];
    return BIOMES[Math.abs(Math.round(+y))] || null;
  }
  const chanceOf = (r) => { const m = CHANCE.exec(String(r.basicInfo || '') + '\n' + String(r.hiddenInfo || '')); return m ? clamp(+(m[1] || m[2]), 0, 100) : 100; };
  const stripChance = (t) => String(t || '').replace(CHANCE, '').replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,;])/g, '$1').trim();
  const stripEvents = (t) => String(t || '').replace(EVENT, '').replace(/\n{3,}/g, '\n\n').trim();
  const marked = (t) => { EVENT.lastIndex = 0; const m = CHANCE.test(String(t || '')) || EVENT.test(String(t || '')); EVENT.lastIndex = 0; return m; };
  const stripMarks = (t) => stripEvents(stripChance(t));
  // the events written in a tile: each rolled for its chance; one of those that come up is the tile's
  function eventOf(r) {
    const got = [];
    for (const f of ['basicInfo', 'hiddenInfo']) {
      EVENT.lastIndex = 0; let m;
      while ((m = EVENT.exec(String(r[f] || '')))) {
        const ch = m[1] != null ? clamp(+m[1], 0, 100) : 100;
        if (Math.random() * 100 < ch) got.push(m[2].trim().slice(0, 400));
      }
    }
    EVENT.lastIndex = 0;
    return got.length ? { kind: 'premade', text: got[Math.floor(Math.random() * got.length)] } : null;
  }
  function randomEvent() {
    const kinds = Object.assign({}, EVENTKINDS);
    for (const [k, v] of Object.entries(CFG.forestEventKinds || {})) {
      if (v && typeof v === 'object') kinds[k] = Object.assign({}, kinds[k] || { weight: 1, text: '' }, v); else if (v === 0 || v === false) delete kinds[k];
    }
    const list = Object.keys(kinds).filter((k) => +kinds[k].weight > 0 && kinds[k].text);
    if (!list.length) return null;
    const k = weighted(list, (x) => +kinds[x].weight);
    return { kind: k, text: String(kinds[k].text).slice(0, 400) };
  }
  // dungeon_length / dungeon_paths: values the world's triggers keep (write-number, or storage in a script);
  // Voyage keeps them in the party's triggerWritable
  function dungeonVars(W) {
    const tw = (W.pk && W.parties[W.pk] && W.parties[W.pk].triggerWritable) || {};
    const num = (k) => { const v = tw[k]; const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() ? +v : NaN); return isFinite(n) && n > 0 ? Math.floor(n) : 0; };
    return { length: num('dungeon_length'), paths: num('dungeon_paths') };
  }
  function regionsOfRealm(W, realmKey) {
    return Object.keys(W.regions || {}).filter((k) => { const r = W.regions[k]; return r && typeof r === 'object' && (keyOf(W.realms, r.realm) || r.realm) === realmKey; });
  }
  function locsByRegion(W) {
    const by = {};
    for (const k of Object.keys(W.locations || {})) {
      const l = W.locations[k]; if (!l || typeof l !== 'object') continue;
      const rk = keyOf(W.regions, l.region); if (!rk) continue;
      (by[rk] = by[rk] || []).push(k);
    }
    return by;
  }
  function entryArea(l) {
    const a = l && l.areas && typeof l.areas === 'object' ? Object.keys(l.areas) : [];
    return a.find((k) => k === l.entryAreaId || (l.areas[k] && l.areas[k].id === l.entryAreaId)) || a[0] || '';
  }
  const linked = (st, a, b) => st.edges.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
  const exitsOf = (st, k) => { const t = st.tiles[k]; if (!t) return [];
    return DIRS.map(([d, dx, dy]) => { const n = Object.keys(st.tiles).find((o) => st.tiles[o].x === t.x + dx && st.tiles[o].y === t.y + dy); return n && linked(st, k, n) ? { dir: d, to: n } : null; }).filter(Boolean); };
  const tileName = (st, k) => (st.tiles[k] && st.tiles[k].name) || k;
  function pathLine(st, k) {
    const ex = exitsOf(st, k);
    return '[Paths from here: ' + (ex.length ? ex.map((e) => e.dir + ' to ' + tileName(st, e.to)).join('; ') : 'none') + '. The forest is closed every other way.]';
  }
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function weighted(list, wt) { let s = 0; for (const x of list) s += wt(x); let r = Math.random() * s; for (const x of list) { r -= wt(x); if (r <= 0) return x; } return list[list.length - 1]; }

  // The layout. Each biome grows as one patch (a growth in which an empty cell is taken with a weight that rises
  // steeply with the neighbours of the same biome, so patches stay compact), the first cell of each patch next to
  // the patch before it, so the biomes lie side by side; then the rooms are joined: a random spanning tree in
  // which paths inside a biome come first (Kruskal's, with random weights), then extra paths for loops.
  function layout(nodes, tiles) {
    const grid = new Map();                       // "x,y" -> {key, biome}
    for (const n of nodes) grid.set(cellKey(n.x, n.y), n);
    const groups = {}; for (const t of tiles) (groups[t.biome] = groups[t.biome] || []).push(t);
    const order = shuffle(Object.keys(groups));
    const o = nodes[0];
    let prev = null;
    for (const b of order) {
      for (const t of shuffle(groups[b])) {
        const front = new Map();
        for (const n of grid.values()) for (const [, dx, dy] of DIRS) { const c = cellKey(n.x + dx, n.y + dy); if (!grid.has(c)) front.set(c, [n.x + dx, n.y + dy]); }
        const near = (x, y, f) => DIRS.reduce((s, [, dx, dy]) => { const v = grid.get(cellKey(x + dx, y + dy)); return s + (v && f(v) ? 1 : 0); }, 0);
        // a patch stays in one piece: while a cell next to this biome is free, the tile goes beside its own kind
        // (more of its own kind round a cell, more likely: the patch grows round, not in a line); the first tile
        // of a patch goes beside the patch before it, so the biomes lie side by side
        const fr = Array.from(front.values()), own = fr.filter(([x, y]) => near(x, y, (v) => v.biome === b) > 0);
        const cell = weighted(own.length ? own : fr, ([x, y]) => {
          const same = near(x, y, (v) => v.biome === b), any = near(x, y, () => true);
          const last = prev ? near(x, y, (v) => v.biome === prev) : 0;
          const d = Math.abs(x - o.x) + Math.abs(y - o.y);
          return own.length ? (4 * same * same + any) / (1 + 0.15 * d) : (1 + 4 * last + any) / (1 + 0.25 * d);
        });
        t.x = cell[0]; t.y = cell[1]; grid.set(cellKey(t.x, t.y), t);
      }
      prev = b;
    }
    // the paths
    const all = Array.from(grid.values()), edges = [];
    for (const a of all) for (const [, dx, dy] of [DIRS[0], DIRS[1]]) { const n = grid.get(cellKey(a.x + dx, a.y + dy)); if (n) edges.push([a, n, Math.random() + (a.biome && a.biome === n.biome ? 0 : 0.7)]); }
    edges.sort((p, q) => p[2] - q[2]);
    const up = new Map(all.map((n) => [n.key, n.key]));
    const root = (k) => { while (up.get(k) !== k) { up.set(k, up.get(up.get(k))); k = up.get(k); } return k; };
    const kept = [], spare = [];
    for (const [a, b] of edges) { const ra = root(a.key), rb = root(b.key); if (ra !== rb) { up.set(ra, rb); kept.push([a.key, b.key]); } else spare.push([a, b]); }
    for (const [a, b] of spare) if (Math.random() < CFG.forestLoops * (a.biome === b.biome ? 1 : 0.4)) kept.push([a.key, b.key]);
    return kept;
  }

  // The trails (when the world's triggers set dungeon_length or dungeon_paths): dungeon_paths trails, each
  // dungeon_length rooms long, wind out from the room the party came in by. A trail keeps to one biome as long as
  // it can (the tiles are laid in biome order), bends at random, keeps away from the other trails, and ends at a
  // dead end; a trail with no room left beside it branches off a room it has already made. No loops, unless
  // trails come to touch: then each touching pair is joined with the chance forestLoops.
  function trails(nodes, tiles, P, L) {
    const grid = new Map();
    for (const n of nodes) grid.set(cellKey(n.x, n.y), n);
    let o = nodes[0];
    const groups = {};
    for (const t of tiles) (groups[t.biome] = groups[t.biome] || []).push(t);
    const seq = []; for (const b of shuffle(Object.keys(groups))) seq.push(...shuffle(groups[b]));
    let i = 0;
    if (o.none) {                                 // no room to come in by: the first tile is the entrance
      const t = seq[i++]; t.x = o.x; t.y = o.y; grid.set(cellKey(t.x, t.y), t); o = t;
    }
    const kept = [], trailOf = new Map(nodes.map((n) => [n.key, -1])); trailOf.set(o.key, -1);
    const free = (x, y) => !grid.has(cellKey(x, y));
    const near = (x, y, f) => DIRS.reduce((s, [, dx, dy]) => { const v = grid.get(cellKey(x + dx, y + dy)); return s + (v && f(v) ? 1 : 0); }, 0);
    for (let p = 0; p < P && i < seq.length; p++) {
      const mine = [o];                           // the trail starts at the entrance
      let cur = o;
      for (let s = 0; s < L && i < seq.length; s++) {
        let opts = DIRS.map(([, dx, dy]) => [cur.x + dx, cur.y + dy]).filter(([x, y]) => free(x, y));
        if (!opts.length) {                       // boxed in: branch off a room of this trail (or any) with room beside it
          const from = shuffle(mine.slice()).concat(shuffle(Array.from(grid.values()))).find((n) => DIRS.some(([, dx, dy]) => free(n.x + dx, n.y + dy)));
          if (!from) break;
          cur = from; opts = DIRS.map(([, dx, dy]) => [cur.x + dx, cur.y + dy]).filter(([x, y]) => free(x, y));
        }
        const d0 = Math.abs(cur.x - o.x) + Math.abs(cur.y - o.y);
        const cell = weighted(opts, ([x, y]) => {
          const out = Math.abs(x - o.x) + Math.abs(y - o.y) > d0 ? 3 : 1;
          const others = near(x, y, (v) => v !== cur && trailOf.get(v.key) !== p);
          const ownTouch = near(x, y, (v) => v !== cur && trailOf.get(v.key) === p);
          return out / (1 + 4 * others + 2 * ownTouch);
        });
        const t = seq[i++]; t.x = cell[0]; t.y = cell[1];
        grid.set(cellKey(t.x, t.y), t); trailOf.set(t.key, p);
        kept.push([cur.key, t.key]);
        mine.push(t); cur = t;
      }
    }
    for (; i < seq.length; i++) seq[i].x = seq[i].y = undefined;   // not used
    // every room joined (the rooms already in the realm too): the trails first, then the fewest paths more
    const all = Array.from(grid.values()).filter((n) => !n.none);
    const up = new Map(all.map((n) => [n.key, n.key]));
    const root = (k) => { while (up.get(k) !== k) { up.set(k, up.get(up.get(k))); k = up.get(k); } return k; };
    for (const [a, b] of kept) if (up.has(a) && up.has(b)) up.set(root(a), root(b));
    const edges = [];
    for (const a of all) for (const [, dx, dy] of [DIRS[0], DIRS[1]]) { const n = grid.get(cellKey(a.x + dx, a.y + dy)); if (n && !n.none) edges.push([a, n, Math.random()]); }
    edges.sort((p, q) => p[2] - q[2]);
    for (const [a, b] of edges) {
      if (kept.some(([p, q]) => (p === a.key && q === b.key) || (p === b.key && q === a.key))) continue;
      const ra = root(a.key), rb = root(b.key);
      if (ra !== rb) { up.set(ra, rb); kept.push([a.key, b.key]); }
      else if (trailOf.get(a.key) !== trailOf.get(b.key) && Math.random() < CFG.forestLoops * 0.5) kept.push([a.key, b.key]);
    }
    return kept.filter(([a, b]) => a && b);
  }

  async function forestRead() {
    const want = ['parties', 'realms', 'regions', 'locations', 'characters', 'locationSettings'];
    let W;
    try { W = await T.save.read(want); } catch (e) { W = await T.save.read(['parties', 'regions', 'locations', 'characters']); }
    let pid = null; try { pid = await T.save.partyId(); } catch (e) { /* one party */ }
    const pk = pid && W.parties && W.parties[pid] ? pid : (W.parties && Object.keys(W.parties).length === 1 ? Object.keys(W.parties)[0] : null);
    W.pk = pk; W.ps = pk ? (W.parties[pk].partyState || {}) : {};
    if (!S.me) { try { S.me = await T.me(); } catch (e) { /* later */ } }
    W.me = whoAmI(W.characters || {});
    return W;
  }
  const vpOf = (W) => { const ch = W.me && W.characters && W.characters[W.me]; return ch && ch.vp && ch.vp[ID] ? ch.vp[ID] : null; };
  function vpEdits(W, value) {
    return [{ op: 'merge', path: ['characters', W.me, 'vp'], value: {} }, { op: 'merge', path: ['characters', W.me, 'vp', ID], value: {} },
      { op: 'set', path: ['characters', W.me, 'vp', ID, 'forest'], value }];
  }
  async function edit(sections, edits) {
    for (let i = 0; i < edits.length; i += 450) {
      const res = await T.save.edit(sections, edits.slice(i, i + 450));
      if (res && res.ok === false) throw new Error(res.error || 'refused');
    }
  }
  async function setNewRegions(W, on) {
    if (!W.locationSettings || typeof W.locationSettings !== 'object') { T.log('forest: locationSettings is not in the save as Voyage+ shows it; new regions were not switched ' + (on ? 'back on' : 'off')); return undefined; }
    const was = W.locationSettings.newRegionGenerationEnabled;
    try { await edit(['locationSettings'], [{ op: 'set', path: ['locationSettings', 'newRegionGenerationEnabled'], value: on }]); }
    catch (e) { T.log('forest: newRegionGenerationEnabled could not be set: ' + e.message); }
    return was;
  }

  // The party came into a forest realm: the rooms are made.
  async function forestMake(W, realmKey, biomes) {
    const realms = W.realms || {}, regs = W.regions || {}, locs = W.locations || {}, byReg = locsByRegion(W);
    const poolKey = keyOf(realms, CFG.tileRealm) || CFG.tileRealm;
    const pool = regionsOfRealm(W, poolKey).filter((k) => byReg[k] && byReg[k].length);
    const here = regionsOfRealm(W, realmKey);
    const at = keyOf(regs, W.ps.currentRegion) || (keyOf(locs, W.ps.currentLocation) && keyOf(regs, locs[keyOf(locs, W.ps.currentLocation)].region));
    if (!pool.length) { T.log('forest: no tiles: the realm "' + CFG.tileRealm + '" has no regions with a location'); return null; }
    // the rooms already in this realm (the one the party came into first): they stay where they are
    const nodes = here.map((k) => ({ key: k, x: Math.round(+regs[k].x || 0), y: Math.round(+regs[k].y || 0), biome: null, own: true }));
    if (at && !nodes.some((n) => n.key === at)) nodes.unshift({ key: at, x: Math.round(+regs[at].x || 0), y: Math.round(+regs[at].y || 0), biome: null, own: true });
    if (!nodes.length) nodes.push({ key: '', x: 0, y: 0, biome: null, own: true, none: true });
    const first = nodes.findIndex((n) => n.key === at); if (first > 0) nodes.unshift(nodes.splice(first, 1)[0]);
    const rolled = [], skipped = [];
    for (const k of pool) {
      const r = regs[k], b = biomeOfRow(r.y);
      if (!b || !biomes.some((x) => lc(x) === lc(b))) continue;
      const ch = chanceOf(r);
      if (Math.random() * 100 < ch) rolled.push({ key: k, biome: b, chance: ch }); else skipped.push(nameOfKey(regs, k) + ' (' + ch + '%)');
    }
    T.log('forest: ' + rolled.length + ' tiles of ' + biomes.join(', ') + (skipped.length ? '; not this time: ' + skipped.join(', ') : ''));
    if (!rolled.length) return null;
    const real = nodes.filter((n) => !n.none);
    const dv = dungeonVars(W);
    let edges, used = rolled, shape = null;
    if (dv.length || dv.paths) {
      const P = dv.paths || 1, L = dv.length || Math.max(1, Math.ceil(rolled.length / P));
      if (P * L > rolled.length) T.log('forest: dungeon_paths ' + P + ' x dungeon_length ' + L + ' wants ' + (P * L) + ' rooms; only ' + rolled.length + ' tiles came up, so the trails are shorter');
      const Lr = Math.max(1, Math.min(L, Math.floor(rolled.length / P) || 1));
      edges = trails(nodes, rolled, P, Lr);
      used = rolled.filter((t) => t.x !== undefined);
      shape = { paths: P, length: Lr, asked: [dv.paths, dv.length] };
      T.log('forest: trails: ' + P + ' of ' + Lr + ' rooms (dungeon_paths ' + (dv.paths || 'unset') + ', dungeon_length ' + (dv.length || 'unset') + ')' + (used.length < rolled.length ? '; ' + (rolled.length - used.length) + ' tiles left out' : ''));
    } else edges = layout(nodes, rolled).filter(([a, b]) => a && b);
    const st = { realm: realmKey, name: nameOfKey(realms, realmKey), biomes, here: at || used[0].key, tiles: {}, edges, seen: {}, made: Date.now(), newRegions: undefined, shape };
    const realmRef = here.length ? regs[here[0]].realm : realmKey;
    for (const n of real) st.tiles[n.key] = { x: n.x, y: n.y, biome: null, name: nameOfKey(regs, n.key), loc: byReg[n.key] ? byReg[n.key][0] : null, own: true };
    for (const t of used) {
      const r = regs[t.key];
      st.tiles[t.key] = { x: t.x, y: t.y, biome: t.biome, name: nameOfKey(regs, t.key), loc: byReg[t.key][0],
        pool: { realm: r.realm, x: r.x, y: r.y, initialKnown: r.initialKnown === true,
          basicInfo: marked(r.basicInfo) ? r.basicInfo : null, hiddenInfo: marked(r.hiddenInfo) ? r.hiddenInfo : null } };
      const ev = eventOf(r) || (Math.random() < CFG.forestEvents ? randomEvent() : null);
      if (ev) st.tiles[t.key].event = ev;
    }
    if (nodes[0].none) st.here = Object.keys(st.tiles).sort((a, b) => Math.hypot(st.tiles[a].x, st.tiles[a].y) - Math.hypot(st.tiles[b].x, st.tiles[b].y))[0];
    if (st.tiles[st.here] && st.tiles[st.here].event && st.tiles[st.here].event.kind !== 'premade') delete st.tiles[st.here].event;   // no surprise in the room you start in
    st.seen[st.here] = 1;
    const evs = Object.keys(st.tiles).filter((k) => st.tiles[k].event);
    if (evs.length) T.log('forest: events in ' + evs.map((k) => tileName(st, k) + ' (' + st.tiles[k].event.kind + ')').join(', '));
    const edits = [];
    for (const t of used) {
      const k = t.key, s = st.tiles[k], seen = k === st.here || linked(st, k, st.here);
      edits.push({ op: 'set', path: ['regions', k, 'realm'], value: realmRef }, { op: 'set', path: ['regions', k, 'x'], value: s.x },
        { op: 'set', path: ['regions', k, 'y'], value: s.y }, { op: 'set', path: ['regions', k, 'initialKnown'], value: seen });
      if (s.pool.basicInfo != null) edits.push({ op: 'set', path: ['regions', k, 'basicInfo'], value: stripMarks(s.pool.basicInfo) });
      if (s.pool.hiddenInfo != null) edits.push({ op: 'set', path: ['regions', k, 'hiddenInfo'], value: stripMarks(s.pool.hiddenInfo) });
    }
    for (const k of Object.keys(st.tiles)) {
      const l = st.tiles[k].loc && locs[st.tiles[k].loc]; if (!l) continue;
      edits.push({ op: 'set', path: ['locations', st.tiles[k].loc, 'basicInfo'], value: String(l.basicInfo || '').replace(PATHLINE, '') + '\n\n' + pathLine(st, k) });
      if (st.tiles[k].event) edits.push({ op: 'set', path: ['locations', st.tiles[k].loc, 'hiddenInfo'], value: withEvent(l.hiddenInfo, st.tiles[k].event) });
    }
    st.newRegions = await setNewRegions(W, false);
    await edit(['regions', 'locations', 'characters'], edits.concat(vpEdits(W, st)));
    T.log('forest: made ' + st.name + ': ' + Object.keys(st.tiles).length + ' rooms, ' + st.edges.length + ' paths, the party in ' + tileName(st, st.here));
    FS.note = '';
    return st;
  }
  // The party left: every tile goes back to its place in the tile realm, as it was.
  async function forestUnmake(W, st) {
    const locs = W.locations || {}, regs = W.regions || {}, edits = [];
    for (const k of Object.keys(st.tiles)) {
      const t = st.tiles[k];
      if (t.pool && regs[k]) {
        edits.push({ op: 'set', path: ['regions', k, 'realm'], value: t.pool.realm }, { op: 'set', path: ['regions', k, 'x'], value: t.pool.x },
          { op: 'set', path: ['regions', k, 'y'], value: t.pool.y }, { op: 'set', path: ['regions', k, 'initialKnown'], value: t.pool.initialKnown });
        if (t.pool.basicInfo != null) edits.push({ op: 'set', path: ['regions', k, 'basicInfo'], value: t.pool.basicInfo });
        if (t.pool.hiddenInfo != null) edits.push({ op: 'set', path: ['regions', k, 'hiddenInfo'], value: t.pool.hiddenInfo });
      }
      const l = t.loc && locs[t.loc];
      if (l && PATHLINE.test(String(l.basicInfo || ''))) edits.push({ op: 'set', path: ['locations', t.loc, 'basicInfo'], value: String(l.basicInfo).replace(PATHLINE, '') });
      if (l && EVLINE.test(String(l.hiddenInfo || ''))) edits.push({ op: 'set', path: ['locations', t.loc, 'hiddenInfo'], value: String(l.hiddenInfo).replace(EVLINE, '') });
    }
    if (st.newRegions !== undefined) await setNewRegions(W, st.newRegions);
    await edit(['regions', 'locations', 'characters'], edits.concat(vpEdits(W, null)));
    T.log('forest: left ' + st.name + ': ' + Object.keys(st.tiles).filter((k) => st.tiles[k].pool).length + ' tiles put back');
  }
  // the party into a room: its location, the location's first area, the region, the location's place
  function moveEdits(W, st, k) {
    const t = st.tiles[k], l = t && t.loc && W.locations[t.loc];
    if (!l) return [];
    const p = ['parties', W.pk, 'partyState'];
    const e = [{ op: 'set', path: p.concat('currentLocation'), value: t.loc }, { op: 'set', path: p.concat('currentLocationArea'), value: entryArea(l) },
      { op: 'set', path: p.concat('currentRegion'), value: k }, { op: 'set', path: p.concat('currentCoordinates'), value: [+l.x || 0, +l.y || 0] }];
    if (Array.isArray(W.ps.nearbyPaths)) e.push({ op: 'set', path: p.concat('nearbyPaths'), value: [] });
    return e;
  }
  // A turn is over: where is the party, and may it be there?
  async function forestTurn() {
    if (!CFG.forestTiles || FS.busy) return;
    FS.busy = true;
    try {
      const W = await forestRead();
      if (!W.pk) return;
      const realmKey = keyOf(W.realms, W.ps.currentRealm) || W.ps.currentRealm || '';
      const biomes = forestBiomes(nameOfKey(W.realms, realmKey));
      let st = (vpOf(W) || {}).forest || null;
      if (st && (!biomes || st.realm !== realmKey)) { await forestUnmake(W, st); st = null; return forestDone(W, null); }
      if (!biomes) return forestDone(W, null);
      if (!W.me) { T.log('forest: no character of mine in the save yet'); return; }
      if (!st) { st = await forestMake(W, realmKey, biomes); return forestDone(await forestRead(), st, true); }
      // where the party is: its room, or the room of the region it is in (in the wilderness)
      const lk = keyOf(W.locations, W.ps.currentLocation);
      const tileOfLoc = lk && Object.keys(st.tiles).find((k) => st.tiles[k].loc === lk);
      const reg = keyOf(W.regions, W.ps.currentRegion);
      const inRoom = !!tileOfLoc;
      const to = tileOfLoc || (reg && st.tiles[reg] ? reg : null);
      let go = null;
      const was = st.here;
      if (to && to === st.here) { if (!inRoom) go = to; }
      else if (to && linked(st, st.here, to)) {
        if (!inRoom) go = to;
        st.here = to; FS.note = w('forestInto', 'The path led into ') + tileName(st, to) + '.';
      } else {
        go = st.here;
        FS.note = w('forestBack', 'No path leads that way: the forest turned you back to ') + tileName(st, st.here) + '.';
        T.log('forest: no path from ' + tileName(st, st.here) + ' to ' + (to ? tileName(st, to) : (W.ps.currentLocation || 'the wilderness')) + ': back');
      }
      st.seen = st.seen || {}; st.seen[st.here] = 1;
      // an event told to the narrator is spent once the party is in its room (an event not yet told is told on
      // the next action there)
      // a room's event plays while the party is in the room (the narrator reads it there); once the party has been
      // in it at the end of a turn and moves on, it is played, and the room's hidden info says it already happened
      const edits = [];
      const ht = st.tiles[st.here];
      if (ht && ht.event && !ht.event.spent) ht.event.arrived = true;
      const pt = was !== st.here ? st.tiles[was] : null;
      if (pt && pt.event && pt.event.arrived && !pt.event.spent) {
        pt.event.spent = true; T.log('forest: event in ' + tileName(st, was) + ' played');
        const l = pt.loc && W.locations[pt.loc];
        if (l) edits.push({ op: 'set', path: ['locations', pt.loc, 'hiddenInfo'], value: withEvent(l.hiddenInfo, pt.event) });
      }
      if (go) edits.push(...moveEdits(W, st, go));
      // the rooms a path leads to from here are known (on the map)
      for (const e of exitsOf(st, st.here)) if (st.tiles[e.to].pool && W.regions[e.to] && W.regions[e.to].initialKnown !== true) edits.push({ op: 'set', path: ['regions', e.to, 'initialKnown'], value: true });
      if (go) T.log('forest: party put in ' + tileName(st, go) + ' (' + (W.ps.currentLocation || 'wilderness') + ' -> its room)');
      if (go) { FS.pending = true; const l = W.locations[st.tiles[go].loc]; S.place = String(st.tiles[go].loc).replace(/~+$/, ''); S.area = entryArea(l); S.region = go; }                       // the next action tells the narrator where the party is
      await edit(['parties', 'regions', 'locations', 'characters'], edits.concat(vpEdits(W, st)));
      forestDone(W, st);
    } catch (e) { if (!/not open yet/i.test(e.message)) T.log('forest: ' + e.message); }
    finally { FS.busy = false; }
  }
  function forestDone(W, st, fresh) {
    FS.st = st; FS.inside = !!st;
    T.line.hold(wantHold()).catch((e) => T.log('hold: ' + e.message));
    if (fresh && st) FS.note = 'The forest closes round you: ' + Object.keys(st.tiles).length + ' rooms of ' + st.biomes.join(', ') + '.';
    if (forestWin) drawForestMap();
  }
  const wantHold = () => cardsOn() || FS.inside;

  // A typed action, in the forest: if it sets out somewhere, the narrator is told the paths from here, and that a
  // way with no path is closed. Shown in the story as a small chip.
  const GOING = /\b(go|goes|going|head|heads|heading|travel|travels|walk|walks|move|moves|venture|ventures|press\s+on|continue|follow|make\s+(?:my|our|his|her|their)\s+way|return|returns|cross|crosses|enter|enters|leave|leaves|climb|wade|wades|push\s+(?:on|through)|explore|explores|set\s+off|set\s+out|run|runs|flee|flees|sneak|creep|creeps|hike|trek|journey)\b/i;
  function forestLine(text) {
    const st = FS.st; if (!st || !FS.inside || !st.tiles[st.here]) return '';
    const t = String(text || ''), going = GOING.test(t);
    const here = tileName(st, st.here), ex = exitsOf(st, st.here);
    const paths = ex.length ? ex.map((e) => e.dir + ' to ' + tileName(st, e.to)).join('; ') : 'none';
    // where to: a room named, else a direction
    let want = null, label = '';
    for (const k of Object.keys(st.tiles)) {
      if (k === st.here) continue;
      const nm = tileName(st, k), ln = st.tiles[k].loc || '';
      if ((nm && new RegExp('\\b' + esc(nm) + '\\b', 'i').test(t)) || (ln && new RegExp('\\b' + esc(String(ln).replace(/~+$/, '')) + '\\b', 'i').test(t))) { want = k; label = nm; break; }
    }
    let dir = null;
    if (!want) { const m = /\b(north|south|east|west)(?:ward|wards|ern)?\b/i.exec(t); if (m && going) dir = lc(m[1]); }
    if (dir) {
      const [, dx, dy] = DIRS.find(([d]) => d === dir), h = st.tiles[st.here];
      want = Object.keys(st.tiles).find((k) => st.tiles[k].x === h.x + dx && st.tiles[k].y === h.y + dy) || '';
      label = dir;
    }
    const note = !!CFG.forestEventNote;
    const evHere = note && st.tiles[st.here].event && !st.tiles[st.here].event.spent && !st.tiles[st.here].event.arrived ? st.here : null;
    if (want == null && !going && !FS.pending && !evHere) return '';
    // the event of the room the party sets out for (or of the room it is in, not yet played): the narrator is
    // told it before the story is written; the chip never shows it
    const evText = (k, arrive) => { return ' ' + EVENTMARK + ' ' + tileName(st, k) + (arrive ? ' (as the party arrives)' : '') + ': ' + st.tiles[k].event.text + ']'; };
    if (want && linked(st, st.here, want)) {
      const head = '[Forest: from ' + here + ' a path leads ' + (ex.find((e) => e.to === want) || {}).dir + ' to ' + tileName(st, want) + '.';
      const ev = st.tiles[want].event;
      return note && ev && !ev.spent ? head + evText(want, true) : head + ']';
    }
    const tail = evHere ? evText(evHere, false) : ']';
    if (want != null) return '[Forest: no path leads from ' + here + ' toward ' + label + '; the forest is closed that way and the party stays in ' + here + '. Paths from here: ' + paths + '.' + tail;
    return '[Forest: the party is in ' + here + '. Paths from here: ' + paths + '. There is no other way through.' + tail;
  }
  const forestLineDone = () => { FS.pending = false; };
  const EVENTMARK = 'Event in';
  const FORESTTAG = /\[Forest:\s*([^\]\n]{1,900})\]/g;
  const noEvent = (t) => String(t).replace(new RegExp('\\s*' + EVENTMARK + '\\s[\\s\\S]*$'), '').trim();
  function forestChip(text) {
    const chip = document.createElement('span');
    chip.className = 'ftf-chip ftf-forestchip'; chip.tabIndex = 0; chip.setAttribute('role', 'note');
    text = noEvent(text);                         // the event is for the narrator, not a spoiler on the chip
    chip.setAttribute('aria-label', text);
    const tx = document.createElement('span'); tx.textContent = /^no path/i.test(text) ? w('forestBlocked', 'No path') : w('forestPaths', 'Paths');
    chip.append(tx);
    chip._ftf = { forest: text };
    chip.addEventListener('focus', () => showForestNote(chip, text, noteEl()));
    chip.addEventListener('blur', hideNote);
    return chip;
  }
  function showForestNote(chip, text, tip) {
    tip.textContent = ''; tip.setAttribute('data-kind', 'forest');
    const h = document.createElement('div'); h.className = 'ftf-h'; h.textContent = w('forestNoteTitle', 'The forest\'s paths');
    const d = document.createElement('div'); d.textContent = text;
    tip.append(h, d); tip.style.display = 'block';
    const r = chip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - 300, r.left - 10)) + 'px';
    const above = r.top - tip.offsetHeight - 10;
    tip.style.top = (above > 8 ? above : r.bottom + 10) + 'px';
  }

  // The forest's map, in the window: the rooms known, the ones a path from them leads to (a ?), the paths.
  let forestWin = null;
  const BIOMECOL = { Swamp: '#4f6b4a', Ruins: '#7a7266', Meadow: '#8aa05a', Woodland: '#3f6e3a', Deadwood: '#6b5a44', Blighted: '#6b4a66', Bramblewood: '#7a3f3f', Ancient: '#3f5f6e' };
  async function openForestMap() {
    let at;
    try { at = await T.slots.open('window', { title: w('forestMapTitle', 'The forest') }); } catch (e) { T.log('window: ' + e.message); return; }
    const root = at && document.querySelector(at.selector);
    if (!root) return;
    win = null; root.textContent = '';
    forestWin = document.createElement('div'); forestWin.className = 'ftf-forestmap';
    root.appendChild(forestWin);
    drawForestMap();
  }
  function drawForestMap() {
    if (!forestWin || !forestWin.isConnected) { forestWin = null; return; }
    const st = FS.st, box = forestWin; box.textContent = '';
    const p = document.createElement('p'); p.className = 'ftf-forestnote';
    if (!st || !FS.inside) { p.textContent = w('forestOutside', 'You are not in the forest.'); box.appendChild(p); return; }
    // a room is shown once the party has stood in it (named) or in a room a path from it leads to (a ?)
    const seen = Object.assign({}, st.seen || {}, { [st.here]: 1 }), known = new Set();
    for (const k of Object.keys(seen)) if (st.tiles[k]) { known.add(k); for (const e of exitsOf(st, k)) known.add(e.to); }
    const ks = Array.from(known), xs = ks.map((k) => st.tiles[k].x), ys = ks.map((k) => st.tiles[k].y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), C = 92, pad = 14;
    const Wd = (x1 - x0 + 1) * C + pad * 2, Ht = (y1 - y0 + 1) * C + pad * 2;
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + Wd + ' ' + Ht); svg.setAttribute('width', String(Math.min(Wd, 640)));
    const cx = (k) => pad + (st.tiles[k].x - x0) * C + C / 2, cy = (k) => pad + (y1 - st.tiles[k].y) * C + C / 2;
    const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k of Object.keys(a)) e.setAttribute(k, a[k]); svg.appendChild(e); return e; };
    for (const [a, b] of st.edges) if (known.has(a) && known.has(b) && (seen[a] || seen[b]))
      el('line', { x1: cx(a), y1: cy(a), x2: cx(b), y2: cy(b), class: 'ftf-fpath' });
    for (const k of ks) {
      const t = st.tiles[k], visited = !!seen[k];
      el('rect', { x: cx(k) - C / 2 + 7, y: cy(k) - C / 2 + 7, width: C - 14, height: C - 14, rx: 6, class: 'ftf-froom' + (k === st.here ? ' ftf-fhere' : '') + (visited ? '' : ' ftf-funseen'), fill: visited ? (BIOMECOL[t.biome] || '#3b4a3a') : '#1b221b' });
      const tx = el('text', { x: cx(k), y: cy(k) + 4, class: 'ftf-fname' });
      if (!visited) tx.setAttribute('class', 'ftf-fname ftf-fq');
      tx.textContent = visited ? (t.name.length > 13 ? t.name.slice(0, 12) + '\u2026' : t.name) : '?';
    }
    box.appendChild(svg);
    const ex = exitsOf(st, st.here);
    p.textContent = tileName(st, st.here) + ' \u2014 ' + (ex.length ? w('forestPathsTo', 'paths: ') + ex.map((e) => e.dir + ' to ' + tileName(st, e.to)).join(', ') : w('forestNoPaths', 'no paths lead on.'));
    box.appendChild(p);
    if (FS.note) { const n = document.createElement('p'); n.className = 'ftf-forestnote ftf-forestmsg'; n.textContent = FS.note; box.appendChild(n); }
  }
  function forestRows() {
    const st = FS.st; if (!st || !FS.inside || !st.tiles[st.here]) return [];
    const ex = exitsOf(st, st.here);
    return [{ label: w('rowForest', 'Forest'), value: st.biomes.join(', ') },
      { label: w('rowRoom', 'Room'), value: tileName(st, st.here) },
      { label: w('rowPaths', 'Paths'), value: ex.length ? ex.map((e) => e.dir[0].toUpperCase() + e.dir.slice(1) + ': ' + tileName(st, e.to)).join(' \u00b7 ') : '\u2014' }];
  }

  // ---------------------------------------------------------------- the moments
  VP.define({
    async lobby(ctx) {
      try {
        readConfig(ctx.config);
        try {
          const st = (await T.settings.load()) || {};
          if (typeof st.theme === 'boolean') P.theme = st.theme;
          if (typeof st.plain === 'boolean') P.plain = st.plain;
          if (typeof st.cards === 'boolean') P.cards = st.cards;
          if (typeof st.lobby === 'string') P.lobby = st.lobby;
          if (Array.isArray(st.cardOrder)) P.cardOrder = st.cardOrder;
        } catch (e) { T.log('settings: ' + e.message); }
        T.log('lobby moment #' + (++LB.n) + (LB.on ? ' (look already on)' : ''));
        lobbyOn();
      } catch (e) { T.log('lobby: ' + e.message); }
    },

    async gameStart(ctx) {
      try {
        lobbyOff();
        readConfig(ctx.config);
        S.started = true;
        try {
          const st = (await T.settings.load()) || {};
          if (typeof st.theme === 'boolean') P.theme = st.theme;
          if (typeof st.plain === 'boolean') P.plain = st.plain;
          if (typeof st.cards === 'boolean') P.cards = st.cards;
          if (typeof st.lobby === 'string') P.lobby = st.lobby;
          if (Array.isArray(st.cardOrder)) P.cardOrder = st.cardOrder;
        } catch (e) { T.log('settings: ' + e.message); }
        if (cardsOn()) T.line.hold(true).catch((e) => T.log('hold: ' + e.message));
        // the Cards button: put back every second and a half if Voyage redrew its bar (a few lookups)
        clearInterval(CS.timer); CS.timer = setInterval(() => { try { cardsUI(); } catch (e) { /* next time */ } }, 1500);
        loadFonts();
        try { applyBase(); applyTheme(); } catch (e) { T.log('look: ' + e.message); }
        draw();
        forestTurn().then(draw);                 // in the forest already (a saved game): its rooms, or new ones
      } catch (e) { T.log('gameStart: ' + e.message); }
    },

    async turnEnd(ctx, body) {
      try {
        await look(body);
        setPalette(true);
        woodRefresh(1 + Math.floor(Math.random() * 1e6));       // a new stretch of wood every turn
        try { await spendCards(); await cardsRead(); } catch (e) { T.log('cards: ' + e.message); }
        await forestTurn();                      // the forest: made on the way in, put back on the way out, kept to its paths
        if (wantHold()) T.line.hold(true).catch((e) => T.log('hold: ' + e.message));   // in case Voyage+ let it go
        if (win) win.line.textContent = S.scene === 'dream' ? w('dreamLine', '') : w('campLine', '');
        redrawAll();
        schedule();
      } catch (e) { T.log('turnEnd: ' + e.message); }
    },

    async line(ctx, h) {
      let out = null, played = false;
      try {
        const said = h && h.text != null ? String(h.text) : '';
        const ft = h && h.id != null && said.trim() ? forestLine(said) : '';
        if (ft) { out = said.slice(0, 3990 - ft.length) + ' ' + ft; forestLineDone(); }
        if (h && h.id != null && cardsOn() && CS.ready && said.trim()) {
          const tag = cardTag(CS.ready), base = out || said;
          out = base.slice(0, 3990 - tag.length) + ' ' + tag; played = true;
          const c = CS.ready;
          CS.spent.push({ key: c.key, name: c.name });
          if (CS.spent.filter((x) => x.key === c.key).length >= c.qty) CS.list = CS.list.filter((x) => !sameCard(x, c));
          CS.ready = null; CS.open = false;    // the hand folds away as the action goes
          T.log('line: played ' + c.name);
        }
      } catch (e) { T.log('line: ' + e.message); }
      finally {
        try { if (out) await T.line.release(h.id, out); else await T.line.release(h.id); } catch (e) { T.log('release: ' + e.message); }
      }
      if (played) { fanClose(); cardsUI(); }
      else if (CS.ready) T.log('line: a card was ready but the action was not changed (' + (h && h.id != null ? 'empty text' : 'no id') + ')');
    },

    async panel(ctx, msg) {
      try {
        const b = msg && msg.button;
        if (b === 'camp') await openWindow();
        else if (b === 'look') { await look(null); setPalette(true); woodRefresh(1 + Math.floor(Math.random() * 1e6)); }
        else if (b === 'theme') { P.theme = !P.theme; saveSettings(); if (P.theme) applyTheme(); else removeTheme(); }
        else if (b === 'letters') { setPlain(!P.plain); saveSettings(); }
        else if (b === 'give') await openGiver();
        else if (b === 'forestmap') await openForestMap();
        else if (b === 'cards') { P.cards = !P.cards; saveSettings(); T.line.hold(wantHold()).catch((e) => T.log('hold: ' + e.message)); if (cardsOn()) await cardsRead(); cardsUI(); }
        hideNote();
      } catch (e) { T.log('panel: ' + e.message); }
      return card();
    },

    onEvent(ev) {
      try {
        if (ev && ev.slot === 'window' && ev.closed) { win = null; forestWin = null; }
      } catch (e) { /* nothing to do */ }
    },

    stop() {
      try {
        if (raf) cancelAnimationFrame(raf); raf = 0;
        clearInterval(CS.timer); CS.timer = 0; P.cards = false; cardsUI(); P.cards = true;
        // in character creation, a stop followed at once by a new lobby (as a step changes) keeps the look as it
        // is: the teardown waits a moment, and a lobby in that time cancels it (no flash, the same scene)
        if (LB.on) {
          T.log('stop during character creation: waiting before taking the look off');
          clearTimeout(LB.stopT); LB.stopT = setTimeout(() => { LB.stopT = 0; lobbyOff(); removeTheme(true); }, 1500);
        } else { lobbyOff(); removeTheme(true); }
        win = null;
        S.known = false; S.probed = false;
      } catch (e) { /* closing anyway */ }
    },
  });
})();
