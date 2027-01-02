# Magic Assistant

A search site for Magic: The Gathering cards, made for the Commander format. It runs on your own computer. You choose
filters, and the results follow at once. The whole card library is in a local database, so searches don't need the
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

Choose filters next to the results. Every change applies at once, and the address keeps your filters, so you can
bookmark a search. The site only finds cards that are legal in Commander.

**Card types** takes one or more conditions, and a card has to meet all of them. Each condition combines types and
subtypes with "or" or "and", and can be turned around, such as "Artifact or Enchantment" and "Neither Equipment nor
Aura". On two-sided cards, the types of both sides count.

**What the card does** works the same way. Its popup is the tag explorer: pick a goal, such as "Draw more cards", look at
example cards, and go from broad to more specific kinds. **Choose** adds a kind to the condition, so you can join several
or exclude them. The kinds are tags from the Scryfall community.

**Hide synergies** hides cards that rely on a theme you don't play, such as artifacts or creature types. It combines the
community's tags with our own rules in `server/themes.ts`, so it can be wrong about a card. The results say how many
cards are hidden and can show them. This differs from a type condition: "Not Artifact" hides all artifacts, while hiding
artifact synergy hides the cards that only work well with other artifacts.

Behind the filters, the server understands most of [Scryfall's search syntax](https://scryfall.com/docs/syntax), such as
`f:commander mv<=2 otag:draw-engine`. The website writes these queries for you and never shows them. To add a filter to
the site, see `web/src/filters.ts`. `-theme:typal` and `-mentions:typal` are our own additions.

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
- `server/goals.ts` holds the goals in the tag explorer and the plain names of their tags.
- `web/` is the React website.
- `data/` holds the database and downloaded images. You can delete it at any time.

## Legal

The code is available under the [MIT license](LICENSE). The license doesn't cover card data or images, which aren't
part of this repository.

Magic Assistant is unofficial Fan Content permitted under the
[Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). Not approved/endorsed by Wizards. Portions
of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
