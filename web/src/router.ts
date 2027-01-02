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

/** The address of the search page. Its parameters hold the filters. */
export const searchUrl = (params: URLSearchParams) => (params.size ? `/?${params}` : "/");

/** Opens the tag explorer, such as at "goal/draw" or "tag/ramp", and keeps the filters chosen so far. */
export function exploreUrl(params: string, path = "goals"): string {
  const next = new URLSearchParams(params);
  next.delete("show");
  next.set("explore", path);
  return searchUrl(next);
}
