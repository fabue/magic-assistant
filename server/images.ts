import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { SCRYFALL_HEADERS } from "./sources/scryfall.ts";

/** Keeps every image that was shown once, so it is downloaded only one time. */
export class ImageCache {
  private readonly folder: string;
  private readonly pending = new Map<string, Promise<Buffer>>();

  constructor(folder: string) {
    this.folder = folder;
  }

  async get(url: string): Promise<{ data: Buffer; type: string }> {
    const extension = new URL(url).pathname.split(".").pop() ?? "jpg";
    // The URL changes when the source improves an image, which makes this a new file.
    const name = createHash("sha256").update(url).digest("hex").slice(0, 32);
    const folder = join(this.folder, name.slice(0, 2));
    const path = join(folder, `${name}.${extension}`);
    const type = extension === "webp" ? "image/webp" : extension === "png" ? "image/png" : "image/jpeg";
    try {
      return { data: await readFile(path), type };
    } catch {
      let download = this.pending.get(path);
      if (!download) {
        download = this.download(url, folder, path).finally(() => this.pending.delete(path));
        this.pending.set(path, download);
      }
      return { data: await download, type };
    }
  }

  private async download(url: string, folder: string, path: string): Promise<Buffer> {
    const response = await fetch(url, { headers: SCRYFALL_HEADERS });
    if (!response.ok) throw new Error(`Image download failed with status ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    await mkdir(folder, { recursive: true });
    // Renaming is atomic, so a crash can't leave half an image in the cache.
    const temporary = `${path}.${randomUUID()}`;
    await writeFile(temporary, data);
    await rename(temporary, path);
    return data;
  }
}
