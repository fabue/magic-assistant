import { useEffect, useState } from "react";
import type { ExampleCard, Goal, GoalPage, TagPage, TagTile } from "../../shared/types.ts";
import { getGoal, getGoals, getTag, search } from "./api.ts";
import { CardImage } from "./CardImage.tsx";
import { setTag, tagState } from "./query.ts";
import { exploreUrl, followLink, navigate, searchUrl, useScrollPosition } from "./router.ts";

/** Remembers pages until the site is reloaded, so that going back shows them at once. */
const loaded = new Map<string, unknown>();

function useLoaded<T>(key: string, load: () => Promise<T>) {
  const [, refresh] = useState(0);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const data = loaded.get(key) as T | undefined;
  useEffect(() => {
    if (loaded.has(key)) return;
    let current = true;
    load()
      .then((result) => { loaded.set(key, result); if (current) refresh((count) => count + 1); })
      .catch((reason: Error) => { if (current) setError({ key, message: reason.message }); });
    return () => { current = false; };
  }, [key]);
  useScrollPosition(data !== undefined, key);
  return { data, error: error?.key === key ? error.message : null };
}

export function ExplorePage({ path, query, version }: { path: string; query: string; version: string }) {
  const [, kind, id] = path.split("/");
  const name = decodeURIComponent(id ?? "");
  const page = kind === "goal" && name
    ? <GoalView key={name} id={name} query={query} version={version} />
    : kind === "tag" && name
      ? <TagView key={name} slug={name} query={query} version={version} />
      : <Goals query={query} version={version} />;
  return <><QueryBar query={query} />{page}</>;
}

/** Shows the query as it grows and how many cards are left. */
function QueryBar({ query }: { query: string }) {
  const [result, setResult] = useState<{ query: string; text: string } | null>(null);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    search({ q: query }, controller.signal)
      .then(({ total }) => setResult({ query, text: total === 1 ? "Show 1 card" : `Show ${total.toLocaleString("en")} cards` }))
      .catch(() => { if (!controller.signal.aborted) setResult({ query, text: "Open in search" }); });
    return () => controller.abort();
  }, [query]);
  if (!query) return null;
  return (
    <div className="query-bar">
      <code>{query}</code>
      <button type="button" className="quiet" onClick={() => navigate(location.pathname, { replace: true })}>Clear</button>
      <a className="button primary" href={searchUrl(query)} onClick={followLink} aria-live="polite">
        {result?.query === query ? result.text : "Counting…"}
      </a>
    </div>
  );
}

function Loading({ error }: { error: string | null }) {
  return error ? <p className="notice error" role="alert">{error}</p> : <p className="notice" role="status">Loading…</p>;
}

function Goals({ query, version }: { query: string; version: string }) {
  const { data: goals, error } = useLoaded<Goal[]>(`goals ${version}`, getGoals);
  if (!goals) return <Loading error={error} />;
  return (
    <>
      <h1>What do you want your deck to do?</h1>
      <p className="lead">Pick a goal to see the kinds of cards that help with it.</p>
      <ul className="tiles">
        {goals.map((goal) => (
          <li key={goal.id}>
            <a className="tile-card" href={exploreUrl(query, `/goal/${goal.id}`)} onClick={followLink}>
              <Examples cards={goal.examples} />
              <h2>{goal.title}</h2>
              <p>{goal.description}</p>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

function GoalView({ id, query, version }: { id: string; query: string; version: string }) {
  const { data: goal, error } = useLoaded<GoalPage>(`goal ${id} ${version}`, () => getGoal(id));
  return (
    <>
      <nav aria-label="Breadcrumb" className="breadcrumb"><a href={exploreUrl(query)} onClick={followLink}>All goals</a></nav>
      {!goal ? <Loading error={error} /> : (
        <>
          <h1>{goal.title}</h1>
          <p className="lead">{goal.description}</p>
          <TagTiles tags={goal.tags} query={query} />
        </>
      )}
    </>
  );
}

const FIRST_CHILDREN = 24;

function TagView({ slug, query, version }: { slug: string; query: string; version: string }) {
  const { data: tag, error } = useLoaded<TagPage>(`tag ${slug} ${version}`, () => getTag(slug));
  const [all, setAll] = useState(false);
  return (
    <>
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <a href={exploreUrl(query)} onClick={followLink}>All goals</a>
        {tag?.goals.map((goal) => (
          <a key={goal.id} href={exploreUrl(query, `/goal/${goal.id}`)} onClick={followLink}>{goal.title}</a>
        ))}
      </nav>
      {!tag ? <Loading error={error} /> : (
        <>
          <h1>{capitalize(tag.label)}</h1>
          {tag.description && <p className="lead">{tag.description}</p>}
          {tag.broader.length > 0 && (
            <p>
              Part of{" "}
              {tag.broader.map((parent, index) => (
                <span key={parent.slug}>
                  {index > 0 && ", "}
                  <a href={exploreUrl(query, `/tag/${parent.slug}`)} onClick={followLink}>{parent.label}</a>
                </span>
              ))}
            </p>
          )}
          <TagButtons tag={tag} query={query} />

          <h2>{tag.cards > tag.examples.length ? `Popular examples from ${tag.cards.toLocaleString("en")} cards` : "Cards"}</h2>
          <ul className="grid small">
            {tag.examples.map((card) => (
              <li key={card.id}>
                <a className="tile" href={`/card/${card.id}`} onClick={followLink}>
                  <CardImage printId={card.printId} name={card.name} size="grid" lazy />
                </a>
              </li>
            ))}
          </ul>
          <p><a href={searchUrl(`otag:${tag.slug}`)} onClick={followLink}>See all cards with this tag</a></p>

          {tag.children.length > 0 && (
            <>
              <h2>More specific</h2>
              <TagTiles tags={all ? tag.children : tag.children.slice(0, FIRST_CHILDREN)} query={query} />
              {!all && tag.children.length > FIRST_CHILDREN && (
                <button type="button" className="more" onClick={() => setAll(true)}>Show all {tag.children.length}</button>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function TagTiles({ tags, query }: { tags: TagTile[]; query: string }) {
  return (
    <ul className="tiles">
      {tags.map((tag) => (
        <li key={tag.slug} className="tile-card">
          <a href={exploreUrl(query, `/tag/${tag.slug}`)} onClick={followLink}>
            <Examples cards={tag.examples} />
            <h2>{capitalize(tag.label)}</h2>
          </a>
          {tag.description && <p>{tag.description}</p>}
          <p className="caption">
            {tag.cards === 1 ? "1 card" : `${tag.cards.toLocaleString("en")} cards`}
            {tag.narrower > 0 && `, ${tag.narrower} more specific ${tag.narrower === 1 ? "tag" : "tags"}`}
            <code>otag:{tag.slug}</code>
          </p>
          <TagButtons tag={tag} query={query} />
        </li>
      ))}
    </ul>
  );
}

function TagButtons({ tag, query }: { tag: TagTile; query: string }) {
  const state = tagState(query, tag.slug);
  const toggle = (wanted: "included" | "excluded") => {
    const next = setTag(query, tag.slug, state === wanted ? null : wanted);
    navigate(next ? `${location.pathname}?${new URLSearchParams({ q: next })}` : location.pathname, { replace: true });
  };
  return (
    <div className="tag-buttons">
      <button type="button" aria-pressed={state === "included"} aria-label={`Add ${tag.label}`} onClick={() => toggle("included")}>
        {state === "included" ? "✓ Added" : "Add"}
      </button>
      <button type="button" className="quiet" aria-pressed={state === "excluded"} aria-label={`Exclude ${tag.label}`} onClick={() => toggle("excluded")}>
        {state === "excluded" ? "✓ Excluded" : "Exclude"}
      </button>
    </div>
  );
}

function Examples({ cards }: { cards: ExampleCard[] }) {
  return (
    <span className="examples">
      {cards.map((card) => <CardImage key={card.id} printId={card.printId} name={card.name} size="grid" lazy />)}
    </span>
  );
}
