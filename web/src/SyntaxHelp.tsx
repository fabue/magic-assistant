const ROWS: [string, string][] = [
  ["t:goblin", "Type or subtype. Put a minus in front to exclude: -t:equipment"],
  ["o:\"draw a card\"", "Rules text. Use ~ for the card's own name"],
  ["otag:ramp", "What the card does, tagged by the Scryfall community"],
  ["f:commander -theme:typal", "Leaves out cards that rely on creature types. Also theme:artifacts"],
  ["f:commander -mentions:typal", "Stricter: leaves out every card that mentions the theme"],
  ["-(theme:typal -otag:typal-elf)", "Leaves out creature-type cards, except those for Elves"],
  ["mv<=2", "Mana value. Also works with pow, tou, loy, eur, usd and year"],
  ["id:esper", "Fits a commander with these colors. Also id:wub"],
  ["c:rg", "The card's own colors, at least red and green"],
  ["r:mythic", "Rarity of any printing. Also r>=rare"],
  ["f:commander", "Legal in a format. Also banned:commander"],
  ["is:commander", "Can be your commander. Also is:permanent, is:gamechanger, is:reserved"],
  ["is:shockland", "Land groups by nickname. Also is:fetchland, is:dual, is:checkland, is:triome, is:manland"],
  ["is:partner", "Can share command. Also is:companion, is:party, is:outlaw, is:modal"],
  ["devotion:ggg", "At least three green mana symbols. Also is:hybrid, is:phyrexian"],
  ["e:mh2", "Set code or set name"],
  ["kw:flying", "Keyword ability"],
  ["a:\"rebecca guay\"", "Artist"],
  ["t:elf or t:goblin", "Either one. Use brackets to group: (t:elf or t:goblin) mv=1"],
  ["order:eur", "Sort within the query. Also edhrec, name, mv, released, power"],
];

export function SyntaxHelp({ onTry }: { onTry: (query: string) => void }) {
  return (
    <section className="panel" aria-label="Search syntax">
      <table className="syntax">
        <thead><tr><th scope="col">Try it</th><th scope="col">What it finds</th></tr></thead>
        <tbody>
          {ROWS.map(([example, meaning]) => (
            <tr key={example}>
              <td><button type="button" className="code-button" onClick={() => onTry(example)}>{example}</button></td>
              <td>{meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
