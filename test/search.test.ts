import type { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { openDatabase } from "../server/db.ts";
import { importCards } from "../server/import.ts";
import { getCard, searchCards, listTypes } from "../server/search.ts";
import { GROUP_CARDS, release, temporaryFolder } from "./fixture.ts";

let db: DatabaseSync;
beforeAll(async () => {
  const path = join(temporaryFolder(), "cards.db");
  await importCards(path, release());
  db = openDatabase(path);
});

let groups: DatabaseSync;
beforeAll(async () => {
  const path = join(temporaryFolder(), "cards.db");
  await importCards(path, release(GROUP_CARDS));
  groups = openDatabase(path);
});
const groupIds = (query: string) => searchCards(groups, { query }).cards.map((card) => card.id).sort();

const ids = (query: string) => searchCards(db, { query }).cards.map((card) => card.id).sort();
const ALL = ["duke", "orb", "outlaw", "scribe", "shore", "sword", "wary"];

test.each<[string, string[]]>([
  // Names
  ["scribe", ["scribe"]],
  ["mossy scribe", ["scribe"]],
  ["duls", ["sword"]],
  ['!"drowned shore"', ["shore"]],
  ["!scribe", []],
  // Types and text
  ["t:artifact -t:equipment", ["orb", "outlaw"]],
  ["t!=creature t!=artifact", ["shore"]],
  ['o:"draw a card"', ["scribe"]],
  ["o:reach", []],
  ["fo:reach", ["sword"]],
  ["o:~", ["duke", "orb", "scribe"]],
  ["o:/deals \\d damage/", ["orb"]],
  ["kw:ward", ["duke"]],
  // Numbers
  ["mv<=1", ["orb", "outlaw", "wary"]],
  ["mv=even t:creature", ["duke", "scribe"]],
  ["pow>tou", ["scribe", "wary"]],
  ["pow=0", ["duke"]],
  ["-pow=3 t:artifact", ["orb", "outlaw", "sword"]],
  ["eur<0.5", ["scribe"]],
  // Colours
  ["c:wu", ["duke"]],
  ["c=c t:artifact", ["orb", "outlaw", "sword"]],
  ["id:azorius -id:c", ["duke", "shore"]],
  ["c:u", ["duke", "shore"]],
  ["c:m", ["duke"]],
  ["m:{U}", ["duke", "shore"]],
  ["m=2WU", ["duke"]],
  // Printings: all conditions must fit the same one
  ["r:common", ["scribe"]],
  ["r:common e:one", []],
  ["r>=mythic", ["sword"]],
  ["year=2010", ["scribe"]],
  // Legality and tags
  ["f:commander t:artifact", ["orb", "sword"]],
  ["banned:commander", ["outlaw"]],
  ["otag:draw-engine", ["scribe"]],
  ["otag:card-advantage", ["orb", "scribe"]],
  ['otag:"repeatable draw"', ["scribe"]],
  ["is:commander", ["duke"]],
  ["is:permanent c:u", ["duke", "shore"]],
  // Logic
  ["t:elf or t:equipment", ["scribe", "sword"]],
  ["(t:elf or t:equipment) r:mythic", ["sword"]],
  ["-(t:creature or t:artifact)", ["shore"]],
  ["scribe and t:elf", ["scribe"]],
  // Hidden cards
  ["", ALL],
  ["t:elf include:extras", ["scribe", "token"]],
  ["is:token", ["token"]],
])("%s", (query, expected) => {
  expect(ids(query)).toEqual(expected);
});

test("shows the printing that matched", () => {
  expect(searchCards(db, { query: "scribe" }).cards[0]!.printId).toBe("print-scribe");
  expect(searchCards(db, { query: "scribe r:common" }).cards[0]!.printId).toBe("print-scribe-old");
  expect(searchCards(db, { query: "scribe unique:prints" }).total).toBe(2);
});

test("sorts, and puts missing values last in both directions", () => {
  const order = (query: string, direction?: "asc" | "desc") =>
    searchCards(db, { query, order: "edhrec", direction }).cards.map((card) => card.id);
  expect(order("t:artifact")).toEqual(["sword", "orb", "outlaw"]);
  expect(order("t:artifact", "desc")).toEqual(["orb", "sword", "outlaw"]);
  expect(order("t:artifact order:mv")).toEqual(["outlaw", "orb", "sword"]);
});

test("an empty page still reports no cards", () => {
  expect(searchCards(db, { query: "nothinglikethis" })).toMatchObject({ total: 0, cards: [] });
});

test("warns about unknown tags and formats", () => {
  expect(searchCards(db, { query: "otag:nope" }).warnings).toEqual(['There is no tag called "nope".']);
  expect(searchCards(db, { query: "f:nope" }).warnings).toEqual(['There is no format called "nope".']);
});

describe("types", () => {
  test.each<[string, string[]]>([
    ["t:rat", ["rat"]],
    ["-t:rat t:creature", ["islander", "pirate", "twin"]],
    ["t:pira", ["pirate"]],
    ["t:urza", ["mine"]],
    ["t:art", ["joke", "relic"]],
    ["t:plane", ["plane"]],
  ])("%s", (query, expected) => expect(groupIds(query)).toEqual(expected));
});

describe("groups of cards", () => {
  test.each<[string, string[]]>([
    ["is:shockland", ["shock"]],
    ["is:dual", ["dual"]],
    ["is:slowland", ["slow"]],
    ["is:fastland", ["fast"]],
    ["is:manland", ["islander-land"]],
    ["is:creatureland", ["islander-land"]],
    ["not:shockland is:dual", ["dual"]],
    ["is:partner", ["twin"]],
    ["is:party", ["pirate"]],
    ["is:outlaw", ["pirate"]],
    ["is:modal", ["charm"]],
    ["is:hybrid", ["rat"]],
    ["is:phyrexian", ["relic"]],
    ["devotion:{b/r}{b/r}{b/r}", ["rat"]],
    ["devotion:b", ["pirate", "rat"]],
    ["devotion=bb", ["rat"]],
    ["devotion:u", []],
  ])("%s", (query, expected) => expect(groupIds(query)).toEqual(expected));
});

describe("explains mistakes", () => {
  test.each([
    ["(t:elf", /missing its closing "\)"/],
    ["t:elf)", /without an opening/],
    ["t:", /needs a value/],
    ['o:"draw', /closing quote/],
    ["t:elf or", /both sides/],
    ["wingspan:3", /isn't a filter/],
    ["mv:many", /needs a number/],
    ["o:/(/", /not a valid pattern/],
    ["t>elf", /can't be used with/],
    ["c:purple", /not a colour/],
    ["devotion:wu", /Repeat one colour/],
  ])("%s", (query, message) => expect(() => searchCards(db, { query })).toThrow(message));
});

test("treats query text as data, not as SQL", () => {
  expect(ids(`o:"' OR 1=1 --"`)).toEqual([]);
  expect(ids(`"'; DROP TABLE cards; --"`)).toEqual([]);
  expect(ids("")).toEqual(ALL);
});

test("returns everything about a card", () => {
  const card = getCard(db, "scribe")!;
  expect(card.printings.map((printing) => printing.id)).toEqual(["print-scribe", "print-scribe-old"]);
  // Only the tag that was added directly, not its parent.
  expect(card.tags.map((tag) => tag.slug)).toEqual(["draw-engine"]);
  expect(card.legalities).toEqual({ commander: "legal", modern: "legal" });
  expect(getCard(db, "duke")!.rulings).toHaveLength(1);
  expect(getCard(db, "shore")!.printings[0]!.hasBack).toBe(true);
  expect(getCard(db, "missing")).toBeNull();
});

test("uses the cheapest printing for the price", () => {
  expect(searchCards(db, { query: "scribe" }).cards[0]!.minEur).toBe(0.2);
  expect(searchCards(db, { query: "!\"outlawed gem\"" }).cards[0]!.minEur).toBeNull();
});

test("lists types and subtypes, without those of tokens", () => {
  const types = listTypes(db);
  const names = (subtype: boolean) => types.filter((type) => type.subtype === subtype).map((type) => type.name);
  expect(names(false)).toEqual(["Artifact", "Creature", "Instant", "Land", "Legendary"]);
  expect(names(true)).toEqual(["Coward", "Elf", "Equipment", "Merfolk", "Noble"]);
  // The card with two equal sides counts once.
  expect(types.find((type) => type.name === "Coward")!.cards).toBe(1);
});
