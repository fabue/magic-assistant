import { expect, test } from "vitest";
import { buildQuery, EMPTY_FILTERS } from "../web/src/filters.ts";

test("writes the query for the filter form", () => {
  expect(buildQuery(EMPTY_FILTERS)).toBe("");
  expect(buildQuery({
    ...EMPTY_FILTERS, format: "commander", mvMax: "2", types: ["artifact", "creature"], withoutTypes: "equipment, ",
    rarities: ["rare", "mythic"], tags: ["draw-engine"], text: 'say "hi"', identity: ["w", "u"],
  })).toBe('f:commander id:wu mv<=2 (t:artifact or t:creature) -t:equipment (r:rare or r:mythic) o:"say hi" otag:draw-engine');
  expect(buildQuery({
    ...EMPTY_FILTERS, leaveOut: { artifacts: "mentions", typal: "relies" }, keep: { typal: ["typal-elf", "typal-cat"] },
  })).toBe("-mentions:artifacts -(theme:typal -otag:typal-elf -otag:typal-cat)");
  expect(buildQuery({ ...EMPTY_FILTERS, mvMin: "3", mvMax: "3" })).toBe("mv=3");
});
