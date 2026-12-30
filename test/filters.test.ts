import { expect, test } from "vitest";
import { parseQuery } from "../server/query/parse.ts";
import { buildQuery, EMPTY_FILTERS, leftOutQuery, readFilters, writeFilters, type Filters } from "../web/src/filters.ts";

const FULL: Filters = {
  name: "mossy scribe", text: "draw a card", types: ["artifact", "creature"], subtypes: ["Elf", "Urza’s"],
  withoutTypes: ["Equipment"], identity: ["w", "u"], commander: true, rarities: ["rare", "mythic"], format: "commander",
  mvMin: "1", mvMax: "2", maxEur: "0.5", tag: "draw-engine",
  leaveOut: { artifacts: "mentions", typal: "relies" }, keep: { typal: ["typal-elf", "typal-cat"] },
};

test("writes the query for the filters", () => {
  expect(buildQuery(EMPTY_FILTERS)).toBe("");
  expect(buildQuery(FULL)).toBe("name:mossy name:scribe f:commander id:wu is:commander mv>=1 mv<=2 (t:artifact or t:creature) "
    + '(t:Elf or t:"Urza’s") -t:Equipment (r:rare or r:mythic) o:"draw a card" otag:draw-engine eur<=0.5 '
    + "-mentions:artifacts -(theme:typal -otag:typal-elf -otag:typal-cat)");
  expect(buildQuery({ ...EMPTY_FILTERS, mvMin: "3", mvMax: "3" })).toBe("mv=3");
});

test("typed text is never read as search syntax", () => {
  expect(buildQuery({ ...EMPTY_FILTERS, name: '-t:elf or "', text: ' say "hi" ' }))
    .toBe('name:"-t:elf" name:or o:"say hi"');
  expect(buildQuery({ ...EMPTY_FILTERS, name: '"', text: ' " ', maxEur: "-", mvMin: "1e9" })).toBe("");
  const odd = ") or (";
  const query = buildQuery({ ...EMPTY_FILTERS, name: odd, text: odd, subtypes: [odd], format: odd, tag: odd, rarities: [odd] });
  expect(parseQuery(query)).toMatchObject({ kind: "and" });
});

test("the address keeps every filter", () => {
  expect(readFilters(new URLSearchParams(writeFilters(FULL).toString()))).toEqual(FULL);
  expect(writeFilters(EMPTY_FILTERS).toString()).toBe("");
  expect(readFilters(new URLSearchParams("q=t:elf&without-typal=nonsense"))).toEqual(EMPTY_FILTERS);
});

test("finds the cards that a theme hides", () => {
  expect(leftOutQuery({ ...EMPTY_FILTERS, tag: "ramp" })).toBeNull();
  expect(leftOutQuery({ ...EMPTY_FILTERS, mvMax: "1", leaveOut: { typal: "relies" } })).toBe("mv<=1 theme:typal");
  expect(leftOutQuery({ ...EMPTY_FILTERS, leaveOut: FULL.leaveOut, keep: { typal: ["typal-elf"] } }))
    .toBe("(mentions:artifacts or (theme:typal -otag:typal-elf))");
});
