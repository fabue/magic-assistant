/** How much of a theme to leave out: cards that rely on it, or all cards that mention it. */
export type LeaveOut = "relies" | "mentions";

/** Everything a person can choose in the filter panel. It is kept in the address, so a search can be bookmarked. */
export interface Filters {
  name: string;
  text: string;
  types: string[];
  /** Any word of the type line, such as "Elf" or "Legendary". */
  subtypes: string[];
  withoutTypes: string[];
  identity: string[];
  /** Only cards that can be a commander. */
  commander: boolean;
  rarities: string[];
  format: string;
  mvMin: string;
  mvMax: string;
  maxEur: string;
  /** What the card does, chosen in the tag explorer. */
  tag: string;
  /** By theme, such as { typal: "relies" }. */
  leaveOut: Record<string, LeaveOut>;
  /** By theme, the tags whose cards stay in even though the theme is left out. */
  keep: Record<string, string[]>;
}

export const EMPTY_FILTERS: Filters = {
  name: "", text: "", types: [], subtypes: [], withoutTypes: [], identity: [], commander: false, rarities: [],
  format: "", mvMin: "", mvMax: "", maxEur: "", tag: "", leaveOut: {}, keep: {},
};

const TEXTS = { name: "name", text: "text", format: "format", mvMin: "mv-min", mvMax: "mv-max", maxEur: "max-eur", tag: "tag" } as const;
const LISTS = { types: "type", subtypes: "subtype", withoutTypes: "not-type", identity: "colors", rarities: "rarity" } as const;
const entries = <T extends object>(object: T) => Object.entries(object) as [keyof T, string][];

/** Reads the filters from an address. */
export function readFilters(params: URLSearchParams): Filters {
  const filters: Filters = { ...EMPTY_FILTERS, commander: params.has("commander"), leaveOut: {}, keep: {} };
  const list = (name: string) => (params.get(name) ?? "").split(",").filter(Boolean);
  for (const [key, name] of entries(TEXTS)) filters[key] = params.get(name) ?? "";
  for (const [key, name] of entries(LISTS)) filters[key] = list(name);
  for (const [name, value] of params) {
    const theme = /^without-(.+)$/.exec(name)?.[1];
    if (!theme || (value !== "relies" && value !== "mentions")) continue;
    filters.leaveOut[theme] = value;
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
  add("commander", filters.commander ? "yes" : "");
  for (const [theme, level] of Object.entries(filters.leaveOut)) {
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

/** Finds the cards that belong to a theme, except the kept ones. */
function themeQuery(theme: string, level: LeaveOut, keep: string[] = []): string {
  const filter = `${level === "relies" ? "theme" : "mentions"}:${quote(theme)}`;
  return keep.length ? `(${[filter, ...keep.map((tag) => `-otag:${quote(tag)}`)].join(" ")})` : filter;
}
const themeQueries = ({ leaveOut, keep }: Filters) =>
  Object.entries(leaveOut).map(([theme, level]) => themeQuery(theme, level, keep[theme]));

function withoutThemes(filters: Filters) {
  const mv = filters.mvMin && filters.mvMin === filters.mvMax
    ? [amount("mv=", filters.mvMin)]
    : [amount("mv>=", filters.mvMin), amount("mv<=", filters.mvMax)];
  const text = words(filters.text).join(" ");
  return [
    ...words(filters.name).map((word) => `name:${quote(word)}`),
    filters.format && `f:${quote(filters.format)}`,
    filters.identity.length && `id:${quote(filters.identity.join(""))}`,
    filters.commander && "is:commander",
    ...mv,
    anyOf(filters.types.map((type) => `t:${quote(type)}`)),
    anyOf(filters.subtypes.map((type) => `t:${quote(type)}`)),
    ...filters.withoutTypes.map((type) => `-t:${quote(type)}`),
    anyOf(filters.rarities.map((rarity) => `r:${quote(rarity)}`)),
    text && `o:${quote(text)}`,
    filters.tag && `otag:${quote(filters.tag)}`,
    amount("eur<=", filters.maxEur),
  ];
}

const join = (terms: unknown[]) => terms.flat().filter(Boolean).join(" ");

/** The query for the server. People never see it. */
export const buildQuery = (filters: Filters): string =>
  join([...withoutThemes(filters), ...themeQueries(filters).map((query) => `-${query}`)]);

/** The query for the cards that "Leave out" hides. Null if nothing is left out. */
export function leftOutQuery(filters: Filters): string | null {
  const themes = themeQueries(filters);
  return themes.length ? join([...withoutThemes(filters), anyOf(themes)]) : null;
}
