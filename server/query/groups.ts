/** Groups of cards that players know by a nickname. They are recognised by their rules text, so new cards join on their own. */

/** Tests the card's rules text, in lower case, without reminder text and with "~" for the card itself. */
const text = (pattern: string) => `matches('${pattern.replaceAll("'", "''")}', tilde(c.name, c.text_search))`;
const type = (pattern: string) => `matches('${pattern}', c.type_search)`;

const land = (...conditions: string[]) => `(instr(c.front_type, 'land') AND ${conditions.join(" AND ")})`;
const TWO_BASIC_TYPES = type("^land — [a-z]+ [a-z]+$");
const THREE_BASIC_TYPES = type("^land — [a-z]+ [a-z]+ [a-z]+$");
const NO_SUBTYPE = "c.type_search = 'land'";
const TAPPED = "^~ enters tapped\\.$";
const CYCLING = "^cycling ";
const ONE_OF_TWO = "^\\{t\\}: add \\{[wubrg]\\} or \\{[wubrg]\\}\\.";

const LANDS: Record<string, string> = {
  bikeland: land(TWO_BASIC_TYPES, text(CYCLING)),
  bondland: land(text("^~ enters tapped unless you have two or more opponents")),
  bounceland: land(text(TAPPED), text("^when ~ enters, (sacrifice it unless you )?return an? (land|untapped [a-z]+) you control to its owner's hand"),
    text("^\\{t\\}: add \\{[wubrgc]\\}\\{[wubrgc]\\}\\.")),
  canopyland: land(text("^\\{t\\}, pay 1 life: add \\{[wubrg]\\} or \\{[wubrg]\\}"), text("^\\{1\\}, \\{t\\}, sacrifice ~: draw a card")),
  checkland: land(text("^~ enters tapped unless you control an? (plains|island|swamp|mountain|forest) or an? "), text(ONE_OF_TWO)),
  creatureland: land(text("(~|\\bit) becomes? [^\\n]*creature|have it become [^\\n]*creature")),
  dual: land(TWO_BASIC_TYPES, "trim(c.text_search, char(10) || ' ') = ''"),
  fastland: land(NO_SUBTYPE, text("^~ enters tapped unless you control two or fewer other lands")),
  fetchland: land(text("^\\{t\\}, pay 1 life, sacrifice ~: search your library for an? [a-z]+ or [a-z]+ card, put it onto the battlefield, then shuffle")),
  filterland: land(NO_SUBTYPE, text("^\\{(1|5|[wubrg]/[wubrg])\\}, \\{t\\}: add (\\{[wubrg]\\}\\{[wubrg]\\}|five mana in any combination of colors)")),
  gainland: land(text(TAPPED), text("^when ~ enters, you gain 1 life\\.$"), text(ONE_OF_TWO)),
  painland: land(`NOT ${text(TAPPED)}`, text("^\\{t\\}: add \\{c\\}\\.$"), text("^\\{t\\}: add \\{[wubrg]\\} or \\{[wubrg]\\}\\. ~ deals 1 damage to you\\.$")),
  pathway: land("c.layout = 'modal_dfc'", type("^land // land$")),
  scryland: land(text(TAPPED), text("^when ~ enters, scry 1\\.$"), text(ONE_OF_TWO)),
  surveilland: land(TWO_BASIC_TYPES, text(TAPPED), text("^when ~ enters, surveil 1\\.$")),
  shadowland: land(text("^as ~ enters, you may reveal an? [a-z]+ or [a-z]+ card from your hand"), text(ONE_OF_TWO)),
  shockland: land(TWO_BASIC_TYPES, text("^as ~ enters, you may pay 2 life\\. if you don't, it enters tapped")),
  slowland: land(text("^~ enters tapped unless you control two or more other lands"), text(ONE_OF_TWO)),
  storageland: land(text("remove (x|any number of) storage counters")),
  tangoland: land(TWO_BASIC_TYPES, text("^~ enters tapped unless you control two or more basic lands")),
  tricycleland: land(THREE_BASIC_TYPES, text(CYCLING)),
  triland: land(NO_SUBTYPE, text(TAPPED), text("^\\{t\\}: add \\{[wubrg]\\}, \\{[wubrg]\\}, or \\{[wubrg]\\}\\.$")),
};

const LAND_NICKNAMES: Record<string, string[]> = {
  bikeland: ["cycleland", "bicycleland"], bondland: ["crowdland", "bbdland", "battlebondland"], bounceland: ["karoo"],
  canopyland: ["canland"], creatureland: ["manland"], shadowland: ["snarl"], tangoland: ["battleland"],
  tricycleland: ["trikeland", "triome"],
};

const PARTY = ["cleric", "rogue", "warrior", "wizard"];
const OUTLAW = ["assassin", "mercenary", "pirate", "rogue", "warlock"];
/** Includes cards that count as every creature type, or whose text gives them one of these types. */
const creatureTypes = (types: string[]) => `(${type(`\\b(${types.join("|")})\\b`)} OR instr(c.keywords, '|changeling|')
  OR ${text(`^~ is also an? [^\\n]*\\b(${types.join("|")})\\b`)})`;

/** Conditions for "is:", by name. */
export const GROUPS: Record<string, string> = {
  ...LANDS,
  ...Object.fromEntries(Object.entries(LAND_NICKNAMES).flatMap(([name, others]) => others.map((other) => [other, LANDS[name]!]))),
  partner: `(instr(c.front_type, 'legendary') AND (instr(c.front_type, 'background') OR instr(c.front_type, 'time lord doctor')
    OR matches('\\|(partner|friends forever|choose a background|doctor''s companion)', c.keywords)))`,
  companion: "instr(c.keywords, '|companion|')",
  party: `(instr(c.type_search, 'creature') AND ${creatureTypes(PARTY)})`,
  outlaw: creatureTypes(OUTLAW),
  modal: `(matches('^(?!as ~ enters)[^\\n]*\\bchooses? [^\\n]*\\n•|worth of modes', tilde(c.name, c.text_search)) OR matches('\\|(spree|tiered)\\|', c.keywords))`,
  // The second cost of a "prepare" card belongs to a spell it makes, not to the card.
  hybrid: "matches(CASE c.layout WHEN 'prepare' THEN '^[^ ]*\\{[^}/]+/[^}P]' ELSE '\\{[^}/]+/[^}P]' END, c.mana_cost)",
  phyrexian: "(instr(c.mana_cost, '/P}') OR instr(c.text_search, '/p}'))",
};
