import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TypeWord } from "../../shared/types.ts";
import { getTypes, search } from "./api.ts";
import { Chips } from "./Chips.tsx";
import { buildQuery, describeCondition, type Filters, type TypeCondition } from "./filters.ts";

const NEW: TypeCondition = { words: [], match: "any", not: false };

/** The list of conditions on card types and subtypes. A card has to meet all of them. */
export function TypeConditions({ filters, version, onChange }: {
  filters: Filters; version: string; onChange: (conditions: TypeCondition[]) => void;
}) {
  const conditions = filters.typeConditions;
  const [types, setTypes] = useState<TypeWord[]>([]);
  useEffect(() => { getTypes().then(setTypes).catch(() => { /* The popup says so. */ }); }, [version]);
  /** The position of the condition in the popup. A new one comes after the last. */
  const [editing, setEditing] = useState<number | null>(null);
  const replaced = (index: number, condition: TypeCondition) =>
    index < conditions.length ? conditions.map((old, other) => (other === index ? condition : old)) : [...conditions, condition];

  return (
    <div className="field" role="group" aria-label="Card types">
      <span>Card types</span>
      {conditions.length > 0 && (
        <ul className="conditions">
          {conditions.map((condition, index) => {
            const text = describeCondition(condition);
            return (
              <li key={index}>
                <button type="button" className={condition.not ? "condition negated" : "condition"} aria-label={`Edit: ${text}`} onClick={() => setEditing(index)}>{text}</button>
                <button type="button" className="quiet" aria-label={`Remove: ${text}`} onClick={() => onChange(conditions.filter((_, other) => other !== index))}>×</button>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="add-condition" onClick={() => setEditing(conditions.length)}>
        {conditions.length ? "Add another condition…" : "Add a condition…"}
      </button>
      {editing !== null && createPortal(
        <ConditionDialog
          initial={conditions[editing] ?? NEW} types={types}
          queryWith={(condition) => buildQuery({ ...filters, typeConditions: replaced(editing, condition) })}
          onSave={(condition) => onChange(replaced(editing, condition))} onClose={() => setEditing(null)}
        />, document.body)}
    </div>
  );
}

function ConditionDialog({ initial, types, queryWith, onSave, onClose }: {
  initial: TypeCondition; types: TypeWord[]; queryWith: (condition: TypeCondition) => string;
  onSave: (condition: TypeCondition) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current!.open) dialog.current!.showModal(); }, []);
  const [condition, setCondition] = useState(initial);
  const [text, setText] = useState("");
  const { words, match, not } = condition;
  const change = (changes: Partial<TypeCondition>) => setCondition((old) => ({ ...old, ...changes }));
  const toggle = (word: string) =>
    change({ words: words.includes(word) ? words.filter((other) => other !== word) : [...words, word] });
  const isNew = initial.words.length === 0;
  const total = useCount(words.length ? queryWith(condition) : null);

  const wanted = text.trim().toLowerCase();
  const found = types.filter((type) => type.subtype && type.name.toLowerCase().includes(wanted))
    // "elf" should offer Elf before Shelf.
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(wanted)) - Number(a.name.toLowerCase().startsWith(wanted)));
  const choices = (items: TypeWord[]) => items.map(({ name, cards }) => (
    <button key={name} type="button" className="choice-chip" aria-pressed={words.includes(name)} onClick={() => toggle(name)}>
      {name} <span>{cards.toLocaleString("en")}</span>
    </button>
  ));
  const option = (group: string, label: string, checked: boolean, changes: Partial<TypeCondition>) => (
    <label className="choice"><input type="radio" name={group} checked={checked} onChange={() => change(changes)} />{label}</label>
  );

  return (
    <dialog
      ref={dialog} className="condition-dialog" aria-labelledby="condition-title" onClose={onClose}
      onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}
    >
      <form onSubmit={(event) => { event.preventDefault(); if (words.length) { onSave(condition); dialog.current!.close(); } }}>
        <header>
          <h2 id="condition-title">{isNew ? "Add a condition" : "Edit condition"}</h2>
          <button type="button" className="quiet" onClick={() => dialog.current!.close()}>Cancel</button>
        </header>
        <div className="condition-body">
          <div className="condition-rules">
            <fieldset><legend>The card</legend>
              {option("not", "has", !not, { not: false })}
              {option("not", "doesn't have", not, { not: true })}
            </fieldset>
            <fieldset><legend>of the types below</legend>
              {option("match", "any (or)", match === "any", { match: "any" })}
              {option("match", "all (and)", match === "all", { match: "all" })}
            </fieldset>
          </div>
          {types.length === 0 && <p className="notice">The list of types couldn't be loaded.</p>}
          <fieldset><legend>Types</legend><div className="choice-chips">{choices(types.filter((type) => !type.subtype))}</div></fieldset>
          <div className="field">
            <label htmlFor="subtype-search">Subtypes</label>
            <input
              id="subtype-search" type="search" value={text} placeholder="Search, such as Elf or Equipment" autoComplete="off" spellCheck={false}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (wanted && found[0]) { toggle(found[0].name); setText(""); }
              }}
            />
            <div className="choice-chips subtypes">{choices(found)}{found.length === 0 && types.length > 0 && <p>There is no subtype called “{text.trim()}”.</p>}</div>
          </div>
        </div>
        <footer>
          <div aria-live="polite">
            <strong>{words.length ? describeCondition(condition) : "Nothing selected yet"}</strong>
            <span>{total === null ? "" : ` ${total === 1 ? "1 card" : `${total.toLocaleString("en")} cards`} with all your filters`}</span>
            <Chips items={words.map((word) => ({ id: word, label: word }))} onRemove={toggle} />
          </div>
          <button type="submit" className="primary" disabled={words.length === 0}>{isNew ? "Add condition" : "Save"}</button>
        </footer>
      </form>
    </dialog>
  );
}

/** Counts matches while a condition is still being put together. */
function useCount(query: string | null): number | null {
  const [count, setCount] = useState<{ query: string; total: number } | null>(null);
  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    search({ q: query }, controller.signal).then(({ total }) => setCount({ query, total })).catch(() => { /* Only extra information. */ });
    return () => controller.abort();
  }, [query]);
  return count && count.query === query ? count.total : null;
}
