import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "../src/lib/users";

const mocks = vi.hoisted(() => ({ user: null as User | null }));
vi.mock("../src/lib/session", () => ({ getCurrentUser: async () => mocks.user }));
import { searchProjectRepos, topRepos } from "../src/lib/github";
import { projectReposFor } from "../src/lib/project-repos";
import { PROJECT_REPOS_ERROR } from "../src/lib/repo-search";
import { GET } from "../src/app/api/github/repos/route";

const repo = (name: string, stars: number, extra = {}) => ({ name, html_url: `https://github.com/maker/${name}`, stargazers_count: stars, description: `${name} description`, ...extra });
beforeEach(() => {
  mocks.user = { login: "maker", username: "maker", authId: "github:42", accessStatus: null } as User;
  vi.stubEnv("GATED_SIGNUPS", "false");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("project repository discovery", () => {
  it("requests the top three public repositories across the account, forks included, ordered by stars", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ items: [repo("small", 4), repo("popular", 600), repo("middle", 30, { fork: true }), repo("last", 1)] }));
    vi.stubGlobal("fetch", fetch);
    expect((await searchProjectRepos("Maker")).repos.map((r) => r.name)).toEqual(["popular", "middle", "small"]);
    const [url, options] = fetch.mock.calls[0];
    const params = new URL(url).searchParams;
    expect(params.get("q")).toBe("user:maker fork:true is:public");
    expect(params.get("sort")).toBe("stars");
    expect(params.get("order")).toBe("desc");
    expect(params.get("per_page")).toBe("3");
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.next).toEqual({ revalidate: 300 });
  });
  it("treats search input as names rather than additional owners or visibility qualifiers", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetch);
    await searchProjectRepos("maker", 'token OR user:other is:private');
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("q")).toBe('user:maker fork:true is:public "token" "OR" "user" "other" "is" "private" in:name');
  });
  it("keeps a public fork and omits private repositories even in a malformed provider response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ items: [repo("fork", 999, { fork: true }), repo("private", 1000, { private: true }), repo("public", 1)] })));
    expect((await searchProjectRepos("maker")).repos.map((r) => r.name)).toEqual(["fork", "public"]);
  });
  it("finds a fork by name", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ items: [repo("notifications-continued", 3, { fork: true })] }));
    vi.stubGlobal("fetch", fetch);
    expect((await searchProjectRepos("maker", "notifications")).repos).toEqual([
      { name: "notifications-continued", url: "https://github.com/maker/notifications-continued", stars: 3, description: "notifications-continued description" },
    ]);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("q")).toBe('user:maker fork:true is:public "notifications" in:name');
  });
  it("ranks forks with the rest in the application and dashboard suggestions, six at most", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json([repo("own", 0), repo("fork", 3, { fork: true }), ...[1, 2, 3, 4, 5].map((n) => repo(`r${n}`, n * 10))]));
    vi.stubGlobal("fetch", fetch);
    expect((await topRepos("maker")).map((r) => r.name)).toEqual(["r5", "r4", "r3", "r2", "r1", "fork"]);
    expect(new URL(fetch.mock.calls[0][0]).pathname).toBe("/users/maker/repos");
  });
  it.each([
    () => new Response(null, { status: 403 }),
    () => new Response(null, { status: 503 }),
    () => new Response("not json"),
    () => Response.json({ items: {} }),
    () => Response.json({ incomplete_results: true, items: [] }),
    () => Response.json({ items: [null] }),
  ])("reports provider failures explicitly", async (response) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));
    expect(await searchProjectRepos("maker")).toEqual({ repos: [], error: PROJECT_REPOS_ERROR });
  });
  it("distinguishes an empty account from a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ items: [] })).mockRejectedValueOnce(new Error("offline")));
    expect(await searchProjectRepos("maker")).toEqual({ repos: [] });
    expect(await searchProjectRepos("maker")).toEqual({ repos: [], error: PROJECT_REPOS_ERROR });
  });
});

describe("repository search endpoint", () => {
  it("uses the signed-in account and ignores a client-provided owner", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ items: [repo("token-engine", 8)] }));
    vi.stubGlobal("fetch", fetch);
    const response = await GET(new Request("https://example.com/api/github/repos?q=token&login=other"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.json()).repos[0].name).toBe("token-engine");
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("q")).toBe('user:maker fork:true is:public "token" in:name');
  });
  it("rejects signed-out requests before contacting GitHub", async () => {
    mocks.user = null;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await GET(new Request("https://example.com/api/github/repos?q=token"))).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("honors the signup access gate before contacting GitHub", async () => {
    vi.stubEnv("GATED_SIGNUPS", "true");
    vi.stubEnv("ADMIN_GITHUB_LOGINS", "");
    mocks.user!.username = null;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await GET(new Request("https://example.com/api/github/repos?q=token"))).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("bounds input and handles accounts without GitHub without a provider call", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await GET(new Request(`https://example.com/api/github/repos?q=${"x".repeat(81)}`))).status).toBe(400);
    mocks.user!.login = null;
    expect(await (await GET(new Request("https://example.com/api/github/repos"))).json()).toEqual({ repos: [] });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("returns recoverable provider errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const response = await GET(new Request("https://example.com/api/github/repos?q=token"));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ repos: [], error: PROJECT_REPOS_ERROR });
  });
  it("lists and filters deterministic sample repos without contacting GitHub", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_LOGIN", "true");
    vi.stubEnv("POSTGRES_URL", "postgres://u:p@localhost/demo");
    vi.stubEnv("PROD_POSTGRES_URL", undefined);
    const fetch = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetch);
    const user = { ...mocks.user!, id: "seed-demo-new", login: "demo-new", authId: "dev:demo-new" };
    mocks.user = user;

    const { repos } = await projectReposFor(user);
    expect(repos.map(({ name, stars }) => [name, stars])).toEqual([
      ["docsmith", 128], ["tiny-lint", 42], ["token-counter", 7],
    ]);
    expect(repos.every(({ description }) => description.length > 0)).toBe(true);

    const response = await GET(new Request("https://example.com/api/github/repos?q=TOKEN"));
    expect(await response.json()).toEqual({ repos: [repos[2]] });
    const missing = await GET(new Request("https://example.com/api/github/repos?q=missing"));
    expect(await missing.json()).toEqual({ repos: [] });

    mocks.user = { ...user, id: "regular-dev-account" };
    expect(await (await GET(new Request("https://example.com/api/github/repos"))).json()).toEqual({ repos: [] });
    mocks.user = user;
    vi.stubEnv("NODE_ENV", "production");
    expect(await (await GET(new Request("https://example.com/api/github/repos"))).json()).toEqual({ repos: [] });
    expect(fetch).not.toHaveBeenCalled();
  });
});
