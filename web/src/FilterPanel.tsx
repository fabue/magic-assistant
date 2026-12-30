import { useEffect, useId, useRef, useState } from "react";
import type { Theme } from "../../shared/types.ts";
import { getThemes, getTypes } from "./api.ts";
import type { Filters, LeaveOut } from "./filters.ts";
import { SelectedTag } from "./TagExplorer.tsx";

const TYPES = ["artifact", "battle", "creature", "enchantment", "instant", "land", "planeswalker", "sorcery"];
const RARITIES = ["common", "uncommon", "rare", "mythic"];
const FORMATS = ["commander", "standard", "pioneer", "modern", "legacy", "vintage", "pauper", "brawl"];
const COLORS: [string, string][] = [["w", "White"], ["u", "Blue"], ["b", "Black"], ["r", "Red"], ["g", "Green"]];

const capitalize = (word: string) => word[0]!.toUpperCase() + word.slice(1);
const toggled = (list: string[], item: string) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

/** The filters next to the results. Every change applies at once. */
export function FilterPanel({ filters, params, version, total, onChange, onClear }: {
  filters: Filters; params: string; version: string; total: number | null;
  onChange: (changes: Partial<Filters>) => void; onClear: () => void;
}) {
  const [typeWords, setTypeWords] = useState<string[]>([]);
  useEffect(() => { getTypes().then(setTypeWords).catch(() => { /* Only suggestions. */ }); }, [version]);

  const choices = (key: "types" | "rarities", items: string[]) => items.map((item) => (
    <label key={item} className="choice">
      <input type="checkbox" checked={filters[key].includes(item)} onChange={() => onChange({ [key]: toggled(filters[key], item) })} />
      {capitalize(item)}
    </label>
  ));
  const text = (key: "name" | "text" | "mvMin" | "mvMax" | "maxEur") => ({
    value: filters[key], onChange: (value: string) => onChange({ [key]: value }),
  });

  return (
    <form className="filters" role="search" aria-label="Filters" onSubmit={(event) => event.preventDefault()}>
      <div className="filters-title">
        <h2>Filters</h2>
        <button type="button" className="quiet" onClick={onClear}>Clear all</button>
      </div>
      <label className="field">Card name<TextInput {...text("name")} type="search" /></label>
      <SelectedTag slug={filters.tag} params={params} version={version} onRemove={() => onChange({ tag: "" })} />
      <fieldset className="two-columns"><legend>Card type</legend>{choices("types", TYPES)}</fieldset>
      <WordPicker label="Subtype" placeholder="Such as Elf or Equipment" options={typeWords} selected={filters.subtypes} onChange={(subtypes) => onChange({ subtypes })} />
      <WordPicker label="But not these types" placeholder="Such as Aura" options={typeWords} selected={filters.withoutTypes} onChange={(withoutTypes) => onChange({ withoutTypes })} />
      <fieldset className="two-columns">
        <legend>Fits a commander with these colors</legend>
        {COLORS.map(([letter, name]) => (
          <label key={letter} className="choice">
            <input
              type="checkbox" checked={filters.identity.includes(letter)}
              onChange={() => onChange({ identity: toggled(filters.identity.filter((color) => color !== "c"), letter) })}
            />
            <span className={`pip pip-${letter}`} aria-hidden="true" />{name}
          </label>
        ))}
        <label className="choice">
          <input type="checkbox" checked={filters.identity.includes("c")} onChange={() => onChange({ identity: filters.identity.includes("c") ? [] : ["c"] })} />
          <span className="pip" aria-hidden="true" />Colorless
        </label>
      </fieldset>
      <label className="choice">
        <input type="checkbox" checked={filters.commander} onChange={() => onChange({ commander: !filters.commander })} />
        Can be your commander
      </label>
      <label className="field">Legal in
        <select value={filters.format} onChange={(event) => onChange({ format: event.target.value })}>
          <option value="">Any format</option>
          {FORMATS.map((format) => <option key={format} value={format}>{capitalize(format)}</option>)}
        </select>
      </label>
      <div className="field-row">
        <label className="field">Mana value from<TextInput {...text("mvMin")} type="number" min="0" /></label>
        <label className="field">to<TextInput {...text("mvMax")} type="number" min="0" /></label>
      </div>
      <label className="field">Price up to €<TextInput {...text("maxEur")} type="number" min="0" step="0.01" /></label>
      <fieldset className="two-columns"><legend>Rarity</legend>{choices("rarities", RARITIES)}</fieldset>
      <label className="field">Rules text contains<TextInput {...text("text")} placeholder="draw a card" /></label>
      <LeaveOutPicker filters={filters} onChange={onChange} />
      <a className="button primary show-results" href="#results" onClick={(event) => {
        event.preventDefault();
        document.getElementById("results")?.scrollIntoView();
      }}>
        {total === null ? "Show cards" : total === 1 ? "Show 1 card" : `Show ${total.toLocaleString("en")} cards`}
      </a>
    </form>
  );
}

const TYPING_PAUSE = 300;

/** A text field that applies its value after a short pause in typing. */
function TextInput({ value, onChange, ...attributes }: { value: string; onChange: (value: string) => void }
  & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { clearTimeout(timer.current); setDraft(value); }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const apply = (text: string) => { clearTimeout(timer.current); if (text !== value) onChange(text); };
  return (
    <input
      autoComplete="off" spellCheck={false} {...attributes} value={draft}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => apply(text), TYPING_PAUSE);
      }}
      onBlur={() => apply(draft)}
      onKeyDown={(event) => { if (event.key === "Enter") apply(draft); }}
    />
  );
}

/** Picks words from a long list. Only words from the list count, so a typing mistake can't empty the results. */
function WordPicker({ label, placeholder, options, selected, onChange }: {
  label: string; placeholder: string; options: string[]; selected: string[]; onChange: (words: string[]) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [unknown, setUnknown] = useState(false);
  const find = (word: string) => options.find((option) => option.toLowerCase() === word.trim().toLowerCase());
  const add = (word: string) => {
    const found = find(word);
    setUnknown(!found && word.trim() !== "");
    if (!found) return;
    setText("");
    if (!selected.includes(found)) onChange([...selected, found]);
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id} list={`${id}-options`} value={text} placeholder={placeholder} autoComplete="off" spellCheck={false}
        aria-describedby={unknown ? `${id}-error` : undefined}
        onChange={(event) => {
          setText(event.target.value);
          setUnknown(false);
          // Browsers report a click on a suggestion as a replacement, or without any input type.
          const { inputType } = event.nativeEvent as InputEvent;
          if (!inputType || inputType === "insertReplacementText") add(event.target.value);
        }}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(text); } }}
        onBlur={() => add(text)}
      />
      <datalist id={`${id}-options`}>
        {options.filter((option) => !selected.includes(option)).map((option) => <option key={option} value={option} />)}
      </datalist>
      {unknown && <span id={`${id}-error`} className="field-error" role="alert">There is no type called “{text.trim()}”.</span>}
      <Chips items={selected.map((word) => ({ id: word, label: word }))} onRemove={(word) => onChange(selected.filter((other) => other !== word))} />
    </div>
  );
}

function Chips({ items, onRemove }: { items: { id: string; label: string }[]; onRemove: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="tags">
      {items.map(({ id, label }) => (
        <button key={id} type="button" className="tag" aria-label={`Remove ${label}`} onClick={() => onRemove(id)}>{label} ×</button>
      ))}
    </div>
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
            {leaveOut[theme.id] && (
              <Chips
                items={theme.keep.filter(({ slug }) => kept.includes(slug)).map(({ slug, label }) => ({ id: slug, label }))}
                onRemove={(slug) => setKept(kept.filter((other) => other !== slug))}
              />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
