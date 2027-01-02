import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ExampleCard, Goal, GoalPage, TagPage, TagTile } from "../../shared/types.ts";
import { getGoal, getGoals, getTag } from "./api.ts";
import { CardImage } from "./CardImage.tsx";
import { Conditions, type Choices } from "./Conditions.tsx";
import { buildQuery, type Condition, type Filters } from "./filters.ts";

/** Remembers pages until the site is reloaded, so that going back shows them at once. */
const loaded = new Map<string, unknown>();
/** The plain names of all tags seen so far, by slug. */
const names = new Map<string, string>();

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const remember = (tags: { slug: string; label: string }[]) => { for (const tag of tags) names.set(tag.slug, capitalize(tag.label)); };

function useLoaded<T>(key: string, load: () => Promise<T>) {
  const [, refresh] = useState(0);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  useEffect(() => {
    if (loaded.has(key)) return;
    let current = true;
    load()
      .then((result) => { loaded.set(key, result); if (current) refresh((count) => count + 1); })
      .catch((reason: Error) => { if (current) setError({ key, message: reason.message }); });
    return () => { current = false; };
  }, [key]);
  return { data: loaded.get(key) as T | undefined, error: error?.key === key ? error.message : null };
}

/** Gives tags their plain names. Tags from an address have to be looked up first. */
function useNames(slugs: string[]): (slug: string) => string {
  const [, refresh] = useState(0);
  const missing = slugs.filter((slug) => !names.has(slug)).join(",");
  useEffect(() => {
    let current = true;
    for (const slug of missing.split(",").filter(Boolean)) {
      getTag(slug).then((tag) => { remember([tag]); if (current) refresh((count) => count + 1); })
        .catch(() => { /* The slug is readable, too. */ });
    }
    return () => { current = false; };
  }, [missing]);
  // Quotes, because names such as "Draw again and again" contain the words that join them.
  return (slug) => `“${names.get(slug) ?? capitalize(slug.replaceAll("-", " "))}”`;
}

/** Conditions on what a card does. The popup explores tags, from goals to ever more specific ones. */
export function TagConditions({ filters, version, explore, onChange, onExplored }: {
  filters: Filters; version: string;
  /** Where to open the explorer, such as "tag/ramp", or null to keep it closed. */
  explore: string | null;
  onChange: (conditions: Condition[]) => void; onExplored: () => void;
}) {
  const name = useNames(filters.tagConditions.flatMap((condition) => condition.words));
  return (
    <Conditions
      title="What the card does" wording={{ yes: "does", no: "doesn't do", of: "of the things you choose" }} wide
      conditions={filters.tagConditions} onChange={onChange} name={name}
      queryWith={(tagConditions) => buildQuery({ ...filters, tagConditions })}
      open={explore !== null} onClose={onExplored}
    >
      {(choices) => <Explorer start={explore ?? "goals"} version={version} {...choices} />}
    </Conditions>
  );
}

interface PageProps extends Choices {
  version: string;
  go: (path: string) => void;
}

function Explorer({ start, ...props }: Choices & { start: string; version: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [visited, setVisited] = useState([{ path: start, scroll: 0 }]);
  const { path, scroll } = visited.at(-1)!;
  const body = () => container.current!.closest(".condition-body")!;
  const go = (next: string) =>
    setVisited([...visited.slice(0, -1), { path, scroll: body().scrollTop }, { path: next, scroll: 0 }]);
  useLayoutEffect(() => { body().scrollTop = scroll; }, [visited]);

  const [, kind, id] = /^(goal|tag)\/(.+)$/.exec(path) ?? [];
  const page = { ...props, go };
  return (
    <div className="explorer" ref={container}>
      <nav aria-label="Explorer" className="breadcrumb">
        {visited.length > 1 && <button type="button" className="link-button" onClick={() => setVisited(visited.slice(0, -1))}>← Back</button>}
        {kind && <button type="button" className="link-button" onClick={() => go("goals")}>All goals</button>}
      </nav>
      {kind === "goal" ? <GoalView key={id} id={id!} {...page} />
        : kind === "tag" ? <TagView key={id} slug={id!} {...page} />
          : <Goals {...page} />}
    </div>
  );
}

function Loading({ error }: { error: string | null }) {
  return error ? <p className="notice error" role="alert">{error}</p> : <p className="notice" role="status">Loading…</p>;
}

function Goals({ version, go }: PageProps) {
  const { data: goals, error } = useLoaded<Goal[]>(`goals ${version}`, getGoals);
  if (!goals) return <Loading error={error} />;
  return (
    <>
      <h3>What should the card do?</h3>
      <p className="lead">Pick a goal to see the kinds of cards that help with it.</p>
      <ul className="tiles">
        {goals.map((goal) => (
          <li key={goal.id} className="tile-card">
            <button type="button" className="tile-open" onClick={() => go(`goal/${goal.id}`)}>
              <Examples cards={goal.examples} />
              <strong>{goal.title}</strong>
            </button>
            <p>{goal.description}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

function GoalView({ id, ...props }: PageProps & { id: string }) {
  const { data: goal, error } = useLoaded<GoalPage>(`goal ${id} ${props.version}`, () => getGoal(id));
  if (!goal) return <Loading error={error} />;
  return (
    <>
      <h3>{goal.title}</h3>
      <p className="lead">{goal.description}</p>
      <TagTiles tags={goal.tags} {...props} />
    </>
  );
}

const FIRST_CHILDREN = 24;

function TagView({ slug, ...props }: PageProps & { slug: string }) {
  const { data: tag, error } = useLoaded<TagPage>(`tag ${slug} ${props.version}`, () => getTag(slug));
  const [all, setAll] = useState(false);
  if (!tag) return <Loading error={error} />;
  const wider = [
    ...tag.goals.map((goal) => ({ path: `goal/${goal.id}`, label: goal.title })),
    ...tag.broader.map((parent) => ({ path: `tag/${parent.slug}`, label: capitalize(parent.label) })),
  ];
  return (
    <>
      <h3>{capitalize(tag.label)}</h3>
      {tag.description && <p className="lead">{tag.description}</p>}
      {wider.length > 0 && (
        <p>
          Part of{" "}
          {wider.map(({ path, label }, index) => (
            <span key={path}>{index > 0 && ", "}<button type="button" className="link-button" onClick={() => props.go(path)}>{label}</button></span>
          ))}
        </p>
      )}
      <ChooseButton tag={tag} {...props} />

      <h4>{tag.cards > tag.examples.length ? `Popular examples from ${tag.cards.toLocaleString("en")} cards` : "Cards"}</h4>
      <ul className="grid small">
        {tag.examples.map((card) => (
          <li key={card.id}>
            {/* A new tab keeps the unfinished condition. */}
            <a className="tile" href={`/card/${card.id}`} target="_blank"><CardImage printId={card.printId} name={card.name} size="grid" lazy /></a>
          </li>
        ))}
      </ul>

      {tag.children.length > 0 && (
        <>
          <h4>More specific</h4>
          <TagTiles tags={all ? tag.children : tag.children.slice(0, FIRST_CHILDREN)} {...props} />
          {!all && tag.children.length > FIRST_CHILDREN && (
            <button type="button" className="more" onClick={() => setAll(true)}>Show all {tag.children.length}</button>
          )}
        </>
      )}
    </>
  );
}

function TagTiles({ tags, ...props }: PageProps & { tags: TagTile[] }) {
  return (
    <ul className="tiles">
      {tags.map((tag) => (
        <li key={tag.slug} className={props.chosen.includes(tag.slug) ? "tile-card chosen" : "tile-card"}>
          <button type="button" className="tile-open" onClick={() => props.go(`tag/${tag.slug}`)}>
            <Examples cards={tag.examples} />
            <strong>{capitalize(tag.label)}</strong>
          </button>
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

function ChooseButton({ tag, chosen, toggle }: PageProps & { tag: TagTile }) {
  const selected = chosen.includes(tag.slug);
  return (
    <div className="choose">
      <button type="button" aria-pressed={selected} aria-label={`Choose ${tag.label}`} onClick={() => { remember([tag]); toggle(tag.slug); }}>
        {selected ? "✓ Selected" : "Choose"}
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
