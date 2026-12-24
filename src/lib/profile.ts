// Limits and parsing for what creators put on their page. Pure functions, used by forms and server actions.

import { oneLine } from "./format";
import { hasOffensiveLanguage } from "./name-moderation";

export const BIO_MAX_LENGTH = 1_000;
/** "Where the tokens go" is a short list: up to 6 lines of up to 100 characters each. */
export const TOKEN_USE_MAX_ITEMS = 6;
export const TOKEN_USE_ITEM_MAX_LENGTH = 100;
export const THANK_YOU_MAX_LENGTH = 280;
export const PROJECT_NAME_MAX_LENGTH = 80;
/** Goals are in units of 1M tokens; 100,000 units is 100B tokens. */
export const GOAL_MAX_UNITS = 100_000;
export const GOAL_PRESETS = [10, 25, 50, 100];

export function validateBio(bio: string): string | null {
  return bio.length > BIO_MAX_LENGTH
    ? `Please keep your description to ${BIO_MAX_LENGTH.toLocaleString("en-US")} characters or fewer.`
    : null;
}

/**
 * The lines of "Where the tokens go": trimmed, empty ones dropped, and a leading "- ", "* " or "• " taken off, since
 * every line already shows as its own row. Older pages were one free text box, so they can hold more or longer lines
 * than the list allows now; those are kept as they are until the creator edits them.
 */
export function tokenUseItems(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-*•]\s+/, "").trim())
    .filter(Boolean);
}

/** Why a token-use line can't be saved, or null. Characters are counted the way people see them (an emoji is one). */
export function tokenUseLineProblem(line: string): string | null {
  const length = Array.from(line.trim()).length;
  return length > TOKEN_USE_ITEM_MAX_LENGTH
    ? `This line is ${length} characters. Keep it to ${TOKEN_USE_ITEM_MAX_LENGTH} or fewer.`
    : null;
}

/** "Where the tokens go" as saved: its lines joined by newlines, or the first problem with them. */
export function parseTokenUse(input: unknown): { text: string } | { error: string } {
  const items = tokenUseItems(String(input ?? ""));
  if (items.length > TOKEN_USE_MAX_ITEMS) {
    return { error: `Your page shows up to ${TOKEN_USE_MAX_ITEMS} lines here. Remove ${items.length - TOKEN_USE_MAX_ITEMS === 1 ? "one" : items.length - TOKEN_USE_MAX_ITEMS}.` };
  }
  const long = items.find((line) => tokenUseLineProblem(line));
  if (long) return { error: `Keep each line to ${TOKEN_USE_ITEM_MAX_LENGTH} characters or fewer.` };
  return { text: items.join("\n") };
}

// Zero-width, bidi and other invisible format characters: they can hide or reorder text on the page.
// The two joiners stay, because emoji like \ud83d\udc69\u200d\ud83d\udcbb and scripts such as Persian need them; every other format character
// (zero-width, bidi, tags) and the blank-looking fillers go.
const INVISIBLE_RE = /[\p{Cf}\u034f\u115f\u1160\u17b4\u17b5\u2800\u3164\uffa0]/gu;
const keepJoiners = (c: string) => (c === "\u200c" || c === "\u200d" ? c : "");
// More than three marks on one letter is not a language, it's a tower drawn over the page.
const MARK_FLOOD_RE = /(\p{M}{3})\p{M}+/gu;

/** The thank-you note as plain text on one line: invisible and control characters removed, whitespace collapsed, trimmed. */
export function parseThankYou(input: unknown): { text: string } | { error: string } {
  const text = oneLine(String(input ?? "").replace(INVISIBLE_RE, keepJoiners).replace(MARK_FLOOD_RE, "$1"), Infinity);
  return Array.from(text).length > THANK_YOU_MAX_LENGTH
    ? { error: `Please keep your thank-you note to ${THANK_YOU_MAX_LENGTH} characters or fewer.` }
    : { text };
}

export function validateProjectName(name: string): string | null {
  return hasOffensiveLanguage(name) ? "Please choose a project name without explicit or offensive language." : null;
}

export const GOAL_PERIODS = ["one-time", "monthly"] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];

/** A missing field is `undefined` (keep the saved period); anything but the two known values is an error. */
export function parseGoalPeriod(input: unknown): { period: GoalPeriod | undefined } | { error: string } {
  if (input === null || input === undefined) return { period: undefined };
  const period = GOAL_PERIODS.find((p) => p === input);
  return period ? { period } : { error: "Pick one-time or monthly for the goal." };
}

/** Empty means "no goal" (null). Otherwise a whole number of millions within the limit. */
export function parseGoalUnits(input: unknown): { units: number | null } | { error: string } {
  const text = String(input ?? "").trim().replace(/[,_\s]/g, "").replace(/m$/i, "");
  if (!text) return { units: null };
  if (!/^\d+$/.test(text) || Number(text) < 1) return { error: "Set the goal as a whole number of millions, like 50." };
  if (Number(text) > GOAL_MAX_UNITS) return { error: "That goal is too big. The maximum is 100,000M (100B) tokens." };
  return { units: Number(text) };
}

const GITHUB_REPO = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i;

/**
 * The project link: http(s) only, with a real host. GitHub repo links are trimmed to the repo itself.
 * Empty input returns `{ url: null }`.
 */
export function normalizeProjectUrl(input: string): { url: string | null } | { error: string } {
  let value = input.trim();
  if (!value) return { url: null };
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(value)) value = `https://${value}`;
  const fail = { error: "Add a link to the project, like https://github.com/you/your-project." };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return fail;
  if (url.username || url.password || !/^[a-z\d-]+(\.[a-z\d-]+)+$/i.test(url.hostname)) return fail;
  const repo = GITHUB_REPO.exec(url.toString());
  if (repo) return { url: `https://github.com/${repo[1]}/${repo[2]}` };
  // Pages show the repository's stats and README status, so a project is a GitHub repository.
  if (/^(www\.)?github\.com$/i.test(url.hostname)) {
    return { error: "Link the repository itself, like github.com/you/your-project." };
  }
  return { error: "Paste a GitHub repository link, like github.com/you/your-project." };
}

/** "owner/repo" for GitHub links, otherwise null. */
export function githubRepo(url: string | null): string | null {
  const m = url ? GITHUB_REPO.exec(url) : null;
  // "." and ".." match the pattern but aren't names; in an API path they would walk up a level.
  if (!m || [m[1], m[2]].some((part) => part === "." || part === "..")) return null;
  return `${m[1]}/${m[2]}`;
}

/** A sensible project name from its link: the repo name, or the site's host. */
export function projectNameFromUrl(url: string): string {
  const repo = githubRepo(url);
  if (repo) return repo.split("/")[1];
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * The name to save for a project link: the typed name once it passes the content check, or one taken from the
 * link when nothing was typed. A name taken from the link that fails the check is dropped (null); the page then
 * shows the link itself.
 */
/** Whether a project name says anything: at least one letter or digit, so "-" or "..." doesn't count. */
export function hasProjectNameText(name: string): boolean {
  return /[\p{L}\p{N}]/u.test(name);
}

export function resolveProjectName(input: string, url: string): { name: string | null } | { error: string } {
  const typed = input.trim().slice(0, PROJECT_NAME_MAX_LENGTH);
  const invalid = validateProjectName(typed);
  if (hasProjectNameText(typed)) return invalid ? { error: invalid } : { name: typed };
  const derived = projectNameFromUrl(url);
  return { name: validateProjectName(derived) ? null : derived };
}

/** "github.com/owner/repo" style text for showing a link. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}
