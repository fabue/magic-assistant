import type { DatabaseSync } from "node:sqlite";
import type { SortDirection, SortKey } from "../../shared/types.ts";
import { parseColors } from "../colors.ts";
import { parseMana } from "../db.ts";
import { tagName } from "../import.ts";
import { RARITIES } from "../model.ts";
import { normalizeName, normalizeText } from "../text.ts";
import { GROUPS } from "./groups.ts";
import { findTheme } from "../themes.ts";
import { parseQuery, QueryError, type Node, type Operator } from "./parse.ts";

type Value = string | number;

export interface CompiledQuery {
  /** A condition on "c" (cards) and "p" (prints). */
  where: string;
  params: Value[];
  order: SortKey | null;
  direction: SortDirection | null;
  uniquePrints: boolean;
  warnings: string[];
}

type Filter = Extract<Node, { kind: "filter" }>;
interface Condition { sql: string; params: Value[] }

const sql = (text: string, ...params: Value[]): Condition => ({ sql: text, params });
const NOTHING = sql("0");
const ALWAYS = sql("1");

const SORT_NAMES: Record<string, SortKey> = {
  name: "name", edhrec: "edhrec", popularity: "edhrec", cmc: "mv", mv: "mv", manavalue: "mv", eur: "eur", usd: "usd",
  released: "released", date: "released", rarity: "rarity", power: "power", pow: "power",
  toughness: "toughness", tou: "toughness",
};

const NUMBERS: Record<string, string> = {
  mv: "c.mv", cmc: "c.mv", manavalue: "c.mv",
  pow: "c.power", power: "c.power", tou: "c.toughness", toughness: "c.toughness",
  loy: "c.loyalty", loyalty: "c.loyalty", pt: "c.power + c.toughness", powtou: "c.power + c.toughness",
  eur: "COALESCE(p.eur, p.eur_foil)", usd: "COALESCE(p.usd, p.usd_foil)",
  year: "CAST(substr(p.released, 1, 4) AS INTEGER)", edhrec: "c.edhrec_rank",
};

const COLOR_COUNT = (column: string) =>
  `((${column} & 1) + (${column} >> 1 & 1) + (${column} >> 2 & 1) + (${column} >> 3 & 1) + (${column} >> 4 & 1))`;

const type = (word: string) => `instr(c.type_search, '${word}')`;
const frontType = (word: string) => `instr(c.front_type, '${word}')`;
const layouts = (...names: string[]) => `c.layout IN (${names.map((name) => `'${name}'`).join(", ")})`;
const finish = (name: string) => `instr(p.finishes, '|${name}|')`;

const IS: Record<string, string> = {
  commander: `((${frontType("legendary")} AND (${frontType("creature")}
    OR ((${frontType("vehicle")} OR ${frontType("spacecraft")}) AND c.power IS NOT NULL)))
    OR instr(c.text_search, 'can be your commander')
    OR (${frontType("legendary")} AND ${frontType("background")}))
    AND c.id NOT IN (SELECT card FROM legalities WHERE format = 'commander' AND status = 'banned')`,
  permanent: `(NOT (${frontType("instant")} OR ${frontType("sorcery")})
    OR (c.layout = 'modal_dfc' AND ${type("// land")}))`,
  spell: `NOT ${frontType("land")}`,
  historic: `(${type("legendary")} OR ${type("artifact")} OR ${type("saga")})`,
  vanilla: "c.vanilla",
  multicolor: `${COLOR_COUNT("c.colors")} > 1`,
  colorless: "c.colors = 0",
  reserved: "c.reserved", gamechanger: "c.game_changer",
  reprint: "p.reprint", firstprint: "NOT p.reprint", promo: "p.promo", digital: "p.digital",
  fullart: "p.full_art", full: "p.full_art",
  foil: finish("foil"), nonfoil: finish("nonfoil"), etched: finish("etched"),
  borderless: "p.border = 'borderless'", funny: "p.funny",
  split: layouts("split"), flip: layouts("flip"), transform: layouts("transform"), meld: layouts("meld"),
  mdfc: layouts("modal_dfc"), leveler: layouts("leveler"), adventure: layouts("adventure"), saga: layouts("saga"),
  dfc: layouts("transform", "modal_dfc", "meld"),
  token: layouts("token", "double_faced_token"), extra: "p.extra",
  ...GROUPS,
};

/** Cards of these types aren't part of normal decks, so other searches leave them out. */
const HIDDEN_TYPES = new Set(["vanguard", "plane", "scheme", "phenomenon"]);

/** Cards with two faces match if either face does, as on Scryfall. */
function eitherFace(condition: Condition): Condition {
  const back = condition.sql.replace(/c\.(power|toughness|loyalty|colors)\b/g, "c.$1_back");
  if (back === condition.sql) return condition;
  return sql(`(${condition.sql} OR COALESCE(${back}, 0))`, ...condition.params, ...condition.params);
}

/** Compares with ":" meaning "equals". */
function compare(expression: string, operator: Operator, value: Value): Condition {
  return sql(`(${expression}) ${operator === ":" ? "=" : operator} ?`, value);
}

/** These filters can't be ordered, so "<" is a mistake and "!=" means "not". */
const EQUALITY_ONLY = new Set([
  "name", "n", "t", "type", "o", "oracle", "text", "fo", "fulloracle", "ft", "flavor", "a", "artist",
  "kw", "keyword", "produces", "s", "set", "e", "edition", "st", "settype", "game",
  "f", "format", "legal", "banned", "restricted", "otag", "oracletag", "function", "theme", "mentions", "is", "has", "not",
]);

function requireEquals({ key, operator, value }: Filter): void {
  if (EQUALITY_ONLY.has(key) && operator !== ":" && operator !== "=" && operator !== "!=") {
    throw new QueryError(`"${key}" can't be used with "${operator}". Try ${key}:${value}.`);
  }
}

function matchText(filter: Filter, column: string, normalize: (text: string) => string): Condition {
  if (filter.regex) {
    try {
      new RegExp(filter.value);
    } catch {
      throw new QueryError(`"/${filter.value}/" is not a valid pattern.`);
    }
    const target = filter.value.includes("~") ? `tilde(c.name, ${column})` : column;
    return sql(`matches(?, ${target})`, filter.value);
  }
  const value = normalize(filter.value);
  return sql(`instr(${value.includes("~") ? `tilde(c.name, ${column})` : column}, ?)`, value);
}

function matchColors(filter: Filter, column: string, defaultOperator: Operator): Condition {
  const { key, value } = filter;
  const operator = filter.operator === ":" ? defaultOperator : filter.operator;
  const count = COLOR_COUNT(column);
  if (/^\d+$/.test(value)) return compare(count, filter.operator, Number(value));
  if (/^(m|multi|multicolor)$/i.test(value)) return sql(`${count} > 1`);
  const mask = parseColors(value);
  if (mask === null) throw new QueryError(`"${value}" is not a colour. Use letters such as ${key}:wu.`);
  // "At least colourless" would match every card, which is never what is meant.
  if (mask === 0 && (operator === ">=" || operator === "=")) return sql(`${column} = 0`);
  const atLeast = `(${column} & ${mask}) = ${mask}`;
  const atMost = `(${column} & ~${mask}) = 0`;
  switch (operator) {
    case "=": return sql(`${column} = ${mask}`);
    case "!=": return sql(`${column} <> ${mask}`);
    case ">": return sql(`(${atLeast} AND ${column} <> ${mask})`);
    case "<": return sql(`(${atMost} AND ${column} <> ${mask})`);
    case "<=": return sql(`(${atMost})`);
    default: return sql(`(${atLeast})`);
  }
}

export function compileQuery(db: DatabaseSync, query: string): CompiledQuery {
  const result: CompiledQuery = {
    where: "1", params: [], order: null, direction: null, uniquePrints: false, warnings: [],
  };
  let includeExtras = false;

  function legality(filter: Filter, statuses: string[]): Condition {
    const format = filter.value.toLowerCase();
    if (!db.prepare("SELECT 1 FROM legalities WHERE format = ? LIMIT 1").get(format)) {
      result.warnings.push(`There is no format called "${filter.value}".`);
      return NOTHING;
    }
    const list = statuses.map((status) => `'${status}'`).join(", ");
    return sql(`c.id IN (SELECT card FROM legalities WHERE format = ? AND status IN (${list}))`, format);
  }

  function tag(filter: Filter): Condition {
    const row = db.prepare("SELECT tag FROM tag_names WHERE name = ?").get(tagName(filter.value));
    if (!row) {
      result.warnings.push(`There is no tag called "${filter.value}".`);
      return NOTHING;
    }
    return sql("c.id IN (SELECT card FROM card_tags WHERE tag = ?)", row.tag as number);
  }

  /** "t:rat" finds Rats but not Pirates. A word that is no type of its own, such as "merf", may be part of one. */
  function cardType(filter: Filter): Condition {
    if (filter.regex) return matchText(filter, "c.type_search", normalizeText);
    const value = normalizeText(filter.value).trim();
    const hidden = HIDDEN_TYPES.has(value);
    if (hidden) includeExtras = true;
    // "urza" is a word of its own in "urza's", but "power" isn't one in "power-plant".
    const word = `(?<![\\w-])${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`;
    // Joke cards have types such as "Art", which would otherwise hide every artifact.
    const known = hidden || db.prepare(`SELECT 1 FROM cards c WHERE instr(c.type_search, ?) AND matches(?, c.type_search)
      AND c.id IN (SELECT card FROM legalities) LIMIT 1`).get(value, word);
    return known
      ? sql("(instr(c.type_search, ?) AND matches(?, c.type_search))", value, word)
      : sql("instr(c.type_search, ?)", value);
  }

  function devotion(filter: Filter): Condition {
    const symbols = filter.value.toLowerCase().match(/\{[^}]*\}|[^{}]/g) ?? [];
    const colors = /^\{?([wubrg])(?:\/([wubrg]))?\}?$/.exec(symbols[0] ?? "");
    if (!colors || symbols.some((symbol) => symbol !== symbols[0])) {
      throw new QueryError(`"${filter.value}" is not a devotion. Repeat one colour, such as devotion:ggg or devotion:{u/b}{u/b}.`);
    }
    const operator = filter.operator === ":" ? ">=" : filter.operator;
    const count = compare(`devotion(c.mana_cost, '${colors[1]}${colors[2] ?? ""}')`, operator, symbols.length);
    // Only permanents add to devotion.
    return sql(`(NOT (${frontType("instant")} OR ${frontType("sorcery")}) AND ${count.sql})`, ...count.params);
  }

  function theme(filter: Filter): Condition {
    const found = findTheme(filter.value.toLowerCase());
    if (!found) {
      result.warnings.push(`There is no theme called "${filter.value}".`);
      return NOTHING;
    }
    const level = filter.key === "theme" ? " AND relies = 1" : "";
    return sql(`c.id IN (SELECT card FROM card_themes WHERE theme = ?${level})`, found.id);
  }

  function mana(filter: Filter): Condition {
    if (!parseMana(filter.value)) throw new QueryError(`"${filter.value}" is not a mana cost. Try mana:{2}{W}.`);
    const compared = "mana_compare(c.mana_cost, ?)";
    switch (filter.operator) {
      case "=": return sql(`${compared} = 3`, filter.value);
      case "!=": return sql(`${compared} <> 3`, filter.value);
      case ">": return sql(`${compared} = 1`, filter.value);
      case "<": return sql(`${compared} = 2`, filter.value);
      case "<=": return sql(`${compared} & 2`, filter.value);
      default: return sql(`${compared} & 1`, filter.value);
    }
  }

  function number(filter: Filter, expression: string): Condition {
    const value = filter.value.toLowerCase();
    if ((value === "even" || value === "odd") && expression === "c.mv") {
      return sql(`c.mv % 2 = ${value === "odd" ? 1 : 0}`);
    }
    const other = NUMBERS[value];
    if (other) return sql(`(${expression}) ${filter.operator === ":" ? "=" : filter.operator} (${other})`);
    if (!/^-?\d+(\.\d+)?$/.test(value)) {
      throw new QueryError(`"${filter.key}" needs a number, not "${filter.value}".`);
    }
    return compare(expression, filter.operator, Number(value));
  }

  function rarity(filter: Filter): Condition {
    const wanted = filter.value.toLowerCase();
    const index = RARITIES.findIndex((name) => name === wanted || (wanted.length === 1 && name[0] === wanted));
    if (index < 0) throw new QueryError(`"${filter.value}" is not a rarity. Use common, uncommon, rare or mythic.`);
    return compare("p.rarity", filter.operator, index);
  }

  /** Settings such as "order:edhrec" change the results as a whole, not which cards match. */
  function setting({ key, value }: Filter): Condition {
    const choice = value.toLowerCase();
    if (key === "order" || key === "sort") {
      if (SORT_NAMES[choice]) result.order = SORT_NAMES[choice];
      else result.warnings.push(`Can't sort by "${value}".`);
    } else if (key === "direction" || key === "dir") {
      if (choice === "asc" || choice === "desc") result.direction = choice;
      else result.warnings.push('"direction" must be asc or desc.');
    } else if (key === "unique") {
      result.uniquePrints = choice === "prints";
      if (choice !== "prints" && choice !== "cards") result.warnings.push('"unique" must be cards or prints.');
    } else if (choice === "extras") includeExtras = true;
    else result.warnings.push(`"include:${value}" isn't supported.`);
    return ALWAYS;
  }

  function filterCondition(filter: Filter): Condition {
    requireEquals(filter);
    const { key, operator, value } = filter;
    const numeric = NUMBERS[key];
    if (numeric) return eitherFace(number(filter, numeric));
    switch (key) {
      case "name": case "n":
        return matchText(filter, filter.regex ? "c.name" : "c.name_search", normalizeName);
      case "t": case "type": return cardType(filter);
      case "o": case "oracle": case "text": return matchText(filter, "c.text_search", normalizeText);
      case "fo": case "fulloracle": return matchText(filter, "c.full_text_search", normalizeText);
      case "ft": case "flavor": return matchText(filter, "p.flavor_search", normalizeText);
      case "a": case "artist": return matchText(filter, "p.artist_search", normalizeName);
      case "kw": case "keyword":
        return sql("instr(c.keywords, ?)", `|${value.toLowerCase()}|`);
      case "c": case "color": case "colors": return eitherFace(matchColors(filter, "c.colors", ">="));
      case "id": case "identity": case "ci": case "commander": return matchColors(filter, "c.color_identity", "<=");
      case "produces": {
        if (/^(c|colorless)$/i.test(value)) return sql("c.produces_colorless");
        return matchColors({ ...filter, operator: ":" }, "c.produces", ">=");
      }
      case "m": case "mana": return mana(filter);
      case "devotion": return devotion(filter);
      case "r": case "rarity": return rarity(filter);
      case "s": case "set": case "e": case "edition":
        // Someone who asks for a set wants all of it, including its tokens.
        includeExtras = true;
        // Set codes have up to five characters, so anything longer must be a set name.
        return value.length > 5
          ? sql("instr(lower(p.set_name), ?)", value.toLowerCase())
          : sql("p.set_code = ?", value.toLowerCase());
      case "st": case "settype": return sql("p.set_type = ?", value.toLowerCase());
      case "cn": case "number":
        if (operator === ":" || operator === "=") return sql("p.number = ?", value);
        return number(filter, "CAST(p.number AS INTEGER)");
      case "date":
        if (!/^\d{4}(-\d\d(-\d\d)?)?$/.test(value)) throw new QueryError('"date" needs a date such as 2024-06-30.');
        return compare("p.released", operator, value);
      case "game": return sql("instr(p.games, ?)", `|${value.toLowerCase()}|`);
      case "f": case "format": case "legal": return legality(filter, ["legal", "restricted"]);
      case "banned":
        // Some banned cards are hidden from normal searches because of their offensive content.
        includeExtras = true;
        return legality(filter, ["banned"]);
      case "restricted": return legality(filter, ["restricted"]);
      case "otag": case "oracletag": case "function": return tag(filter);
      case "theme": case "mentions": return theme(filter);
      case "is": case "has": case "not": {
        if (/^(token|extra)$/i.test(value)) includeExtras = true;
        const condition = Object.hasOwn(IS, value.toLowerCase()) ? IS[value.toLowerCase()] : undefined;
        if (!condition) {
          result.warnings.push(`"${key}:${value}" isn't supported yet.`);
          return NOTHING;
        }
        return sql(key === "not" ? `NOT COALESCE((${condition}), 0)` : `(${condition})`);
      }
      case "order": case "sort": case "direction": case "dir": case "unique": case "include": return setting(filter);
      default:
        throw new QueryError(`"${key}" isn't a filter this site knows.`);
    }
  }

  function visit(node: Node): Condition {
    switch (node.kind) {
      case "name": {
        const name = normalizeName(node.value);
        if (node.exact) return sql("instr(c.face_names, ?)", `|${name}|`);
        return name ? sql("instr(c.name_search, ?)", name) : ALWAYS;
      }
      case "not": return negate(visit(node.child));
      case "filter": {
        const condition = filterCondition(node);
        return node.operator === "!=" && EQUALITY_ONLY.has(node.key) ? negate(condition) : condition;
      }
      default: {
        const parts = node.children.map(visit);
        return {
          sql: `(${parts.map((part) => part.sql).join(node.kind === "and" ? " AND " : " OR ")})`,
          params: parts.flatMap((part) => part.params),
        };
      }
    }
  }
  // A missing value, such as the power of a land, must count as "doesn't match".
  const negate = (condition: Condition) => sql(`NOT COALESCE((${condition.sql}), 0)`, ...condition.params);

  const tree = parseQuery(query);
  if (tree) {
    const condition = visit(tree);
    result.where = condition.sql;
    result.params = condition.params;
  }
  if (!includeExtras) result.where = `p.extra = 0 AND ${result.where}`;
  return result;
}
