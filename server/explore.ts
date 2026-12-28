import type { DatabaseSync } from "node:sqlite";
import type { ExampleCard, Goal, GoalPage, TagPage, TagTile } from "../shared/types.ts";
import { GOALS, PLAIN_TAGS, type GoalDefinition } from "./goals.ts";

interface Row { id: number; slug: string; label: string; description: string | null; cards: number; examples: string; narrower: number }

const TILE_EXAMPLES = 3;
const PAGE_EXAMPLES = 12;

/** Tags about a card's history, wording or design. They stay searchable, but don't help to find cards. */
const TRIVIA = /^cycle|-cycle$|errata|deprecated|with-set-|^un-|^unique-|templating|storyline|card-names|^dnd|digital-only|vanilla/;

const COLUMNS = `t.id, t.slug, t.label, t.description, t.cards, t.examples,
  (SELECT group_concat(n.slug, ' ') FROM tag_parents JOIN tags n ON n.id = tag WHERE parent = t.id AND n.cards > 0) AS children`;

function toRow(raw: Record<string, unknown>): Row {
  const children = String(raw.children ?? "").split(" ").filter((slug) => slug && !TRIVIA.test(slug));
  return { ...raw, narrower: children.length } as unknown as Row;
}

function findTags(db: DatabaseSync, slugs: string[]): Row[] {
  const statement = db.prepare(`SELECT ${COLUMNS} FROM tags t WHERE t.slug = ? AND t.cards > 0`);
  return slugs.flatMap((slug) => {
    const row = statement.get(slug);
    return row ? toRow(row) : [];
  });
}

/** Descriptions come from the community and may contain Markdown links. */
const plain = (text: string | null) => text?.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`]{1,2}(\S[^*_`]*)[*_`]{1,2}/g, "$1").trim() || null;

const plainLabel = (slug: string, label: string) => PLAIN_TAGS[slug]?.[0] ?? label.replaceAll("-", " ");

/**
 * Chooses popular example cards. Cards in "used" are avoided if possible,
 * because staples such as Sol Ring would otherwise stand for every tag.
 */
function examples(db: DatabaseSync, row: Row, count: number, used = new Set<number>()): ExampleCard[] {
  const ids = JSON.parse(row.examples) as number[];
  const fresh = ids.filter((id) => !used.has(id));
  const chosen = [...fresh, ...ids.filter((id) => used.has(id))].slice(0, count);
  for (const id of chosen) used.add(id);
  const find = db.prepare(`SELECT c.card_id AS id, c.name, p.print_id AS printId, MAX(p.preference)
    FROM cards c JOIN prints p ON p.card = c.id WHERE c.id = ? AND p.extra = 0`);
  return chosen.map((id) => {
    const card = find.get(id)!;
    return { id: String(card.id), printId: String(card.printId), name: String(card.name) };
  });
}

function toTile(db: DatabaseSync, row: Row, count: number, used?: Set<number>): TagTile {
  return {
    slug: row.slug,
    label: plainLabel(row.slug, row.label),
    description: PLAIN_TAGS[row.slug]?.[1] ?? plain(row.description),
    cards: row.cards,
    narrower: row.narrower,
    examples: examples(db, row, count, used),
  };
}

const tiles = (db: DatabaseSync, rows: Row[]): TagTile[] => {
  const used = new Set<number>();
  return rows.map((row) => toTile(db, row, TILE_EXAMPLES, used));
};

function toGoal(db: DatabaseSync, { id, title, description, tags }: GoalDefinition): Goal {
  const used = new Set<number>();
  return {
    id, title, description,
    // One card each from the first tags shows how varied a goal is.
    examples: findTags(db, tags.slice(0, TILE_EXAMPLES)).flatMap((row) => examples(db, row, 1, used)),
  };
}

export const exploreGoals = (db: DatabaseSync): Goal[] => GOALS.map((goal) => toGoal(db, goal));

export function exploreGoal(db: DatabaseSync, id: string): GoalPage | null {
  const goal = GOALS.find((item) => item.id === id);
  return goal ? { ...toGoal(db, goal), tags: tiles(db, findTags(db, goal.tags)) } : null;
}

export function exploreTag(db: DatabaseSync, slug: string): TagPage | null {
  const [row] = findTags(db, [slug]);
  if (!row) return null;
  const related = (condition: string) => db.prepare(`SELECT ${COLUMNS} FROM tags t
    WHERE t.cards > 0 AND t.id IN (${condition}) ORDER BY t.cards DESC`).all(row.id).map(toRow)
    .filter((other) => !TRIVIA.test(other.slug));
  return {
    ...toTile(db, row, PAGE_EXAMPLES),
    broader: related("SELECT parent FROM tag_parents WHERE tag = ?")
      .map((parent) => ({ slug: parent.slug, label: plainLabel(parent.slug, parent.label) })),
    goals: GOALS.filter((goal) => goal.tags.includes(slug)).map(({ id, title }) => ({ id, title })),
    children: tiles(db, related("SELECT tag FROM tag_parents WHERE parent = ?")),
  };
}
