import type { DatabaseSync } from "node:sqlite";
import { colorMask } from "./colors.ts";
import { COMMANDER_CARDS, createDatabase, INDEXES, SCHEMA_VERSION } from "./db.ts";
import { RARITIES, type CardRelease, type SourcePrinting, type SourceTag } from "./model.ts";
import { importThemes } from "./themes.ts";
import { normalizeName, normalizeText, withoutReminders } from "./text.ts";

/** Reads "3" as 3 and "1+*" as 1. Returns null if the card has no such value. */
function statNumber(value: string | null | undefined): number | null {
  if (value == null) return null;
  if (value === "∞") return 1e9;
  return Number.parseFloat(value) || 0;
}

/** Higher is better. Picks the printing that represents a card when several match. */
function preference(p: SourcePrinting): number {
  let score = 0;
  if (!p.digital) score += 32;
  if (p.lang === "en") score += 16;
  if (p.images.front) score += 8;
  if (p.setType !== "memorabilia") score += 4;
  // "Box" sets include Secret Lair, whose artistic versions can be hard to read.
  if (!p.promo && p.setType !== "promo" && p.setType !== "box") score += 2;
  if (p.plain) score += 1;
  return score * 1e8 + Number(p.released.replaceAll("-", ""));
}

const STATUS_RANK: Record<string, number> = { not_legal: 0, banned: 1, restricted: 2, legal: 3 };

function insertInto(db: DatabaseSync, table: string, columns: string[]) {
  return db.prepare(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
  );
}

/** Fills a new database file from a data source. The caller swaps it in when it is complete. */
export async function importCards(
  path: string, release: CardRelease, onStep: (step: string) => void = () => {},
): Promise<{ cards: number; printings: number }> {
  const db = createDatabase(path);
  try {
    db.exec("BEGIN");
    const cards = new Map<string, { id: number; legalities: Record<string, string> }>();

    const insertCard = insertInto(db, "cards", [
      "id", "card_id", "name", "name_search", "face_names", "mana_cost", "mv", "type_line", "type_search",
      "front_type", "text_search", "full_text_search", "power", "toughness", "loyalty", "colors",
      "power_back", "toughness_back", "loyalty_back", "colors_back", "vanilla",
      "color_identity", "produces", "produces_colorless", "keywords", "layout", "edhrec_rank", "reserved",
      "game_changer", "faces",
    ]);
    const insertPrint = insertInto(db, "prints", [
      "print_id", "card", "preference", "set_code", "set_name", "set_type", "number", "rarity", "released",
      "artist", "artist_search", "flavor_search", "lang", "games", "finishes", "extra", "funny", "digital", "promo", "reprint",
      "full_art", "border", "frame", "eur", "eur_foil", "usd", "usd_foil", "cardmarket_url", "source_url", "images",
    ]);

    const addCard = (p: SourcePrinting) => {
      const id = cards.size + 1;
      const typeLine = p.faces.map((f) => f.typeLine).join(" // ");
      const fullText = normalizeText(p.faces.map((f) => f.text).join("\n"));
      const [front, back] = p.faces;
      const vanilla = /\bCreature\b/.test(front!.typeLine) && !/\bLand\b/.test(front!.typeLine)
        && !withoutReminders(front!.text).trim();
      insertCard.run(
        id, p.cardId, p.name, normalizeName(p.name),
        `|${[p.name, ...p.faces.map((f) => f.name)].map(normalizeName).join("|")}|`,
        p.faces.map((f) => f.manaCost).filter(Boolean).join(" // "), p.manaValue, typeLine,
        normalizeText(typeLine), normalizeText(p.faces[0]!.typeLine), withoutReminders(fullText), fullText,
        statNumber(front?.power), statNumber(front?.toughness), statNumber(front?.loyalty), colorMask(front!.colors),
        statNumber(back?.power), statNumber(back?.toughness), statNumber(back?.loyalty),
        back ? colorMask(back.colors) : null, +vanilla, colorMask(p.colorIdentity),
        colorMask(p.producedMana), p.producedMana.includes("C") ? 1 : 0,
        `|${p.keywords.join("|").toLowerCase()}|`, p.layout, p.edhrecRank, +p.reserved, +p.gameChanger,
        JSON.stringify(p.faces),
      );
      const card = { id, legalities: { ...p.legalities } };
      cards.set(p.cardId, card);
      return card;
    };

    let printings = 0;
    for await (const p of release.printings()) {
      const card = cards.get(p.cardId) ?? addCard(p);
      // Gold-bordered and similar printings aren't legal, even if the card is.
      for (const [format, status] of Object.entries(p.legalities)) {
        if ((STATUS_RANK[status] ?? 0) > (STATUS_RANK[card.legalities[format] ?? ""] ?? 0)) {
          card.legalities[format] = status;
        }
      }
      insertPrint.run(
        p.id, card.id, preference(p), p.setCode, p.setName, p.setType, p.number,
        Math.max(0, RARITIES.indexOf(p.rarity as (typeof RARITIES)[number])), p.released, p.artist,
        normalizeName(p.artist), normalizeText(p.flavorText), p.lang, `|${p.games.join("|")}|`,
        `|${p.finishes.join("|")}|`, +p.extra, +p.funny, +p.digital, +p.promo, +p.reprint, +p.fullArt, p.border, p.frame,
        p.prices.eur, p.prices.eurFoil, p.prices.usd, p.prices.usdFoil, p.cardmarketUrl, p.sourceUrl,
        JSON.stringify(p.images),
      );
      printings += 1;
      if (printings % 5000 === 0) onStep(`Reading cards: ${printings.toLocaleString("en")} printings so far`);
    }
    if (printings === 0) throw new Error("The data source sent no cards");

    const insertLegality = insertInto(db, "legalities", ["format", "status", "card"]);
    for (const { id, legalities } of cards.values()) {
      for (const [format, status] of Object.entries(legalities)) {
        if (status !== "not_legal") insertLegality.run(format, status, id);
      }
    }

    onStep("Reading tags");
    const tags: SourceTag[] = [];
    for await (const tag of release.tags()) tags.push(tag);
    importTags(db, tags, (cardId) => cards.get(cardId)?.id);
    importThemes(db);

    onStep("Reading rulings");
    const insertRuling = insertInto(db, "rulings", ["card", "date", "text"]);
    for await (const ruling of release.rulings()) {
      const card = cards.get(ruling.cardId);
      if (card) insertRuling.run(card.id, ruling.date, ruling.text);
    }

    onStep("Finishing");
    db.exec(INDEXES);
    db.exec(`UPDATE cards SET min_eur = (
      SELECT MIN(MIN(COALESCE(eur, eur_foil), COALESCE(eur_foil, eur))) FROM prints WHERE card = cards.id)`);
    db.exec(`CREATE TEMP TABLE commander_cards AS ${COMMANDER_CARDS}`);
    // The tag explorer should count and show what a search can find.
    db.exec("UPDATE tags SET cards = (SELECT COUNT(*) FROM card_tags WHERE tag = tags.id AND card IN (SELECT card FROM commander_cards))");
    db.exec(`UPDATE tags SET examples = (SELECT json_group_array(card) FROM (
      SELECT card FROM card_tags JOIN cards c ON c.id = card
      WHERE tag = tags.id AND c.edhrec_rank IS NOT NULL
        AND c.id IN (SELECT card FROM commander_cards)
      ORDER BY c.edhrec_rank LIMIT 24))`);
    const insertMeta = insertInto(db, "meta", ["key", "value"]);
    insertMeta.run("schema_version", SCHEMA_VERSION);
    insertMeta.run("data_date", release.date);
    insertMeta.run("cards", String(db.prepare("SELECT COUNT(DISTINCT card) AS n FROM prints WHERE extra = 0").get()!.n));
    db.exec("COMMIT; ANALYZE;");
    return { cards: cards.size, printings };
  } finally {
    db.close();
  }
}

/** Gives every card its tags plus all of their parent tags, so a search needs only one lookup. */
function importTags(db: DatabaseSync, tags: SourceTag[], findCard: (cardId: string) => number | undefined) {
  const byId = new Map(tags.map((tag) => [tag.id, tag]));
  const members = new Map(tags.map((tag) => [tag.id, new Map<number, boolean>()]));
  for (const tag of tags) {
    const cards = tag.cardIds.flatMap((id) => findCard(id) ?? []);
    const seen = new Set<string>();
    const pending = [tag.id];
    while (pending.length) {
      const id = pending.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const target = members.get(id);
      if (!target) continue;
      for (const card of cards) if (id === tag.id || !target.has(card)) target.set(card, id === tag.id);
      pending.push(...byId.get(id)!.parentIds);
    }
  }

  const insertTag = insertInto(db, "tags", ["id", "slug", "label", "description", "cards"]);
  const insertCardTag = insertInto(db, "card_tags", ["tag", "card", "direct"]);
  const insertName = db.prepare("INSERT OR IGNORE INTO tag_names (name, tag) VALUES (?, ?)");
  tags.forEach((tag, index) => {
    const cards = members.get(tag.id)!;
    insertTag.run(index + 1, tag.slug, tag.label, tag.description, cards.size);
    for (const [card, direct] of cards) insertCardTag.run(index + 1, card, +direct);
  });
  const numbers = new Map(tags.map((tag, index) => [tag.id, index + 1]));
  const insertParent = db.prepare("INSERT OR IGNORE INTO tag_parents (tag, parent) VALUES (?, ?)");
  for (const tag of tags) {
    for (const parentId of tag.parentIds) {
      const parent = numbers.get(parentId);
      if (parent) insertParent.run(numbers.get(tag.id)!, parent);
    }
  }
  // Slugs first, so that an alias can never hide another tag's own name.
  tags.forEach((tag, index) => insertName.run(tag.slug, index + 1));
  tags.forEach((tag, index) => {
    for (const alias of tag.aliases) insertName.run(tagName(alias), index + 1);
  });
}

export const tagName = (text: string) => text.toLowerCase().trim().replace(/[\s_]+/g, "-");
