import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createDatabase } from "../server/db.ts";

const page = readFileSync("docs/architecture.html", "utf8");
const data = JSON.parse(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(page)![1]!) as {
  modules: { files: Record<string, string> }[];
  tables: { name: string }[];
};

test("the architecture page lists every source file", () => {
  const files = globSync("{server,shared,web/src,scripts}/**/*.{ts,tsx,css}").map((path) => path.replaceAll("\\", "/"));
  expect(data.modules.flatMap((module) => Object.keys(module.files)).sort()).toEqual(files.sort());
});

test("the architecture page lists every database table", () => {
  const db = createDatabase(":memory:");
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name as string);
  db.close();
  expect(data.tables.map((table) => table.name).sort()).toEqual(tables.sort());
});
