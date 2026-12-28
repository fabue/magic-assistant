import { expect, test } from "vitest";
import { join } from "node:path";
import { openDatabase } from "../server/db.ts";
import { importCards } from "../server/import.ts";
import { searchCards } from "../server/search.ts";
import { listThemes, reliesOnArtifacts } from "../server/themes.ts";
import type { SourceTag } from "../server/model.ts";
import { release, tag, temporaryFolder } from "./fixture.ts";

test.each([
  "sacrifice an artifact: draw a card.",
  "whenever this creature or another artifact you control enters, you gain 1 life.",
  "return target artifact card from your graveyard to your hand.",
  "create a 0/0 construct artifact creature token with \"this token gets +1/+1 for each artifact you control.\"",
  "create a token that's a copy of target artifact you control.",
  "affinity for artifacts",
])("relies on artifacts: %s", (text) => {
  expect(reliesOnArtifacts(text, true)).toBe(true);
  expect(reliesOnArtifacts(text, false)).toBe(true);
});

test.each([
  "sacrifice an artifact or creature: draw a card.",
  "return target artifact, creature, or enchantment card from your graveyard to your hand.",
  "destroy target artifact.",
  "create a 1/1 colorless thopter artifact creature token with flying.",
  "this artifact becomes a 2/2 golem artifact creature until end of turn.",
  "destroy target nonartifact creature.",
  "this creature gets +1/+0 for each artifact your opponents control.",
  "flying (it can't be blocked by artifacts you control.)",
])("only mentions artifacts: %s", (text) => {
  expect(reliesOnArtifacts(text, true)).toBe(false);
  expect(reliesOnArtifacts(text, false)).toBe(false);
});

test("needs clearer wording if nobody has tagged the card", () => {
  expect(reliesOnArtifacts("activated abilities of artifacts can't be activated.", true)).toBe(true);
  expect(reliesOnArtifacts("activated abilities of artifacts can't be activated.", false)).toBe(false);
});

const child = (id: string, parent: string, cards: string[]): SourceTag => tag(id, cards, { parentIds: [parent] });
const TAGS = [
  tag("typal", []), child("typal-creature", "typal", []), tag("hate-typal", []),
  child("noncreature-typal", "typal-creature", ["orb", "sword"]),
  child("typal-elf", "typal-creature", ["scribe"]), child("typal-merfolk", "typal-creature", ["duke"]),
  child("typal-army", "typal-creature", ["orb"]), child("hate-typal-wall", "hate-typal", ["wary"]),
];

test("tells cards that rely on creature types from cards that mention them", async () => {
  const path = join(temporaryFolder(), "cards.db");
  await importCards(path, release(undefined, undefined, TAGS));
  const db = openDatabase(path);
  const find = (query: string) => searchCards(db, { query }).cards.map((card) => card.id).sort();
  // The orb only brings an army, and the coward only cares about its opponents' walls.
  expect(find("theme:typal")).toEqual(["duke", "scribe", "sword"]);
  expect(find("mentions:tribal")).toEqual(["duke", "orb", "scribe", "sword", "wary"]);
  expect(find("-theme:typal")).toEqual(["orb", "outlaw", "shore", "wary"]);
  expect(find("-(theme:typal -otag:typal-elf)")).toEqual(["orb", "outlaw", "scribe", "shore", "wary"]);
  expect(listThemes(db).find((theme) => theme.id === "typal")!.keep.map((item) => item.label)).toEqual(["Elf", "Merfolk"]);
  expect(searchCards(db, { query: "theme:nope" }).warnings).toEqual(['There is no theme called "nope".']);
  expect(() => find("theme>typal")).toThrow(/can't be used with/);
});
