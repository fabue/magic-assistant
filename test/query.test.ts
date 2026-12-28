import { expect, test } from "vitest";
import { leftOutQuery, setTag, splitTerms, tagState } from "../web/src/query.ts";

test("keeps quotes, patterns and brackets in one piece", () => {
  expect(splitTerms('t:elf  o:"draw a card" (r:rare or r:mythic) o:/a (b|c)/ o:can\'t x')).toEqual(
    ["t:elf", 'o:"draw a card"', "(r:rare or r:mythic)", "o:/a (b|c)/", "o:can't", "x"],
  );
});

test("adds, switches and removes a tag", () => {
  expect(setTag("", "ramp", "included")).toBe("otag:ramp");
  expect(setTag("t:elf otag:ramp", "ramp", "excluded")).toBe("t:elf -otag:ramp");
  expect(setTag("t:elf -otag:ramp mv=1", "ramp", null)).toBe("t:elf mv=1");
  expect(tagState("t:elf -otag:ramp", "ramp")).toBe("excluded");
  expect(tagState("otag:ramp-other", "ramp")).toBeNull();
});

test("a new tag applies to every part of an 'or'", () => {
  const query = setTag("t:elf or t:goblin", "ramp", "included");
  expect(query).toBe("(t:elf or t:goblin) otag:ramp");
  expect(setTag(query, "draw", "included")).toBe("(t:elf or t:goblin) otag:ramp otag:draw");
});

test("finds the cards that a theme hides", () => {
  expect(leftOutQuery("t:elf -theme:typal mv=1")).toBe("t:elf mv=1 theme:typal");
  expect(leftOutQuery("-(theme:typal -otag:typal-elf) -mentions:artifacts r:rare"))
    .toBe("r:rare ((theme:typal -otag:typal-elf) or mentions:artifacts)");
  expect(leftOutQuery("theme:typal -otag:ramp")).toBeNull();
  expect(leftOutQuery("t:elf or t:goblin -theme:typal")).toBeNull();
});
