import type { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { beforeAll, expect, test } from "vitest";
import { openDatabase, createDatabase } from "../server/db.ts";
import { exploreGoal, exploreGoals, exploreTag } from "../server/explore.ts";
import { GOALS, PLAIN_TAGS } from "../server/goals.ts";
import { importCards } from "../server/import.ts";
import { CardStore } from "../server/store.ts";
import { release, source, tag, temporaryFolder } from "./fixture.ts";

let db: DatabaseSync;
beforeAll(async () => {
  const path = join(temporaryFolder(), "cards.db");
  await importCards(path, release());
  db = openDatabase(path);
});

test("goals only show tags that exist", () => {
  expect(exploreGoals(db)).toHaveLength(GOALS.length);
  expect(exploreGoal(db, "draw")!.tags).toMatchObject([
    { slug: "draw-engine", label: "Draw again and again", cards: 1, examples: [{ id: "scribe", printId: "print-scribe" }] },
  ]);
  expect(exploreGoal(db, "nope")).toBeNull();
});

test("tags lead up and down the tree", () => {
  const parent = exploreTag(db, "card-advantage")!;
  expect(parent).toMatchObject({ cards: 2, narrower: 1, broader: [] });
  expect(parent.children.map((tag) => tag.slug)).toEqual(["draw-engine"]);
  // Popular cards first.
  expect(parent.examples.map((card) => card.id)).toEqual(["scribe", "orb"]);
  const child = exploreTag(db, "draw-engine")!;
  expect(child.broader).toEqual([{ slug: "card-advantage", label: "card advantage" }]);
  expect(child.goals).toEqual([{ id: "draw", title: "Draw more cards" }]);
  expect(exploreTag(db, "nope")).toBeNull();
});

test("tags only count and show Commander cards", async () => {
  const path = join(temporaryFolder(), "cards.db");
  await importCards(path, release(undefined, undefined, [tag("ramp", ["scribe", "outlaw", "token"]), tag("gems", ["outlaw"])]));
  const other = openDatabase(path);
  expect(exploreTag(other, "ramp")).toMatchObject({ cards: 1, examples: [{ id: "scribe" }] });
  expect(exploreTag(other, "gems")).toBeNull();
});

test("every tag of a goal has a plain name", () => {
  expect(GOALS.flatMap((goal) => goal.tags).filter((slug) => !PLAIN_TAGS[slug])).toEqual([]);
});

test("a database from another version is downloaded again", async () => {
  const folder = temporaryFolder();
  createDatabase(join(folder, "cards.db")).close();
  const store = new CardStore(folder, source(async () => release()));
  expect(store.status().ready).toBe(false);
  await store.update();
  expect(store.status()).toMatchObject({ ready: true, update: { error: null } });
});
