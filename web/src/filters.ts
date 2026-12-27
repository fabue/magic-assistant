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
}

export const EMPTY_FILTERS: Filters = {
  text: "", types: [], withoutTypes: "", identity: [], rarities: [], format: "",
  mvMin: "", mvMax: "", maxEur: "", tags: [],
};

const quote = (value: string) => (/^[\w-]+$/.test(value) ? value : `"${value.replaceAll('"', "")}"`);
const anyOf = (terms: string[]) => (terms.length > 1 ? `(${terms.join(" or ")})` : terms);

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
    filters.maxEur && `eur<=${filters.maxEur}`,
  ].flat().filter(Boolean).join(" ");
}
