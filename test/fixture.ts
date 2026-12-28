import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CardRelease, CardSource, SourceTag } from "../server/model.ts";
import { toPrinting, type RawCard } from "../server/sources/scryfall.ts";

/** Invented cards in Scryfall's format, so the repository contains no real card texts. */
function raw(id: string, name: string, card: Partial<RawCard> = {}): RawCard {
  return {
    id: `print-${id}`, oracle_id: id, name, layout: "normal", cmc: 2, mana_cost: "{1}{G}", type_line: "Creature — Elf",
    oracle_text: "", colors: ["G"], color_identity: ["G"], lang: "en", legalities: { commander: "legal", modern: "legal" },
    set: "one", set_name: "First Testing Set", set_type: "expansion", collector_number: "1", rarity: "rare",
    released_at: "2020-01-01", artist: "Ada Painter", games: ["paper"], finishes: ["nonfoil"], digital: false, promo: false,
    reprint: false, full_art: false, border_color: "black", frame: "2015", prices: { eur: "1.00" },
    image_uris: { grid: `https://images.test/${id}.webp`, display: `https://images.test/${id}-large.webp` },
    ...card,
  };
}

export const CARDS: RawCard[] = [
  raw("scribe", "Mossy Scribe", {
    oracle_text: "Whenever this creature attacks, draw a card.", power: "3", toughness: "2", edhrec_rank: 10,
  }),
  raw("scribe", "Mossy Scribe", {
    id: "print-scribe-old", set: "two", set_name: "Second Testing Set", rarity: "common", released_at: "2010-01-01",
    prices: { eur: "0.20", eur_foil: "9.00" }, reprint: true,
  }),
  raw("sword", "Dûl’s Heavy Sword", {
    type_line: "Artifact — Equipment", mana_cost: "{2}", colors: [], color_identity: [], rarity: "mythic", edhrec_rank: 5,
    oracle_text: "Equipped creature has flying. (It can't be blocked except by creatures with flying or reach.)",
  }),
  raw("orb", "Whispering Orb", {
    type_line: "Artifact", mana_cost: "{1}", cmc: 1, colors: [], color_identity: [],
    oracle_text: "At the beginning of your upkeep, Whispering Orb deals 1 damage to you.", edhrec_rank: 20,
  }),
  raw("duke", "Vorn, Duke of Tides", {
    type_line: "Legendary Creature — Merfolk Noble", mana_cost: "{2}{W}{U}", cmc: 4, colors: ["W", "U"], color_identity: ["W", "U"],
    power: "*", toughness: "4", oracle_text: "Vorn can't be blocked.", keywords: ["Ward"],
  }),
  raw("shore", "Drowned Reply // Drowned Shore", {
    layout: "modal_dfc", mana_cost: undefined, colors: undefined, oracle_text: undefined, image_uris: undefined,
    type_line: "Instant // Land", color_identity: ["U"], cmc: 2,
    card_faces: [
      { name: "Drowned Reply", type_line: "Instant", mana_cost: "{1}{U}", colors: ["U"], oracle_text: "Counter target spell.",
        image_uris: { grid: "https://images.test/a.webp", display: "https://images.test/a-large.webp" } },
      { name: "Drowned Shore", type_line: "Land", mana_cost: "", colors: [], oracle_text: "{T}: Add {U}.",
        image_uris: { grid: "https://images.test/b.webp", display: "https://images.test/b-large.webp" } },
    ],
  }),
  raw("token", "Elf Warrior", { layout: "token", type_line: "Token Creature — Elf Warrior", legalities: {} }),
  raw("outlaw", "Outlawed Gem", {
    type_line: "Artifact", mana_cost: "{0}", cmc: 0, colors: [], color_identity: [], legalities: { commander: "banned", modern: "not_legal" }, prices: {},
  }),
  // The reversible version comes first and keeps its details on the faces only.
  raw("wary", "Sly Coward // Sly Coward", {
    id: "print-wary-reversible", oracle_id: undefined, layout: "reversible_card", cmc: undefined, colors: undefined,
    card_faces: [0, 1].map(() => ({ name: "Sly Coward", oracle_id: "wary", cmc: 1, type_line: "Creature — Coward", mana_cost: "{R}", colors: ["R"], power: "2", toughness: "1" })),
  }),
  raw("wary", "Sly Coward", { mana_cost: "{R}", cmc: 1, colors: ["R"], type_line: "Creature — Coward", power: "2", toughness: "1" }),
];

const land = (id: string, type_line: string, oracle_text: string) =>
  raw(id, `Testing ${id}`, { type_line, oracle_text, mana_cost: "", cmc: 0, colors: [], color_identity: [] });

/** Cards for filters that recognise a group, such as "is:shockland". */
export const GROUP_CARDS: RawCard[] = [
  raw("rat", "Sewer Nibbler", { type_line: "Creature — Rat", mana_cost: "{B}{B/R}{R}" }),
  raw("pirate", "Deck Swabber", { type_line: "Creature — Human Pirate Rogue", mana_cost: "{1}{B}" }),
  raw("islander", "Calm Islander", { type_line: "Creature — Human", mana_cost: "{2}" }),
  raw("twin", "Left Twin", { type_line: "Legendary Creature — Human", mana_cost: "{2}", keywords: ["Partner"] }),
  raw("charm", "Testing Charm", { type_line: "Instant", mana_cost: "{U}", oracle_text: "Choose one —\n• Draw a card.\n• Gain 1 life." }),
  raw("relic", "Oily Relic", { type_line: "Artifact", mana_cost: "{2}", oracle_text: "{G/P}: Untap this artifact." }),
  raw("joke", "Painted Joke", { type_line: "Art", mana_cost: "{2}", legalities: {} }),
  raw("plane", "Windy Plane", { type_line: "Plane — Testing", layout: "planar", mana_cost: "", legalities: {} }),
  raw("walker", "Testing Walker", { type_line: "Legendary Planeswalker — Tester", mana_cost: "{2}" }),
  land("mine", "Land — Urza’s Mine", "{T}: Add {C}."),
  land("shock", "Land — Island Swamp", "({T}: Add {U} or {B}.)\nAs this land enters, you may pay 2 life. If you don't, it enters tapped."),
  land("dual", "Land — Island Swamp", "({T}: Add {U} or {B}.)"),
  land("slow", "Land", "This land enters tapped unless you control two or more other lands.\n{T}: Add {U} or {B}."),
  land("fast", "Land", "This land enters tapped unless you control two or fewer other lands.\n{T}: Add {U} or {B}."),
  land("islander-land", "Land", "{T}: Add {U}.\n{2}: This land becomes a 2/2 Human creature until end of turn. It's still a land."),
];

export const tag = (id: string, cardIds: string[], more: Partial<SourceTag> = {}): SourceTag =>
  ({ id, slug: id, label: id.replaceAll("-", " "), description: null, parentIds: [], aliases: [], cardIds, ...more });

export const TAGS: SourceTag[] = [
  tag("draw-engine", ["scribe"], { parentIds: ["card-advantage"], aliases: ["repeatable draw"] }),
  tag("card-advantage", ["orb"]),
];

export function release(cards = CARDS, date = "2026-01-01T00:00:00Z", tags = TAGS): CardRelease {
  return {
    date,
    async *printings() {
      for (const card of cards) {
        const printing = toPrinting(card);
        if (printing) yield printing;
      }
    },
    async *tags() { yield* tags; },
    async *rulings() { yield { cardId: "duke", date: "2021-02-03", text: "It really can't." }; },
  };
}

export const source = (latest: CardSource["latest"]): CardSource => ({ name: "Test", latest });
export const temporaryFolder = () => mkdtempSync(join(tmpdir(), "magic-assistant-"));
