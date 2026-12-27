import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { createGunzip } from "node:zlib";
import type {
  CardRelease, CardSource, FaceImages, SourceFace, SourcePrinting, SourceRuling, SourceTag,
} from "../model.ts";

/** Scryfall requires both headers: https://scryfall.com/docs/api */
export const SCRYFALL_HEADERS = { "User-Agent": "MagicAssistant/0.1", Accept: "*/*" };

interface RawFace {
  name: string;
  cmc?: number;
  oracle_id?: string;
  mana_cost?: string;
  type_line?: string;
  oracle_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  defense?: string;
  colors?: string[];
  flavor_text?: string;
  image_uris?: Record<string, string>;
}

export interface RawCard extends RawFace {
  id: string;
  layout: string;
  lang: string;
  color_identity: string[];
  produced_mana?: string[];
  keywords?: string[];
  legalities: Record<string, string>;
  edhrec_rank?: number;
  reserved?: boolean;
  game_changer?: boolean;
  card_faces?: RawFace[];
  set: string;
  set_name: string;
  set_type: string;
  collector_number: string;
  rarity: string;
  released_at: string;
  artist?: string;
  games: string[];
  finishes: string[];
  digital: boolean;
  promo: boolean;
  reprint: boolean;
  full_art: boolean;
  border_color: string;
  frame: string;
  frame_effects?: string[];
  promo_types?: string[];
  security_stamp?: string;
  content_warning?: boolean;
  prices: Record<string, string | null>;
  purchase_uris?: Record<string, string>;
  scryfall_uri?: string;
}

interface RawTag {
  id: string;
  slug: string;
  label: string;
  description: string | null;
  parent_ids: string[];
  aliases: string[];
  taggings: { oracle_id?: string }[];
}

const EXTRA_LAYOUTS = new Set([
  "token", "double_faced_token", "emblem", "art_series", "planar", "scheme", "vanguard", "front_card",
]);
const SPECIAL_FRAMES = new Set(["showcase", "extendedart", "etched", "inverted", "shatteredglass"]);

const price = (value: string | null | undefined) => (value ? Number(value) : null);

function images(uris: Record<string, string> | undefined): FaceImages | null {
  const grid = uris?.grid ?? uris?.normal;
  const large = uris?.display ?? uris?.large;
  return grid && large ? { grid, large } : null;
}

/** Matches what scryfall.com leaves out of normal searches. */
function isExtra(raw: RawCard, typeLine: string): boolean {
  return EXTRA_LAYOUTS.has(raw.layout)
    || /^(Token|Card)\b/.test(typeLine)
    || raw.set_type === "memorabilia"
    || Boolean(raw.content_warning)
    || Boolean(raw.promo_types?.some((type) => type === "playtest" || type === "event"))
    // Gifts for Wizards employees and events, and cards that only exist in old video games.
    || /^(ph\d\d|phtr|h17)$/.test(raw.set)
    || raw.games.every((game) => game === "astral" || game === "sega")
    // The five extra versions of each Alchemy card with "specialize", such as "12b".
    || (raw.set_type === "alchemy" && /[a-z]$/.test(raw.collector_number));
}

function face(raw: RawFace, fallbackColors: string[] | undefined): SourceFace {
  return {
    name: raw.name,
    manaCost: raw.mana_cost ?? "",
    typeLine: raw.type_line ?? "",
    text: raw.oracle_text ?? "",
    power: raw.power ?? null,
    toughness: raw.toughness ?? null,
    loyalty: raw.loyalty ?? null,
    defense: raw.defense ?? null,
    colors: raw.colors ?? fallbackColors ?? [],
  };
}

/** Returns null for the rare records that can't be linked to a card. */
export function toPrinting(raw: RawCard): SourcePrinting | null {
  // On reversible cards, both sides are the same card and only the faces carry its details.
  const reversible = raw.layout === "reversible_card";
  const rawFaces = reversible ? raw.card_faces?.slice(0, 1) : raw.card_faces;
  const cardId = raw.oracle_id ?? rawFaces?.[0]?.oracle_id;
  if (!cardId) return null;

  const faces = (rawFaces?.length ? rawFaces : [raw]).map((f) => face(f, raw.colors));
  return {
    id: raw.id,
    cardId,
    name: reversible ? faces[0]!.name : raw.name,
    faces,
    layout: reversible ? "normal" : raw.layout,
    manaValue: raw.cmc ?? rawFaces?.[0]?.cmc ?? 0,
    colorIdentity: raw.color_identity,
    producedMana: raw.produced_mana ?? [],
    keywords: raw.keywords ?? [],
    legalities: raw.legalities,
    edhrecRank: raw.edhrec_rank ?? null,
    reserved: raw.reserved ?? false,
    gameChanger: raw.game_changer ?? false,
    setCode: raw.set,
    setName: raw.set_name,
    setType: raw.set_type,
    number: raw.collector_number,
    rarity: raw.rarity,
    released: raw.released_at,
    artist: raw.artist ?? "",
    flavorText: raw.flavor_text ?? raw.card_faces?.map((f) => f.flavor_text ?? "").join("\n").trim() ?? "",
    lang: raw.lang,
    games: raw.games,
    finishes: raw.finishes,
    extra: isExtra(raw, faces.map((f) => f.typeLine).join(" // ")),
    funny: raw.border_color === "silver" || raw.security_stamp === "acorn"
      || Boolean(raw.promo_types?.includes("playtest")),
    digital: raw.digital,
    promo: raw.promo,
    reprint: raw.reprint,
    fullArt: raw.full_art,
    border: raw.border_color,
    frame: raw.frame,
    plain: !raw.full_art && raw.border_color === "black"
      && !raw.frame_effects?.some((effect) => SPECIAL_FRAMES.has(effect)),
    prices: {
      eur: price(raw.prices.eur),
      eurFoil: price(raw.prices.eur_foil),
      usd: price(raw.prices.usd),
      usdFoil: price(raw.prices.usd_foil ?? raw.prices.usd_etched),
    },
    cardmarketUrl: raw.purchase_uris?.cardmarket ?? null,
    sourceUrl: raw.scryfall_uri ?? null,
    images: {
      front: images(raw.image_uris ?? raw.card_faces?.[0]?.image_uris),
      back: raw.image_uris ? null : images(raw.card_faces?.[1]?.image_uris),
    },
  };
}

async function request(url: string): Promise<Response> {
  const response = await fetch(url, { headers: SCRYFALL_HEADERS });
  if (!response.ok) throw new Error(`Scryfall answered ${response.status} for ${url}`);
  return response;
}

/** Reads a gzipped file with one JSON object per line, without loading it all into memory. */
async function* readLines<T>(url: string): AsyncGenerator<T> {
  const response = await request(url);
  if (!response.body) throw new Error(`Scryfall sent an empty file for ${url}`);
  const download = Readable.fromWeb(response.body as ReadableStream);
  const unzipped = createGunzip();
  // Without this, a dropped connection would leave the import waiting forever.
  download.on("error", (error) => unzipped.destroy(error));
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of download.pipe(unzipped)) {
    const lines = (rest + decoder.decode(chunk as Buffer, { stream: true })).split("\n");
    rest = lines.pop()!;
    for (const line of lines) if (line) yield JSON.parse(line) as T;
  }
  if (rest) yield JSON.parse(rest) as T;
}

export const scryfall: CardSource = {
  name: "Scryfall",
  async latest(): Promise<CardRelease> {
    const response = await request("https://api.scryfall.com/bulk-data");
    const { data } = (await response.json()) as {
      data: { type: string; updated_at: string; jsonl_download_uri: string }[];
    };
    const file = (type: string) => {
      const entry = data.find((item) => item.type === type);
      if (!entry) throw new Error(`Scryfall no longer offers the "${type}" file`);
      return entry;
    };
    const cards = file("default_cards");
    return {
      date: cards.updated_at,
      async *printings() {
        for await (const raw of readLines<RawCard>(cards.jsonl_download_uri)) {
          const printing = toPrinting(raw);
          if (printing) yield printing;
        }
      },
      async *tags(): AsyncGenerator<SourceTag> {
        for await (const raw of readLines<RawTag>(file("oracle_tags").jsonl_download_uri)) {
          yield {
            id: raw.id,
            slug: raw.slug,
            label: raw.label,
            description: raw.description,
            parentIds: raw.parent_ids,
            aliases: raw.aliases,
            cardIds: raw.taggings.flatMap((tagging) => tagging.oracle_id ?? []),
          };
        }
      },
      async *rulings(): AsyncGenerator<SourceRuling> {
        type Raw = { oracle_id: string; published_at: string; comment: string };
        for await (const raw of readLines<Raw>(file("rulings").jsonl_download_uri)) {
          yield { cardId: raw.oracle_id, date: raw.published_at, text: raw.comment };
        }
      },
    };
  },
};
