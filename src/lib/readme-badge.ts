import { readmeUsernames } from "./readme-status";

// "Add to README": puts the creator's badge into their project's README with their own GitHub token, which is used
// for this one change and then revoked (src/lib/readme-badge-callback.ts).

/** Where the badge went: above other support links, at the top of a support section, or at the end. */
export type BadgePlace = "links" | "section" | "end";

// Links to places where people sponsor or pay for open-source work, in link targets and image sources alike.
const FUNDING_LINK =
  /(?:github\.com\/sponsors\/|buymeacoffee\.com\/|buymeatokens\.com\/|ko-fi\.com\/|patreon\.com\/|opencollective\.com\/|liberapay\.com\/|polar\.sh\/|paypal\.me\/|paypal\.com\/(?:donate|paypalme)|thanks\.dev\/|tidelift\.com\/funding)/i;
// Titles of sections about supporting the project.
const FUNDING_HEADING =
  /\b(?:sponsors?|sponsorship|support(?:ing)?|donat(?:e|ions?)|funding|fund|backers?|patrons?|buy me a coffee|ko-?fi|patreon|open ?collective|liberapay)\b/i;
const ATX_HEADING = /^ {0,3}#{1,6}(?:\s+(.*?))?\s*#*\s*$/;
const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-+)\s*$/;
const THEMATIC_BREAK = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;

/** Whether `line` closes a code fence opened with `fence`: the same character, at least as many, nothing after. */
function closesFence(line: string, fence: string): boolean {
  const indent = line.length - line.trimStart().length;
  if (indent > 3) return false;
  const rest = line.slice(indent);
  let run = 0;
  while (rest[run] === fence[0]) run++;
  return run >= fence.length && rest.slice(run).trim() === "";
}

/**
 * `line` with its HTML comments taken out, and whether a comment opened on it runs on to the next lines. Only used to
 * find where prose is; the README itself is written back as it was.
 */
function withoutComments(line: string): { text: string; open: boolean } {
  let text = "";
  let at = 0;
  for (;;) {
    const start = line.indexOf("<!--", at);
    if (start < 0) return { text: text + line.slice(at), open: false };
    text += line.slice(at, start);
    const end = line.indexOf("-->", start + 4);
    if (end < 0) return { text, open: true };
    at = end + 3;
  }
}

/** Which lines are prose, leaving out fenced code and HTML comments, with single-line comments cut out. */
function proseLines(lines: string[]): (string | null)[] {
  const out: (string | null)[] = [];
  let fence: string | null = null;
  let comment = false;
  for (const line of lines) {
    if (fence) {
      out.push(null);
      if (closesFence(line, fence)) fence = null;
      continue;
    }
    if (comment) {
      out.push(null);
      if (line.includes("-->")) comment = false;
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (open) {
      fence = open[1];
      out.push(null);
      continue;
    }
    const { text, open: opensComment } = withoutComments(line);
    if (opensComment) comment = true;
    out.push(text);
  }
  return out;
}

const blank = (line: string | undefined) => line === undefined || line.trim() === "";

/** The first line of the block (run of non-blank lines) holding line i; a heading is a block of its own. */
function blockStart(lines: string[], prose: (string | null)[], i: number): number {
  while (i > 0) {
    const above = lines[i - 1];
    if (blank(above) || prose[i - 1] === null || ATX_HEADING.test(above) || THEMATIC_BREAK.test(above)) break;
    if (SETEXT_UNDERLINE.test(above) && i >= 2 && !blank(lines[i - 2])) break;
    i--;
  }
  return i;
}

/** The line a support section's content starts on, just under its title, or -1. */
function sectionStart(lines: string[], prose: (string | null)[]): number {
  for (let i = 0; i < lines.length; i++) {
    const text = prose[i];
    if (text === null) continue;
    const atx = ATX_HEADING.exec(text);
    if (atx?.[1] && FUNDING_HEADING.test(atx[1])) return i + 1;
    const under = lines[i + 1];
    if (!blank(text) && under !== undefined && prose[i + 1] !== null && SETEXT_UNDERLINE.test(under) && FUNDING_HEADING.test(text)) {
      if (i === 0 || blank(lines[i - 1]) || ATX_HEADING.test(lines[i - 1])) return i + 2;
    }
  }
  return -1;
}

/**
 * The README with the badge added as a block of its own: above the first block that links to a sponsor or donation
 * page, else at the top of a support section (under its title, so it stays in that section), else at the end. Fenced
 * code and HTML comments are never touched, and the file keeps its line endings, BOM and final newline.
 */
export function insertReadmeBadge(readme: string, markdown: string): { text: string; place: BadgePlace } {
  const bom = readme.startsWith("﻿") ? "﻿" : "";
  const body = readme.slice(bom.length);
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  const lines = body.split(/\r?\n/);
  const finalNewline = lines.length > 1 && lines[lines.length - 1] === "";
  if (finalNewline) lines.pop();
  const prose = proseLines(lines);

  let at = -1;
  let place: BadgePlace = "end";
  const link = prose.findIndex((text) => text !== null && FUNDING_LINK.test(text));
  if (link >= 0) {
    at = blockStart(lines, prose, link);
    place = "links";
  } else {
    at = sectionStart(lines, prose);
    if (at >= 0) place = "section";
  }
  if (at < 0) {
    at = lines.length;
    while (at > 0 && blank(lines[at - 1])) at--;
  }

  const before = at > 0 && !blank(lines[at - 1]) ? [""] : [];
  const after = at < lines.length && !blank(lines[at]) ? [""] : [];
  lines.splice(at, 0, ...before, markdown, ...after);
  return { text: bom + lines.join(eol) + (finalNewline || place === "end" ? eol : ""), place };
}

/** Whether the README already shows this creator's badge or links to their page. */
export function readmeHasBadge(readme: string, username: string): boolean {
  const badge = new RegExp(`/api/badge/${username.replace(/[^a-z0-9-]/gi, "")}(?![a-z0-9-])`, "i");
  return badge.test(readme) || readmeUsernames(readme).includes(username.toLowerCase());
}

export type ReadmeBadgeOutcome =
  | { status: "added"; sha: string; place: BadgePlace }
  | { status: "pull"; number: number; place: BadgePlace }
  | { status: "already" }
  | { status: "error"; reason: "no_access" | "no_readme" | "not_markdown" | "github" };

const API = "https://api.github.com";
const COMMIT_MESSAGE = "docs: add the buymeatokens badge to the README";
const BRANCH = "buymeatokens-badge";
const PR_BODY =
  "Adds the buymeatokens badge to the README, so readers can find the project's page and see its supporter count. " +
  "The default branch is protected, so the change comes as a pull request.";

type Plan = { path: string; sha: string; text: string; place: BadgePlace };

/**
 * Add the badge to the repo's README as one commit on the default branch, or as a pull request when the branch is
 * protected. Needs a token that can push to the repo; nothing else is read or written.
 */
export async function addBadgeToReadme({
  token,
  repo,
  username,
  markdown,
  fetcher = fetch,
}: {
  token: string;
  repo: string;
  username: string;
  markdown: string;
  fetcher?: typeof fetch;
}): Promise<ReadmeBadgeOutcome> {
  const call = (path: string, init: { method?: string; body?: unknown } = {}) =>
    fetcher(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "buymeatokens",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  const fail = (reason: "no_access" | "no_readme" | "not_markdown" | "github"): ReadmeBadgeOutcome => ({ status: "error", reason });

  const info = await call(`/repos/${repo}`);
  if (info.status === 404 || info.status === 403) return fail("no_access");
  if (!info.ok) return fail("github");
  const meta = (await info.json()) as { default_branch?: unknown; permissions?: { push?: unknown }; archived?: unknown };
  if (meta.permissions?.push !== true || meta.archived === true) return fail("no_access");
  const branch = typeof meta.default_branch === "string" && meta.default_branch ? meta.default_branch : "main";

  const prepare = async (): Promise<Plan | ReadmeBadgeOutcome> => {
    const res = await call(`/repos/${repo}/readme`);
    if (res.status === 404) return fail("no_readme");
    if (!res.ok) return fail("github");
    const file = (await res.json()) as { path?: unknown; sha?: unknown; content?: unknown; encoding?: unknown };
    if (typeof file.path !== "string" || typeof file.sha !== "string" || typeof file.content !== "string" || file.encoding !== "base64") {
      return fail("github");
    }
    if (!/\.(?:md|markdown|mdown|mkdn)$/i.test(file.path)) return fail("not_markdown");
    const readme = Buffer.from(file.content, "base64").toString("utf8");
    if (readmeHasBadge(readme, username)) return { status: "already" };
    return { path: file.path, sha: file.sha, ...insertReadmeBadge(readme, markdown) };
  };
  const put = (plan: Plan, onBranch: string) =>
    call(`/repos/${repo}/contents/${plan.path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "PUT",
      body: { message: COMMIT_MESSAGE, content: Buffer.from(plan.text, "utf8").toString("base64"), sha: plan.sha, branch: onBranch },
    });

  let plan = await prepare();
  if ("status" in plan) return plan;
  let res = await put(plan, branch);
  if (res.status === 409) {
    // The README changed since it was read (or a ruleset blocked the push): read it again and try once more.
    plan = await prepare();
    if ("status" in plan) return plan;
    res = await put(plan, branch);
  }
  if (res.ok) {
    const sha = ((await res.json()) as { commit?: { sha?: unknown } }).commit?.sha;
    return typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha) ? { status: "added", sha, place: plan.place } : fail("github");
  }
  if (![403, 409, 422].includes(res.status)) return fail("github");

  // A protected branch: the same change on a new branch, as a pull request.
  const ref = await call(`/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  if (!ref.ok) return fail("github");
  const head = ((await ref.json()) as { object?: { sha?: unknown } }).object?.sha;
  if (typeof head !== "string") return fail("github");
  let name = BRANCH;
  let made = await call(`/repos/${repo}/git/refs`, { method: "POST", body: { ref: `refs/heads/${name}`, sha: head } });
  if (made.status === 422) {
    name = `${BRANCH}-${Date.now().toString(36)}`;
    made = await call(`/repos/${repo}/git/refs`, { method: "POST", body: { ref: `refs/heads/${name}`, sha: head } });
  }
  if (!made.ok) return fail(made.status === 403 ? "no_access" : "github");
  const pushed = await put(plan, name);
  if (!pushed.ok) return fail(pushed.status === 403 ? "no_access" : "github");
  const pull = await call(`/repos/${repo}/pulls`, {
    method: "POST",
    body: { title: "Add the buymeatokens badge to the README", head: name, base: branch, body: PR_BODY },
  });
  if (!pull.ok) return fail("github");
  const number = ((await pull.json()) as { number?: unknown }).number;
  return typeof number === "number" && Number.isInteger(number) && number > 0 ? { status: "pull", number, place: plan.place } : fail("github");
}

/** Revoke a token from the OAuth app once it has done its one job. Best effort: a failure changes nothing for the user. */
export async function revokeGithubToken(token: string, fetcher: typeof fetch = fetch): Promise<void> {
  const id = process.env.GITHUB_CLIENT_ID;
  const secret = process.env.GITHUB_CLIENT_SECRET;
  if (!id || !secret) return;
  await fetcher(`${API}/applications/${encodeURIComponent(id)}/token`, {
    method: "DELETE",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "User-Agent": "buymeatokens",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ access_token: token }),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  }).catch(() => undefined);
}

/** The query a finished attempt sends back to the page: a code, and only GitHub ids the page can check. */
export function readmeOutcomeQuery(outcome: ReadmeBadgeOutcome): Record<string, string> {
  switch (outcome.status) {
    case "added":
      return { readme: "added", sha: outcome.sha, place: outcome.place };
    case "pull":
      return { readme: "pull", pr: String(outcome.number) };
    case "already":
      return { readme: "already" };
    default:
      return { readme: outcome.reason };
  }
}

export type ReadmeBadgeNotice = { tone: "success" | "error"; text: string; link?: { href: string; label: string } };

/** What the page says after an attempt, from the query it came back with. Links are built here, never passed in. */
export function readmeBadgeNotice(
  query: { readme?: string | string[]; sha?: string | string[]; pr?: string | string[]; place?: string | string[] },
  repo: string | null,
): ReadmeBadgeNotice | null {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const code = one(query.readme);
  if (!code) return null;
  const where = repo ? ` in ${repo}` : "";
  switch (code) {
    case "added": {
      const sha = one(query.sha);
      const place = one(query.place);
      const text =
        place === "links"
          ? `Added to the README${where}, next to your other support links.`
          : place === "section"
            ? `Added to the README${where}, at the top of its support section.`
            : `Added to the end of the README${where}.`;
      return { tone: "success", text, link: repo && /^[0-9a-f]{40}$/.test(sha) ? { href: `https://github.com/${repo}/commit/${sha}`, label: "View commit" } : undefined };
    }
    case "pull": {
      const pr = one(query.pr);
      return {
        tone: "success",
        text: `The default branch${where} is protected, so the badge came as a pull request.`,
        link: repo && /^[1-9]\d{0,8}$/.test(pr) ? { href: `https://github.com/${repo}/pull/${pr}`, label: "View pull request" } : undefined,
      };
    }
    case "already":
      return { tone: "success", text: `Your README${where} already has your badge.` };
    case "no_access":
      return { tone: "error", text: `Your GitHub account can't push to ${repo ?? "this repository"}, so nothing changed. Copy the Markdown instead.` };
    case "no_readme":
      return { tone: "error", text: `There's no README${where} yet. Copy the Markdown into a new README.md.` };
    case "not_markdown":
      return { tone: "error", text: `The README${where} isn't Markdown, so copy the badge in by hand.` };
    case "wrong_account":
      return { tone: "error", text: "GitHub signed you in as a different account. Use the one you sign in here with, then try again." };
    case "denied":
      return { tone: "error", text: "GitHub access wasn't granted, so nothing changed." };
    case "no_project":
      return { tone: "error", text: "Add your GitHub project first, then add the badge to its README." };
    case "github_login":
      return { tone: "error", text: "Sign in with GitHub to add the badge to your README. You can still copy the Markdown." };
    case "unavailable":
      return { tone: "error", text: "Adding to a README isn't available here. Copy the Markdown instead." };
    default:
      return { tone: "error", text: "GitHub didn't answer, so nothing changed. Try again in a moment." };
  }
}

/** The pages "Add to README" may return to. */
export const README_RETURN_PATHS = ["/onboarding/done", "/dashboard", "/dashboard/settings"] as const;

/**
 * Where on that page the answer shows: the badge builder, or on the Page tab the project, which opens with the answer
 * under its fields.
 */
export function readmeReturnPath(back: string, query: Record<string, string>): string {
  const params = new URLSearchParams(query).toString();
  return `${back}${params ? `?${params}` : ""}#${back === "/dashboard/settings" ? "project" : "readme-badge"}`;
}
export const README_STATE_COOKIE = "bmt_readme_oauth";

/**
 * GitHub returns to the one callback registered for the app (/api/auth/github/callback); a state with this prefix
 * belongs to "Add to README", not to a sign-in.
 */
export const README_STATE_PREFIX = "readme.";

export function isReadmeState(state: string | null): boolean {
  return Boolean(state?.startsWith(README_STATE_PREFIX));
}
