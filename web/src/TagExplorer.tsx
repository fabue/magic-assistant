import { useEffect, useState } from "react";
import type { ExampleCard, Goal, GoalPage, TagPage, TagTile } from "../../shared/types.ts";
import { getGoal, getGoals, getTag } from "./api.ts";
import { CardImage } from "./CardImage.tsx";
import { exploreUrl, followLink, navigate, searchUrl } from "./router.ts";

/** Remembers pages until the site is reloaded, so that going back shows them at once. */
const loaded = new Map<string, unknown>();

function useLoaded<T>(key: string | null, load: () => Promise<T>) {
  const [, refresh] = useState(0);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  useEffect(() => {
    if (key === null || loaded.has(key)) return;
    let current = true;
    load()
      .then((result) => { loaded.set(key, result); if (current) refresh((count) => count + 1); })
      .catch((reason: Error) => { if (current) setError({ key, message: reason.message }); });
    return () => { current = false; };
  }, [key]);
  return { data: key === null ? undefined : loaded.get(key) as T | undefined, error: error && error.key === key ? error.message : null };
}

const useTag = (slug: string, version: string) =>
  useLoaded<TagPage>(slug ? `tag ${slug} ${version}` : null, () => getTag(slug));

interface Props {
  /** The search so far. It stays in the address while exploring. */
  params: string;
  /** The tag that is part of the search, or "". */
  selected: string;
  version: string;
}

/** Browses what cards do, from goals to ever more specific tags, until one is chosen. */
export function TagExplorer({ path, ...props }: Props & { path: string }) {
  const [, kind, id] = /^(goal|tag)\/(.+)$/.exec(path) ?? [];
  const results = new URLSearchParams(props.params);
  results.delete("explore");
  return (
    <section className="explorer" aria-label="Explore what cards do">
      <a className="close" href={searchUrl(results)} onClick={followLink}>Back to results</a>
      {kind === "goal" ? <GoalView key={id} id={id!} {...props} />
        : kind === "tag" ? <TagView key={id} slug={id!} {...props} />
          : <Goals {...props} />}
    </section>
  );
}

/** The part of the filters that shows the chosen tag and opens the explorer. */
export function SelectedTag({ slug, params, version, onRemove }: {
  slug: string; params: string; version: string; onRemove: () => void;
}) {
  const { data: tag } = useTag(slug, version);
  return (
    <div className="field" role="group" aria-label="What the card does">
      <span>What the card does</span>
      {slug ? (
        <div className="selected-tag">
          <strong>✓ {capitalize(tag?.label ?? slug.replaceAll("-", " "))}</strong>
          {tag?.description && <p>{tag.description}</p>}
          <div>
            <a className="button" href={exploreUrl(params, `tag/${slug}`)} onClick={followLink}>Change</a>
            <button type="button" className="quiet" onClick={onRemove}>Remove</button>
          </div>
        </div>
      ) : <a className="button outlined" href={exploreUrl(params)} onClick={followLink}>Explore and choose…</a>}
    </div>
  );
}

function Loading({ error }: { error: string | null }) {
  return error ? <p className="notice error" role="alert">{error}</p> : <p className="notice" role="status">Loading…</p>;
}

function Goals({ params, version }: Props) {
  const { data: goals, error } = useLoaded<Goal[]>(`goals ${version}`, getGoals);
  if (!goals) return <Loading error={error} />;
  return (
    <>
      <h1>What should the card do?</h1>
      <p className="lead">Pick a goal to see the kinds of cards that help with it.</p>
      <ul className="tiles">
        {goals.map((goal) => (
          <li key={goal.id}>
            <a className="tile-card" href={exploreUrl(params, `goal/${goal.id}`)} onClick={followLink}>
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

function GoalView({ id, ...props }: Props & { id: string }) {
  const { data: goal, error } = useLoaded<GoalPage>(`goal ${id} ${props.version}`, () => getGoal(id));
  return (
    <>
      <nav aria-label="Breadcrumb" className="breadcrumb"><a href={exploreUrl(props.params)} onClick={followLink}>All goals</a></nav>
      {!goal ? <Loading error={error} /> : (
        <>
          <h1>{goal.title}</h1>
          <p className="lead">{goal.description}</p>
          <TagTiles tags={goal.tags} {...props} />
        </>
      )}
    </>
  );
}

const FIRST_CHILDREN = 24;

function TagView({ slug, ...props }: Props & { slug: string }) {
  const { params, version } = props;
  const { data: tag, error } = useTag(slug, version);
  const [all, setAll] = useState(false);
  return (
    <>
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <a href={exploreUrl(params)} onClick={followLink}>All goals</a>
        {tag?.goals.map((goal) => (
          <a key={goal.id} href={exploreUrl(params, `goal/${goal.id}`)} onClick={followLink}>{goal.title}</a>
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
                  <a href={exploreUrl(params, `tag/${parent.slug}`)} onClick={followLink}>{parent.label}</a>
                </span>
              ))}
            </p>
          )}
          <ChooseButton tag={tag} {...props} />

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

          {tag.children.length > 0 && (
            <>
              <h2>More specific</h2>
              <TagTiles tags={all ? tag.children : tag.children.slice(0, FIRST_CHILDREN)} {...props} />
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

function TagTiles({ tags, ...props }: Props & { tags: TagTile[] }) {
  return (
    <ul className="tiles">
      {tags.map((tag) => (
        <li key={tag.slug} className={tag.slug === props.selected ? "tile-card chosen" : "tile-card"}>
          <a href={exploreUrl(props.params, `tag/${tag.slug}`)} onClick={followLink}>
            <Examples cards={tag.examples} />
            <h2>{capitalize(tag.label)}</h2>
          </a>
          {tag.description && <p>{tag.description}</p>}
          <p className="caption">
            {tag.cards === 1 ? "1 card" : `${tag.cards.toLocaleString("en")} cards`}
            {tag.narrower > 0 && `, ${tag.narrower} more specific ${tag.narrower === 1 ? "kind" : "kinds"}`}
          </p>
          <ChooseButton tag={tag} {...props} />
        </li>
      ))}
    </ul>
  );
}

/** Adds the tag to the search in place of the old one, and returns to the results. */
function ChooseButton({ tag, params, selected }: Props & { tag: TagTile }) {
  const chosen = tag.slug === selected;
  const choose = () => {
    const next = new URLSearchParams(params);
    if (chosen) next.delete("tag");
    else {
      next.set("tag", tag.slug);
      next.delete("explore");
    }
    navigate(searchUrl(next), { replace: chosen });
  };
  return (
    <div className="choose">
      <button type="button" aria-pressed={chosen} aria-label={`Choose ${tag.label}`} onClick={choose}>{chosen ? "✓ Selected" : "Choose"}</button>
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
