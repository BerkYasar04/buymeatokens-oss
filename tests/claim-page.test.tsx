import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "../src/lib/users";

const mocks = vi.hoisted(() => ({ user: {} as User }));
vi.mock("../src/lib/session", () => ({ requireUser: async () => mocks.user }));

import SetupStepPage from "../src/app/onboarding/[step]/page";
import { mostStarredRepoName } from "../src/lib/github";

beforeEach(() => {
  mocks.user = { authId: "github:42", login: "OctoMaker", username: null, displayName: "Maker", setupProgress: 0, setupDoneAt: null } as User;
  vi.stubEnv("GATED_SIGNUPS", "false");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function claimPage() {
  return renderToStaticMarkup(await SetupStepPage({ params: Promise.resolve({ step: "name" }) }));
}

describe("claim page defaults and suggestions", () => {
  it("starts empty and offers the GitHub login and most-starred project without early-access copy", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ items: [{ name: "Best_Project" }] })));
    const html = await claimPage();
    expect(html.match(/<input[^>]*id="username"[^>]*>/)?.[0]).toContain('value=""');
    expect(html).toContain(">octomaker</button>");
    expect(html).toContain(">best-project</button>");
    expect(html).not.toMatch(/early access|lifetime free|How it works/i);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(html).toContain('name="acceptTerms" value=""');
    expect(html).toContain('name="acceptPrivacy" value=""');
  });

  it.each([
    ["OctoMaker", ["octomaker"]],
    ["dashboard", ["octomaker"]],
    ["__", ["octomaker"]],
    ["A_B", ["octomaker", "a-b"]],
    [null, ["octomaker"]],
  ])("deduplicates and validates the project suggestion %s", async (repo, suggestions) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ items: repo ? [{ name: repo }] : [] })));
    const html = await claimPage();
    for (const name of suggestions) expect(html.split(`>${name}</button>`)).toHaveLength(2);
    if (repo === "dashboard" || repo === "__") expect(html).not.toContain(`>${repo}</button>`);
  });

  it("keeps manual claiming available when GitHub fails or there is no GitHub login", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("GitHub unavailable"));
    vi.stubGlobal("fetch", fetch);
    expect(await claimPage()).toContain(">octomaker</button>");
    fetch.mockClear();
    mocks.user.login = null;
    const html = await claimPage();
    expect(fetch).not.toHaveBeenCalled();
    expect(html).not.toContain(">octomaker</button>");
    expect(html).toContain('id="username"');
  });

  it("keeps an existing claim locked without fetching suggestions or asking again", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    mocks.user.username = "existing-maker";
    const html = await claimPage();
    expect(html).toContain("existing-maker");
    expect(html).not.toContain('id="username"');
    expect(html).not.toContain('name="acceptPrivacy"');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses the local name without a GitHub lookup for a development login", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    mocks.user.authId = "dev:octomaker";
    expect(await claimPage()).toContain(">octomaker</button>");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("most-starred repository lookup", () => {
  it("sorts on GitHub across all public non-fork repositories, with a bounded, cached request", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ items: [{ name: "OldPopularRepo" }] }));
    vi.stubGlobal("fetch", fetch);
    expect(await mostStarredRepoName("OctoMaker")).toBe("OldPopularRepo");
    const [url, options] = fetch.mock.calls[0];
    const params = new URL(url).searchParams;
    expect(params.get("q")).toBe("user:octomaker fork:false is:public");
    expect(params.get("sort")).toBe("stars");
    expect(params.get("order")).toBe("desc");
    expect(params.get("per_page")).toBe("1");
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.next).toEqual({ revalidate: 3600 });
  });

  it.each([
    () => new Response(null, { status: 403 }),
    () => Response.json({ items: [] }),
    () => Response.json({ incomplete_results: true, items: [{ name: "Partial" }] }),
    () => new Response("invalid json"),
    () => Response.json({ items: [{ name: 42 }] }),
  ])("omits the repo suggestion on an unavailable or unusable response", async (response) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));
    expect(await mostStarredRepoName("octomaker")).toBeNull();
  });
});
