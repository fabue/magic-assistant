import { useCallback, useEffect, useState } from "react";
import type { Status } from "../../shared/types.ts";
import { getStatus, startUpdate } from "./api.ts";
import { CardPage } from "./CardPage.tsx";
import { ExplorePage } from "./ExplorePage.tsx";
import { exploreUrl, followLink, useScrollPosition, useUrl } from "./router.ts";
import { SearchPage } from "./SearchPage.tsx";

export function App() {
  const url = useUrl();
  const cardId = /^\/card\/([^/]+)$/.exec(url.pathname)?.[1];
  const { status, error, update } = useStatus();

  const explorePath = /^\/explore(\/.*)?$/.exec(url.pathname);
  const onSearch = !cardId && !explorePath;

  // The results stay loaded behind other pages, so going back shows them at once.
  const [searchParams, setSearchParams] = useState(onSearch ? url.searchParams.toString() : "");
  if (onSearch && url.searchParams.toString() !== searchParams) setSearchParams(url.searchParams.toString());
  useScrollPosition(onSearch, `search ${searchParams}`);
  const query = (onSearch ? url.searchParams : new URLSearchParams(explorePath ? url.search : searchParams)).get("q") ?? "";

  return (
    <>
      <header className="site-header">
        <nav aria-label="Main">
          <a className="brand" href="/" onClick={followLink}>Magic Assistant</a>
          <a href={exploreUrl(query)} onClick={followLink} aria-current={explorePath ? "page" : undefined}>Explore</a>
        </nav>
        {status?.ready && <DataStatus status={status} onUpdate={update} />}
      </header>
      <main>
        {error && <p className="notice error" role="alert">{error}</p>}
        {status && !status.ready && <FirstDownload status={status} onUpdate={update} />}
        {status?.ready && (
          <>
            <div hidden={!onSearch}>
              <SearchPage params={searchParams} dataDate={status.dataDate} totalCards={status.cards} />
            </div>
            {explorePath && <ExplorePage path={explorePath[1] ?? ""} query={query} version={status.dataDate ?? ""} />}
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
