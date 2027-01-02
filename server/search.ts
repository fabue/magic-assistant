import type { DatabaseSync } from "node:sqlite";
import type {
  CardDetail, CardFace, CardSummary, SearchResponse, SortDirection, SortKey, TypeWord,
} from "../shared/types.ts";
import { RARITIES, type SourceFace } from "./model.ts";
import { compileQuery } from "./query/compile.ts";

export const PAGE_SIZE = 60;

const SORTS: Record<SortKey, { column: string; direction: SortDirection }> = {
  name: { column: "c.name_search", direction: "asc" },
  edhrec: { column: "c.edhrec_rank", direction: "asc" },
  mv: { column: "c.mv", direction: "asc" },
  eur: { column: "c.min_eur", direction: "asc" },
  usd: { column: "COALESCE(p.usd, p.usd_foil)", direction: "asc" },
  released: { column: "p.released", direction: "desc" },
  rarity: { column: "p.rarity", direction: "desc" },
  power: { column: "COALESCE(c.power, c.power_back)", direction: "desc" },
  toughness: { column: "COALESCE(c.toughness, c.toughness_back)", direction: "desc" },
};

export const isSortKey = (value: string | undefined): value is SortKey =>
  value !== undefined && Object.hasOwn(SORTS, value);

export interface SearchOptions {
  query: string;
  page?: number;
  /** Used unless the query itself says "order:" or "direction:". */
  order?: SortKey;
  direction?: SortDirection;
}

export function searchCards(db: DatabaseSync, options: SearchOptions): SearchResponse {
  const compiled = compileQuery(db, options.query);
  const page = Math.max(1, options.page ?? 1);
  const sort = SORTS[compiled.order ?? options.order ?? "name"];
  // A direction chosen for one sort order shouldn't affect an order set in the query.
  const direction = compiled.direction ?? (compiled.order ? undefined : options.direction) ?? sort.direction;

  // SQLite takes p.id from the row with the highest preference, because of the single MAX().
  const matches = compiled.uniquePrints
    ? `SELECT c.id AS card, p.id AS print FROM cards c JOIN prints p ON p.card = c.id WHERE ${compiled.where}`
    : `SELECT c.id AS card, p.id AS print, MAX(p.preference) FROM cards c JOIN prints p ON p.card = c.id
       WHERE ${compiled.where} GROUP BY c.id`;
  const rows = db.prepare(`
    WITH matches AS MATERIALIZED (${matches})
    SELECT (SELECT COUNT(*) FROM matches) AS total, c.card_id, c.name, c.mana_cost, c.type_line, c.min_eur,
      p.print_id, p.rarity, p.set_name, json_extract(p.images, '$.back') IS NOT NULL AS has_back
    FROM matches m JOIN cards c ON c.id = m.card JOIN prints p ON p.id = m.print
    ORDER BY ${sort.column} ${direction} NULLS LAST, c.name_search, p.released DESC, p.id
    LIMIT ${PAGE_SIZE} OFFSET ?`).all(...compiled.params, (page - 1) * PAGE_SIZE) as Record<string, any>[];

  const cards = rows.map((row): CardSummary => ({
    id: row.card_id,
    printId: row.print_id,
    name: row.name,
    manaCost: row.mana_cost,
    typeLine: row.type_line,
    rarity: RARITIES[row.rarity]!,
    setName: row.set_name,
    hasBack: Boolean(row.has_back),
    minEur: row.min_eur,
  }));
  return { total: rows[0]?.total ?? 0, page, pageSize: PAGE_SIZE, cards, warnings: compiled.warnings };
}

function stats(face: SourceFace): string | null {
  if (face.power !== null) return `${face.power}/${face.toughness}`;
  if (face.loyalty !== null) return `Loyalty ${face.loyalty}`;
  if (face.defense !== null) return `Defense ${face.defense}`;
  return null;
}

export function getCard(db: DatabaseSync, cardId: string): CardDetail | null {
  const card = db.prepare("SELECT id, card_id, name, faces, edhrec_rank FROM cards WHERE card_id = ?")
    .get(cardId) as Record<string, any> | undefined;
  if (!card) return null;
  const all = (query: string) => db.prepare(query).all(card.id) as Record<string, any>[];
  const prints = all(`SELECT *, json_extract(images, '$.back') IS NOT NULL AS has_back
    FROM prints WHERE card = ? ORDER BY released DESC, set_code, CAST(number AS INTEGER)`);
  const best = prints.reduce((a, b) => (b.preference > a.preference ? b : a));
  return {
    id: card.card_id,
    name: card.name,
    faces: (JSON.parse(card.faces) as SourceFace[]).map((face): CardFace => ({
      name: face.name, manaCost: face.manaCost, typeLine: face.typeLine, text: face.text, stats: stats(face),
    })),
    legalities: Object.fromEntries(
      all("SELECT format, status FROM legalities WHERE card = ?").map((row) => [row.format, row.status]),
    ),
    edhrecRank: card.edhrec_rank,
    defaultPrintId: best.print_id,
    printings: prints.map((p) => ({
      id: p.print_id, setCode: p.set_code, setName: p.set_name, number: p.number, rarity: RARITIES[p.rarity]!,
      released: p.released, artist: p.artist, hasBack: Boolean(p.has_back), digital: Boolean(p.digital),
      eur: p.eur, eurFoil: p.eur_foil, usd: p.usd ?? p.usd_foil, cardmarketUrl: p.cardmarket_url, sourceUrl: p.source_url,
    })),
    rulings: all("SELECT date, text FROM rulings WHERE card = ? ORDER BY date DESC")
      .map((row) => ({ date: row.date, text: row.text })),
    tags: all(`SELECT slug, label, description FROM card_tags JOIN tags ON tags.id = tag
      WHERE card = ? AND direct = 1 AND slug NOT LIKE 'cycle-%' ORDER BY label`)
      .map((row) => ({ slug: row.slug, label: row.label, description: row.description })),
  };
}

/**
 * Every word in the type lines of playable cards. Subtypes come after the dash, as in "Artifact — Equipment".
 * The counts include joke cards, as a search does, but words that only joke cards use are left out.
 */
export function listTypes(db: DatabaseSync): TypeWord[] {
  const words = new Map<string, TypeWord>();
  const playable = new Set<string>();
  const lines = db.prepare(`SELECT type_line, COUNT(*) AS cards, MAX(id IN (SELECT card FROM legalities)) AS playable
    FROM cards WHERE id IN (SELECT card FROM prints WHERE extra = 0) GROUP BY type_line ORDER BY playable DESC`).all();
  for (const { type_line: line, cards, playable: isPlayable } of lines) {
    const counted = new Set<string>();
    for (const face of String(line).split(" // ")) {
      face.split(" — ").forEach((part, index) => {
        for (const name of part.split(/\s+/).filter(Boolean)) {
          const word = words.get(name) ?? { name, subtype: index > 0, cards: 0 };
          // A card with the same type on both sides is still one card.
          if (!counted.has(name)) word.cards += Number(cards);
          counted.add(name);
          words.set(name, word);
          if (isPlayable) playable.add(name);
        }
      });
    }
  }
  return [...words.values()].filter((word) => playable.has(word.name)).sort((a, b) => a.name.localeCompare(b.name));
}

export function imageUrl(db: DatabaseSync, printId: string, side: "front" | "back", size: "grid" | "large"): string | null {
  const row = db.prepare("SELECT json_extract(images, ?) AS url FROM prints WHERE print_id = ?")
    .get(`$.${side}.${size}`, printId);
  return (row?.url as string | null | undefined) ?? null;
}
