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
export const paint = (svg, p) => svg.replace(/\{\{(\w+)\}\}/g, (m, k) => p[k] || m);
