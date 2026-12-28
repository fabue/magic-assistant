import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Status, UpdateProgress } from "../shared/types.ts";
import { openDatabase, SCHEMA_VERSION } from "./db.ts";
import { importCards } from "./import.ts";
import type { CardSource } from "./model.ts";

/**
 * Owns the card database file. An update builds a second file and swaps it in
 * at the end, so searching keeps working and a failed update changes nothing.
 * Personal data, such as a collection, must live in a different file.
 */
export class CardStore {
  db: DatabaseSync | null = null;
  private progress: UpdateProgress = { running: false, step: "", error: null };
  private readonly file: string;
  private readonly source: CardSource;

  constructor(folder: string, source: CardSource) {
    mkdirSync(folder, { recursive: true });
    this.file = join(folder, "cards.db");
    this.source = source;
    this.open();
  }

  /** Ignores a database that was made by a different version of this site. */
  private open(): void {
    if (!existsSync(this.file)) return;
    const db = openDatabase(this.file);
    if (db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get()?.value === SCHEMA_VERSION) this.db = db;
    else db.close();
  }

  status(): Status {
    const meta = (key: string) => this.db?.prepare("SELECT value FROM meta WHERE key = ?").get(key)?.value;
    return {
      ready: this.db !== null,
      cards: Number(meta("cards") ?? 0),
      dataDate: (meta("data_date") as string | undefined) ?? null,
      update: { ...this.progress },
    };
  }

  /** Does nothing if an update is already running. Failures end up in status(). */
  async update(onStep: (step: string) => void = () => {}): Promise<void> {
    if (this.progress.running) return;
    const report = (step: string) => {
      this.progress = { running: true, step, error: null };
      onStep(step);
    };
    report(`Looking for the latest ${this.source.name} data`);
    const next = `${this.file}.new`;
    try {
      const release = await this.source.latest();
      if (release.date !== this.status().dataDate) {
        rmSync(next, { force: true });
        await importCards(next, release, report);
        this.db?.close();
        this.db = null;
        renameSync(next, this.file);
      }
      this.progress = { running: false, step: "", error: null };
    } catch (error) {
      rmSync(next, { force: true });
      this.progress = { running: false, step: "", error: error instanceof Error ? error.message : String(error) };
    } finally {
      if (!this.db) this.open();
    }
  }
}
