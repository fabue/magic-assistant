/**
 * Themes answer "does this card need a certain kind of deck?". They combine
 * community tags with rules of our own, because a tag alone doesn't tell
 * whether a card relies on something or only mentions it.
 */
import type { DatabaseSync } from "node:sqlite";
import type { Theme } from "../shared/types.ts";
import { withoutReminders } from "./text.ts";

interface ThemeDefinition {
  id: string;
  title: string;
  /** Other names that work in a query. */
  aliases: string[];
  /** Cards with one of these tags at least mention the theme. */
  tags: string[];
  /** Decides by rules text. Cards that nobody has tagged yet need clearer wording, so "tagged" says which case it is. */
  reliesByText?: (text: string, tagged: boolean) => boolean;
  /** For themes where tags are enough: these and their narrower tags don't show that a card relies on the theme. */
  incidentalTags?: string[];
  /** Tags that only group other tags, so they say nothing on their own. */
  groupTags?: string[];
  /** The narrower tags of this one can be kept while the rest of the theme is hidden. */
  keepFrom?: string;
}

const PERMANENT = "(?:artifact|creature|land|enchantment|planeswalker|battle|permanent|instant|sorcery|legendary|token)s?";
const NOT_ONLY_ARTIFACTS = new RegExp(
  `\\b(?:${PERMANENT}(?:,| or| and/or| and),? (?:(?:or|and|and/or|an?|another|target|other|nontoken) )*)+${PERMANENT}\\b`, "g");

/** Wording that mentions artifacts without asking you to have any. The order matters. */
const INCIDENTAL: [RegExp, string][] = [
  [/\bnon-?artifact\b/g, "other"],
  [/\bthis \w+ (or|and) (another|other)\b/g, "$2"],
  [/\bthis artifact\b/g, "~"],
  // Making a token needs nothing, unless it copies an artifact. A token's own abilities stay in the text.
  [/\bcreates? (?:(?!cop(?:y|ies)\b)[^."])*?\btokens?\b/g, ""],
  // Works with other cards just as well, such as "sacrifice an artifact or creature".
  [NOT_ONLY_ARTIFACTS, "something"],
  [/\b(?:become|becomes|is|are|it's|they're) (?:(?:an?|the|\d+\/\d+|white|blue|black|red|green|colorless|legendary) )*(?:\w+ )?artifacts?\b/g, ""],
  // Aimed at other players.
  [/\bput (?:\w+ )?target artifacts? on\b/g, ""],
  [/\b(?:by|from) artifacts?(?: creatures?)?\b/g, ""],
  [/\b(?:destroy|exile|counter|tap|gain control of) (?:(?:all|each|another|other|up to|one|two|three|x|any number of) )*(?:target )?(?:noncreature )?artifacts?\b(?! (?:cards?|you control))/g, ""],
  [/\bartifacts?(?: \w+)? (?:an opponent|your opponents|each opponent|target opponent|that player|target player|defending player|its controller)\b/g, ""],
  [/\b(?:opponent|player)s? (?:casts?|sacrifices?|controls?|activates?)[^.]*/g, ""],
];

/** Wording that clearly asks you to have artifacts of your own. */
const YOUR_ARTIFACTS = new RegExp([
  "artifacts?(?: \\w+){0,2} you control(?! named)",
  "(?:sacrifice|discard|exile|tap|return|reveal|put|cast|play) (?:(?:an?|another|one|two|three|x|up to|any number of|or more|other|untapped|target|nontoken|noncreature) )+artifacts?",
  "artifact (?:creature )?cards? (?:from|in|with [^.]* from) your",
  "artifact (?:creature )?spells you cast",
].map((pattern) => `\\b${pattern}\\b`).join("|"));

export function reliesOnArtifacts(text: string, tagged: boolean): boolean {
  let rest = withoutReminders(text);
  if (/\b(?:affinity for artifacts|metalcraft|improvise|modular)\b/.test(rest)) return true;
  for (const [pattern, replacement] of INCIDENTAL) rest = rest.replace(pattern, replacement);
  return (tagged ? /\bartifacts?\b/ : YOUR_ARTIFACTS).test(rest);
}

export const THEMES: ThemeDefinition[] = [
  {
    id: "artifacts", title: "Artifact synergy", aliases: ["artifact"],
    tags: ["synergy-artifact", "synergy-artifact-creature", "sacrifice-outlet-artifact", "recursion-artifact", "tutor-artifact"],
    reliesByText: reliesOnArtifacts,
  },
  {
    id: "typal", title: "Creature type synergy (typal)", aliases: ["tribal", "kindred"],
    tags: ["typal", "hate-typal"],
    // Cards that amass bring their own Army.
    incidentalTags: ["typal-army", "hate-typal"],
    groupTags: ["typal", "typal-creature", "noncreature-typal", "typal-coupling", "typal-coupling-distinct"],
    keepFrom: "typal-creature",
  },
];

export const findTheme = (name: string): ThemeDefinition | undefined =>
  THEMES.find((theme) => theme.id === name || theme.aliases.includes(name));

const slots = (values: string[]) => values.map(() => "?").join(", ");

/** Fills the card_themes table. Needs the cards and tags to be there. */
export function importThemes(db: DatabaseSync): void {
  const insert = db.prepare("INSERT INTO card_themes (theme, card, relies) VALUES (?, ?, ?)");
  for (const theme of THEMES) {
    const tagged = new Set(db.prepare(`SELECT card FROM card_tags JOIN tags ON tags.id = tag WHERE slug IN (${slots(theme.tags)})`)
      .all(...theme.tags).map((row) => row.card as number));
    const relies = theme.reliesByText ? byText(db, tagged, theme.reliesByText) : byTags(db, theme);
    for (const card of new Set([...tagged, ...relies])) insert.run(theme.id, card, +relies.has(card));
  }
}

function byText(db: DatabaseSync, tagged: Set<number>, test: (text: string, tagged: boolean) => boolean): Set<number> {
  const relies = new Set<number>();
  for (const card of db.prepare("SELECT id, text_search FROM cards").iterate()) {
    const id = card.id as number;
    if (test(card.text_search as string, tagged.has(id))) relies.add(id);
  }
  return relies;
}

/** A card relies on the theme if it has a telling tag, or if nothing suggests that the theme is incidental. */
function byTags(db: DatabaseSync, { tags, incidentalTags = [], groupTags = [] }: ThemeDefinition): Set<number> {
  const rows = db.prepare(`
    WITH RECURSIVE
      incidental(tag) AS (
        SELECT id FROM tags WHERE slug IN (${slots(incidentalTags)})
        UNION SELECT p.tag FROM tag_parents p JOIN incidental i ON p.parent = i.tag),
      related(tag) AS (
        SELECT id FROM tags WHERE slug IN (${slots(tags)})
        UNION SELECT p.tag FROM tag_parents p JOIN related r ON p.parent = r.tag)
    SELECT card, MAX(tag IN incidental) AS incidental,
      MAX(tag NOT IN incidental AND slug NOT IN (${slots(groupTags)})) AS telling
    FROM card_tags JOIN tags ON tags.id = tag
    WHERE direct = 1 AND tag IN related GROUP BY card`).all(...incidentalTags, ...tags, ...groupTags);
  return new Set(rows.filter((row) => row.telling || !row.incidental).map((row) => row.card as number));
}

const KEEP_LABELS: Record<string, string> = {
  "typal-choose": "Any type you choose", "typal-share": "Creatures that share a type",
  "typal-each": "Each creature type", "typal-exclusion": "All types except some",
};

export function listThemes(db: DatabaseSync): Theme[] {
  return THEMES.map(({ id, title, keepFrom, incidentalTags = [], groupTags = [] }) => ({
    id, title,
    keep: keepFrom === undefined ? [] : db.prepare(`
      SELECT t.slug, t.label FROM tags t JOIN tag_parents ON tag = t.id JOIN tags p ON p.id = parent
      WHERE p.slug = ? AND t.cards > 0 AND t.slug LIKE 'typal-%'`).all(keepFrom)
      .map((row) => ({ slug: row.slug as string, label: KEEP_LABELS[row.slug as string] ?? typeName(row.slug as string) }))
      .filter(({ slug }) => !incidentalTags.includes(slug) && !groupTags.includes(slug))
      .sort((a, b) => a.label.localeCompare(b.label)),
  }));
}

const typeName = (slug: string) => {
  const name = slug.replace(/^typal-/, "").replaceAll("-", " ");
  return name[0]!.toUpperCase() + name.slice(1);
};
