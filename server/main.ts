import { readFile } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app.ts";
import { ImageCache } from "./images.ts";
import { scryfall } from "./sources/scryfall.ts";
import { CardStore } from "./store.ts";

const port = Number(process.env.PORT ?? 4321);
const store = new CardStore("data", scryfall);
const app = createApp(store, new ImageCache("data/images"));

app.use("*", serveStatic({ root: "dist" }));
app.get("*", async (c) => c.html(await readFile("dist/index.html", "utf8")));

const server = serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => {
  console.log(`Magic Assistant is running at http://localhost:${port}`);
  if (!store.db) {
    console.log("First start: downloading the card library (about 70 MB).");
    void store.update().then(() => {
      const { error } = store.status().update;
      console.log(error ? `The download failed: ${error}` : "The card library is ready.");
    });
  }
});
server.on("error", (error: NodeJS.ErrnoException) => {
  console.error(error.code === "EADDRINUSE"
    ? `Port ${port} is already in use. Try: PORT=4322 npm start`
    : error);
  process.exit(1);
});
