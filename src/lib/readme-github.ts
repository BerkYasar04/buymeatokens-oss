import { readmeUsernames } from "./readme-status";

export type ReadmeCheck = { usernames: string[] | null; retryAt: number; missing?: boolean };
const MAX_BYTES = 1_000_000;

async function githubGet(path: string, accept: string, deadline: number): Promise<{ response: Response; retryAt: number }> {
  const headers: Record<string, string> = { "User-Agent": "buymeatokens", Accept: accept };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error("README worker time budget exhausted");
  const response = await fetch(`https://api.github.com${path}`, {
    headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(Math.min(4000, remaining)),
  });
  let retryAt = 0;
  const now = Date.now();
  if (response.status === 403 || response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
    const retry = response.headers.get("retry-after");
    const after = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry ?? "");
    retryAt = Math.max(now + 60_000, Number.isFinite(reset) ? reset : 0, Number.isFinite(after) ? after : 0);
  }
  return { response, retryAt };
}

async function boundedText(res: Response): Promise<string | null> {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > MAX_BYTES) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Only GitHub's API is contacted; redirects and oversized responses fail closed. No raw-host fallback. */
export async function checkReadme(repo: string, deadline = Infinity): Promise<ReadmeCheck> {
  let retryAt = 0;
  const get = async (path: string, accept: string) => {
    const result = await githubGet(`/repos/${repo}${path}`, accept, deadline);
    retryAt = Math.max(retryAt, result.retryAt);
    return result.response;
  };
  try {
    // A token with extra scopes must not expose private repository adoption.
    const meta = await get("", "application/vnd.github+json");
    if (!meta.ok) return { usernames: null, retryAt };
    const data = JSON.parse(await boundedText(meta) ?? "null");
    if (data?.private !== false || retryAt > 0) return { usernames: null, retryAt };
    const res = await get("/readme", "application/vnd.github.raw+json");
    if (res.status === 404 && !retryAt) return { usernames: null, retryAt, missing: true };
    if (!res.ok || !res.body) return { usernames: null, retryAt };
    const text = await boundedText(res);
    return { usernames: text === null ? null : readmeUsernames(text), retryAt };
  } catch {
    return { usernames: null, retryAt };
  }
}

/** Owned public repos, newest update first. Pagination is persisted by the caller, never silently truncated. */
export async function recentReadmeRepositories(login: string, since: number, until: number, page: number, deadline: number) {
  let retryAt = 0;
  try {
    if (!/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(login)) throw new Error("Invalid GitHub login");
    const result = await githubGet(`/users/${encodeURIComponent(login)}/repos?type=owner&sort=updated&direction=desc&per_page=100&page=${page}`,
      "application/vnd.github+json", deadline);
    retryAt = result.retryAt;
    if (!result.response.ok || retryAt) return { repos: null, nextPage: 0, retryAt };
    const data: unknown = JSON.parse(await boundedText(result.response) ?? "null");
    if (!Array.isArray(data)) throw new Error("Invalid repository list");
    const repos: string[] = [];
    let reachedOlder = false;
    for (const row of data) {
      if (!row || typeof row.private !== "boolean" || typeof row.full_name !== "string"
          || typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at))) throw new Error("Invalid repository details");
      const updated = Date.parse(row.updated_at);
      if (updated < since) reachedOlder = true;
      const repo = typeof row.full_name === "string" ? row.full_name.toLowerCase() : "";
      const [owner, name] = repo.split("/");
      if (row.private === false && owner === login.toLowerCase() && /^[\w.-]{1,100}$/.test(name ?? "") && name !== "." && name !== ".."
          && repo === `${owner}/${name}` && updated >= since && updated <= until) repos.push(repo);
    }
    const nextPage = !reachedOlder && /rel="next"/.test(result.response.headers.get("link") ?? "") ? page + 1 : 0;
    return { repos: [...new Set(repos)], nextPage, retryAt };
  } catch {
    return { repos: null, nextPage: 0, retryAt };
  }
}
