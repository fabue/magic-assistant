import { DatabaseSync } from "node:sqlite";
import { withTilde } from "./text.ts";

/** Raise this when the tables change. Older databases are then downloaded again. */
export const SCHEMA_VERSION = "4";

/** The cards that the site is about. Use it inside "IN (…)". */
export const COMMANDER_CARDS = `SELECT card FROM legalities WHERE format = 'commander' AND status = 'legal'
  INTERSECT SELECT card FROM prints WHERE extra = 0`;

const SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;

CREATE TABLE cards (
  id INTEGER PRIMARY KEY,
  card_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_search TEXT NOT NULL,
  face_names TEXT NOT NULL,
  mana_cost TEXT NOT NULL,
  mv REAL NOT NULL,
  type_line TEXT NOT NULL,
  type_search TEXT NOT NULL,
  front_type TEXT NOT NULL,
  text_search TEXT NOT NULL,
  full_text_search TEXT NOT NULL,
  power REAL, toughness REAL, loyalty REAL, colors INTEGER NOT NULL,
  /* The same values for the second face, if there is one. */
  power_back REAL, toughness_back REAL, loyalty_back REAL, colors_back INTEGER,
  vanilla INTEGER NOT NULL,
  color_identity INTEGER NOT NULL,
  produces INTEGER NOT NULL,
  produces_colorless INTEGER NOT NULL,
  keywords TEXT NOT NULL,
  layout TEXT NOT NULL,
  edhrec_rank INTEGER,
  reserved INTEGER NOT NULL,
  game_changer INTEGER NOT NULL,
  faces TEXT NOT NULL,
  min_eur REAL
);

CREATE TABLE prints (
  id INTEGER PRIMARY KEY,
  print_id TEXT NOT NULL UNIQUE,
  card INTEGER NOT NULL REFERENCES cards(id),
  preference INTEGER NOT NULL,
  set_code TEXT NOT NULL,
  set_name TEXT NOT NULL,
  set_type TEXT NOT NULL,
  number TEXT NOT NULL,
  rarity INTEGER NOT NULL,
  released TEXT NOT NULL,
  artist TEXT NOT NULL,
  artist_search TEXT NOT NULL,
  flavor_search TEXT NOT NULL,
  lang TEXT NOT NULL,
  games TEXT NOT NULL,
  finishes TEXT NOT NULL,
  extra INTEGER NOT NULL,
  funny INTEGER NOT NULL,
  digital INTEGER NOT NULL,
  promo INTEGER NOT NULL,
  reprint INTEGER NOT NULL,
  full_art INTEGER NOT NULL,
  border TEXT NOT NULL,
  frame TEXT NOT NULL,
  eur REAL, eur_foil REAL, usd REAL, usd_foil REAL,
  cardmarket_url TEXT,
  source_url TEXT,
  images TEXT NOT NULL
);

CREATE TABLE legalities (
  format TEXT NOT NULL, status TEXT NOT NULL, card INTEGER NOT NULL REFERENCES cards(id),
  PRIMARY KEY (format, status, card)
) WITHOUT ROWID;

CREATE TABLE tags (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, label TEXT NOT NULL,
  description TEXT, cards INTEGER NOT NULL,
  /* The most popular cards with this tag, as a JSON list of cards.id. */
  examples TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE tag_parents (
  tag INTEGER NOT NULL REFERENCES tags(id), parent INTEGER NOT NULL REFERENCES tags(id),
  PRIMARY KEY (tag, parent)
) WITHOUT ROWID;
CREATE TABLE tag_names (name TEXT PRIMARY KEY, tag INTEGER NOT NULL REFERENCES tags(id)) WITHOUT ROWID;
/* "direct" is 0 if the card only has the tag through one of its child tags. */
CREATE TABLE card_tags (
  tag INTEGER NOT NULL REFERENCES tags(id), card INTEGER NOT NULL REFERENCES cards(id),
  direct INTEGER NOT NULL, PRIMARY KEY (tag, card)
) WITHOUT ROWID;

/* Cards that mention a theme. "relies" is 1 if they also need a deck built around it. */
CREATE TABLE card_themes (
  theme TEXT NOT NULL, card INTEGER NOT NULL REFERENCES cards(id), relies INTEGER NOT NULL,
  PRIMARY KEY (theme, card)
) WITHOUT ROWID;

CREATE TABLE rulings (card INTEGER NOT NULL REFERENCES cards(id), date TEXT NOT NULL, text TEXT NOT NULL);
`;

/** Added after the import, because filling a table without indexes is faster. */
export const INDEXES = `
CREATE INDEX prints_by_card ON prints(card);
CREATE INDEX prints_by_set ON prints(set_code);
CREATE INDEX tags_by_parent ON tag_parents(parent);
CREATE INDEX tags_by_card ON card_tags(card);
CREATE INDEX legalities_by_card ON legalities(card);
CREATE INDEX rulings_by_card ON rulings(card);
`;

export function createDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  // Safe because an interrupted import is thrown away, never used.
  db.exec("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;");
  db.exec(SCHEMA);
  return prepare(db);
}

export function openDatabase(path: string): DatabaseSync {
  return prepare(new DatabaseSync(path, { readOnly: true }));
}

function prepare(db: DatabaseSync): DatabaseSync {
  const patterns = new Map<string, RegExp>();
  db.function("matches", { deterministic: true }, (pattern, text) => {
    let regex = patterns.get(String(pattern));
    if (!regex) {
      if (patterns.size > 100) patterns.clear();
      regex = new RegExp(String(pattern), "im");
      patterns.set(String(pattern), regex);
    }
    return regex.test(String(text)) ? 1 : 0;
  });
  db.function("tilde", { deterministic: true }, (name, text) => withTilde(String(name), String(text)));
  db.function("mana_compare", { deterministic: true }, (cost, wanted) => compareMana(String(cost), String(wanted)));
  db.function("devotion", { deterministic: true }, (cost, colors) => countDevotion(String(cost), String(colors)));
  return db;
}

/** Counts the mana symbols of any of the colours. Only the front of a card counts. */
function countDevotion(cost: string, colors: string): number {
  const symbol = new RegExp(`\\{[^}]*[${colors}][^}]*\\}`, "gi");
  return cost.split(" // ")[0]!.match(symbol)?.length ?? 0;
}

/** Splits "{2}{W}" or "2w" into counts per symbol. Returns null if it is not a mana cost. */
export function parseMana(text: string): Map<string, number> | null {
  const symbols = new Map<string, number>();
  const rest = text.toUpperCase().replace(/\{([^}]+)\}|(\d+|[WUBRGCXYZS])/g, (_, braced?: string, bare?: string) => {
    const symbol = braced ?? bare!;
    const generic = /^\d+$/.test(symbol);
    const key = generic ? "generic" : symbol;
    symbols.set(key, (symbols.get(key) ?? 0) + (generic ? Number(symbol) : 1));
    return "";
  });
  return rest.trim() ? null : symbols;
}

/** Bit 1: the cost has at least the wanted mana. Bit 2: it has at most the wanted mana. */
function compareMana(cost: string, wanted: string): number {
  let result = 0;
  for (const face of cost.split(" // ")) {
    const have = parseMana(face) ?? new Map<string, number>();
    const want = parseMana(wanted) ?? new Map<string, number>();
    const covers = (a: Map<string, number>, b: Map<string, number>) =>
      [...b].every(([symbol, count]) => (a.get(symbol) ?? 0) >= count);
    if (face) result = Math.max(result, (covers(have, want) ? 1 : 0) | (covers(want, have) ? 2 : 0));
  }
  return result;
}
