import { scryfall } from "./sources/scryfall.ts";
import { CardStore } from "./store.ts";

const store = new CardStore("data", scryfall);
await store.update((step) => console.log(step));
const { update, cards, dataDate } = store.status();
if (update.error) {
  console.error(`The update failed: ${update.error}`);
  process.exit(1);
}
console.log(`Ready: ${cards.toLocaleString("en")} cards, data from ${dataDate}.`);
