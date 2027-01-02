import { useEffect, useState } from "react";
import type { TypeWord } from "../../shared/types.ts";
import { getTypes } from "./api.ts";
import { Conditions, type Choices } from "./Conditions.tsx";
import { buildQuery, type Condition, type Filters } from "./filters.ts";

/** Conditions on card types and subtypes, such as "Artifact or Enchantment". */
export function TypeConditions({ filters, version, onChange }: {
  filters: Filters; version: string; onChange: (conditions: Condition[]) => void;
}) {
  const [types, setTypes] = useState<TypeWord[]>([]);
  useEffect(() => { getTypes().then(setTypes).catch(() => { /* The popup says so. */ }); }, [version]);
  return (
    <Conditions
      title="Card types" wording={{ yes: "has", no: "doesn't have", of: "of the types below" }}
      conditions={filters.typeConditions} onChange={onChange}
      queryWith={(typeConditions) => buildQuery({ ...filters, typeConditions })}
    >
      {(choices) => <TypeChoices types={types} {...choices} />}
    </Conditions>
  );
}

function TypeChoices({ types, chosen, toggle }: Choices & { types: TypeWord[] }) {
  const [text, setText] = useState("");
  const wanted = text.trim().toLowerCase();
  const found = types.filter((type) => type.subtype && type.name.toLowerCase().includes(wanted))
    // "elf" should offer Elf before Shelf.
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(wanted)) - Number(a.name.toLowerCase().startsWith(wanted)));
  const chips = (items: TypeWord[]) => items.map(({ name, cards }) => (
    <button key={name} type="button" className="choice-chip" aria-pressed={chosen.includes(name)} onClick={() => toggle(name)}>
      {name} <span>{cards.toLocaleString("en")}</span>
    </button>
  ));
  return (
    <>
      {types.length === 0 && <p className="notice">The list of types couldn't be loaded.</p>}
      <fieldset><legend>Types</legend><div className="choice-chips">{chips(types.filter((type) => !type.subtype))}</div></fieldset>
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
        <div className="choice-chips subtypes">{chips(found)}{found.length === 0 && types.length > 0 && <p>There is no subtype called “{text.trim()}”.</p>}</div>
      </div>
    </>
  );
}
