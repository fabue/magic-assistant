/**
 * Our own card model. Every data source is translated into these records, so
 * the database, the search and the website never see a source's raw format.
 */

export const RARITIES = ["common", "uncommon", "rare", "special", "mythic", "bonus"] as const;

export interface SourceFace {
  name: string;
  manaCost: string;
  typeLine: string;
  text: string;
  power: string | null;
  toughness: string | null;
  loyalty: string | null;
  defense: string | null;
  colors: string[];
}

export interface SourcePrinting {
  /** The source's id for this printing. */
  id: string;
  /** Identifies the card across all of its printings. */
  cardId: string;
  name: string;
  faces: SourceFace[];
  layout: string;
  manaValue: number;
  colorIdentity: string[];
  producedMana: string[];
  keywords: string[];
  legalities: Record<string, string>;
  edhrecRank: number | null;
  reserved: boolean;
  gameChanger: boolean;
  setCode: string;
  setName: string;
  setType: string;
  number: string;
  rarity: string;
  released: string;
  artist: string;
  flavorText: string;
  lang: string;
  games: string[];
  finishes: string[];
  /** Tokens, art cards, playtest cards and similar printings, which normal searches hide. */
  extra: boolean;
  /** Joke cards, which aren't legal in tournaments. */
  funny: boolean;
  digital: boolean;
  promo: boolean;
  reprint: boolean;
  fullArt: boolean;
  border: string;
  frame: string;
  /** True if this is a plain version, without a special frame or treatment. */
  plain: boolean;
  prices: { eur: number | null; eurFoil: number | null; usd: number | null; usdFoil: number | null };
  cardmarketUrl: string | null;
  sourceUrl: string | null;
  images: { front: FaceImages | null; back: FaceImages | null };
}

export interface FaceImages {
  grid: string;
  large: string;
}

export interface SourceTag {
  id: string;
  slug: string;
  label: string;
  description: string | null;
  parentIds: string[];
  aliases: string[];
  cardIds: string[];
}

export interface SourceRuling {
  cardId: string;
  date: string;
  text: string;
}

/** Implement this to add another data source, such as MTGJSON. */
export interface CardSource {
  name: string;
  /** Finds the latest data without downloading it. */
  latest(): Promise<CardRelease>;
}

export interface CardRelease {
  /** When the source generated the data, as an ISO timestamp. */
  date: string;
  printings(): AsyncIterable<SourcePrinting>;
  tags(): AsyncIterable<SourceTag>;
  rulings(): AsyncIterable<SourceRuling>;
}
