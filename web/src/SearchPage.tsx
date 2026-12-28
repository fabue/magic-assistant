import { useEffect, useRef, useState } from "react";
import type { CardSummary, SearchResponse, SortDirection, SortKey } from "../../shared/types.ts";
import { search } from "./api.ts";
import { CardImage, formatEur } from "./CardImage.tsx";
import { FilterPanel } from "./FilterPanel.tsx";
import { leftOutQuery } from "./query.ts";
import { exploreUrl, followLink, navigate, searchUrl } from "./router.ts";
import { SyntaxHelp } from "./SyntaxHelp.tsx";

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

const EXAMPLES: [string, string][] = [
  ["Cheap card draw engines for Commander", "f:commander mv<=2 (t:enchantment or t:artifact or t:creature) -t:equipment (r:rare or r:mythic) otag:draw-engine"],
  ["White-blue commanders under €1", "is:commander id=wu eur<1"],
  ["Lands that enter untapped and make any color", "t:land o:\"any color\" -o:\"enters tapped\""],
];

type Panel = "filters" | "help" | null;

export function SearchPage({ params, dataDate, totalCards }: {
  params: string; dataDate: string | null; totalCards: number;
}) {
  const current = new URLSearchParams(params);
  const query = current.get("q") ?? "";
  const order = (current.get("order") ?? "edhrec") as SortKey;
  const defaultDirection = SORTS.find(([key]) => key === order)?.[2] ?? "asc";
  const direction = (current.get("dir") ?? defaultDirection) as SortDirection;

  const [draft, setDraft] = useState(query);
  useEffect(() => setDraft(query), [query]);
  const [panel, setPanel] = useState<Panel>(null);
  const input = useRef<HTMLInputElement>(null);

  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    if (next.toString() !== params) navigate(`/?${next}`);
  };
  const run = (text: string) => { setPanel(null); go({ q: text.trim() || null }); };
  const toggle = (name: Panel) => setPanel(panel === name ? null : name);

  return (
    <>
      <form className="search" role="search" onSubmit={(event) => { event.preventDefault(); run(draft); input.current?.blur(); }}>
        <label className="visually-hidden" htmlFor="query">Search cards</label>
        <input
          ref={input} id="query" type="search" value={draft} onChange={(event) => setDraft(event.target.value)}
          placeholder="Card name or filters, such as t:elf mv<=2" autoComplete="off" autoCapitalize="off" spellCheck={false}
          autoFocus={!query}
        />
        <button type="submit" className="primary">Search</button>
        <button type="button" aria-expanded={panel === "filters"} onClick={() => toggle("filters")}>Filters</button>
        <button type="button" aria-expanded={panel === "help"} onClick={() => toggle("help")}>Syntax</button>
      </form>
      {panel === "filters" && <FilterPanel onSearch={run} />}
      {panel === "help" && <SyntaxHelp onTry={run} />}

      {query ? (
        <Results key={`${params}|${dataDate}`} query={query} order={order} direction={direction} onShow={(text) => go({ q: text })}>
          <label>
            Sort by{" "}
            <select value={order} onChange={(event) => go({ order: event.target.value, dir: null })}>
              {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <button
            type="button" className="quiet" aria-pressed={direction !== defaultDirection}
            onClick={() => go({ dir: direction === defaultDirection ? (direction === "asc" ? "desc" : "asc") : null })}
          >
            Reverse order
          </button>
        </Results>
      ) : (
        <section className="welcome">
          <h1>Search {totalCards.toLocaleString("en")} Magic cards</h1>
          <p>Type a name, use Scryfall-style filters, or open Filters to build a search. For example:</p>
          <ul>
            {EXAMPLES.map(([label, example]) => (
              <li key={example}><a href={searchUrl(example)} onClick={followLink}>{label}</a><code>{example}</code></li>
            ))}
          </ul>
          <h2>Not sure what to look for?</h2>
          <p><a href={exploreUrl("")} onClick={followLink}>Explore cards by what they do</a>, such as drawing cards, removing threats or using the graveyard.</p>
        </section>
      )}
    </>
  );
}

function Results({ query, order, direction, onShow, children }: {
  query: string; order: SortKey; direction: SortDirection; onShow: (query: string) => void; children: React.ReactNode;
}) {
  const [pages, setPages] = useState<SearchResponse[]>([]);
  const [wanted, setWanted] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    search({ q: query, order, direction, page: String(wanted) }, controller.signal)
      .then((response) => { setPages((old) => [...old.slice(0, wanted - 1), response]); setError(null); })
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [query, order, direction, wanted]);

  const first = pages[0];
  if (error && !first) return <p className="notice error" role="alert">{error}</p>;
  if (!first) return <p className="notice" role="status">Searching…</p>;

  const cards = pages.flatMap((page) => page.cards);
  const loading = pages.length < wanted;
  return (
    <section aria-label="Results">
      <div className="toolbar">
        <h1 role="status">{first.total === 1 ? "1 card" : `${first.total.toLocaleString("en")} cards`}</h1>
        <LeftOut query={query} onShow={onShow} />
        <div className="sorting">{children}</div>
      </div>
      {first.warnings.map((warning) => <p key={warning} className="notice">{warning}</p>)}
      {first.total === 0 && <p>No cards match. Try removing a filter, or open Syntax to check the spelling.</p>}
      <ul className="grid">
        {cards.map((card) => <li key={card.printId}><CardTile card={card} /></li>)}
      </ul>
      {error && <p className="notice error" role="alert">{error}</p>}
      {cards.length < first.total && (
        <button type="button" className="more" disabled={loading && !error} onClick={() => { setError(null); setWanted(pages.length + 1); }}>
          {loading && !error ? "Loading…" : `Show more (${(first.total - cards.length).toLocaleString("en")} left)`}
        </button>
      )}
    </section>
  );
}

/** Says how many cards a theme hides, because a wrongly hidden card would otherwise go unnoticed. */
function LeftOut({ query, onShow }: { query: string; onShow: (query: string) => void }) {
  const hidden = leftOutQuery(query);
  const [total, setTotal] = useState(0);
  useEffect(() => {
    if (!hidden) return;
    const controller = new AbortController();
    search({ q: hidden }, controller.signal).then((response) => setTotal(response.total)).catch(() => { /* Only extra information. */ });
    return () => controller.abort();
  }, [hidden]);
  if (!hidden || total === 0) return null;
  return (
    <p className="left-out">
      {total === 1 ? "1 card" : `${total.toLocaleString("en")} cards`} left out{" "}
      <button type="button" className="link-button" onClick={() => onShow(hidden)}>{total === 1 ? "Show it" : "Show them"}</button>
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
