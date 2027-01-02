import { Fragment, useEffect, useState } from "react";
import type { CardDetail, Printing } from "../../shared/types.ts";
import { getCard } from "./api.ts";
import { CardImage, formatEur } from "./CardImage.tsx";
import { exploreUrl, followLink, useScrollPosition } from "./router.ts";

const FORMATS = ["commander", "standard", "pioneer", "modern", "legacy", "vintage", "pauper", "brawl"];
const STATUS_LABELS: Record<string, string> = { legal: "Legal", banned: "Banned", restricted: "Restricted" };

export function CardPage({ id, searchParams }: { id: string; searchParams: string }) {
  const [card, setCard] = useState<CardDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [printId, setPrintId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getCard(id, controller.signal)
      .then((loaded) => { setCard(loaded); setPrintId(loaded.defaultPrintId); })
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [id]);
  useScrollPosition(card !== null, id);
  useEffect(() => {
    if (!card) return;
    document.title = `${card.name} · Magic Assistant`;
    return () => { document.title = "Magic Assistant"; };
  }, [card]);

  const back = (
    <button type="button" className="quiet back" onClick={() => history.back()} hidden={history.length < 2}>← Back</button>
  );
  if (error) return <>{back}<p className="notice error" role="alert">{error}</p></>;
  if (!card || !printId) return <>{back}<p className="notice" role="status">Loading…</p></>;
  const printing = card.printings.find((item) => item.id === printId)!;

  return (
    <article className="card-page">
      {back}
      <div className="card-images">
        <CardImage printId={printing.id} name={card.name} size="large" />
        {printing.hasBack && <CardImage printId={printing.id} name={`${card.name} (back)`} size="large" side="back" />}
        <p className="caption">
          {printing.setName} #{printing.number}, {printing.released.slice(0, 4)}. Illustrated by {printing.artist}.
        </p>
        <p className="links">
          {printing.cardmarketUrl && <a href={printing.cardmarketUrl} target="_blank" rel="noreferrer">Cardmarket</a>}
          {printing.sourceUrl && <a href={printing.sourceUrl} target="_blank" rel="noreferrer">Scryfall</a>}
        </p>
      </div>

      <div className="card-info">
        <h1>{card.name}</h1>
        {card.faces.map((face, index) => (
          <section key={index} className="face">
            {card.faces.length > 1 && <h2>{face.name}</h2>}
            <p className="type-line">{face.typeLine} <ManaCost text={face.manaCost} /></p>
            {face.text.split("\n").filter(Boolean).map((line, lineIndex) => (
              <p key={lineIndex}><RulesText text={line} /></p>
            ))}
            {face.stats && <p className="stats">{face.stats}</p>}
          </section>
        ))}

        {card.tags.length > 0 && (
          <section>
            <h2>What it does</h2>
            <div className="tags">
              {card.tags.map((tag) => (
                <a key={tag.slug} className="tag" href={exploreUrl(searchParams, `tag/${tag.slug}`)} onClick={followLink}>{tag.label}</a>
              ))}
            </div>
          </section>
        )}

        <section>
          <h2>Legal in</h2>
          <dl className="legalities">
            {FORMATS.map((format) => {
              const status = card.legalities[format];
              return (
                <div key={format} className={status ?? "not-legal"}>
                  <dt>{format}</dt><dd>{status ? STATUS_LABELS[status] : "Not legal"}</dd>
                </div>
              );
            })}
          </dl>
          {card.edhrecRank && <p>Number {card.edhrecRank.toLocaleString("en")} in Commander popularity on EDHREC.</p>}
        </section>

        <Printings printings={card.printings} selected={printId} onSelect={setPrintId} />

        {card.rulings.length > 0 && (
          <details>
            <summary>{card.rulings.length === 1 ? "1 ruling" : `${card.rulings.length} rulings`}</summary>
            {card.rulings.map((ruling, index) => (
              <p key={index}><RulesText text={ruling.text} /> <span className="caption">{ruling.date}</span></p>
            ))}
          </details>
        )}
      </div>
    </article>
  );
}

const SHORT_LIST = 8;

function Printings({ printings, selected, onSelect }: {
  printings: Printing[]; selected: string; onSelect: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? printings : printings.slice(0, SHORT_LIST);
  return (
    <section>
      <h2>{printings.length === 1 ? "1 printing" : `${printings.length} printings`}</h2>
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Set</th><th scope="col">Year</th><th scope="col">Rarity</th><th scope="col" className="number">Price</th><th scope="col" className="number">Foil</th></tr></thead>
          <tbody>
            {shown.map((item) => (
              <tr key={item.id} className={item.id === selected ? "selected" : undefined}>
                <td>
                  <button type="button" className="link-button" aria-pressed={item.id === selected} onClick={() => onSelect(item.id)}>
                    {item.setName} #{item.number}
                  </button>
                  {item.digital && " (digital)"}
                </td>
                <td>{item.released.slice(0, 4)}</td>
                <td>{item.rarity}</td>
                <td className="number">{item.eur === null ? "–" : formatEur(item.eur)}</td>
                <td className="number">{item.eurFoil === null ? "–" : formatEur(item.eurFoil)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!all && printings.length > SHORT_LIST && (
        <button type="button" className="quiet" onClick={() => setAll(true)}>Show all {printings.length}</button>
      )}
    </section>
  );
}

/** Our own simple symbols. The official mana symbols are trademarks. */
function ManaCost({ text }: { text: string }) {
  const symbols = [...text.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]!);
  return (
    <span className="mana">
      {symbols.map((symbol, index) => {
        const color = /^[WUBRG]$/.test(symbol) ? ` pip-${symbol.toLowerCase()}` : "";
        return <span key={index} className={`pip${color}`}>{symbol}</span>;
      })}
    </span>
  );
}

function RulesText({ text }: { text: string }) {
  return text.split(/(\{[^}]+\})/).map((part, index) => (
    <Fragment key={index}>{part.startsWith("{") ? <ManaCost text={part} /> : part}</Fragment>
  ));
}
