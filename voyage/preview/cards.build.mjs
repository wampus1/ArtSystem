// Builds preview/cards.html: the card design board, with the card art drawn by voyage/inktool/cards.mjs
// and the frame and fonts the module ships. A design board only: the cards are not in the module yet.
// Run: node voyage/preview/cards.build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cards } from '../inktool/cards.mjs';
import { frame, divider } from '../inktool/art.mjs';
import { PALETTES, WOODS } from '../inktool/palettes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fonts = JSON.parse(readFileSync(join(here, '..', 'wampus1.forestAmbience', 'fonts.json'), 'utf8'));
const ART = { ...cards(), frame: frame(), divider: divider() };
const face = (name, b64, extra = '') => "@font-face{font-family:'" + name + "';src:url(data:font/woff2;base64," + b64 + ") format('woff2');" + extra + '}';
const FONTS = face('FTF Fell', fonts.fell) + face('FTF Fell', fonts.fellItalic, 'font-style:italic;') + face('FTF Fell SC', fonts.fellSC) + face('FTF Hand', fonts.hand, 'font-weight:400 700;');
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>From The Forest: cards</title>
<style>
${FONTS}
:root { color-scheme: dark; --story: 'FTF Fell', Georgia, serif; --letters: 'FTF Fell SC', 'FTF Fell', Georgia, serif; --hand: 'FTF Hand', cursive; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--w0); color: var(--text); font: 17px/1.5 var(--story); transition: background .6s; }
main { max-width: 1120px; margin: 0 auto; padding: 30px 24px 80px; }
h1 { font: 38px/1.1 var(--letters); margin: 0 0 6px; color: var(--v4); }
h2 { font: 26px var(--letters); color: var(--v4); margin: 52px 0 8px; padding-top: 26px; position: relative; }
h2::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 14px; background: var(--divider) center / auto 14px repeat-x; opacity: .8; }
h2 small { font: 15px var(--hand); color: var(--acc); margin-left: 10px; }
.lede, p.note { color: color-mix(in srgb, var(--text) 72%, var(--v2)); max-width: 780px; }
.row { display: flex; gap: 26px; flex-wrap: wrap; align-items: flex-start; margin-top: 16px; }
kbd { font: 13px var(--story); background: var(--v1); border: 1px solid var(--v3); border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; }
.pals { position: sticky; top: 0; z-index: 20; display: flex; gap: 6px; align-items: center; padding: 8px 0; background: color-mix(in srgb, var(--w0) 88%, transparent); backdrop-filter: blur(4px); font: 16px var(--hand); }
.pals button { font: 15px var(--letters); color: var(--text); background: var(--v1); border: 1px solid var(--v3); border-radius: 14px; padding: 2px 12px; cursor: pointer; }
.pals button.on { background: var(--v4); color: var(--k); border-color: var(--v4); }

/* ---------- the card ---------- */
.card { --mx: 50%; --my: 50%; --rx: 0deg; --ry: 0deg;
  position: relative; width: 168px; height: 252px; flex: none; user-select: none; cursor: pointer;
  border: 13px solid transparent; border-image: var(--frame) 32 / 18px / 3px round;
  background: linear-gradient(180deg, var(--v1), var(--v0)) padding-box;
  transform: perspective(700px) rotateX(var(--rx)) rotateY(var(--ry)); transition: transform .25s, translate .25s, filter .25s;
  filter: drop-shadow(0 10px 14px #000a); }
.card .name { position: absolute; top: 2px; left: 22px; right: 22px; text-align: center; font: 15px/1.05 var(--letters); color: var(--v4); height: 32px; display: grid; place-items: center; }
.card .suit { position: absolute; top: 4px; left: -2px; width: 24px; height: 24px; }
.card .cost { position: absolute; top: 4px; right: -2px; display: flex; flex-direction: column; gap: 0; }
.card .cost img { width: 18px; height: 18px; margin-bottom: -4px; }
.card .art { position: absolute; top: 36px; left: 0; right: 0; height: 89px; display: block; width: 100%;
  box-shadow: 0 0 0 2px var(--k), 0 0 0 3px color-mix(in srgb, var(--v3) 60%, transparent); }
.card .rules { position: absolute; top: 132px; left: 0; right: 0; bottom: 26px; display: flex; flex-direction: column; justify-content: center; gap: 6px; }
.card .boon, .card .bane { font: 13px/1.12 var(--story); display: flex; gap: 5px; align-items: flex-start; color: var(--text); }
.card .bane { color: color-mix(in srgb, var(--text) 70%, var(--acc)); }
.card .rules img { flex: none; width: 17px; height: 17px; margin-top: -1px; }
.card .flav { position: absolute; bottom: 0; left: 0; right: 0; font: 14px/1.05 var(--hand); color: var(--v3); text-align: center; }
.card .shine { position: absolute; inset: -13px; pointer-events: none; opacity: 0; transition: opacity .25s; mix-blend-mode: soft-light;
  background: radial-gradient(circle at var(--mx) var(--my), color-mix(in srgb, var(--acc) 70%, #fff) 0%, transparent 48%); }
.card:hover .shine, .card.sel .shine { opacity: .9; }
.card.scar { background: linear-gradient(180deg, color-mix(in srgb, var(--v1) 60%, #2a0a12), var(--k)) padding-box; }
.card.scar .art { filter: saturate(.4) contrast(1.1); }
.card.scar .name { color: color-mix(in srgb, var(--v4) 70%, var(--acc)); }
.card.back { padding: 0; } .card.back img { width: 100%; height: 100%; display: block; }

/* anatomy */
.anat { position: relative; width: 560px; height: 290px; }
.anat .card { position: absolute; left: 196px; top: 14px; cursor: default; }
.callout { position: absolute; font: 15px/1.3 var(--story); color: color-mix(in srgb, var(--text) 70%, var(--v2)); width: 170px; }
.callout::after { content: ''; position: absolute; top: 10px; height: 1px; background: var(--v3); width: 26px; }
.callout.l { text-align: right; } .callout.l::after { right: -32px; } .callout.r::after { left: -32px; }
.callout b { color: var(--v4); display: block; font: 17px var(--letters); }

/* ---------- A: the hand, in the window place ---------- */
.vwin { width: 560px; max-width: 100%; border: 13px solid transparent; border-image: var(--frame) 32 / 22px / 0 round; background: var(--v0) padding-box; }
.vwin .head { display: flex; justify-content: space-between; align-items: center; padding: 4px 6px 8px; font: 19px var(--letters); color: var(--v4); }
.btn { font: 16px var(--letters); color: var(--text); background: var(--v1); border: 1px solid var(--v3); border-radius: 16px; padding: 3px 14px; cursor: pointer; }
.btn:hover { border-color: var(--v4); }
.btn.gold { background: var(--v4); color: var(--k); border-color: var(--v4); } .btn:disabled { opacity: .4; cursor: default; }
.handwrap { position: relative; height: 340px; overflow: hidden; background: radial-gradient(420px 220px at 50% 112%, color-mix(in srgb, var(--acc) 22%, var(--v1)), var(--v0) 72%); }
.said { position: absolute; top: 10px; left: 14px; right: 14px; font: italic 17px/1.35 var(--story); color: var(--text); }
.said .tag { font: 15px var(--letters); font-style: normal; color: var(--k); background: var(--v4); border-radius: 9px; padding: 0 7px; }
.timer { position: absolute; top: 62px; left: 14px; right: 14px; height: 3px; background: color-mix(in srgb, var(--v3) 30%, transparent); border-radius: 2px; overflow: hidden; }
.timer i { display: block; height: 100%; width: 100%; background: var(--acc); transform-origin: left; animation: tick 60s linear forwards; }
@keyframes tick { to { transform: scaleX(0); } }
.hand { position: absolute; left: 0; right: 0; bottom: -46px; height: 270px; }
.hand .card { position: absolute; left: 50%; bottom: 0; transform-origin: 50% 140%; translate: calc(-50% + var(--x)) var(--y); rotate: var(--r); }
.hand .card:hover { translate: calc(-50% + var(--x)) calc(var(--y) - 34px); z-index: 5; }
.hand .card.sel { translate: calc(-50% + var(--x)) calc(var(--y) - 56px); z-index: 6; filter: drop-shadow(0 0 10px var(--acc)) drop-shadow(0 14px 16px #000); }
.hand .card .key { position: absolute; bottom: -34px; left: 50%; translate: -50%; font: 15px var(--letters); color: var(--v3); }
.hand .card.fly { transition: translate .5s ease-in, opacity .5s; translate: calc(-50% + var(--x)) -300px; opacity: 0; }
.ctrls { display: flex; gap: 8px; align-items: center; padding: 10px 6px 2px; }
.piles { margin-left: auto; font: 15px var(--hand); color: var(--v3); display: flex; gap: 12px; }

/* ---------- B: a Cards tab beside Abilities, Skills and Items ---------- */
.dock { width: 760px; max-width: 100%; border: 13px solid transparent; border-image: var(--frame) 32 / 22px / 0 round; background: var(--v0) padding-box; }
.tabs { display: flex; gap: 6px; padding: 2px 4px 8px; }
.tabs button { font: 16px var(--letters); color: var(--text); background: transparent; border: 1px solid transparent; border-radius: 14px; padding: 2px 12px; cursor: pointer; }
.tabs button.on { background: var(--v1); border-color: var(--v3); color: var(--v4); }
.tabs .n { font: 14px var(--hand); color: var(--acc); margin-left: 4px; }
.mini { display: flex; gap: 10px; padding: 4px 4px 6px; overflow: hidden; }
.mini .card { width: 118px; height: 177px; border-width: 10px; border-image-width: 14px; }
.mini .card .name { font-size: 12px; height: 24px; top: 0; left: 14px; right: 14px; }
.mini .card .suit { width: 18px; height: 18px; top: 2px; }
.mini .card .cost img { width: 13px; height: 13px; }
.mini .card .art { top: 26px; height: 61px; }
.mini .card .rules { top: 92px; bottom: 4px; gap: 4px; }
.mini .card .boon, .mini .card .bane { font-size: 10.5px; }
.mini .card .rules img { width: 13px; height: 13px; }
.mini .card .flav { display: none; }
.mini .card:hover { translate: 0 -6px; }
.mini .card.ready { filter: drop-shadow(0 0 8px var(--acc)); translate: 0 -8px; }
.readied { font: 16px var(--hand); color: var(--acc); padding: 0 6px 4px; min-height: 26px; }
.inputmock { display: flex; gap: 8px; align-items: center; padding: 6px; border-top: 1px solid color-mix(in srgb, var(--v3) 40%, transparent); }
.inputmock span { flex: 1; font: italic 16px var(--story); color: var(--v3); }
.inputmock i { width: 30px; height: 30px; border-radius: 50%; background: var(--v4); display: grid; place-items: center; color: var(--k); font-style: normal; }
.chip { font: 14px var(--letters); color: var(--k); background: var(--acc); border-radius: 9px; padding: 0 8px; margin-right: 6px; }

/* morale */
.moral { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 14px; }
.moral > div { border: 11px solid transparent; border-image: var(--frame) 32 / 16px / 0 round; background: var(--v0) padding-box; padding: 2px 4px; font: 15px/1.4 var(--story); color: color-mix(in srgb, var(--text) 80%, var(--v2)); }
.moral b { display: block; font: 18px var(--letters); color: var(--v4); margin-bottom: 4px; }
.slots { display: flex; gap: 4px; margin: 6px 0; } .slots i { width: 14px; height: 20px; border-radius: 3px; background: var(--v4); } .slots i.off { background: var(--v1); box-shadow: inset 0 0 0 1px var(--v3); }
</style>
</head>
<body>
<main>
  <div class="pals" id="pals">Scene:</div>
  <h1>Cards in From The Forest</h1>
  <p class="lede">Design board, redrawn in the inked style of the game screen. The art is drawn by the art tool (<code>inktool/cards.mjs</code>) in the scene's colours,
    so a card played at dusk wears dusk, as the panels do. Each card lays a <b>boon</b> (the sprout) and a <b>cost</b> (the thorn) on an action, and both happen.
    Switch the scene above to see every palette. The cards are not in the module yet.</p>

  <h2>Anatomy</h2>
  <div class="row">
    <div class="anat" id="anat">
      <div class="callout l" style="left:0;top:10px"><b>Suit</b>its mark, top left: claw (force), leaf (stealth), flame (light and courage), knotted roots (kin), stitches (scar).</div>
      <div class="callout l" style="left:0;top:140px"><b>The picture</b>one subject in pale ink, one touch of the accent.</div>
      <div class="callout l" style="left:0;top:204px"><b>Boon</b>what the card gives this action. It goes into the line as a tag.</div>
      <div class="callout r" style="left:390px;top:10px"><b>Morale cost</b>thorns, top right: playing it spends morale. Free cards have none.</div>
      <div class="callout r" style="left:390px;top:96px"><b>Name</b>short, so it reads in the tag: <code>[Card: Kindle …]</code></div>
      <div class="callout r" style="left:390px;top:180px"><b>Cost</b>always told in the story this turn, by the world's narrator rule.</div>
    </div>
  </div>
  <div class="row" id="suits"></div>

  <h2>A. The hand <small>window place</small></h2>
  <p class="note">The player sends an action. The module holds it (<code>line.hold</code>, then <code>line.keep</code> for up to a minute) and fans the hand
    out in its window. Click a card, or press <kbd>1</kbd> to <kbd>4</kbd>, to raise it. <kbd>Enter</kbd> or <b>Play</b> lays it on the action: the card flies up into
    the line as a tag and the action goes out. <b>No card</b>, <kbd>Esc</kbd>, closing the window, or the timer running out all send the action unchanged.</p>
  <div class="vwin">
    <div class="head"><span>Your hand</span><button class="btn" id="closeA">Close</button></div>
    <div class="handwrap" id="handwrap">
      <div class="said" id="said"></div>
      <div class="timer"><i id="timer"></i></div>
      <div class="hand" id="hand"></div>
    </div>
    <div class="ctrls">
      <button class="btn gold" id="play" disabled>Play card</button>
      <button class="btn" id="none">No card</button>
      <button class="btn" id="redeal">Deal again</button>
      <span class="piles"><span id="deckN">Deck 14</span><span id="discN">Discard 0</span></span>
    </div>
  </div>

  <h2>B. A Cards tab <small>beside Abilities, Skills and Items</small></h2>
  <p class="note">The strip above the bar is gone, so the satchel goes with it. Instead, the hand sits in Voyage's own tab row as a fourth tab, <b>Cards</b>. Click a card to <b>ready</b> it: the next
    action you send goes out with that card, with no window and no wait. This is the fast way for players who know their deck. (A Cards tab means adding a tab to Voyage's page; if the
    Voyage+ team would rather not, the same row can open from a small button in the module's bar place instead.)</p>
  <div class="dock">
    <div class="tabs" id="tabs"><button>Abilities</button><button>Skills</button><button>Items</button><button class="on">Cards<span class="n" id="tabN">4</span></button></div>
    <div class="mini" id="mini"></div>
    <div class="readied" id="ready"></div>
    <div class="inputmock"><span id="inp"></span><i>&rarr;</i></div>
  </div>

  <h2>Morale sets the hand</h2>
  <div class="moral" id="moral"></div>

  <h2>Ideas the deck can carry</h2>
  <p class="note"><b>Scar cards</b> are dealt into your deck when something terrible happens: an ally falls, or morale breaks. They take a slot in your hand. Played, they give a small boon at a large cost.
    The only way to remove one is at camp, by <i>sharing the memory</i> behind it, which ties the deck to the campfire scenes. <b>Kin cards</b> (roots) can be
    laid on another player's action in a game with friends, through the party chat. <b>Found cards</b> come from the forest: a quest or a trigger names one, and the module adds it to your deck.</p>
</main>

<script>
const PALETTES = ${safe(JSON.stringify(PALETTES))};
const WOODS = ${safe(JSON.stringify(WOODS))};
const ART = ${safe(JSON.stringify(ART))};
// which wood each screen palette sits on, on this board
const SCENES = [['night', 'night'], ['day', 'day'], ['dusk', 'dusk'], ['dream', 'dream'], ['camp', 'camp']];
const paint = (svg, p) => svg.replace(/\\{\\{(\\w+)\\}\\}/g, (m, k) => p[k] || m);
const url = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
let P = PALETTES.night;
const pic = (svg) => url(paint(svg, P));

const DECK = [
  { id: 'lunge', name: 'Reckless Lunge', suit: 'fang', cost: 0, boon: 'Strong push on a physical action', bane: 'Guard open: the next hit lands harder', flav: 'Small does not mean slow.' },
  { id: 'unseen', name: 'Small & Unseen', suit: 'leaf', cost: 0, boon: 'Stealth or escape almost always works', bane: 'Slow: you lose the initiative', flav: 'Be the leaf. Be nothing.' },
  { id: 'courage', name: 'Borrowed Courage', suit: 'ember', cost: 1, boon: '+2 to this check', bane: '−1 morale after the scene', flav: 'Paid back later, with interest.' },
  { id: 'others', name: 'For the Others', suit: 'root', cost: 1, boon: 'An ally gets the benefit of your action', bane: 'You take the risk in their place', flav: 'Roots hold each other up.' },
  { id: 'forager', name: "Forager's Eye", suit: 'leaf', cost: 0, boon: 'Find food or material in passing', bane: 'You make noise: danger +1 this turn', flav: 'The forest feeds the patient.' },
  { id: 'playdead', name: 'Play Dead', suit: 'leaf', cost: 0, boon: 'Predators lose interest', bane: 'You cannot act next turn', flav: 'Hold your breath. Longer.' },
  { id: 'kindle', name: 'Kindle', suit: 'ember', cost: 1, boon: 'Light: fireflies, spark, glowmoss', bane: 'The light carries. Something sees it.', flav: 'Every flame is a beacon.' },
  { id: 'wound', name: 'Old Wound', suit: 'scar', cost: 2, boon: 'A memory drives you: +1', bane: 'If you are hit, the bleeding returns', flav: 'Share it at camp to let it heal.' },
];
const $ = (id) => document.getElementById(id);
function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function img(svg, cls) { const i = el('img', cls); i.dataset.svg = svg; i.src = pic(svg); i.alt = ''; return i; }
function cardEl(c) {
  const d = el('div', 'card' + (c.suit === 'scar' ? ' scar' : ''));
  d.title = c.name + '\\n+ ' + c.boon + '\\n− ' + c.bane;
  const cost = el('div', 'cost'); for (let i = 0; i < c.cost; i++) cost.appendChild(img(ART.marks.cost));
  const boon = el('div', 'boon'); boon.append(img(ART.marks.boon), el('span', '', c.boon));
  const bane = el('div', 'bane'); bane.append(img(ART.marks.cost), el('span', '', c.bane));
  const rules = el('div', 'rules'); rules.append(boon, bane);
  d.append(img(ART.marks[c.suit], 'suit'), cost, el('div', 'name', c.name), img(ART.vignettes[c.id], 'art'), rules, el('div', 'flav', c.flav), el('div', 'shine'));
  d.addEventListener('pointermove', (e) => {
    const r = d.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    d.style.setProperty('--ry', ((x - 0.5) * 16) + 'deg'); d.style.setProperty('--rx', ((0.5 - y) * 12) + 'deg');
    d.style.setProperty('--mx', x * 100 + '%'); d.style.setProperty('--my', y * 100 + '%');
  });
  d.addEventListener('pointerleave', () => { d.style.setProperty('--rx', '0deg'); d.style.setProperty('--ry', '0deg'); });
  return d;
}
function backEl() { const b = el('div', 'card back'); b.title = 'The back of every card'; b.appendChild(img(ART.back)); return b; }

// the scene switcher: repaints the page and every picture in it
function setScene(name, wood) {
  P = PALETTES[name]; const w = WOODS[wood], s = document.documentElement.style;
  for (const k of ['k', 'v0', 'v1', 'v2', 'v3', 'v4', 'acc', 'text']) s.setProperty('--' + k, P[k]);
  s.setProperty('--w0', w.v0);
  s.setProperty('--frame', 'url("' + pic(ART.frame) + '")');
  s.setProperty('--divider', 'url("' + pic(ART.divider) + '")');
  document.querySelectorAll('img[data-svg]').forEach((i) => { i.src = pic(i.dataset.svg); });
  document.querySelectorAll('.pals button').forEach((b) => b.classList.toggle('on', b.dataset.p === name));
}
for (const [name, wood] of SCENES) { const b = el('button', '', name); b.dataset.p = name; b.onclick = () => setScene(name, wood); $('pals').appendChild(b); }

// anatomy and the suits
$('anat').appendChild(cardEl(DECK[6]));
for (const c of [DECK[0], DECK[1], DECK[3], DECK[7]]) $('suits').appendChild(cardEl(c));
$('suits').appendChild(backEl());

// ---------- A: the hand ----------
let hand = [], sel = -1, deck = 14, disc = 0;
const ACTION = '“I leap from the root onto the beetle\\'s back.”';
function deal() {
  hand = DECK.slice().sort(() => Math.random() - 0.5).slice(0, 4); sel = -1; $('play').disabled = true;
  $('said').textContent = ACTION;
  const t = $('timer'); t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  drawHand(); drawMini();
}
function drawHand() {
  const h = $('hand'); h.textContent = '';
  const n = hand.length;
  hand.forEach((c, i) => {
    const d = cardEl(c), k = i - (n - 1) / 2;
    d.style.setProperty('--x', (k * 88) + 'px'); d.style.setProperty('--y', (Math.abs(k) * 12) + 'px'); d.style.setProperty('--r', (k * 6) + 'deg');
    d.appendChild(el('div', 'key', String(i + 1)));
    if (i === sel) d.classList.add('sel');
    d.addEventListener('click', () => pick(i));
    d.addEventListener('dblclick', () => { pick(i); play(); });
    h.appendChild(d);
  });
}
function pick(i) { sel = sel === i ? -1 : i; $('play').disabled = sel < 0; drawHand(); }
function play() {
  if (sel < 0) return;
  const c = hand[sel]; $('hand').children[sel].classList.add('fly');
  setTimeout(() => {
    const said = $('said'); said.textContent = ACTION + ' ';
    said.appendChild(el('span', 'tag', 'Card: ' + c.name));
    hand.splice(sel, 1); sel = -1; disc++; deck = Math.max(0, deck - 1);
    $('discN').textContent = 'Discard ' + disc; $('deckN').textContent = 'Deck ' + deck; $('play').disabled = true;
    drawHand(); drawMini();
  }, 520);
}
$('play').onclick = play;
$('none').onclick = () => { sel = -1; $('said').textContent = ACTION + '  (sent unchanged)'; drawHand(); };
$('redeal').onclick = deal; $('closeA').onclick = () => $('none').onclick();
document.addEventListener('keydown', (e) => {
  if (/^[1-5]$/.test(e.key) && hand[e.key - 1]) pick(e.key - 1);
  else if (e.key === 'Enter') play();
  else if (e.key === 'Escape') $('none').onclick();
});

// ---------- B: the Cards tab ----------
let ready = null;
function drawMini() {
  const m = $('mini'); m.textContent = '';
  for (const c of hand) {
    const d = cardEl(c); if (ready === c) d.classList.add('ready');
    d.onclick = () => { ready = ready === c ? null : c; drawMini(); };
    m.appendChild(d);
  }
  $('tabN').textContent = hand.length;
  $('ready').textContent = ready ? 'Readied: ' + ready.name + '. It goes out with your next action.' : 'Click a card to ready it.';
  const inp = $('inp'); inp.textContent = '';
  if (ready) inp.appendChild(el('span', 'chip', ready.name));
  inp.appendChild(document.createTextNode('What do you do?'));
}

// ---------- morale tiers ----------
for (const [name, n, txt] of [['Steadfast  8–10', 5, 'Five cards. Flame cards cost one thorn less.'], ['Wary  4–7', 4, 'Four cards. The usual hand.'],
  ['Shaken  1–3', 3, 'Three cards, and a Scar card may be dealt in. Claw cards cost one thorn more.'], ['Broken  0', 2, 'Two cards, Leaf only: your creature acts only to hide or flee.']]) {
  const d = el('div'); d.appendChild(el('b', '', name));
  const s = el('div', 'slots'); for (let i = 0; i < 5; i++) s.appendChild(el('i', i < n ? '' : 'off')); d.appendChild(s);
  d.appendChild(el('span', '', txt)); $('moral').appendChild(d);
}

setScene('night', 'night');
deal();
</script>
</body>
</html>
`;
writeFileSync(join(here, 'cards.html'), page);
console.log('wrote preview/cards.html (' + (page.length / 1024).toFixed(0) + ' KB)');
