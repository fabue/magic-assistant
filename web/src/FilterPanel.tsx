import { useEffect, useState } from "react";
import type { TagSuggestion, Theme } from "../../shared/types.ts";
import { getTags, getThemes } from "./api.ts";
import { exploreUrl, followLink } from "./router.ts";
import { buildQuery, EMPTY_FILTERS, type Filters, type LeaveOut } from "./filters.ts";

const TYPES = ["artifact", "battle", "creature", "enchantment", "instant", "land", "planeswalker", "sorcery"];
const RARITIES = ["common", "uncommon", "rare", "mythic"];
const FORMATS = ["commander", "standard", "pioneer", "modern", "legacy", "vintage", "pauper", "brawl"];
const COLORS: [string, string][] = [["w", "White"], ["u", "Blue"], ["b", "Black"], ["r", "Red"], ["g", "Green"]];

const capitalize = (word: string) => word[0]!.toUpperCase() + word.slice(1);
const toggled = (list: string[], item: string) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

export function FilterPanel({ onSearch }: { onSearch: (query: string) => void }) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setFilters((old) => ({ ...old, [key]: value }));
  const query = buildQuery(filters);

  const choices = (key: "types" | "rarities", items: string[]) => items.map((item) => (
    <label key={item} className="choice">
      <input type="checkbox" checked={filters[key].includes(item)} onChange={() => set(key, toggled(filters[key], item))} />
      {capitalize(item)}
    </label>
  ));

  return (
    <form className="panel filters" onSubmit={(event) => { event.preventDefault(); onSearch(query); }}>
      <fieldset><legend>Any of these types</legend>{choices("types", TYPES)}</fieldset>
      <label className="field">But not these types
        <input value={filters.withoutTypes} onChange={(event) => set("withoutTypes", event.target.value)} placeholder="equipment, aura" />
      </label>
      <fieldset><legend>Rarity</legend>{choices("rarities", RARITIES)}</fieldset>
      <fieldset>
        <legend>Fits a commander with these colors</legend>
        <label className="choice">
          <input type="checkbox" checked={filters.identity.includes("c")} onChange={() => set("identity", filters.identity.includes("c") ? [] : ["c"])} />
          Colorless
        </label>
        {COLORS.map(([letter, name]) => (
          <label key={letter} className="choice">
            <input
              type="checkbox" checked={filters.identity.includes(letter)}
              onChange={() => set("identity", toggled(filters.identity.filter((color) => color !== "c"), letter))}
            />
            <span className={`pip pip-${letter}`} aria-hidden="true" />{name}
          </label>
        ))}
      </fieldset>
      <TagPicker query={query} selected={filters.tags} onChange={(tags) => set("tags", tags)} />
      <LeaveOutPicker filters={filters} onChange={(changes) => setFilters((old) => ({ ...old, ...changes }))} />
      <label className="field">Rules text contains
        <input value={filters.text} onChange={(event) => set("text", event.target.value)} placeholder="draw a card" />
      </label>
      <label className="field">Legal in
        <select value={filters.format} onChange={(event) => set("format", event.target.value)}>
          <option value="">Any format</option>
          {FORMATS.map((format) => <option key={format} value={format}>{capitalize(format)}</option>)}
        </select>
      </label>
      <div className="field-row">
        <label className="field">Mana value from
          <input type="number" min="0" value={filters.mvMin} onChange={(event) => set("mvMin", event.target.value)} />
        </label>
        <label className="field">to
          <input type="number" min="0" value={filters.mvMax} onChange={(event) => set("mvMax", event.target.value)} />
        </label>
        <label className="field">Price up to €
          <input type="number" min="0" step="0.01" value={filters.maxEur} onChange={(event) => set("maxEur", event.target.value)} />
        </label>
      </div>
      <div className="panel-actions">
        <output>{query ? <code>{query}</code> : "Your choices appear here as a query you can edit later."}</output>
        <button type="button" className="quiet" onClick={() => setFilters(EMPTY_FILTERS)}>Clear</button>
        <button type="submit" className="primary" disabled={!query}>Search</button>
      </div>
    </form>
  );
}

function LeaveOutPicker({ filters: { leaveOut, keep }, onChange }: {
  filters: Filters; onChange: (changes: Partial<Filters>) => void;
}) {
  const [themes, setThemes] = useState<Theme[]>([]);
  useEffect(() => { getThemes().then(setThemes).catch(() => { /* The other filters still work. */ }); }, []);
  if (themes.length === 0) return null;

  const setLevel = (theme: string, level: string) => {
    const { [theme]: _, ...others } = leaveOut;
    onChange({ leaveOut: level ? { ...others, [theme]: level as LeaveOut } : others });
  };
  return (
    <fieldset className="leave-out">
      <legend>Leave out</legend>
      {themes.map((theme) => {
        const kept = keep[theme.id] ?? [];
        const setKept = (tags: string[]) => onChange({ keep: { ...keep, [theme.id]: tags } });
        return (
          <div key={theme.id} className="leave-out-theme">
            <label className="field">{theme.title}
              <select value={leaveOut[theme.id] ?? ""} onChange={(event) => setLevel(theme.id, event.target.value)}>
                <option value="">Don't leave out</option>
                <option value="relies">Cards that rely on it</option>
                <option value="mentions">Any card that mentions it</option>
              </select>
            </label>
            {leaveOut[theme.id] && theme.keep.length > 0 && (
              <label className="field">But keep cards for
                <select value="" onChange={(event) => setKept([...kept, event.target.value])}>
                  <option value="">{kept.length ? "Add another" : "No exceptions"}</option>
                  {theme.keep.filter(({ slug }) => !kept.includes(slug))
                    .map(({ slug, label }) => <option key={slug} value={slug}>{label}</option>)}
                </select>
              </label>
            )}
            {leaveOut[theme.id] && kept.length > 0 && (
              <div className="tags">
                {theme.keep.filter(({ slug }) => kept.includes(slug)).map(({ slug, label }) => (
                  <button key={slug} type="button" className="tag" aria-label={`Stop keeping ${label}`} onClick={() => setKept(kept.filter((other) => other !== slug))}>{label} ×</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

function TagPicker({ query, selected, onChange }: { query: string; selected: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<TagSuggestion[]>([]);
  useEffect(() => {
    if (text.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    getTags(text, controller.signal).then(setSuggestions).catch(() => { /* Suggestions are optional. */ });
    return () => controller.abort();
  }, [text]);

  return (
    <div className="field tag-picker">
      <label htmlFor="tag-search">What the card does</label>
      <input
        id="tag-search" value={text} onChange={(event) => setText(event.target.value)} autoComplete="off"
        placeholder="Search tags, such as ramp or removal"
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
      />
      <a className="field-link" href={exploreUrl(query)} onClick={followLink}>Browse tags with pictures</a>
      {selected.length > 0 && (
        <div className="tags">
          {selected.map((tag) => (
            <button key={tag} type="button" className="tag" aria-label={`Remove ${tag}`} onClick={() => onChange(selected.filter((other) => other !== tag))}>{tag} ×</button>
          ))}
        </div>
      )}
      {suggestions.length > 0 && (
        <ul className="suggestions">
          {suggestions.filter((tag) => !selected.includes(tag.slug)).map((tag) => (
            <li key={tag.slug}>
              <button type="button" onClick={() => { onChange([...selected, tag.slug]); setText(""); }}>
                <strong>{tag.label}</strong> <span>{tag.cards.toLocaleString("en")} cards</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
