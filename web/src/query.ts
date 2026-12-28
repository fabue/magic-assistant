/** Small edits to a query, for buttons that add or remove one filter. */

/** Splits a query at its top level, so quoted text and brackets stay in one piece. */
export function splitTerms(query: string): string[] {
  const terms: string[] = [];
  let term = "";
  let depth = 0;
  let quote = "";
  for (const [index, char] of [...query].entries()) {
    const before = query[index - 1] ?? " ";
    if (quote) {
      if (char === quote && before !== "\\") quote = "";
    } else if (char === '"' || (/['/]/.test(char) && /[:=]/.test(before))) quote = char;
    else if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    if (/\s/.test(char) && !quote && depth <= 0) {
      if (term) terms.push(term);
      term = "";
    } else term += char;
  }
  return term ? [...terms, term] : terms;
}

/** Matches "-theme:typal" and "-(theme:typal -otag:typal-elf)". */
const LEFT_OUT_THEME = /^-\(?(?:theme|mentions)[:=]/i;

/** The query for the cards that a search hides because of its themes. Null if it hides none. */
export function leftOutQuery(query: string): string | null {
  const terms = splitTerms(query);
  const themes = terms.filter((term) => LEFT_OUT_THEME.test(term)).map((term) => term.slice(1));
  // In "a or b -theme:typal", the theme is only left out of "b", so there is no simple answer.
  if (themes.length === 0 || terms.some((term) => /^or$/i.test(term))) return null;
  const rest = terms.filter((term) => !LEFT_OUT_THEME.test(term));
  return [...rest, themes.length > 1 ? `(${themes.join(" or ")})` : themes[0]].join(" ");
}

export type TagState = "included" | "excluded" | null;

export function tagState(query: string, slug: string): TagState {
  const terms = splitTerms(query);
  return terms.includes(`otag:${slug}`) ? "included" : terms.includes(`-otag:${slug}`) ? "excluded" : null;
}

/** Includes or excludes a tag. Passing null removes it. */
export function setTag(query: string, slug: string, state: TagState): string {
  const kept = splitTerms(query).filter((term) => term !== `otag:${slug}` && term !== `-otag:${slug}`);
  if (!state) return kept.join(" ");
  // "a or b" needs brackets, or the new tag would only apply to "b".
  const rest = kept.some((term) => /^or$/i.test(term)) ? [`(${kept.join(" ")})`] : kept;
  return [...rest, `${state === "excluded" ? "-" : ""}otag:${slug}`].join(" ");
}
