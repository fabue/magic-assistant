import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { search } from "./api.ts";
import { Chips } from "./Chips.tsx";
import { describeCondition, type Condition } from "./filters.ts";

const NEW: Condition = { words: [], match: "any", not: false };

/** What the popup shows for choosing words. Clicking a chosen word again removes it. */
export interface Choices {
  chosen: string[];
  toggle: (word: string) => void;
}

interface Props {
  title: string;
  conditions: Condition[];
  onChange: (conditions: Condition[]) => void;
  /** The whole search if it had these conditions, for counting cards. */
  queryWith: (conditions: Condition[]) => string;
  /** How the popup asks its two questions, such as "The card" "has" or "doesn't have" "any of the types below". */
  wording: { yes: string; no: string; of: string };
  /** The name of a word for people. */
  name?: (word: string) => string;
  /** Opens the popup for a new condition from outside. */
  open?: boolean;
  onClose?: () => void;
  wide?: boolean;
  children: (choices: Choices) => React.ReactNode;
}

/** A list of conditions and the popup that creates and edits them. A card has to meet all of them. */
export function Conditions({ title, conditions, onChange, queryWith, open, onClose, name = (word) => word, ...dialog }: Props) {
  /** The position of the condition in the popup. A new one comes after the last. */
  const [chosen, setChosen] = useState<number | null>(null);
  const editing = chosen ?? (open ? conditions.length : null);
  const replaced = (index: number, condition: Condition) =>
    index < conditions.length ? conditions.map((old, other) => (other === index ? condition : old)) : [...conditions, condition];

  return (
    <div className="field" role="group" aria-label={title}>
      <span>{title}</span>
      {conditions.length > 0 && (
        <ul className="conditions">
          {conditions.map((condition, index) => {
            const text = describeCondition(condition, name);
            return (
              <li key={index}>
                <button type="button" className={condition.not ? "condition negated" : "condition"} aria-label={`Edit: ${text}`} onClick={() => setChosen(index)}>{text}</button>
                <button type="button" className="quiet" aria-label={`Remove: ${text}`} onClick={() => onChange(conditions.filter((_, other) => other !== index))}>×</button>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="add-condition" onClick={() => setChosen(conditions.length)}>
        {conditions.length ? "Add another condition…" : "Add a condition…"}
      </button>
      {editing !== null && createPortal(
        <ConditionDialog
          {...dialog} title={title} name={name} initial={conditions[editing] ?? NEW}
          queryWith={(condition) => queryWith(replaced(editing, condition))}
          onSave={(condition) => onChange(replaced(editing, condition))}
          onClose={() => { setChosen(null); if (open) onClose?.(); }}
        />, document.body)}
    </div>
  );
}

function ConditionDialog({ title, initial, name, wording, wide, queryWith, onSave, onClose, children }: {
  initial: Condition; name: (word: string) => string; queryWith: (condition: Condition) => string;
  onSave: (condition: Condition) => void; onClose: () => void;
} & Pick<Props, "title" | "wording" | "wide" | "children">) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current!.open) dialog.current!.showModal(); }, []);
  const [condition, setCondition] = useState(initial);
  const { words, match, not } = condition;
  const change = (changes: Partial<Condition>) => setCondition((old) => ({ ...old, ...changes }));
  const toggle = (word: string) =>
    change({ words: words.includes(word) ? words.filter((other) => other !== word) : [...words, word] });
  const isNew = initial.words.length === 0;
  const total = useCount(words.length ? queryWith(condition) : null);
  const option = (group: string, label: string, checked: boolean, changes: Partial<Condition>) => (
    <label className="choice"><input type="radio" name={group} checked={checked} onChange={() => change(changes)} />{label}</label>
  );

  return (
    <dialog
      ref={dialog} className={wide ? "condition-dialog wide" : "condition-dialog"} aria-labelledby="condition-title" onClose={onClose}
      onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}
    >
      <form onSubmit={(event) => { event.preventDefault(); if (words.length) { onSave(condition); dialog.current?.close(); } }}>
        <header>
          <h2 id="condition-title">{title}: {isNew ? "add a condition" : "edit condition"}</h2>
          <button type="button" className="quiet" onClick={() => dialog.current!.close()}>Cancel</button>
        </header>
        <div className="condition-body">
          <div className="condition-rules">
            <fieldset><legend>The card</legend>
              {option("not", wording.yes, !not, { not: false })}
              {option("not", wording.no, not, { not: true })}
            </fieldset>
            <fieldset><legend>{wording.of}</legend>
              {option("match", "any (or)", match === "any", { match: "any" })}
              {option("match", "all (and)", match === "all", { match: "all" })}
            </fieldset>
          </div>
          {children({ chosen: words, toggle })}
        </div>
        <footer>
          <div aria-live="polite">
            <strong>{words.length ? describeCondition(condition, name) : "Nothing selected yet"}</strong>
            <span>{total === null ? "" : ` ${total === 1 ? "1 card" : `${total.toLocaleString("en")} cards`} with all your filters`}</span>
            <Chips items={words.map((word) => ({ id: word, label: name(word) }))} onRemove={toggle} />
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
