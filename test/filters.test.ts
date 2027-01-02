import { expect, test } from "vitest";
import { parseQuery } from "../server/query/parse.ts";
import {
  buildQuery, describeCondition, EMPTY_FILTERS, hiddenCardsQuery, readFilters, writeFilters, type Filters, type Condition,
} from "../web/src/filters.ts";

const condition = (words: string[], match: "any" | "all" = "any", not = false): Condition => ({ words, match, not });

const FULL: Filters = {
  name: "mossy scribe", text: "draw a card",
  typeConditions: [condition(["Artifact", "Creature"]), condition(["Elf", "Urza’s"], "all"), condition(["Equipment"], "any", true)],
  identity: ["w", "u"], commander: true, rarities: ["rare", "mythic"],
  mvMin: "1", mvMax: "2", maxEur: "0.5", tagConditions: [condition(["draw-engine", "ramp"]), condition(["typal"], "any", true)],
  hide: { artifacts: "mentions", typal: "relies" }, keep: { typal: ["typal-elf", "typal-cat"] },
};

test("writes the query for the filters", () => {
  expect(buildQuery(EMPTY_FILTERS)).toBe("f:commander");
  expect(buildQuery(FULL)).toBe("f:commander name:mossy name:scribe id:wu is:commander mv>=1 mv<=2 (t:Artifact or t:Creature) "
    + '(t:Elf t:"Urza’s") -t:Equipment (r:rare or r:mythic) o:"draw a card" (otag:draw-engine or otag:ramp) -otag:typal eur<=0.5 '
    + "-mentions:artifacts -(theme:typal -otag:typal-elf -otag:typal-cat)");
  expect(buildQuery({ ...EMPTY_FILTERS, mvMin: "3", mvMax: "3" })).toBe("f:commander mv=3");
});

test("typed text is never read as search syntax", () => {
  expect(buildQuery({ ...EMPTY_FILTERS, name: '-t:elf or "', text: ' say "hi" ' }))
    .toBe('f:commander name:"-t:elf" name:or o:"say hi"');
  expect(buildQuery({ ...EMPTY_FILTERS, name: '"', text: ' " ', maxEur: "-", mvMin: "1e9" })).toBe("f:commander");
  const odd = ") or (";
  const query = buildQuery({ ...EMPTY_FILTERS, name: odd, text: odd, typeConditions: [condition([odd, odd], "all", true)], tagConditions: [condition([odd])], rarities: [odd] });
  expect(parseQuery(query)).toMatchObject({ kind: "and" });
});

test("the address keeps every filter", () => {
  expect(readFilters(new URLSearchParams(writeFilters(FULL).toString()))).toEqual(FULL);
  expect(writeFilters(EMPTY_FILTERS).toString()).toBe("");
  expect(readFilters(new URLSearchParams("q=t:elf&type=creature&type=any:&type=all:,&without-typal=nonsense"))).toEqual(EMPTY_FILTERS);
});

test.each([
  [condition(["Elf"]), "t:Elf", "Elf"],
  [condition(["Elf"], "all", true), "-t:Elf", "Not Elf"],
  [condition(["Artifact", "Enchantment"]), "(t:Artifact or t:Enchantment)", "Artifact or Enchantment"],
  [condition(["Artifact", "Enchantment"], "all"), "(t:Artifact t:Enchantment)", "Artifact and Enchantment"],
  [condition(["Artifact", "Enchantment"], "any", true), "-(t:Artifact or t:Enchantment)", "Neither Artifact nor Enchantment"],
  [condition(["Artifact", "Enchantment"], "all", true), "-(t:Artifact t:Enchantment)", "Not Artifact and Enchantment together"],
])("type condition %#", (typeCondition, query, description) => {
  expect(buildQuery({ ...EMPTY_FILTERS, typeConditions: [typeCondition] })).toBe(`f:commander ${query}`);
  expect(describeCondition(typeCondition)).toBe(description);
});

test("uses plain names for tags", () => {
  expect(describeCondition(condition(["ramp", "draw"], "any", true), (slug) => `“${slug}”`)).toBe("Neither “ramp” nor “draw”");
});

test("finds the cards that a theme hides", () => {
  expect(hiddenCardsQuery({ ...EMPTY_FILTERS, tagConditions: [condition(["ramp"])] })).toBeNull();
  expect(hiddenCardsQuery({ ...EMPTY_FILTERS, mvMax: "1", hide: { typal: "relies" } })).toBe("f:commander mv<=1 theme:typal");
  expect(hiddenCardsQuery({ ...EMPTY_FILTERS, hide: FULL.hide, keep: { typal: ["typal-elf"] } }))
    .toBe("f:commander (mentions:artifacts or (theme:typal -otag:typal-elf))");
});
