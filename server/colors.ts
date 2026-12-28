const ORDER = "WUBRG";

/** Colours are stored as a bit mask: W=1, U=2, B=4, R=8, G=16. */
export function colorMask(colors: Iterable<string>): number {
  let mask = 0;
  for (const color of colors) {
    const index = ORDER.indexOf(color.toUpperCase());
    if (index >= 0) mask |= 1 << index;
  }
  return mask;
}

const NAMES: Record<string, string> = {
  white: "w", blue: "u", black: "b", red: "r", green: "g", colorless: "", c: "",
  azorius: "wu", dimir: "ub", rakdos: "br", gruul: "rg", selesnya: "gw",
  orzhov: "wb", izzet: "ur", golgari: "bg", boros: "rw", simic: "gu",
  bant: "gwu", esper: "wub", grixis: "ubr", jund: "brg", naya: "rgw",
  abzan: "wbg", jeskai: "urw", sultai: "bgu", mardu: "rwb", temur: "gur",
  silverquill: "wb", prismari: "ur", witherbloom: "bg", lorehold: "rw", quandrix: "gu",
  chaos: "ubrg", aggression: "wbrg", altruism: "wurg", growth: "wubg", artifice: "wubr",
  fivecolor: "wubrg", rainbow: "wubrg", all: "wubrg",
};

/** Understands "wu", "azorius" and "colorless". Returns null if it is not a colour. */
export function parseColors(value: string): number | null {
  const letters = NAMES[value.toLowerCase()] ?? value.toLowerCase();
  return /^[wubrg]*$/.test(letters) ? colorMask(letters) : null;
}
