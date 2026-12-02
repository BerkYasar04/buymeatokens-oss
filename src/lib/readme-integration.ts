import { randomUUID } from "node:crypto";
import { num, query } from "./db";
import { repoFromUrl } from "./github";
import { checkReadme, type ReadmeCheck } from "./readme-github";
import { csvField } from "./payment-export";
import { README_STATUSES, type ReadmeIntegration, type ReadmeStatus } from "./readme-status";

const DAY = 86_400_000;
export const SCAN_BATCH = 5;

/** Strict canonical keys also prevent dot segments, query injection and case-only duplicates. */
export function integrationRepo(input: string): string | null {
  const repo = repoFromUrl(input);
  if (!repo || !/^[a-z\d](?:[a-z\d-]{0,38})\/[\w.-]{1,100}$/i.test(repo)) return null;
  const name = repo.split("/")[1];
  return name === "." || name === ".." ? null : repo.toLowerCase();
}

export function parseRepositories(input: string): string[] {
  const urls = input.trim().split(/[\s,]+/).filter(Boolean);
  if (!urls.length || urls.length > 100) throw new Error("Enter 1–100 public GitHub repository URLs.");
  const repos = urls.map(integrationRepo);
  if (repos.some((r) => !r)) throw new Error("Each entry must be a GitHub repository URL.");
  return [...new Set(repos as string[])];
}

export async function trackRepositories(repos: string[]): Promise<void> {
  for (const repo of repos) {
    if (integrationRepo(`https://github.com/${repo}`) !== repo) throw new Error("Invalid repository.");
  }
  for (let i = 0; i < repos.length; i += 100) {
    const batch = repos.slice(i, i + 100);
    await query(`INSERT INTO readme_integrations (repo) VALUES ${batch.map(() => "(?)").join(",")} ON CONFLICT DO NOTHING`, batch);
  }
}

export async function trackCreatorRepositories(): Promise<void> {
  const rows = await query("SELECT DISTINCT project_url FROM users WHERE username IS NOT NULL AND project_url IS NOT NULL AND auth_id LIKE 'github:%'");
  const repos = rows.rows.map((r) => integrationRepo(String(r.project_url))).filter((r): r is string => r !== null);
  await trackRepositories([...new Set(repos)]);
}

function fromRow(r: Record<string, unknown>): ReadmeIntegration {
  return { repo: String(r.repo), status: r.status as ReadmeStatus, usernames: JSON.parse(String(r.usernames)),
    checkedAt: num(r.checked_at), lastIntegratedAt: num(r.last_integrated_at) };
}

export function readmeFilter(input: string | null | undefined): ReadmeStatus | "outreach" | undefined {
  return input === "outreach" ? input : README_STATUSES.includes(input as ReadmeStatus) ? input as ReadmeStatus : undefined;
}

/** Only confirmed, never-integrated repos belong in initial outreach. Unknown and removed are excluded. */
export async function listIntegrations(filter?: ReadmeStatus | "outreach", limit = 100, offset = 0): Promise<ReadmeIntegration[]> {
  const where = filter === "outreach" ? "WHERE status = 'not_integrated' AND last_integrated_at IS NULL"
    : filter ? "WHERE status = ?" : "";
  const rows = await query(`SELECT * FROM readme_integrations ${where} ORDER BY repo LIMIT ? OFFSET ?`,
    [...(filter && filter !== "outreach" ? [filter] : []), limit, offset]);
  return rows.rows.map(fromRow);
}

export async function repoIntegration(url: string): Promise<ReadmeIntegration | null> {
  const repo = integrationRepo(url);
  if (!repo) return null;
  const rows = await query("SELECT * FROM readme_integrations WHERE repo = ?", [repo]);
  return rows.rows[0] ? fromRow(rows.rows[0]) : { repo, status: "pending", usernames: [], checkedAt: null, lastIntegratedAt: null };
}

/** Shared by automatic signup checks, manual checks and the daily repository scan. */
export async function claimReadmeScan(): Promise<string | null> {
  const now = Date.now();
  const lease = randomUUID();
  const claim = await query(`UPDATE readme_scan_control SET lease = ?, lease_until = ?, retry_at = ?
    WHERE id = 1 AND lease_until <= ? AND retry_at <= ? RETURNING id`, [lease, now + 90_000, now + 60_000, now, now]);
  return claim.rowsAffected ? lease : null;
}

export async function releaseReadmeScan(lease: string): Promise<void> {
  await query("UPDATE readme_scan_control SET lease_until = 0, lease = NULL WHERE id = 1 AND lease = ?", [lease]);
}

export async function deferReadmeScan(lease: string, retryAt: number): Promise<void> {
  await query("UPDATE readme_scan_control SET retry_at = GREATEST(retry_at, ?) WHERE id = 1 AND lease = ?", [retryAt, lease]);
}

export async function saveReadmeCheck(repo: string, result: ReadmeCheck, lease: string): Promise<boolean> {
  // Retain the last known usernames and integration date on failure or removal.
  const saved = await query(`UPDATE readme_integrations SET status = CASE
    WHEN ? = 1 THEN 'check_failed' WHEN ? = 1 THEN 'integrated'
    WHEN last_integrated_at IS NOT NULL THEN 'previously_integrated' ELSE 'not_integrated' END,
    usernames = CASE WHEN ? = 1 THEN ? ELSE usernames END,
    last_integrated_at = CASE WHEN ? = 1 THEN ? ELSE last_integrated_at END, checked_at = ? WHERE repo = ?
    AND EXISTS (SELECT 1 FROM readme_scan_control WHERE id = 1 AND lease = ? AND lease_until > ?)`,
  [result.usernames === null ? 1 : 0, result.usernames?.length ? 1 : 0, result.usernames?.length ? 1 : 0, JSON.stringify(result.usernames ?? []),
    result.usernames?.length ? 1 : 0, Date.now(), Date.now(), repo, lease, Date.now()]);
  return Boolean(saved.rowsAffected);
}

/** One bounded worker shared by manual checks and cron. Every fetch is fresh and time-limited. */
export async function scanReadmes(repo?: string): Promise<{ checked: number; deferred: boolean }> {
  const now = Date.now();
  const lease = await claimReadmeScan();
  if (!lease) return { checked: 0, deferred: true };
  let checked = 0;
  let deferred = false;
  try {
    const due = await query(`SELECT repo FROM readme_integrations
      WHERE (checked_at IS NULL OR checked_at <= ?) ${repo ? "AND repo = ?" : ""}
      ORDER BY checked_at ASC NULLS FIRST, repo LIMIT ?`, [now - (repo ? 300_000 : DAY), ...(repo ? [repo] : []), SCAN_BATCH]);
    for (const row of due.rows) {
      const result = await checkReadme(String(row.repo));
      if (!await saveReadmeCheck(String(row.repo), result, lease)) { deferred = true; break; }
      checked++;
      if (result.retryAt) {
        await deferReadmeScan(lease, result.retryAt);
        deferred = true;
        break;
      }
    }
    return { checked, deferred };
  } finally {
    await releaseReadmeScan(lease);
  }
}

export function integrationsCsv(rows: ReadmeIntegration[]): string {
  const lines = ["repository,status,creator_usernames,last_checked_utc,last_integrated_utc", ...rows.map((r) =>
    [`https://github.com/${r.repo}`, r.status, r.usernames.join(";"), r.checkedAt === null ? "" : new Date(r.checkedAt).toISOString(),
      r.lastIntegratedAt === null ? "" : new Date(r.lastIntegratedAt).toISOString()].map((s) => csvField(s, { untrusted: true })).join(","))];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
