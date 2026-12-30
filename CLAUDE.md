# Working on this repository

- Run `npm run typecheck` and `npm test` before every commit. After changing the search, also run `npm run compare`.
- Keep data sources separate: only `server/sources/` may know a source's raw format.
- `data/cards.db` is replaced on every update. Store personal data, such as a collection, in a different file.
- This repository is public. Never commit card data, card images or official mana symbols. Tests use invented cards.
- Work on a branch and open a pull request. Don't push to `main`.
- `docs/architecture.html` explains how the site is built. If a change adds, moves or removes a file, a table or a step in a
  flow, update the data at the top of that page in the same pull request, including its `asOf` date.
