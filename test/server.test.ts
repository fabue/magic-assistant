import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { createApp } from "../server/app.ts";
import { ImageCache } from "../server/images.ts";
import { searchCards } from "../server/search.ts";
import { CardStore } from "../server/store.ts";
import { CARDS, release, source, temporaryFolder } from "./fixture.ts";

const setup = async () => {
  const folder = temporaryFolder();
  const store = new CardStore(folder, source(async () => release()));
  await store.update();
  return { folder, store, app: createApp(store, new ImageCache(join(folder, "images"))) };
};

test("searches over HTTP and explains mistakes", async () => {
  const { app } = await setup();
  const good = await app.request("http://localhost/api/search?q=t:elf");
  expect(await good.json()).toMatchObject({ total: 1, cards: [{ name: "Mossy Scribe" }] });
  const bad = await app.request("http://localhost/api/search?q=mv:many");
  expect(bad.status).toBe(400);
  expect(await bad.json()).toEqual({ error: '"mv" needs a number, not "many".' });
});

test("refuses other websites", async () => {
  const { app } = await setup();
  expect((await app.request("http://evil.example/api/status")).status).toBe(403);
  expect((await app.request("http://localhost/api/update", { method: "POST" })).status).toBe(403);
});

test("says so when there are no cards yet", async () => {
  const store = new CardStore(temporaryFolder(), source(async () => release()));
  const app = createApp(store, new ImageCache(temporaryFolder()));
  expect((await app.request("http://localhost/api/search?q=elf")).status).toBe(503);
  expect(await (await app.request("http://localhost/api/status")).json()).toMatchObject({ ready: false });
});

test("a failed update keeps the old cards", async () => {
  const folder = temporaryFolder();
  let latest = async () => release();
  const store = new CardStore(folder, source(() => latest()));
  await store.update();
  latest = async () => ({
    ...release(CARDS, "2026-02-02T00:00:00Z"),
    async *tags() { throw new Error("connection lost"); },
  });
  await store.update();
  expect(store.status()).toMatchObject({ ready: true, dataDate: "2026-01-01T00:00:00Z", update: { error: "connection lost" } });
  expect(searchCards(store.db!, { query: "t:elf" }).total).toBe(1);
  expect(existsSync(join(folder, "cards.db.new"))).toBe(false);

  latest = async () => release(CARDS.slice(0, 1), "2026-03-03T00:00:00Z");
  await store.update();
  expect(store.status()).toMatchObject({ cards: 1, dataDate: "2026-03-03T00:00:00Z", update: { error: null } });
});

test("downloads each image only once", async () => {
  const { app } = await setup();
  const download = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("picture"));
  const path = "http://localhost/api/images/print-scribe/front/grid";
  const [first, second] = await Promise.all([app.request(path), app.request(path)]);
  expect(await first.text()).toBe("picture");
  expect(await second.text()).toBe("picture");
  expect((await app.request(path)).headers.get("content-type")).toBe("image/webp");
  expect(download).toHaveBeenCalledTimes(1);
  expect((await app.request(path.replace("front", "back"))).status).toBe(404);
  download.mockRestore();
});
