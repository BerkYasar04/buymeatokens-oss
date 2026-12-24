import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: null as null | { id: string; username: string | null; authId: string; projectUrl: string | null },
  cookieJar: new Map<string, { value: string; options: Record<string, unknown> }>(),
}));

vi.mock("../src/lib/session", () => ({
  getCurrentUser: async () => mocks.user,
  requireCreator: async () => mocks.user,
}));
vi.mock("../src/lib/ops", () => ({ reportError: vi.fn(async () => undefined) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string, value: string, options: Record<string, unknown>) => mocks.cookieJar.set(name, { value, options }),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
}));

import { startReadmeBadgeAction } from "../src/app/readme-badge-actions";
import { GET as githubCallback } from "../src/app/api/auth/github/callback/route";
import { badgeMarkdown } from "../src/lib/badge-options";
import {
  README_STATE_COOKIE,
  addBadgeToReadme,
  insertReadmeBadge,
  readmeBadgeNotice,
  readmeHasBadge,
  readmeOutcomeQuery,
  readmeReturnPath,
  revokeGithubToken,
} from "../src/lib/readme-badge";

const BADGE = "[![Buy me AI tokens](https://buymeatokens.com/api/badge/maker)](https://buymeatokens.com/maker?ref=badge)";
const SHA = "a".repeat(40);

describe("where the badge goes in a README", () => {
  it("goes above the first block that links to a sponsor or donation page", () => {
    const readme = [
      "# Tool",
      "",
      "Does things.",
      "",
      "## Support",
      "",
      "[![Sponsor](https://img.shields.io/badge/sponsor-ea4aaa)](https://github.com/sponsors/maker)",
      "[![Ko-fi](https://ko-fi.com/img/button.svg)](https://ko-fi.com/maker)",
      "",
      "## License",
      "",
      "MIT",
      "",
    ].join("\n");
    expect(insertReadmeBadge(readme, BADGE)).toEqual({
      place: "links",
      text: readme.replace("## Support\n\n", `## Support\n\n${BADGE}\n\n`),
    });
  });

  it("never splits a paragraph or an HTML block, and stays in the section under a heading", () => {
    const paragraph = "Intro line.\nIf you like it, [sponsor me](https://github.com/sponsors/maker) or star it.\n\nMore.\n";
    expect(insertReadmeBadge(paragraph, BADGE).text).toBe(`${BADGE}\n\n${paragraph}`);

    const html = '# Tool\n\n<p align="center">\n  <a href="https://www.buymeacoffee.com/maker"><img src="x.png"></a>\n</p>\n';
    expect(insertReadmeBadge(html, BADGE).text).toBe(`# Tool\n\n${BADGE}\n\n<p align="center">\n  <a href="https://www.buymeacoffee.com/maker"><img src="x.png"></a>\n</p>\n`);

    const tight = "## Sponsors\n[![x](https://img.shields.io/x)](https://github.com/sponsors/maker)\n";
    expect(insertReadmeBadge(tight, BADGE).text).toBe(`## Sponsors\n\n${BADGE}\n\n[![x](https://img.shields.io/x)](https://github.com/sponsors/maker)\n`);
  });

  it("goes to the top of a support section when nothing links out", () => {
    expect(insertReadmeBadge("# Tool\n\n## Backers\n\nThanks to everyone.\n", BADGE)).toEqual({
      place: "section",
      text: `# Tool\n\n## Backers\n\n${BADGE}\n\nThanks to everyone.\n`,
    });
    expect(insertReadmeBadge("Support\n-------\nThanks.\n", BADGE).text).toBe(`Support\n-------\n\n${BADGE}\n\nThanks.\n`);
    // "Supported platforms" isn't a support section.
    expect(insertReadmeBadge("# Tool\n\n## Supported platforms\n\nLinux.\n", BADGE).place).toBe("end");
  });

  it("goes at the end otherwise, ignoring fenced code and HTML comments", () => {
    const fenced = "# Tool\n\n```sh\ncurl https://patreon.com/maker\n```\n";
    expect(insertReadmeBadge(fenced, BADGE)).toEqual({ place: "end", text: `${fenced}\n${BADGE}\n` });
    const commented = "<!--\n## Sponsors\nhttps://github.com/sponsors/maker\n-->\n# Tool\n\nText. <!-- https://ko-fi.com/maker -->\n";
    expect(insertReadmeBadge(commented, BADGE)).toEqual({ place: "end", text: `${commented}\n${BADGE}\n` });
    expect(insertReadmeBadge("# Tool\n\nText.\n\n\n", BADGE).text).toBe(`# Tool\n\nText.\n\n${BADGE}\n\n\n`);
  });

  it("closes a fence only with as many of its own marks, nothing after and at most three spaces in", () => {
    // A three-backtick line inside a four-backtick fence is still code, so the link under it is too.
    const longer = "# Tool\n\n````md\n```\n[sponsor](https://github.com/sponsors/maker)\n````\n";
    expect(insertReadmeBadge(longer, BADGE)).toEqual({ place: "end", text: `${longer}\n${BADGE}\n` });
    const indented = "# Tool\n\n```\n    ```\n[sponsor](https://github.com/sponsors/maker)\n```\n";
    expect(insertReadmeBadge(indented, BADGE).place).toBe("end");
    const closed = "# Tool\n\n~~~\ncode\n~~~~  \n\n[sponsor](https://github.com/sponsors/maker)\n";
    expect(insertReadmeBadge(closed, BADGE).place).toBe("links");
  });

  it("reads the prose between comments on one line, and skips a comment that runs on", () => {
    const between = "# Tool\n\n<!-- a --> [sponsor me](https://github.com/sponsors/maker) <!-- b -->\n";
    expect(insertReadmeBadge(between, BADGE)).toEqual({ place: "links", text: `# Tool\n\n${BADGE}\n\n<!-- a --> [sponsor me](https://github.com/sponsors/maker) <!-- b -->\n` });
    const runsOn = "# Tool\n\nText. <!-- note\n[sponsor](https://github.com/sponsors/maker)\n-->\n";
    expect(insertReadmeBadge(runsOn, BADGE).place).toBe("end");
  });

  it("keeps the file's line endings, BOM and missing final newline", () => {
    expect(insertReadmeBadge("﻿# Tool\r\n\r\nText\r\n", BADGE).text).toBe(`﻿# Tool\r\n\r\nText\r\n\r\n${BADGE}\r\n`);
    expect(insertReadmeBadge("# Tool\n\n[Sponsor](https://github.com/sponsors/maker)", BADGE).text).toBe(
      `# Tool\n\n${BADGE}\n\n[Sponsor](https://github.com/sponsors/maker)`,
    );
  });

  it("knows when the creator's badge is already there, on any host", () => {
    expect(readmeHasBadge("[![x](https://buymeatokens.com/api/badge/maker?style=pill)](https://buymeatokens.com/maker)", "maker")).toBe(true);
    expect(readmeHasBadge("[![x](http://localhost:3461/api/badge/maker)](http://localhost:3461/maker)", "maker")).toBe(true);
    expect(readmeHasBadge("![x](https://buymeatokens.com/api/badge/maker-two)", "maker")).toBe(false);
    expect(readmeHasBadge("Visit https://buymeatokens.com/maker", "maker")).toBe(true);
  });

  it("builds the same Markdown the badge builder copies", () => {
    expect(badgeMarkdown({ base: "https://buymeatokens.com", username: "maker", style: "pill", theme: "iris" })).toBe(
      "[![Buy me AI tokens](https://buymeatokens.com/api/badge/maker?style=pill&theme=iris)](https://buymeatokens.com/maker?ref=badge)",
    );
  });
});

type Route = [method: string, path: string, status: number, body?: unknown];

/** A scripted GitHub: each answer is used once, in order of the routes that match. */
function github(routes: Route[]) {
  const calls: { method: string; url: string; body?: Record<string, unknown>; auth?: string }[] = [];
  const queue = [...routes];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined, auth: headers.get("authorization") ?? undefined });
    const i = queue.findIndex(([m, path]) => m === method && new URL(url).pathname === path);
    if (i < 0) throw new Error(`unexpected ${method} ${url}`);
    const [, , status, body] = queue.splice(i, 1)[0];
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fetcher, calls };
}

const repoInfo = (push = true): Route => ["GET", "/repos/maker/tool", 200, { default_branch: "main", permissions: { push } }];
const readmeFile = (text: string, path = "README.md"): Route => [
  "GET",
  "/repos/maker/tool/readme",
  200,
  { path, sha: "f".repeat(40), encoding: "base64", content: Buffer.from(text).toString("base64") },
];
const decoded = (body?: Record<string, unknown>) => Buffer.from(String(body?.content), "base64").toString("utf8");

describe("adding the badge on GitHub", () => {
  const add = (fetcher: typeof fetch) => addBadgeToReadme({ token: "tok", repo: "maker/tool", username: "maker", markdown: BADGE, fetcher });

  it("commits the README to the default branch with the token", async () => {
    const { fetcher, calls } = github([repoInfo(), readmeFile("# Tool\n"), ["PUT", "/repos/maker/tool/contents/README.md", 200, { commit: { sha: SHA } }]]);
    expect(await add(fetcher)).toEqual({ status: "added", sha: SHA, place: "end" });
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.body).toMatchObject({ branch: "main", sha: "f".repeat(40) });
    expect(decoded(put?.body)).toBe(`# Tool\n\n${BADGE}\n`);
    expect(calls.every((c) => c.auth === "Bearer tok")).toBe(true);
  });

  it("reads the README again once when it changed in between", async () => {
    const { fetcher, calls } = github([
      repoInfo(),
      readmeFile("# Tool\n"),
      ["PUT", "/repos/maker/tool/contents/README.md", 409, { message: "sha mismatch" }],
      readmeFile("# Tool\n\nNew line.\n"),
      ["PUT", "/repos/maker/tool/contents/README.md", 200, { commit: { sha: SHA } }],
    ]);
    expect(await add(fetcher)).toMatchObject({ status: "added" });
    expect(decoded(calls.filter((c) => c.method === "PUT")[1].body)).toBe(`# Tool\n\nNew line.\n\n${BADGE}\n`);
  });

  it("opens a pull request when the default branch is protected", async () => {
    const { fetcher, calls } = github([
      repoInfo(),
      readmeFile("# Tool\n\n## Sponsors\n\nThanks.\n", "docs/README.md"),
      ["PUT", "/repos/maker/tool/contents/docs/README.md", 422, { message: "Protected branch update failed" }],
      ["GET", "/repos/maker/tool/git/ref/heads/main", 200, { object: { sha: "b".repeat(40) } }],
      ["POST", "/repos/maker/tool/git/refs", 422, { message: "Reference already exists" }],
      ["POST", "/repos/maker/tool/git/refs", 201, {}],
      ["PUT", "/repos/maker/tool/contents/docs/README.md", 201, { commit: { sha: SHA } }],
      ["POST", "/repos/maker/tool/pulls", 201, { number: 12 }],
    ]);
    expect(await add(fetcher)).toEqual({ status: "pull", number: 12, place: "section" });
    const branch = String(calls.filter((c) => c.method === "POST")[1].body?.ref).replace("refs/heads/", "");
    expect(branch).toMatch(/^buymeatokens-badge-/);
    expect(calls.filter((c) => c.method === "PUT")[1].body).toMatchObject({ branch });
    expect(calls.at(-1)?.body).toMatchObject({ head: branch, base: "main" });
  });

  it("changes nothing without push access, without a Markdown README, or when the badge is there", async () => {
    let script = github([repoInfo(false)]);
    expect(await add(script.fetcher)).toEqual({ status: "error", reason: "no_access" });
    script = github([["GET", "/repos/maker/tool", 404, {}]]);
    expect(await add(script.fetcher)).toEqual({ status: "error", reason: "no_access" });
    script = github([repoInfo(), ["GET", "/repos/maker/tool/readme", 404, {}]]);
    expect(await add(script.fetcher)).toEqual({ status: "error", reason: "no_readme" });
    script = github([repoInfo(), readmeFile("Tool\n====\n", "README.rst")]);
    expect(await add(script.fetcher)).toEqual({ status: "error", reason: "not_markdown" });
    script = github([repoInfo(), readmeFile(`# Tool\n\n${BADGE}\n`)]);
    expect(await add(script.fetcher)).toEqual({ status: "already" });
    expect(script.calls.some((c) => c.method !== "GET")).toBe(false);
  });

  it("revokes the token with the app's credentials", async () => {
    vi.stubEnv("GITHUB_CLIENT_ID", "cid");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "secret");
    const { fetcher, calls } = github([["DELETE", "/applications/cid/token", 204]]);
    await revokeGithubToken("tok", fetcher);
    expect(calls[0]).toMatchObject({ method: "DELETE", body: { access_token: "tok" }, auth: `Basic ${Buffer.from("cid:secret").toString("base64")}` });
    vi.unstubAllEnvs();
  });
});

describe("what the page says afterwards", () => {
  it("links only to commits and pull requests it can check", () => {
    expect(readmeBadgeNotice({ readme: "added", sha: SHA, place: "links" }, "maker/tool")).toEqual({
      tone: "success",
      text: "Added to the README in maker/tool, next to your other support links.",
      link: { href: `https://github.com/maker/tool/commit/${SHA}`, label: "View commit" },
    });
    expect(readmeBadgeNotice({ readme: "added", sha: "javascript:alert(1)" }, "maker/tool")?.link).toBeUndefined();
    expect(readmeBadgeNotice({ readme: "pull", pr: "12" }, "maker/tool")?.link?.href).toBe("https://github.com/maker/tool/pull/12");
    expect(readmeBadgeNotice({ readme: "pull", pr: "12/../../x" }, "maker/tool")?.link).toBeUndefined();
    expect(readmeBadgeNotice({ readme: "<script>" }, "maker/tool")).toMatchObject({ tone: "error" });
    expect(readmeBadgeNotice({}, "maker/tool")).toBeNull();
    expect(readmeOutcomeQuery({ status: "pull", number: 3, place: "end" })).toEqual({ readme: "pull", pr: "3" });
  });
});

describe("the GitHub round trip", () => {
  // GitHub comes back to the app's one callback; the "readme." prefix tells it this isn't a sign-in.
  const STATE = `readme.${"s".repeat(32)}`;
  const creator = { id: "u1", username: "maker", authId: "github:42", projectUrl: "https://github.com/maker/tool" };
  const saved = (over: Record<string, string> = {}) =>
    JSON.stringify({ state: STATE, user: "u1", style: "pill", theme: "iris", back: "/onboarding/done", ...over });
  const callback = (query: string, cookie = saved()) =>
    githubCallback(
      new NextRequest(`http://localhost:3000/api/auth/github/callback?${query}`, {
        headers: { cookie: `${README_STATE_COOKIE}=${encodeURIComponent(cookie)}` },
      }),
    );

  beforeEach(() => {
    mocks.user = { ...creator };
    mocks.cookieJar.clear();
    vi.stubEnv("GITHUB_CLIENT_ID", "cid");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "secret");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("starts with a POST that asks GitHub for public repo access and remembers the badge", async () => {
    vi.stubEnv("GITHUB_CLIENT_ID", "cid");
    const form = new FormData();
    form.set("style", "pill");
    form.set("theme", "iris");
    form.set("back", "https://evil.example/steal");
    const thrown = (await startReadmeBadgeAction(form).catch((e: { url?: string }) => e)) as { url?: string };
    const url = new URL(String(thrown.url));
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("scope")).toBe("public_repo");
    // The one callback registered for the app, which GitHub accepts; the state says it's for the README.
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/auth/github/callback");
    expect(url.searchParams.get("state")).toMatch(/^readme\./);
    const cookie = mocks.cookieJar.get(README_STATE_COOKIE);
    expect(cookie?.options).toMatchObject({ httpOnly: true, sameSite: "lax" });
    expect(JSON.parse(String(cookie?.value))).toMatchObject({ user: "u1", style: "pill", theme: "iris", back: "/dashboard", state: url.searchParams.get("state") });
  });

  it("sends accounts without a GitHub project or sign-in back with a reason", async () => {
    mocks.user = { ...creator, projectUrl: null };
    const thrown = (await startReadmeBadgeAction(new FormData()).catch((e: { url?: string }) => e)) as { url?: string };
    expect(thrown.url).toBe("/dashboard?readme=no_project#readme-badge");
    mocks.user = { ...creator, authId: "dev:maker" };
    expect(((await startReadmeBadgeAction(new FormData()).catch((e: { url?: string }) => e)) as { url?: string }).url).toBe(
      "/dashboard?readme=github_login#readme-badge",
    );
  });

  it("comes back to the Page tab's project when it started there", async () => {
    expect(readmeReturnPath("/dashboard/settings", { readme: "added", sha: SHA })).toBe(`/dashboard/settings?readme=added&sha=${SHA}#project`);
    expect(readmeReturnPath("/dashboard", { readme: "denied" })).toBe("/dashboard?readme=denied#readme-badge");
    mocks.user = { ...creator, projectUrl: null };
    const form = new FormData();
    form.set("back", "/dashboard/settings");
    expect(((await startReadmeBadgeAction(form).catch((e: { url?: string }) => e)) as { url?: string }).url).toBe(
      "/dashboard/settings?readme=no_project#project",
    );
    const res = await callback(`error=access_denied&state=${STATE}`, saved({ back: "/dashboard/settings" }));
    expect(res.headers.get("location")).toBe("http://localhost:3000/dashboard/settings?readme=denied#project");
  });

  it("refuses a state that doesn't match, before calling GitHub", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const res = await callback(`code=c&state=readme.${"x".repeat(32)}`);
    expect(res.headers.get("location")).toBe("http://localhost:3000/onboarding/done?readme=github#readme-badge");
    expect(fetcher).not.toHaveBeenCalled();
    expect((await callback(`error=access_denied&state=${STATE}`)).headers.get("location")).toContain("readme=denied");
    // A sign-in's state is never taken for a README one: it goes to the sign-in, which turns it away here.
    expect((await callback(`code=c&state=${"s".repeat(32)}`)).headers.get("location")).toBe("http://localhost:3000/login?error=oauth");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses a token only for the creator's own GitHub account, and revokes it", async () => {
    const { fetcher, calls } = github([
      ["POST", "/login/oauth/access_token", 200, { access_token: "tok" }],
      ["GET", "/user", 200, { id: 7 }],
      ["DELETE", "/applications/cid/token", 204],
    ]);
    vi.stubGlobal("fetch", fetcher);
    const res = await callback(`code=c&state=${STATE}`);
    expect(res.headers.get("location")).toContain("readme=wrong_account");
    expect(calls.map((c) => c.method)).toEqual(["POST", "GET", "DELETE"]);
  });

  it("adds the badge the creator picked to the repo on their page, then revokes the token", async () => {
    const { fetcher, calls } = github([
      ["POST", "/login/oauth/access_token", 200, { access_token: "tok" }],
      ["GET", "/user", 200, { id: 42 }],
      repoInfo(),
      readmeFile("# Tool\n"),
      ["PUT", "/repos/maker/tool/contents/README.md", 200, { commit: { sha: SHA } }],
      ["DELETE", "/applications/cid/token", 204],
    ]);
    vi.stubGlobal("fetch", fetcher);
    const res = await callback(`code=c&state=${STATE}`);
    expect(res.headers.get("location")).toBe(`http://localhost:3000/onboarding/done?readme=added&sha=${SHA}&place=end#readme-badge`);
    expect(decoded(calls.find((c) => c.method === "PUT")?.body)).toContain("/api/badge/maker?style=pill&theme=iris");
    expect(calls.at(-1)?.method).toBe("DELETE");
    expect(res.headers.get("set-cookie")).toContain(`${README_STATE_COOKIE}=;`);
  });
});
