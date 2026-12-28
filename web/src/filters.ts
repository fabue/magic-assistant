/** How much of a theme to leave out: cards that rely on it, or all cards that mention it. */
export type LeaveOut = "relies" | "mentions";

/** The filter form. It only writes a query, so everything it does is visible in the search box. */
export interface Filters {
  text: string;
  types: string[];
  withoutTypes: string;
  identity: string[];
  rarities: string[];
  format: string;
  mvMin: string;
  mvMax: string;
  maxEur: string;
  tags: string[];
  /** By theme, such as { typal: "relies" }. */
  leaveOut: Record<string, LeaveOut>;
  /** By theme, the tags whose cards stay in even though the theme is left out. */
  keep: Record<string, string[]>;
}

export const EMPTY_FILTERS: Filters = {
  text: "", types: [], withoutTypes: "", identity: [], rarities: [], format: "",
  mvMin: "", mvMax: "", maxEur: "", tags: [], leaveOut: {}, keep: {},
};

const quote = (value: string) => (/^[\w-]+$/.test(value) ? value : `"${value.replaceAll('"', "")}"`);
const anyOf = (terms: string[]) => (terms.length > 1 ? `(${terms.join(" or ")})` : terms);

function leaveOutTheme(theme: string, level: LeaveOut, keep: string[] = []): string {
  const filter = `${level === "relies" ? "theme" : "mentions"}:${theme}`;
  return keep.length ? `-(${[filter, ...keep.map((tag) => `-otag:${tag}`)].join(" ")})` : `-${filter}`;
}

export function buildQuery(filters: Filters): string {
  const mv = filters.mvMin && filters.mvMin === filters.mvMax
    ? [`mv=${filters.mvMin}`]
    : [filters.mvMin && `mv>=${filters.mvMin}`, filters.mvMax && `mv<=${filters.mvMax}`];
  return [
    filters.format && `f:${filters.format}`,
    filters.identity.length && `id:${filters.identity.join("")}`,
    ...mv,
    anyOf(filters.types.map((type) => `t:${type}`)),
    ...filters.withoutTypes.split(",").map((type) => type.trim()).filter(Boolean).map((type) => `-t:${quote(type)}`),
    anyOf(filters.rarities.map((rarity) => `r:${rarity}`)),
    filters.text.trim() && `o:${quote(filters.text.trim())}`,
    ...filters.tags.map((tag) => `otag:${tag}`),
    ...Object.entries(filters.leaveOut).map(([theme, level]) => leaveOutTheme(theme, level, filters.keep[theme])),
    filters.maxEur && `eur<=${filters.maxEur}`,
  ].flat().filter(Boolean).join(" ");
}
