# Magic Assistant

A search site for Magic: The Gathering cards that runs on your own computer. It uses the search syntax you may know
from [Scryfall](https://scryfall.com) and keeps the whole card library in a local database, so searches don't need the
internet.

## Start

You need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
npm install
npm start
```

Then open http://localhost:4321. The first start downloads the card library, about 70 MB. Use **Update now** on the site,
or `npm run update-cards`, to get new cards and prices.

## Search

Open **Filters** to build a search, or type one:

```
f:commander mv<=2 (t:artifact or t:creature) -t:equipment r:mythic otag:draw-engine
```

**Explore** helps if you don't know what to look for. Pick a goal, such as "Draw more cards", see example cards, and add
or exclude kinds of cards from your search.

**Syntax** on the site lists the most useful filters. `otag:` finds cards by what they do, using tags from the Scryfall
community.

**Leave out** in Filters hides cards that rely on a theme you don't play, such as artifacts or creature types. In a
query, `-theme:typal` leaves out cards that rely on creature types, and `-mentions:typal` leaves out every card that
mentions them. This isn't part of Scryfall's syntax. It combines the community's tags with our own rules in
`server/themes.ts`, so it can be wrong about a card. The results say how many cards were left out and can show them.

Not supported yet: some of Scryfall's rarer `is:` filters, art tags (`atag:`), and searching printed text in other
languages. The site tells you when it doesn't know a filter. Comparisons such as `pow>tou` look at one side of a
two-sided card at a time.

## Development

| Command | What it does |
|---|---|
| `npm run dev` | Starts the site at http://localhost:5173 and reloads when you change code |
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks the types |
| `npm run compare` | Compares the number of results with scryfall.com for a list of queries |

`docs/architecture.html` explains how everything fits together. Open it in a browser. In short:

- `server/model.ts` is our own card format. `server/sources/` translates a data source into it. To add another source,
  implement `CardSource`; nothing else depends on Scryfall's format, except the request headers for images.
- `server/query/` turns a query into SQL.
- `server/goals.ts` holds the goals on the Explore page and the plain names of their tags.
- `web/` is the React website.
- `data/` holds the database and downloaded images. You can delete it at any time.

## Legal

The code is available under the [MIT license](LICENSE). The license doesn't cover card data or images, which aren't
part of this repository.

Magic Assistant is unofficial Fan Content permitted under the
[Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). Not approved/endorsed by Wizards. Portions
of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
