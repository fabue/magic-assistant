import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Status } from "../../shared/types.ts";
import { getStatus, startUpdate } from "./api.ts";
import { CardPage } from "./CardPage.tsx";
import { followLink, useUrl } from "./router.ts";
import { SearchPage } from "./SearchPage.tsx";

export function App() {
  const url = useUrl();
  const cardId = /^\/card\/([^/]+)$/.exec(url.pathname)?.[1];
  const { status, error, update } = useStatus();

  // The results stay loaded behind a card page, so going back returns to the same place.
  const [searchParams, setSearchParams] = useState(url.searchParams.toString());
  if (!cardId && url.searchParams.toString() !== searchParams) setSearchParams(url.searchParams.toString());
  const scroll = useRef(0);
  useEffect(() => {
    if (cardId) return;
    const remember = () => { scroll.current = window.scrollY; };
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [cardId]);
  const wasOnCard = useRef(false);
  useLayoutEffect(() => {
    if (cardId) window.scrollTo(0, 0);
    else if (wasOnCard.current) window.scrollTo(0, scroll.current);
    wasOnCard.current = Boolean(cardId);
  }, [cardId]);

  return (
    <>
      <header className="site-header">
        <a className="brand" href="/" onClick={followLink}>Magic Assistant</a>
        {status?.ready && <DataStatus status={status} onUpdate={update} />}
      </header>
      <main>
        {error && <p className="notice error" role="alert">{error}</p>}
        {status && !status.ready && <FirstDownload status={status} onUpdate={update} />}
        {status?.ready && (
          <>
            <div hidden={Boolean(cardId)}>
              <SearchPage params={searchParams} dataDate={status.dataDate} totalCards={status.cards} />
            </div>
            {cardId && <CardPage key={cardId} id={decodeURIComponent(cardId)} />}
          </>
        )}
      </main>
      <footer className="site-footer">
        <p>
          Card data and images from <a href="https://scryfall.com">Scryfall</a>. Magic Assistant is unofficial Fan
          Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the
          materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
        </p>
      </footer>
    </>
  );
}

function useStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async (action: () => Promise<Status>) => {
    try {
      setStatus(await action());
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, []);
  useEffect(() => { void load(getStatus); }, [load]);
  const running = status?.update.running;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void load(getStatus), 1000);
    return () => clearInterval(timer);
  }, [running, load]);
  return { status, error, update: () => void load(startUpdate) };
}

const formatDate = (date: string) => new Date(date).toLocaleDateString("en-GB", { dateStyle: "medium" });

function DataStatus({ status, onUpdate }: { status: Status; onUpdate: () => void }) {
  const { running, step, error } = status.update;
  return (
    <div className="data-status">
      <span role="status">
        {running ? `${step}…` : error ? `Update failed: ${error}` : `Card data from ${formatDate(status.dataDate!)}`}
      </span>
      <button type="button" className="quiet" onClick={onUpdate} disabled={running}>Update now</button>
    </div>
  );
}

function FirstDownload({ status, onUpdate }: { status: Status; onUpdate: () => void }) {
  const { running, step, error } = status.update;
  return (
    <section className="first-download">
      <h1>{running ? "Getting your card library ready" : "Download the card library"}</h1>
      <p>This downloads about 70 MB and usually takes less than a minute. After that, searches run on your computer.</p>
      {error && <p className="notice error" role="alert">The download failed: {error}</p>}
      {running
        ? <p role="status">{step}…</p>
        : <button type="button" className="primary" onClick={onUpdate}>{error ? "Try again" : "Download cards"}</button>}
    </section>
  );
}
