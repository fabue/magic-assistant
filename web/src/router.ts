import { useLayoutEffect, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Where each visited page was scrolled to, so that going back returns to the same place. */
const positions = new Map<string, number>();
let restore: number | null = null;
history.scrollRestoration = "manual";

window.addEventListener("scroll", () => positions.set(location.href, window.scrollY), { passive: true });
window.addEventListener("popstate", () => {
  restore = positions.get(location.href) ?? 0;
  notify();
});

export function navigate(url: string, options: { replace?: boolean } = {}): void {
  const position = window.scrollY;
  positions.set(location.href, position);
  if (options.replace) {
    history.replaceState(null, "", url);
    positions.set(location.href, position);
  } else {
    history.pushState(null, "", url);
    restore = 0;
  }
  notify();
}

/** Call this in a page once its content is there, because a page must be tall enough to scroll. */
export function useScrollPosition(ready: boolean, page: string): void {
  useLayoutEffect(() => {
    if (!ready || restore === null) return;
    window.scrollTo(0, restore);
    restore = null;
  }, [ready, page]);
}

/** The current path and query string. Components re-render when it changes. */
export function useUrl(): URL {
  const href = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => location.href,
  );
  return new URL(href);
}

/** Lets normal links work without reloading, but keeps "open in new tab" and similar. */
export function followLink(event: React.MouseEvent<HTMLAnchorElement>): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(event.currentTarget.href);
}

const withQuery = (path: string, query: string) => (query ? `${path}?${new URLSearchParams({ q: query })}` : path);

export const searchUrl = (query: string) => withQuery("/", query);
/** Exploring keeps the current query, so that tags can be added to it. */
export const exploreUrl = (query: string, page = "") => withQuery(`/explore${page}`, query);
