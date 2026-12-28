/** Lower case, without accents or punctuation, so "Lim-Dûl's" matches "lim duls". */
export function normalizeName(name: string): string {
  return name
    .normalize("NFD").replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/['’",.!?:]/g, "")
    .replace(/[^\p{L}\p{N}/]+/gu, " ")
    .trim();
}

/** Plain lower-case text for searching. Minus signs and curly quotes become typeable. */
export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/−/g, "-");
}

export const withoutReminders = (text: string) => text.replace(/ ?\([^)]*\)/g, "");

const SELF = /\bthis (creature|artifact|enchantment|land|card|spell|aura|equipment|vehicle|planeswalker|battle|class|saga|case|permanent|token|spacecraft)\b/g;

/** Replaces a card's references to itself with "~". Expects normalized text. */
export function withTilde(name: string, text: string): string {
  let result = text;
  for (const face of normalizeText(name).split(" // ")) {
    result = result.replaceAll(face, "~");
    const short = face.split(/,| the | of /)[0]!;
    if (short.length > 2 && short !== face) result = result.replaceAll(new RegExp(`\\b${escape(short)}\\b`, "g"), "~");
  }
  return result.replace(SELF, "~");
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
