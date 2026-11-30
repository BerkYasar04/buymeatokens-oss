import { readmeUsernames } from "./readme-status";

export type ReadmeCheck = { usernames: string[] | null; retryAt: number };
const MAX_BYTES = 1_000_000;

/** Only GitHub's API is contacted; redirects and oversized responses fail closed. No raw-host fallback. */
export async function checkReadme(repo: string): Promise<ReadmeCheck> {
  let retryAt = 0;
  const headers: Record<string, string> = { "User-Agent": "buymeatokens", Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const get = async (path: string, accept: string) => {
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      headers: { ...headers, Accept: accept }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000),
    });
    const now = Date.now();
    if (res.status === 403 || res.status === 429 || res.headers.get("x-ratelimit-remaining") === "0") {
      const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
      const retry = res.headers.get("retry-after");
      const after = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry ?? "");
      retryAt = Math.max(now + 60_000, Number.isFinite(reset) ? reset : 0, Number.isFinite(after) ? after : 0);
    }
    return res;
  };
  try {
    // A token with extra scopes must not expose private repository adoption.
    const meta = await get("", "application/vnd.github+json");
    if (!meta.ok) return { usernames: null, retryAt };
    const data = await meta.json();
    if (data.private !== false || retryAt > 0) return { usernames: null, retryAt };
    const res = await get("/readme", "application/vnd.github.raw+json");
    if (!res.ok || !res.body) return { usernames: null, retryAt };
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_BYTES) { await reader.cancel(); return { usernames: null, retryAt }; }
      chunks.push(value);
    }
    return { usernames: readmeUsernames(Buffer.concat(chunks).toString("utf8")), retryAt };
  } catch {
    return { usernames: null, retryAt };
  }
}
