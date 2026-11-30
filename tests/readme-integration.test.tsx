import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: null as unknown as PGlite, getCurrentUser: vi.fn(), requireCreator: vi.fn() }));
vi.mock("../src/lib/db", async (original) => ({
  ...await original<typeof import("../src/lib/db")>(),
  query: async (sql: string, args: unknown[] = []) => {
    let i = 0;
    const result = await mocks.db.query(sql.replace(/\?/g, () => `$${++i}`), args);
    return { rows: result.rows, rowsAffected: result.affectedRows ?? 0 };
  },
}));
vi.mock("../src/lib/session", () => ({ getCurrentUser: mocks.getCurrentUser, requireCreator: mocks.requireCreator }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { SCHEMA, query } from "../src/lib/db";
import { checkReadme } from "../src/lib/readme-github";
import { readmeUsernames } from "../src/lib/readme-status";
import { integrationRepo, integrationsCsv, listIntegrations, parseRepositories, repoIntegration, scanReadmes, trackCreatorRepositories, trackRepositories } from "../src/lib/readme-integration";
import { ReadmeIntegrationStatus } from "../src/components/readme-integration";
import { scanReadmesAction } from "../src/app/admin/readme/actions";
import ReadmeAdminPage from "../src/app/admin/readme/page";
import { GET as exportCsv } from "../src/app/admin/readme/export/route";
import { GET as cron } from "../src/app/api/cron/readme-integrations/route";
import { checkMyReadmeAction } from "../src/app/dashboard/readme-actions";

const NOW = 1_800_000_000_000;
let now = NOW;
const URL = "https://github.com/owner/project";
const admin = { login: "owner", authId: "github:1", id: "owner", username: "maker", projectUrl: URL };

beforeAll(async () => { mocks.db = new PGlite(); await mocks.db.exec(SCHEMA); });
beforeEach(async () => {
  await mocks.db.exec("TRUNCATE users, readme_integrations CASCADE; UPDATE readme_scan_control SET lease = NULL, lease_until = 0, retry_at = 0");
  now = NOW;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.stubEnv("GITHUB_TOKEN", "");
  vi.stubEnv("ADMIN_GITHUB_LOGINS", "owner");
  mocks.getCurrentUser.mockReset().mockResolvedValue(admin);
  mocks.requireCreator.mockReset().mockResolvedValue(admin);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(async () => mocks.db.close());

function provider(readme = "[Support](https://buymeatokens.com/maker)") {
  const fn = vi.fn<typeof fetch>(async (url) => String(url).endsWith("/readme")
    ? new Response(readme) : Response.json({ private: false }));
  vi.stubGlobal("fetch", fn);
  return fn;
}
function form(input?: string) {
  const data = new FormData();
  if (input !== undefined) data.set("repositories", input);
  return data;
}
async function nextCheck() { now += 86_400_001; return scanReadmes(); }

describe("README detection", () => {
  it.each([
    "[Support](https://buymeatokens.com/maker?ref=badge)",
    "[![tokens](https://buymeatokens.com/api/badge/maker?style=flat)](https://buymeatokens.com/maker)",
    '<picture><source srcset="https://buymeatokens.com/api/wall/maker?theme=dark"><img src="https://buymeatokens.com/api/wall/maker"></picture>',
    '<script async data-user="maker" src="https://buymeatokens.com/widget.js"></script>',
    "<https://www.buymeatokens.com/maker/>",
    "https://buymeatokens.com/%6daker",
  ])("detects supported snippets: %s", (text) => expect(readmeUsernames(text)).toEqual(["maker"]));

  it.each([
    "https://buymeatokens.com.evil.test/maker", "https://evil.test/buymeatokens.com/maker",
    "https://buymeatokens.com@evil.test/maker", "https://evil@buymeatokens.com/maker",
    "https://buymeatokens.com:444/maker", "https://buymeatokens.com/dashboard",
    "https://buymeatokens.com/roadmap", "https://buymeatokens.com/maker/extra",
    "BuyMeATokens is a tool", "https://buymeatokens.com/", "https://buymeatokens.com/%ZZ",
    '<script data-user="maker" src="https://evil.test/widget.js"></script>',
    '<script data-user="maker" data-src="https://buymeatokens.com/widget.js"></script>',
  ])("rejects non-integrations: %s", (text) => expect(readmeUsernames(text)).toEqual([]));

  it("normalizes duplicates and records multiple creators deterministically", () => {
    expect(readmeUsernames("https://buymeatokens.com/Zebra https://buymeatokens.com/maker https://buymeatokens.com/maker")).toEqual(["maker", "zebra"]);
    expect(parseRepositories(`${URL}\nhttps://github.com/OWNER/PROJECT.git,${URL}/tree/main`)).toEqual(["owner/project"]);
    for (const url of ["https://evil.test/o/r", "https://github.com/o/..", "https://github.com/o/.", "https://github.com/o", "https://github.com/o%2f/r"]) expect(integrationRepo(url)).toBeNull();
    expect(() => parseRepositories(`${URL},https://evil.test/o/r`)).toThrow("Each entry");
    expect(() => parseRepositories(Array(101).fill(URL).join("\n"))).toThrow("1–100");
  });
});

describe("fresh public GitHub reads", () => {
  it("uses the raw README API with timeouts, no caching, no redirects and optional authentication", async () => {
    const fetchMock = provider();
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    expect(await checkReadme("owner/project")).toEqual({ usernames: ["maker"], retryAt: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]).toEqual(["https://api.github.com/repos/owner/project/readme", expect.objectContaining({
      cache: "no-store", redirect: "error", headers: expect.objectContaining({ Accept: "application/vnd.github.raw+json", Authorization: "Bearer test-token" }),
    })]);
  });

  it("fails closed for inaccessible repos, private repos, missing READMEs, invalid JSON, oversized bodies and network errors", async () => {
    const fetchMock = provider();
    for (const response of [new Response(null, { status: 404 }), Response.json({ private: true }), new Response("not json")]) {
      fetchMock.mockResolvedValueOnce(response);
      expect((await checkReadme("owner/project")).usernames).toBeNull();
    }
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect((await checkReadme("owner/project")).usernames).toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json({ private: false })).mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect((await checkReadme("owner/project")).usernames).toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json({ private: false })).mockResolvedValueOnce(new Response("x".repeat(1_000_001)));
    expect((await checkReadme("owner/project")).usernames).toBeNull();
  });

  it("honors rate reset and retry-after headers and never falls back to more requests", async () => {
    const fetchMock = provider();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 429, headers: { "retry-after": "120", "x-ratelimit-reset": String((NOW + 600_000) / 1000) } }));
    expect(await checkReadme("owner/project")).toEqual({ usernames: null, retryAt: NOW + 600_000 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce(Response.json({ private: false }, { headers: { "x-ratelimit-remaining": "0" } }));
    expect((await checkReadme("owner/project")).retryAt).toBe(NOW + 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("persistent adoption tracking", () => {
  it("applies the schema twice and deduplicates concurrent queue entries", async () => {
    await mocks.db.exec(SCHEMA);
    await Promise.all([trackRepositories(["owner/project"]), trackRepositories(["owner/project"])]);
    expect(await listIntegrations()).toEqual([{ repo: "owner/project", status: "pending", usernames: [], checkedAt: null, lastIntegratedAt: null }]);
  });

  it("tracks integration, removal, failure and recovery without losing history or exporting failures for outreach", async () => {
    const fetchMock = provider();
    await trackRepositories(["owner/project"]);
    await scanReadmes();
    expect((await listIntegrations())[0]).toMatchObject({ status: "integrated", checkedAt: NOW, lastIntegratedAt: NOW, usernames: ["maker"] });
    expect(await listIntegrations("outreach")).toEqual([]);
    fetchMock.mockImplementation(async (url) => String(url).endsWith("/readme") ? new Response("No support link") : Response.json({ private: false }));
    await nextCheck();
    expect((await listIntegrations())[0]).toMatchObject({ status: "previously_integrated", lastIntegratedAt: NOW, usernames: ["maker"] });
    expect(await listIntegrations("outreach")).toEqual([]);
    fetchMock.mockRejectedValue(new Error("offline"));
    await nextCheck();
    expect((await listIntegrations())[0]).toMatchObject({ status: "check_failed", lastIntegratedAt: NOW });
    expect(await listIntegrations("outreach")).toEqual([]);
    provider(); await nextCheck();
    expect((await listIntegrations())[0].status).toBe("integrated");
  });

  it("filters only successful never-integrated checks for initial outreach", async () => {
    provider("# My project");
    await trackRepositories(["owner/project", "owner/queued"]);
    await scanReadmes("owner/project");
    expect((await listIntegrations("outreach")).map((r) => r.repo)).toEqual(["owner/project"]);
    expect((await listIntegrations("pending")).map((r) => r.repo)).toEqual(["owner/queued"]);
    expect((await repoIntegration(URL))?.status).toBe("not_integrated");
    expect(await repoIntegration("https://example.com/project")).toBeNull();
  });

  it("leases concurrent scans, bounds batches, observes freshness and recovers abandoned leases", async () => {
    const fetchMock = provider();
    await trackRepositories(Array.from({ length: 8 }, (_, i) => `owner/repo${i}`));
    const results = await Promise.all([scanReadmes(), scanReadmes()]);
    expect(results.map((r) => r.checked).sort()).toEqual([0, 5]);
    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect((await listIntegrations("pending"))).toHaveLength(3);
    now += 60_001;
    expect((await scanReadmes()).checked).toBe(3);
    now += 60_001;
    expect((await scanReadmes("owner/repo0")).checked).toBe(0);
    now += 300_001;
    expect((await scanReadmes("owner/repo0")).checked).toBe(1);
    await query("UPDATE readme_scan_control SET lease_until = ?, retry_at = 0", [now + 90_000]);
    expect((await scanReadmes()).deferred).toBe(true);
    now += 86_400_001;
    expect((await scanReadmes()).checked).toBe(5);
  });

  it("stops the batch on throttling and persists the cooldown across later calls", async () => {
    const fetchMock = provider();
    await trackRepositories(["owner/first", "owner/second"]);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403, headers: { "retry-after": "3600" } }));
    expect(await scanReadmes()).toEqual({ checked: 1, deferred: true });
    expect((await listIntegrations("pending"))).toHaveLength(1);
    now += 60_001;
    expect(await scanReadmes()).toEqual({ checked: 0, deferred: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    now += 3_600_000;
    expect((await scanReadmes()).checked).toBe(1);
  });

  it("does not let an expired worker overwrite a newer scan", async () => {
    const fetchMock = provider();
    await trackRepositories(["owner/project"]);
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith("/readme")) {
        now += 90_001;
        await query("UPDATE readme_scan_control SET lease = 'new-worker', lease_until = ?", [now + 90_000]);
        return new Response("https://buymeatokens.com/maker");
      }
      return Response.json({ private: false });
    });
    expect(await scanReadmes()).toEqual({ checked: 0, deferred: true });
    expect((await listIntegrations())[0].status).toBe("pending");
    expect((await query("SELECT lease FROM readme_scan_control")).rows[0].lease).toBe("new-worker");
  });

  it("queues creator project repositories without treating copies or non-GitHub URLs as adoption", async () => {
    await query("INSERT INTO users (id, auth_id, username, project_url, created_at) VALUES ('maker', 'github:1', 'maker', ?, ?)", [URL, NOW]);
    await trackCreatorRepositories(); await trackCreatorRepositories();
    expect((await listIntegrations())[0].status).toBe("pending");
    expect((await listIntegrations())).toHaveLength(1);
  });
});

describe("admin, creator and cron entry points", () => {
  it("enforces admin access on the page, action and CSV route before any requests", async () => {
    const fetchMock = provider();
    for (const viewer of [null, { ...admin, login: "other" }, { ...admin, authId: "dev:owner" }]) {
      mocks.getCurrentUser.mockResolvedValue(viewer);
      await expect(ReadmeAdminPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("404");
      await expect(scanReadmesAction({}, form(URL))).rejects.toThrow("404");
      expect((await exportCsv(new Request("http://localhost/admin/readme/export"))).status).toBe(404);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects invalid bulk input atomically and renders status filters and detected creators", async () => {
    provider();
    expect((await scanReadmesAction({}, form(`${URL},https://evil.test/o/r`))).error).toBeTruthy();
    expect(await listIntegrations()).toEqual([]);
    expect((await scanReadmesAction({}, form(URL))).message).toContain("1 checked");
    const html = renderToStaticMarkup(await ReadmeAdminPage({ searchParams: Promise.resolve({ status: "integrated" }) }));
    expect(html).toContain("Last detected creators: maker");
    expect(html).toContain("Initial outreach eligible");
    expect(html).toContain("Export filtered CSV");
    expect(html).toContain("Recheck");
  });

  it("exports the requested status with timestamps and safe CSV, independently of UI pagination", async () => {
    provider("Nothing here"); await trackRepositories(["owner/project", "owner/pending"]); await scanReadmes("owner/project");
    const res = await exportCsv(new Request("http://localhost/admin/readme/export?status=outreach"));
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const csv = await res.text();
    expect(csv).toContain("https://github.com/owner/project,not_integrated");
    expect(csv).not.toContain("owner/pending");
    expect(csv).toContain(new Date(NOW).toISOString());
    expect(integrationsCsv([{ repo: "owner/project", status: "pending", usernames: ['=CMD("x")'], checkedAt: null, lastIntegratedAt: null }])).toContain("'=");
  });

  it("streams more than one CSV page with exactly one header and paginates the admin list", async () => {
    await query("INSERT INTO readme_integrations (repo, status) SELECT 'owner/repo-' || n, 'not_integrated' FROM generate_series(1, 501) n");
    const res = await exportCsv(new Request("http://localhost/admin/readme/export?status=outreach"));
    const csv = await res.text();
    expect(csv.trim().split("\r\n")).toHaveLength(502);
    expect(csv.match(/creator_usernames/g)).toHaveLength(1);
    expect(csv).toContain("owner/repo-501");
    const html = renderToStaticMarkup(await ReadmeAdminPage({ searchParams: Promise.resolve({ page: "2", status: "outreach" }) }));
    expect(html.match(/target="_blank"/g)).toHaveLength(50);
    expect(html).toContain("page=1");
    expect(html).toContain("page=3");
  });

  it("protects cron with the configured secret and reports bounded results", async () => {
    const fetchMock = provider();
    for (const secret of ["", "test-secret"]) {
      vi.stubEnv("CRON_SECRET", secret);
      expect((await cron(new Request("http://localhost/api/cron/readme-integrations"))).status).toBe(401);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    await trackRepositories(["owner/project"]);
    const res = await cron(new Request("http://localhost/api/cron/readme-integrations", { headers: { authorization: "Bearer test-secret" } }));
    expect(await res.json()).toEqual({ checked: 1, deferred: false });
  });

  it("checks only the signed-in creator's stored project and renders every status without exposing account data", async () => {
    provider();
    expect((await checkMyReadmeAction()).message).toContain("README checked");
    expect((await listIntegrations())[0].repo).toBe("owner/project");
    mocks.requireCreator.mockResolvedValue({ ...admin, projectUrl: "https://example.com" });
    expect((await checkMyReadmeAction()).error).toContain("GitHub project");
    for (const status of ["pending", "integrated", "not_integrated", "previously_integrated", "check_failed"] as const) {
      const html = renderToStaticMarkup(<ReadmeIntegrationStatus integration={{ repo: "owner/project", status, usernames: [], checkedAt: status === "pending" ? null : NOW, lastIntegratedAt: null }} />);
      expect(html).toContain("Project README:");
      expect(html).not.toContain("undefined");
      expect(html).not.toContain("github:1");
    }
  });
});
