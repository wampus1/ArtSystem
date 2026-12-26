// Ready-made material ramps for small sprites: four steps each, dark → light, with the contrast
// and hue shift a 16x16 sprite needs (darks lean cool or red, lights lean warm). A material also
// has a FINISH: how light behaves on it (see core/sprite.ts).

export const FINISHES = ["matte", "skin", "metal", "gem", "glass", "wet", "glow", "flat"] as const;
export type Finish = (typeof FINISHES)[number];
/** What the surface is made of: drawn by the light, for forms of about 6 px and more. */
export const SURFACES = ["folds", "fur", "feathers", "scales", "stone", "cracks", "bricks", "wood", "leaves", "rough", "knit", "weave", "straw", "leather", "quilt", "rib", "bark", "hide", "marble", "shingle"] as const;
export type Surface = (typeof SURFACES)[number];
export const RELIEFS = ["round", "slab", "flat", "membrane", "soft", "dent", "planes"] as const;
export type Relief = (typeof RELIEFS)[number];

const M = (hex: string, finish: Finish = "matte") => ({ hex: hex.split(" ").map((h) => "#" + h), finish });

export const MATERIALS: Record<string, { hex: string[]; finish: Finish }> = {
  // metals
  steel: M("39405c 66738f 9fb0c4 e4eef5", "metal"), iron: M("2e3440 505a68 7f8a96 b4bec4", "metal"),
  silver: M("4a4c64 8088a0 bcc6d4 ffffff", "metal"), gold: M("7a3b1c c07a1e f0b632 ffec8a", "metal"),
  copper: M("4e2a26 8c4a30 c97a48 f0b07a", "metal"),
  // gems and glass
  ruby: M("5c0c34 a81444 ec3458 ffa0a0", "gem"), emerald: M("0c4c44 108850 34d070 b4ffb0", "gem"),
  sapphire: M("1c2070 2c48c8 4c90fc b4e4ff", "gem"), diamond: M("2c6c90 4cb4cc 98ecec f0ffff", "gem"),
  amethyst: M("34145c 6a28a4 a858e0 e4b4ff", "gem"), glass: M("3e6484 6ea4bc aed8e0 f0ffff", "glass"),
  // light sources
  fire: M("a01c20 e4501c fca028 fff08c", "glow"), lava: M("6c1420 c8341c fc8c24 ffe070", "glow"),
  magic: M("402490 7c48e0 b890ff f4e8ff", "glow"), light: M("c08430 f0c040 fff090 ffffe0", "glow"),
  // people
  skin: M("8a4a3c c47a58 eeb088 ffdcb8", "skin"), skin_tan: M("5c3028 945038 c88458 ecb484", "skin"),
  skin_dark: M("341c20 5c3028 885038 b47c50", "skin"), hair: M("2c1820 50302a 7c4a30 a8703f"),
  blonde: M("8a5a24 c8913a ecc35c fff0a0"), ginger: M("5c2018 9c3c1c d8682c f8a850"),
  // cloth
  red: M("5a1230 9c2438 d8423c f58458"), blue: M("20245a 2f4a9a 4a80d0 86c4f0"), green: M("153c3a 24684a 48a050 9cd464"),
  purple: M("2e1a50 5a3088 8e50bc cc8ce4"), orange: M("7a2a1c c0501c f08a2c ffc860"), pink: M("7a2450 c04880 f084a8 ffc4d0"),
  yellow: M("8c5a1c d09c24 f8d840 fff8a8"), teal: M("143c50 1c6c74 34a89c 88e4c0"), white: M("6a7090 a4acc4 d8dfe8 ffffff"),
  black: M("14121e 262638 3e4056 62687e"),
  // crafted and natural
  wood: M("3e2420 6b3f2a 9c6638 c9945a"), leather: M("3b1f1f 6a3528 96532f c27e4a"), paper: M("8c6a50 c8a878 f0dcb0 fffbe8"),
  leaf: M("1c4038 2f6e3c 5aa83c a8dc50"), grass: M("2c5a34 468a38 70b840 a8dc58"), dirt: M("3a2428 5e3c34 865a40 ae8058"),
  stone: M("363a4a 585e70 858c98 b4bcc0"), brick: M("4c2030 84383a b45a48 d88a68"), sand: M("8e6242 c4985c e8c884 fbeab4"),
  water: M("1e3470 2c64b4 469ce0 a0e0f8"), ice: M("3c68a0 74acd8 b4e0f0 f4ffff"), snow: M("7088b8 a8c4e0 dcecf8 ffffff"),
  // creatures and food
  bone: M("6a5a58 a89880 dccfae fbf6e0"), slime: M("14584a 28944c 64cc50 c4f47c"), fur: M("40242a 6e4434 9e6c44 cc9c68"),
  fur_grey: M("2c2e40 50546a 7c8298 b0b6c4"), scales: M("143c44 1c6858 409c60 90d070"), meat: M("5c1c28 9c3834 d06850 f0a888"),
  bread: M("6c3420 ac6428 dc9c48 f8d484"), chitin: M("20142c 402448 6c3c64 a4688c"),
};

export const materialNames = () => Object.keys(MATERIALS);

/** Finish implied by a ramp's name: a preset's own, or a preset name inside it ("dark_steel"). */
export function finishFor(ramp: string): Finish {
  if (MATERIALS[ramp]) return MATERIALS[ramp].finish;
  for (const part of ramp.split("_")) if (MATERIALS[part]) return MATERIALS[part].finish;
  if (/metal|armor|blade/.test(ramp)) return "metal";
  if (/crystal|gem|jewel/.test(ramp)) return "gem";
  if (/flame|glow|lamp|spark/.test(ramp)) return "glow";
  return "matte";
}

export const SURFACE_ALIAS: Record<string, string> = { shingles: "shingle", rooftile: "shingle", slate: "shingle", wool: "knit", knitted: "knit", canvas: "weave", linen: "weave", denim: "weave", basket: "weave", woven: "weave", wicker: "straw", plait: "straw", padded: "quilt", quilted: "quilt", ribbed: "rib", corduroy: "rib", brick: "bricks", cloth: "folds", fabric: "folds", fold: "folds", hair: "fur", feather: "feathers", scale: "scales", rock: "stone", crack: "cracks", grain: "wood", leaf: "leaves", foliage: "leaves", noise: "rough", plate: "slab", box: "slab", shiny: "metal", slime: "wet", crystal: "gem" };

/** "wet:scales" → finish and surface. */
export function surfaceOf(s?: string): { finish?: Finish; surface?: Surface } {
  const out: { finish?: Finish; surface?: Surface } = {};
  for (const t0 of (s ?? "").split(":")) { const t = SURFACE_ALIAS[t0] ?? t0; if ((FINISHES as readonly string[]).includes(t)) out.finish = t as Finish; else if ((SURFACES as readonly string[]).includes(t)) out.surface = t as Surface; }
  return out;
}
