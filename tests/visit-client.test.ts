import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The browser half of the page analytics: the only things that leave the page are kind, ref and the referring host.

const PAGE = "https://buymeatokens.com/maker?ref=tag-x";

function stubBrowser(navigatorStub: Record<string, unknown>) {
  const url = new URL(PAGE);
  vi.stubGlobal("window", {
    location: { href: PAGE, pathname: url.pathname, hostname: url.hostname },
    history: { state: null, replaceState: vi.fn() },
  });
  vi.stubGlobal("document", { referrer: "https://www.news.example/posts/1?utm=a#top" });
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ name: PAGE } as PerformanceEntry]);
  vi.stubGlobal("navigator", { webdriver: false, ...navigatorStub });
}

const load = async () => {
  vi.resetModules();
  return import("../src/lib/visit-client");
};
const keys = (value: object) => Object.keys(value).sort();

describe("visit client payload", () => {
  beforeEach(() => vi.stubGlobal("Blob", class { constructor(public parts: string[]) {} }));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns only ref and referrer, on the first read and from the cache", async () => {
    stubBrowser({});
    const { visitContext } = await load();
    const first = visitContext();
    const cached = visitContext();
    expect(keys(first)).toEqual(["ref", "referrer"]);
    expect(keys(cached)).toEqual(["ref", "referrer"]);
    expect(first).toEqual({ ref: "tag-x", referrer: "news.example" });
    expect(cached).toEqual(first);
  });

  it("sends a view through sendBeacon with exactly kind, ref and referrer", async () => {
    const sendBeacon = vi.fn(() => true);
    stubBrowser({ sendBeacon });
    const { reportVisit } = await load();
    reportVisit("maker", "view");
    expect(sendBeacon).toHaveBeenCalledOnce();
    const [, blob] = sendBeacon.mock.calls[0] as unknown as [string, { parts: string[] }];
    const body = JSON.parse(blob.parts[0]);
    expect(keys(body)).toEqual(["kind", "ref", "referrer"]);
    expect(body).toEqual({ kind: "view", ref: "tag-x", referrer: "news.example" });
  });

  it("sends a start through the fetch fallback with exactly kind, ref and referrer", async () => {
    const fetchMock = vi.fn(async () => new Response(null));
    vi.stubGlobal("fetch", fetchMock);
    stubBrowser({ sendBeacon: () => false });
    const { reportVisit, visitContext } = await load();
    visitContext();
    reportVisit("maker", "start");
    expect(fetchMock).toHaveBeenCalledOnce();
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(keys(body)).toEqual(["kind", "ref", "referrer"]);
    expect(body).toEqual({ kind: "start", ref: "tag-x", referrer: "news.example" });
  });
});
