/** Which cards of a theme to hide: cards that rely on it, or all cards that mention it. */
export type HideLevel = "relies" | "mentions";

/** One statement about a card, such as "Artifact or Enchantment". Its words are types, or the slugs of tags. */
export interface Condition {
  words: string[];
  match: "any" | "all";
  /** Turns the whole statement around. */
  not: boolean;
}

/** Everything a person can choose in the filter panel. It is kept in the address, so a search can be bookmarked. */
export interface Filters {
  name: string;
  text: string;
  /** A card has to meet every one of these. */
  typeConditions: Condition[];
  /** What the card does. A card has to meet every one of these, too. */
  tagConditions: Condition[];
  identity: string[];
  /** Only cards that can be a commander. */
  commander: boolean;
  rarities: string[];
  mvMin: string;
  mvMax: string;
  maxEur: string;
  /** By theme, such as { typal: "relies" }. */
  hide: Record<string, HideLevel>;
  /** By theme, the tags whose cards stay in even though the theme is hidden. */
  keep: Record<string, string[]>;
}

export const EMPTY_FILTERS: Filters = {
  name: "", text: "", typeConditions: [], tagConditions: [], identity: [], commander: false, rarities: [],
  mvMin: "", mvMax: "", maxEur: "", hide: {}, keep: {},
};

const TEXTS = { name: "name", text: "text", mvMin: "mv-min", mvMax: "mv-max", maxEur: "max-eur" } as const;
const LISTS = { identity: "colors", rarities: "rarity" } as const;
const entries = <T extends object>(object: T) => Object.entries(object) as [keyof T, string][];

// A condition looks like "any:Artifact,Enchantment" or "not-all:Elf,Goblin".
const writeCondition = ({ words, match, not }: Condition) => `${not ? "not-" : ""}${match}:${words.join(",")}`;
function readCondition(text: string): Condition[] {
  const [, not, match, list] = /^(not-)?(any|all):(.+)$/.exec(text) ?? [];
  const words = list?.split(",").filter(Boolean) ?? [];
  return words.length ? [{ words, match: match as Condition["match"], not: Boolean(not) }] : [];
}

/** Says in words what a condition means. */
export function describeCondition({ words: all, match, not }: Condition, name = (word: string) => word): string {
  const words = all.map(name);
  if (words.length === 1) return not ? `Not ${words[0]}` : words[0]!;
  if (match === "any") return not ? `Neither ${words.join(" nor ")}` : words.join(" or ");
  return not ? `Not ${words.join(" and ")} together` : words.join(" and ");
}

/** Reads the filters from an address. */
export function readFilters(params: URLSearchParams): Filters {
  const filters: Filters = { ...EMPTY_FILTERS, commander: params.has("commander"),
    typeConditions: params.getAll("type").flatMap(readCondition),
    tagConditions: params.getAll("does").flatMap(readCondition), hide: {}, keep: {} };
  const list = (name: string) => (params.get(name) ?? "").split(",").filter(Boolean);
  for (const [key, name] of entries(TEXTS)) filters[key] = params.get(name) ?? "";
  for (const [key, name] of entries(LISTS)) filters[key] = list(name);
  for (const [name, value] of params) {
    const theme = /^without-(.+)$/.exec(name)?.[1];
    if (!theme || (value !== "relies" && value !== "mentions")) continue;
    filters.hide[theme] = value;
    if (list(`keep-${theme}`).length) filters.keep[theme] = list(`keep-${theme}`);
  }
  return filters;
}

/** The opposite of readFilters. */
export function writeFilters(filters: Filters): URLSearchParams {
  const params = new URLSearchParams();
  const add = (name: string, value: string) => { if (value) params.set(name, value); };
  for (const [key, name] of entries(TEXTS)) add(name, filters[key]);
  for (const [key, name] of entries(LISTS)) add(name, filters[key].join(","));
  for (const condition of filters.typeConditions) params.append("type", writeCondition(condition));
  for (const condition of filters.tagConditions) params.append("does", writeCondition(condition));
  add("commander", filters.commander ? "yes" : "");
  for (const [theme, level] of Object.entries(filters.hide)) {
    add(`without-${theme}`, level);
    add(`keep-${theme}`, (filters.keep[theme] ?? []).join(","));
  }
  return params;
}

// Quotes make sure that typed text is only ever a value, never a filter of its own.
const quote = (value: string) => (/^[\w-]+$/.test(value) ? value : `"${value.replaceAll('"', "")}"`);
const words = (text: string) => text.replaceAll('"', "").split(/\s+/).filter(Boolean);
const amount = (key: string, value: string) => /^\d+(\.\d+)?$/.test(value) && `${key}${value}`;
const anyOf = (terms: string[]) => (terms.length > 1 ? `(${terms.join(" or ")})` : terms);

function conditionQuery(filter: "t" | "otag", { words, match, not }: Condition): string {
  const terms = words.map((word) => `${filter}:${quote(word)}`);
  return `${not ? "-" : ""}${terms.length > 1 ? `(${terms.join(match === "any" ? " or " : " ")})` : terms[0]}`;
}

/** Finds the cards that belong to a theme, except the kept ones. */
function themeQuery(theme: string, level: HideLevel, keep: string[] = []): string {
  const filter = `${level === "relies" ? "theme" : "mentions"}:${quote(theme)}`;
  return keep.length ? `(${[filter, ...keep.map((tag) => `-otag:${quote(tag)}`)].join(" ")})` : filter;
}
const themeQueries = ({ hide, keep }: Filters) =>
  Object.entries(hide).map(([theme, level]) => themeQuery(theme, level, keep[theme]));

function withoutThemes(filters: Filters) {
  const mv = filters.mvMin && filters.mvMin === filters.mvMax
    ? [amount("mv=", filters.mvMin)]
    : [amount("mv>=", filters.mvMin), amount("mv<=", filters.mvMax)];
  const text = words(filters.text).join(" ");
  return [
    // The site is for Commander, so other cards never show up.
    "f:commander",
    ...words(filters.name).map((word) => `name:${quote(word)}`),
    filters.identity.length && `id:${quote(filters.identity.join(""))}`,
    filters.commander && "is:commander",
    ...mv,
    ...filters.typeConditions.map((condition) => conditionQuery("t", condition)),
    anyOf(filters.rarities.map((rarity) => `r:${quote(rarity)}`)),
    text && `o:${quote(text)}`,
    ...filters.tagConditions.map((condition) => conditionQuery("otag", condition)),
    amount("eur<=", filters.maxEur),
  ];
}

const join = (terms: unknown[]) => terms.flat().filter(Boolean).join(" ");

/** The query for the server. People never see it. */
export const buildQuery = (filters: Filters): string =>
  join([...withoutThemes(filters), ...themeQueries(filters).map((query) => `-${query}`)]);

/** The query for the cards that "Hide synergies" hides. Null if nothing is hidden. */
export function hiddenCardsQuery(filters: Filters): string | null {
  const themes = themeQueries(filters);
  return themes.length ? join([...withoutThemes(filters), anyOf(themes)]) : null;
}
