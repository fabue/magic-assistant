import { useEffect, useState } from "react";
import type { CardSummary, SearchResponse, SortDirection, SortKey } from "../../shared/types.ts";
import { search } from "./api.ts";
import { CardImage, formatEur } from "./CardImage.tsx";
import { FilterPanel } from "./FilterPanel.tsx";
import { buildQuery, EMPTY_FILTERS, hiddenCardsQuery, readFilters, writeFilters, type Filters } from "./filters.ts";
import { followLink, navigate, searchUrl } from "./router.ts";
import { TagExplorer } from "./TagExplorer.tsx";

const SORTS: [SortKey, string, SortDirection][] = [
  ["edhrec", "Commander popularity", "asc"],
  ["name", "Name", "asc"],
  ["mv", "Mana value", "asc"],
  ["eur", "Price", "asc"],
  ["released", "Release date", "desc"],
  ["rarity", "Rarity", "desc"],
  ["power", "Power", "desc"],
  ["toughness", "Toughness", "desc"],
];

/** Changes filters without leaving the page. It starts from the address, which is always up to date. */
function changeFilters(changes: Partial<Filters>): void {
  const old = new URLSearchParams(location.search);
  const next = writeFilters({ ...readFilters(old), ...changes });
  for (const key of ["order", "dir", "explore"]) if (old.has(key)) next.set(key, old.get(key)!);
  navigate(searchUrl(next), { replace: true });
}

export function SearchPage({ params, version }: { params: string; version: string }) {
  const current = new URLSearchParams(params);
  const filters = readFilters(current);
  const order = (current.get("order") ?? "edhrec") as SortKey;
  const defaultDirection = SORTS.find(([key]) => key === order)?.[2] ?? "asc";
  const direction = (current.get("dir") ?? defaultDirection) as SortDirection;
  const explore = current.get("explore");

  const hiddenQuery = hiddenCardsQuery(filters);
  const showsHidden = current.get("show") === "hidden" && hiddenQuery !== null;
  const results = useResults(showsHidden ? hiddenQuery : buildQuery(filters), order, direction, version);

  const link = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    return searchUrl(next);
  };

  return (
    <div className={explore ? "search-page exploring" : "search-page"}>
      <FilterPanel
        filters={filters} params={params} version={version} total={results.total}
        onChange={changeFilters} onClear={() => changeFilters(EMPTY_FILTERS)}
      />
      {explore && <TagExplorer path={explore} params={params} selected={filters.tag} version={version} />}
      <section id="results" aria-label="Results" aria-busy={results.stale} hidden={explore !== null}>
        <div className="toolbar">
          <h1 role="status">{results.total === null ? "Searching…" : countCards(results.total)}</h1>
          {showsHidden
            ? <p className="hidden-count">hidden because of their synergies <a href={link({ show: null })} onClick={followLink}>Back to results</a></p>
            : <HiddenCount query={hiddenQuery} version={version} href={link({ show: "hidden" })} />}
          <div className="sorting">
            <label>
              Sort by{" "}
              <select value={order} onChange={(event) => navigate(link({ order: event.target.value, dir: null }), { replace: true })}>
                {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <button
              type="button" className="quiet" aria-pressed={direction !== defaultDirection}
              onClick={() => navigate(link({ dir: direction === defaultDirection ? (direction === "asc" ? "desc" : "asc") : null }), { replace: true })}
            >
              Reverse order
            </button>
          </div>
        </div>
        {results.warnings.map((warning) => <p key={warning} className="notice">{warning}</p>)}
        {results.total === 0 && !results.stale && <p>No cards match all of these filters. Try removing one.</p>}
        <ul className="grid">
          {results.cards.map((card) => <li key={card.printId}><CardTile card={card} /></li>)}
        </ul>
        {results.error && <p className="notice error" role="alert">{results.error}</p>}
        {results.total !== null && results.cards.length < results.total && (
          <button type="button" className="more" disabled={results.loading} onClick={results.more}>
            {results.loading ? "Loading…" : `Show more (${(results.total - results.cards.length).toLocaleString("en")} left)`}
          </button>
        )}
      </section>
    </div>
  );
}

const countCards = (count: number) => (count === 1 ? "1 card" : `${count.toLocaleString("en")} cards`);

/** Loads results page by page. The old results stay until the new ones arrive, so the page doesn't flicker. */
function useResults(query: string, order: SortKey, direction: SortDirection, version: string) {
  const key = JSON.stringify([query, order, direction, version]);
  const [wanted, setWanted] = useState({ key, page: 1, attempt: 0 });
  if (wanted.key !== key) setWanted({ key, page: 1, attempt: 0 });
  const [loaded, setLoaded] = useState<{ key: string; pages: SearchResponse[] }>({ key: "", pages: [] });
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    search({ q: query, order, direction, page: String(wanted.page) }, controller.signal)
      .then((response) => {
        setLoaded((old) => ({ key, pages: wanted.page === 1 ? [response] : [...old.pages.slice(0, wanted.page - 1), response] }));
        setFailed(null);
      })
      .catch((reason: Error) => { if (!controller.signal.aborted) setFailed({ key, message: reason.message }); });
    return () => controller.abort();
  }, [key, wanted.page, wanted.attempt]);

  const stale = loaded.key !== key;
  const error = failed?.key === key ? failed.message : null;
  const pages = stale && error ? [] : loaded.pages;
  return {
    stale, error,
    total: pages[0]?.total ?? (error ? 0 : null),
    warnings: pages[0]?.warnings ?? [],
    cards: pages.flatMap((page) => page.cards),
    loading: !error && (stale || pages.length < wanted.page),
    more: () => setWanted((old) => ({ key, page: pages.length + 1, attempt: old.attempt + 1 })),
  };
}

/** Says how many cards "Hide synergies" hides, because a wrongly hidden card would otherwise go unnoticed. */
function HiddenCount({ query, version, href }: { query: string | null; version: string; href: string }) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    setTotal(0);
    if (query === null) return;
    const controller = new AbortController();
    search({ q: query }, controller.signal).then((response) => setTotal(response.total)).catch(() => { /* Only extra information. */ });
    return () => controller.abort();
  }, [query, version]);
  if (query === null || total === 0) return null;
  return (
    <p className="hidden-count">
      {countCards(total)} hidden <a href={href} onClick={followLink}>{total === 1 ? "Show it" : "Show them"}</a>
    </p>
  );
}

function CardTile({ card }: { card: CardSummary }) {
  return (
    <a className="tile" href={`/card/${card.id}`} onClick={followLink}>
      <CardImage printId={card.printId} name={card.name} size="grid" lazy />
      <span className="tile-name">{card.name}</span>
      <span className="tile-price">{card.minEur === null ? "No price" : `from ${formatEur(card.minEur)}`}</span>
    </a>
  );
}
