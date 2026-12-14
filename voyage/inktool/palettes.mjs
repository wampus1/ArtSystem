// inktool/palettes.mjs: the scene palettes, and paint() to fill an SVG's colour tokens.
// The palettes: one hue a scene, ramped dark (v0) to light (v4), an outline ink (k), one accent (acc),
// and the story's letter colour (text). The module reads these from art.json too.
export const PALETTES = {
  night: { k: '#03080b', v0: '#071319', v1: '#0e2930', v2: '#1f4b53', v3: '#3f7672', v4: '#a2cdc2', acc: '#a6e22e', text: '#dbe9e5' },
  day:   { k: '#07050a', v0: '#120e18', v1: '#29233a', v2: '#4a4359', v3: '#7f778d', v4: '#ddd8e3', acc: '#ff4f8b', text: '#eeebf0' },
  dusk:  { k: '#080305', v0: '#170a0e', v1: '#33161e', v2: '#5c2d36', v3: '#93605c', v4: '#e3b9a8', acc: '#ff5a3c', text: '#f0dcd4' },
  dream: { k: '#06030c', v0: '#10081e', v1: '#251545', v2: '#412c6e', v3: '#7360a8', v4: '#d6c6f3', acc: '#e7c2ff', text: '#e9e0f8' },
  camp:  { k: '#070402', v0: '#160d06', v1: '#2f1c0e', v2: '#573619', v3: '#8f6234', v4: '#eccb96', acc: '#ffb347', text: '#f2e4cc' },
};
// The wood behind the screen has palettes of its own: one per kind of scene, each a hue apart from the
// screen's palette, so the panels stand off the trees and still belong with them (teal panels on a blue
// night wood, rose panels on an amber dusk wood). Low saturation, and darker than the panels.
// [hue, saturation, which screen palette it sits under]
const WOOD_HUES = {
  day:     [140, 0.20, 'day'],      // sage green under the violet-grey day panels
  night:   [218, 0.34, 'night'],    // deep blue under the teal night panels
  hunted:  [248, 0.30, 'night'],    // cold indigo when something is hunting
  wounded: [345, 0.30, 'night'],    // wine-dark when the creature is badly hurt
  dusk:    [28, 0.36, 'dusk'],      // amber-brown under the rose dusk panels
  mist:    [204, 0.12, 'dusk'],     // grey-blue fog and rain
  dream:   [226, 0.42, 'dream'],    // ink-blue under the violet dream panels
  camp:    [70, 0.30, 'camp'],      // dark olive round the fire, under the brown camp panels
  village: [105, 0.28, 'camp'],     // moss green at the village
};
const hsl = (h, s, l) => {
  const f = (n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + f(0) + f(8) + f(4);
};
export const WOODS = Object.fromEntries(Object.entries(WOOD_HUES).map(([k, [h, s, ui]]) => [k, {
  k: hsl(h, s, 0.03), v0: hsl(h, s, 0.07), v1: hsl(h, s, 0.13), v2: hsl(h, s * 0.95, 0.24), v3: hsl(h, s * 0.8, 0.38), v4: hsl(h, s * 0.5, 0.72),
  acc: PALETTES[ui].acc, text: PALETTES[ui].text, ui,
}]));
export const paint = (svg, p) => svg.replace(/\{\{(\w+)\}\}/g, (m, k) => p[k] || m);
