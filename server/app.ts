import { Hono } from "hono";
import { exploreGoal, exploreGoals, exploreTag } from "./explore.ts";
import type { ImageCache } from "./images.ts";
import { getCard, imageUrl, isSortKey, searchCards, suggestTags } from "./search.ts";
import { QueryError } from "./query/parse.ts";
import type { CardStore } from "./store.ts";
import { listThemes } from "./themes.ts";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function createApp(store: CardStore, images: ImageCache): Hono {
  const app = new Hono();

  // Stops other websites open in the same browser from using this server.
  app.use("/api/*", async (c, next) => {
    if (!LOCAL_HOSTS.has(new URL(c.req.url).hostname)) return c.json({ error: "Only available on this computer." }, 403);
    if (c.req.method !== "GET" && c.req.header("X-Requested-With") !== "magic-assistant") {
      return c.json({ error: "Missing header." }, 403);
    }
    return next();
  });

  app.get("/api/status", (c) => c.json(store.status()));

  app.post("/api/update", (c) => {
    void store.update();
    return c.json(store.status(), 202);
  });

  app.use("/api/*", async (c, next) => {
    if (!store.db) return c.json({ error: "The cards haven't been downloaded yet." }, 503);
    return next();
  });

  app.get("/api/search", (c) => {
    const { q = "", page, order, direction } = c.req.query();
    try {
      return c.json(searchCards(store.db!, {
        query: q,
        page: Number.parseInt(page ?? "1", 10) || 1,
        order: isSortKey(order) ? order : undefined,
        direction: direction === "asc" || direction === "desc" ? direction : undefined,
      }));
    } catch (error) {
      if (error instanceof QueryError) return c.json({ error: error.message }, 400);
      throw error;
    }
  });

  app.get("/api/cards/:id", (c) => {
    const card = getCard(store.db!, c.req.param("id"));
    return card ? c.json(card) : c.json({ error: "This card doesn't exist." }, 404);
  });

  app.get("/api/tags", (c) => c.json(suggestTags(store.db!, c.req.query("q") ?? "")));

  app.get("/api/themes", (c) => c.json(listThemes(store.db!)));

  app.get("/api/explore", (c) => c.json(exploreGoals(store.db!)));
  app.get("/api/explore/goal/:id", (c) => {
    const goal = exploreGoal(store.db!, c.req.param("id"));
    return goal ? c.json(goal) : c.json({ error: "This goal doesn't exist." }, 404);
  });
  app.get("/api/explore/tag/:slug", (c) => {
    const tag = exploreTag(store.db!, c.req.param("slug"));
    return tag ? c.json(tag) : c.json({ error: "This tag doesn't exist." }, 404);
  });

  app.get("/api/images/:print/:side/:size", async (c) => {
    const { print, side, size } = c.req.param();
    if ((side !== "front" && side !== "back") || (size !== "grid" && size !== "large")) return c.notFound();
    const url = imageUrl(store.db!, print, side, size);
    if (!url) return c.notFound();
    try {
      const { data, type } = await images.get(url);
      return c.body(new Uint8Array(data), 200, { "Content-Type": type, "Cache-Control": "private, max-age=604800" });
    } catch {
      return c.json({ error: "The image couldn't be downloaded." }, 502);
    }
  });

  app.all("/api/*", (c) => c.json({ error: "Not found." }, 404));
  return app;
}
