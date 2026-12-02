import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: null as unknown as PGlite, getCurrentUser: vi.fn() }));
vi.mock("../src/lib/db", async (original) => ({
  ...await original<typeof import("../src/lib/db")>(),
  query: async (sql: string, args: unknown[] = []) => {
    let i = 0;
    const result = await mocks.db.query(sql.replace(/\?/g, () => `$${++i}`), args);
    return { rows: result.rows, rowsAffected: result.affectedRows ?? 0 };
  },
}));
vi.mock("../src/lib/session", () => ({ getCurrentUser: mocks.getCurrentUser }));

import { SCHEMA, query } from "../src/lib/db";
import { CREATOR_README_DELAY as HOUR, enrollCreatorReadmeChecks, processCreatorReadmeChecks } from "../src/lib/creator-readme-checks";
import { recentReadmeRepositories } from "../src/lib/readme-github";
import { scanReadmes } from "../src/lib/readme-integration";
import { registrationOverview } from "../src/lib/creator-activity";
import { CreatorReadmeStatus } from "../src/components/creator-readme-status";
import AdminPage from "../src/app/admin/page";
import { POST as minuteCron } from "../src/app/api/cron/emails/route";

const NOW = 1_800_000_000_000;
let now = NOW;
const LINK = "https://buymeatokens.com/maker";
const project = "https://github.com/maker/project";

beforeAll(async () => { mocks.db = new PGlite(); await mocks.db.exec(SCHEMA); });
beforeEach(async () => {
  await mocks.db.exec("TRUNCATE users, readme_integrations CASCADE; UPDATE readme_scan_control SET lease = NULL, lease_until = 0, retry_at = 0");
  now = NOW;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.stubEnv("GITHUB_TOKEN", "");
  vi.stubEnv("ADMIN_GITHUB_LOGINS", "maker");
  vi.stubEnv("EMAIL_LIVE_ENABLED", "false");
  mocks.getCurrentUser.mockReset().mockResolvedValue({ id: "maker", login: "maker", authId: "github:1", username: "maker" });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(async () => mocks.db.close());

async function creator(done: number | null = NOW - HOUR, url: string | null = project, id = "maker", auth = `github:${id}`) {
  await query("INSERT INTO users (id, auth_id, login, username, display_name, project_url, created_at, setup_done_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [id, auth, id, id, id, url, NOW - 2 * HOUR, done]);
}
async function saved(id = "maker") { return (await query("SELECT * FROM creator_readme_checks WHERE user_id = ?", [id])).rows[0]; }
function repo(name: string, updated = NOW - HOUR, extra = {}) {
  return { full_name: name, private: false, updated_at: new Date(updated).toISOString(), ...extra };
}
function provider(readmes: Record<string, string | number> = { "maker/project": LINK }, pages: unknown[][] = [[]]) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    if (url.pathname.includes("/users/")) {
      const page = Number(url.searchParams.get("page"));
      return Response.json(pages[page - 1] ?? [], { headers: page < pages.length ? { link: '<https://api.github.com/next>; rel="next"' } : {} });
    }
    const name = url.pathname.replace(/^\/repos\//, "").replace(/\/readme$/, "");
    if (!url.pathname.endsWith("/readme")) return Response.json({ private: false });
    const content = readmes[name] ?? "# No integration";
    return typeof content === "number" ? new Response(null, { status: content }) : new Response(content);
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}
async function tick() { now += 60_001; return processCreatorReadmeChecks(); }

describe("automatic creator README checks", () => {
  it("schedules one hour after completed setup, never at first login or before the due time", async () => {
    await creator(NOW);
    await creator(null, project, "unfinished");
    await creator(NOW - HOUR, project, "demo", "dev:demo");
    const fetchMock = provider();
    await enrollCreatorReadmeChecks(); await enrollCreatorReadmeChecks();
    expect(Number((await saved()).due_at)).toBe(NOW + HOUR);
    now += HOUR - 1;
    await processCreatorReadmeChecks();
    expect(fetchMock).not.toHaveBeenCalled();
    now++;
    expect((await processCreatorReadmeChecks()).completed).toBe(1);
    expect((await query("SELECT user_id FROM creator_readme_checks")).rows).toEqual([{ user_id: "maker" }]);
  });

  it("finds the creator's own link in the selected project and completes once without listing other repos", async () => {
    await creator();
    const fetchMock = provider();
    expect(await processCreatorReadmeChecks()).toEqual({ checked: 1, completed: 1, deferred: false });
    expect(await saved()).toMatchObject({ status: "integrated", phase: "selected", matched_repo: "maker/project" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await registrationOverview()).registrations[0].readmeCheck?.matchedRepo).toBe("maker/project");
  });

  it("uses the current saved project and falls back when it contains only another creator's badge", async () => {
    await creator(); await enrollCreatorReadmeChecks();
    await query("UPDATE users SET project_url = 'https://github.com/maker/changed'");
    const fetchMock = provider({ "maker/changed": "https://buymeatokens.com/someone", "maker/recent": LINK }, [[
      repo("maker/changed"), repo("maker/recent"), repo("maker/old", NOW - 2 * HOUR - 1),
      repo("maker/private", NOW, { private: true }), repo("someone/other"),
    ]]);
    await processCreatorReadmeChecks();
    expect(await saved()).toMatchObject({ status: "integrated", phase: "recent", selected_repo: "maker/changed", matched_repo: "maker/recent" });
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith("/changed/readme"))).toHaveLength(1);
    expect(fetchMock.mock.calls.some(([u]) => /old\/readme|private\/readme|other\/readme/.test(String(u)))).toBe(false);
  });

  it("reports absence only after checking the entire eligible list; a public repo without a README also falls back", async () => {
    await creator();
    provider({ "maker/project": 404 }, [[repo("maker/empty")]]);
    await processCreatorReadmeChecks();
    expect(await saved()).toMatchObject({ status: "not_integrated", checked_count: 2 });
  });

  it.each([null, "https://example.com/project"])("checks recent owned repos when no GitHub project is saved (%s)", async (url) => {
    await creator(NOW - HOUR, url);
    provider({ "maker/recent": LINK }, [[repo("maker/recent")]]);
    await processCreatorReadmeChecks();
    expect(await saved()).toMatchObject({ status: "integrated", matched_repo: "maker/recent" });
  });

  it("resumes repo-list pagination and README queues on later ticks with the original two-hour window", async () => {
    await creator();
    const firstPage = Array.from({ length: 7 }, (_, i) => repo(`maker/recent${i}`, NOW - 2 * HOUR + 1));
    const fetchMock = provider({ "maker/final": LINK }, [firstPage, [repo("maker/final", NOW - 2 * HOUR + 1)]]);
    await processCreatorReadmeChecks();
    expect((await saved()).completed_at).toBeNull();
    expect(Number((await saved()).next_page)).toBe(2);
    now += 20 * 60_000;
    for (let i = 0; i < 3 && (await saved()).completed_at === null; i++) await tick();
    expect(await saved()).toMatchObject({ status: "integrated", matched_repo: "maker/final", checked_count: 9 });
    expect(Number((await saved()).window_end_at)).toBe(NOW);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/users/"))).toHaveLength(2);
  });

  it("retries provider failures without reporting absence or skipping the failing repository", async () => {
    await creator();
    const fetchMock = provider();
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    await processCreatorReadmeChecks();
    expect(await saved()).toMatchObject({ status: "check_failed", completed_at: null, phase: "selected" });
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    now += 5 * 60_000;
    await processCreatorReadmeChecks();
    expect((await saved()).status).toBe("integrated");
  });

  it("persists GitHub throttling across both automatic and manual scanner entry points", async () => {
    await creator();
    const fetchMock = provider();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 429, headers: { "retry-after": "3600" } }));
    expect((await processCreatorReadmeChecks()).deferred).toBe(true);
    await tick();
    expect((await scanReadmes()).deferred).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    now += HOUR;
    await processCreatorReadmeChecks();
    expect((await saved()).status).toBe("integrated");
  });

  it("leases concurrent ticks and prevents an expired worker from overwriting newer progress", async () => {
    await creator();
    const fetchMock = provider();
    const results = await Promise.all([processCreatorReadmeChecks(), processCreatorReadmeChecks()]);
    expect(results.map((r) => r.completed).sort()).toEqual([0, 1]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await query("UPDATE creator_readme_checks SET completed_at = NULL, status = 'pending'");
    now += 60_001;
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith("/readme")) {
        now += 90_001;
        await query("UPDATE readme_scan_control SET lease = 'new-worker', lease_until = ?", [now + 90_000]);
        return new Response(LINK);
      }
      return Response.json({ private: false });
    });
    expect((await processCreatorReadmeChecks()).deferred).toBe(true);
    expect((await saved()).completed_at).toBeNull();
    expect((await query("SELECT lease FROM readme_scan_control")).rows[0].lease).toBe("new-worker");
  });

  it("keeps work queued when its time budget is exhausted and cascades signup state on account deletion", async () => {
    await creator();
    const fetchMock = provider();
    await processCreatorReadmeChecks(NOW);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await saved()).status).toBe("pending");
    await mocks.db.exec(SCHEMA);
    expect(Number((await saved()).due_at)).toBe(NOW);
    await query("DELETE FROM users WHERE id = 'maker'");
    expect(await saved()).toBeUndefined();
  });

  it("runs through the existing authenticated minute worker with live email disabled", async () => {
    await creator();
    vi.stubEnv("EMAIL_CRON_SECRET", "test-worker-secret");
    const fetchMock = provider();
    expect((await minuteCron(new Request("http://localhost/api/cron/emails", { method: "POST" }))).status).toBe(401);
    expect(await saved()).toBeUndefined();
    const res = await minuteCron(new Request("http://localhost/api/cron/emails", { method: "POST", headers: { authorization: "Bearer test-worker-secret" } }));
    expect(await res.json()).toMatchObject({ testMode: true, readme: { checked: 1, completed: 1 } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows a creator's stored result in admin registrations without triggering GitHub requests", async () => {
    await creator();
    const fetchMock = provider();
    await processCreatorReadmeChecks();
    fetchMock.mockClear();
    const html = renderToStaticMarkup(await AdminPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("README: Added");
    expect(html).toContain('href="https://github.com/maker/project"');
    expect(html).toContain("one hour after setup");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(renderToStaticMarkup(<CreatorReadmeStatus check={null} setupDoneAt={NOW} />)).toContain("Check in 60m");
    expect(renderToStaticMarkup(<CreatorReadmeStatus check={null} setupDoneAt={null} />)).toContain("Waiting for setup");
  });

  it("fails closed on bad repo pages, private repos and unreadable pages; uses bounded fixed-host fresh requests", async () => {
    const fetchMock = provider();
    fetchMock.mockResolvedValueOnce(Response.json([{ full_name: "maker/recent", private: false }]));
    expect((await recentReadmeRepositories("maker", NOW - 2 * HOUR, NOW, 1, NOW + 8000)).repos).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    expect((await recentReadmeRepositories("maker", NOW - 2 * HOUR, NOW, 1, NOW + 8000)).repos).toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json([repo("maker/private", NOW, { private: true }), repo("maker/.."), repo("maker/valid")]));
    expect((await recentReadmeRepositories("maker", NOW - 2 * HOUR, NOW, 1, NOW + 8000)).repos).toEqual(["maker/valid"]);
    expect(fetchMock.mock.calls[0]).toEqual([expect.stringContaining("https://api.github.com/users/maker/repos?type=owner&sort=updated"), expect.objectContaining({ cache: "no-store", redirect: "error" })]);
  });
});
