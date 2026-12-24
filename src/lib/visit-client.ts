// Browser side of the page analytics (src/lib/page-visits.ts). Nothing is stored in the browser: no cookies,
// no localStorage. The page reports one view, and a press of the support button, to /api/creators/<username>/visit.
// The whole payload is { kind: "view" | "start", ref: <?ref= tag>, referrer: <referring host only> }.
import { referrerHost } from "@/lib/visit-source";

export type VisitContext = { ref: string; referrer: string };

// The path only tells whether the cached context is still for this page; it is never part of what is returned.
let current: { path: string; context: VisitContext } | null = null;

/**
 * Where this page view came from: its `?ref=` tag and the referring page. Read once per page; the tag is then
 * taken out of the address bar, so a link copied from it doesn't credit the same source again.
 */
export function visitContext(): VisitContext {
  if (typeof window === "undefined") return { ref: "", referrer: "" };
  const path = window.location.pathname;
  if (current?.path === path) return current.context;

  const url = new URL(window.location.href);
  // The browser's referrer belongs to the page the visit landed on. A page reached by moving around inside the
  // site came from the site.
  const landing = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const landedHere = !landing || new URL(landing.name).pathname === path;
  const context = {
    ref: url.searchParams.get("ref") ?? "",
    // Only the host leaves the browser, never the referring page's path or query.
    referrer: (landedHere ? referrerHost(document.referrer) : window.location.hostname) ?? "",
  };
  current = { path, context };
  if (url.searchParams.has("ref")) {
    url.searchParams.delete("ref");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }
  return context;
}

/** Sends one count. Fire and forget: it never throws and never holds up the page or a payment. */
export function reportVisit(username: string, kind: "view" | "start") {
  try {
    if (navigator.webdriver) return;
    const body = JSON.stringify({ kind, ...visitContext() });
    const url = `/api/creators/${encodeURIComponent(username)}/visit`;
    if (navigator.sendBeacon?.(url, new Blob([body], { type: "text/plain" }))) return;
    void fetch(url, { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
  } catch {
    // Analytics never gets in the way.
  }
}
