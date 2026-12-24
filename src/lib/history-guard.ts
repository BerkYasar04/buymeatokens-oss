// Asks before browser Back or Forward leaves a page with unsaved changes (`beforeunload` doesn't fire for the
// router's own history).
//
// The listener below must be added before the router's, so it can keep a move from the router: at `window`, popstate
// listeners run in the order they were added. `src/instrumentation-client.ts` imports this module before hydration.

let guard: ((e: PopStateEvent) => void) | null = null;
if (typeof window !== "undefined") window.addEventListener("popstate", (e) => guard?.(e));

/**
 * A history move can't be refused, so it is undone first: the page's address is back while `leave` asks, and the
 * move is only made again, and let through to the router, if the answer is yes. Needs the Navigation API to tell how
 * far it went; without it, Back and Forward behave as they always did.
 */
export function guardHistory(leave: () => boolean): () => void {
  const nav = window.navigation;
  if (!nav) return () => {};
  const page = (url: string | null) => url?.split("#")[0];
  let from: NavigationHistoryEntry | null = null;
  // While a move is being undone: the entry being returned to, and the one the move went to.
  let home: NavigationHistoryEntry | null = null;
  let to = "";
  let leaving = false;

  const changed = (e: NavigationCurrentEntryChangeEvent) => {
    from = e.from;
  };
  // Entries are asked for by key, so presses that pile up can't push the return past the page.
  const popstate = (e: PopStateEvent) => {
    const now = nav.currentEntry!;
    if (leaving) return;
    if (!home) {
      // A move within this page (a #part link) isn't leaving it.
      if (!from || from.index < 0 || page(from.url) === page(now.url)) return;
      home = from;
      to = now.key;
      e.stopImmediatePropagation();
      nav.traverseTo(home.key);
      return;
    }
    e.stopImmediatePropagation();
    // Back pressed again before the return landed.
    if (now.key !== home.key) {
      nav.traverseTo(home.key);
      return;
    }
    home = null;
    if (!leave()) return;
    leaving = true;
    nav.traverseTo(to);
  };

  nav.addEventListener("currententrychange", changed);
  guard = popstate;
  return () => {
    nav.removeEventListener("currententrychange", changed);
    if (guard === popstate) guard = null;
  };
}
