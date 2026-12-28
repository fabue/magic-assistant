/**
 * Runs the same queries here and on scryfall.com and compares the number of results.
 * Usage: npm run compare            (the built-in list)
 *        npm run compare -- "t:elf" (your own queries)
 */
import { openDatabase } from "../server/db.ts";
import { searchCards } from "../server/search.ts";
import { SCRYFALL_HEADERS } from "../server/sources/scryfall.ts";

const QUERIES = [
  "f:commander mv<=2 (t:enchantment or t:artifact or t:creature) -t:equipment (r:rare or r:mythic) otag:draw-engine",
  "f:commander mv<=2 (t:enchantment or t:artifact or t:creature) -t:equipment (r:rare or r:mythic) otag:card-advantage",
  "f:commander mv<=2 (t:enchantment or t:artifact or t:creature) -t:equipment (r:rare or r:mythic)",
  "f:commander", "t:creature", "bolt", '!"lightning bolt"', "urzas saga", "lim-dul", "c:rg t:creature", "c=wu", "c<=w t:instant",
  "id:esper t:legendary", "id=c t:artifact", "c:c", "c:m mv=2", "o:\"draw a card\" t:instant", "fo:flying mv=1", "kw:flying t:dragon",
  "o:~ t:land", "o:/^whenever .* dies/ t:enchantment", "m:{G}{G} mv=2", "m=2WW", "pow>=10", "pow>tou mv=1", "tou=0 t:creature", "loy>=6",
  "r:mythic e:mh2", "e:lea", "r>=rare t:goblin", "a:guay t:creature", "ft:urza", "banned:commander", "restricted:vintage",
  "is:commander id:wb", "is:reserved", "is:gamechanger", "is:mdfc", "is:vanilla", "is:permanent mv=7", "is:historic mv=1",
  "eur<0.05 r:mythic", "year=1995", "produces:g t:creature", "-t:creature -t:land -t:instant -t:sorcery mv=3 f:modern", "otag:ramp f:pauper",
  "t:rat", "t:merf", "t:urza", "is:partner", "is:outlaw", "is:modal", "is:hybrid", "is:phyrexian", "devotion:gg", "is:fetchland", "is:manland",
  "st:commander t:creature mv=8", "is:foil year=1999", "game:arena t:elf", "unique:prints !\"sol ring\"",
];

const db = openDatabase("data/cards.db");
const queries = process.argv.length > 2 ? process.argv.slice(2) : QUERIES;
let different = 0;
for (const query of queries) {
  const started = performance.now();
  const ours = searchCards(db, { query });
  const duration = Math.round(performance.now() - started);
  const response = await fetch(`https://api.scryfall.com/cards/search?${new URLSearchParams({ q: query })}`, { headers: SCRYFALL_HEADERS });
  const { total_cards: theirs = 0 } = (await response.json()) as { total_cards?: number };
  if (ours.total !== theirs) different += 1;
  console.log(`${ours.total === theirs ? "same" : "DIFF"}  ours ${ours.total}  scryfall ${theirs}  ${duration} ms  ${query} ${ours.warnings.join(" ")}`);
  // Scryfall allows two searches per second.
  await new Promise((resolve) => setTimeout(resolve, 550));
}
console.log(`${queries.length - different} of ${queries.length} queries have the same number of results.`);
