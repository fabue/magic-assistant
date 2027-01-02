/** Types shared by the server and the website. None of them are tied to a data source. */

export type SortKey =
  | "name" | "edhrec" | "mv" | "eur" | "usd" | "released" | "rarity" | "power" | "toughness";
export type SortDirection = "asc" | "desc";

export interface CardSummary {
  id: string;
  printId: string;
  name: string;
  manaCost: string;
  typeLine: string;
  rarity: string;
  setName: string;
  hasBack: boolean;
  /** Cheapest paper printing in euros, across all printings. */
  minEur: number | null;
}

export interface SearchResponse {
  total: number;
  page: number;
  pageSize: number;
  cards: CardSummary[];
  /** Parts of the query that were understood but probably not what the user meant. */
  warnings: string[];
}

export interface CardFace {
  name: string;
  manaCost: string;
  typeLine: string;
  text: string;
  stats: string | null;
}

export interface Printing {
  id: string;
  setCode: string;
  setName: string;
  number: string;
  rarity: string;
  released: string;
  artist: string;
  hasBack: boolean;
  digital: boolean;
  eur: number | null;
  eurFoil: number | null;
  usd: number | null;
  cardmarketUrl: string | null;
  sourceUrl: string | null;
}

export interface CardDetail {
  id: string;
  name: string;
  faces: CardFace[];
  legalities: Record<string, string>;
  edhrecRank: number | null;
  defaultPrintId: string;
  printings: Printing[];
  rulings: { date: string; text: string }[];
  tags: { slug: string; label: string; description: string | null }[];
}

/** A word of the type line, such as "Artifact" or the subtype "Equipment". */
export interface TypeWord {
  name: string;
  subtype: boolean;
  cards: number;
}

/** Something a deck can be built around, so cards that rely on it can be hidden. */
export interface Theme {
  id: string;
  title: string;
  /** Parts of the theme that can be kept while the rest is hidden, such as one creature type. */
  keep: { slug: string; label: string }[];
}

export interface ExampleCard {
  id: string;
  printId: string;
  name: string;
}

/** A tag as shown while browsing. */
export interface TagTile {
  slug: string;
  label: string;
  description: string | null;
  cards: number;
  /** How many narrower tags it contains. */
  narrower: number;
  examples: ExampleCard[];
}

/** Something a player wants to do, in plain language. It leads to matching tags. */
export interface Goal {
  id: string;
  title: string;
  description: string;
  examples: ExampleCard[];
}

export interface GoalPage extends Goal {
  tags: TagTile[];
}

export interface TagPage extends TagTile {
  broader: { slug: string; label: string }[];
  goals: { id: string; title: string }[];
  children: TagTile[];
}

export interface UpdateProgress {
  running: boolean;
  step: string;
  error: string | null;
}

export interface Status {
  ready: boolean;
  cards: number;
  /** When the source generated the data, as an ISO timestamp. */
  dataDate: string | null;
  update: UpdateProgress;
}
