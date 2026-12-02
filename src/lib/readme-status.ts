// Shared by server checks and the public status label. No database or network imports.
import { nameRule } from "./username-rules";

export const README_STATUSES = ["pending", "integrated", "not_integrated", "previously_integrated", "check_failed"] as const;
export type ReadmeStatus = typeof README_STATUSES[number];
export const README_LABELS: Record<ReadmeStatus, string> = {
  pending: "Not checked yet",
  integrated: "Integrated",
  not_integrated: "Not integrated",
  previously_integrated: "Previously integrated",
  check_failed: "Check failed",
};
export type ReadmeIntegration = {
  repo: string;
  status: ReadmeStatus;
  usernames: string[];
  checkedAt: number | null;
  lastIntegratedAt: number | null;
};

export type CreatorReadmeSummary = {
  status: "pending" | "integrated" | "not_integrated" | "check_failed";
  phase: "selected" | "recent";
  dueAt: number;
  completedAt: number | null;
  matchedRepo: string | null;
};

const HANDLE = "[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]";
const VALID_HANDLE = new RegExp(`^${HANDLE}$`);

/** Extract exact BuyMeATokens destinations from Markdown, HTML badges, walls and widget snippets. */
export function readmeUsernames(readme: string): string[] {
  const names = new Set<string>();
  const add = (name: string) => {
    name = name.toLowerCase();
    if (VALID_HANDLE.test(name) && !name.includes("--") && nameRule(name) !== "reserved") names.add(name);
  };
  for (const match of readme.matchAll(/https?:\/\/[^\s<>"'`)\]]+/gi)) {
    try {
      const url = new URL(match[0].replace(/&amp;/g, "&").replace(/[.,;]+$/, ""));
      if (!["buymeatokens.com", "www.buymeatokens.com"].includes(url.hostname.toLowerCase()) || url.username || url.password || url.port) continue;
      const path = decodeURIComponent(url.pathname);
      const name = /^\/(?:api\/(?:badge|wall)\/)?([^/]+)\/?$/.exec(path)?.[1];
      if (name) add(name);
    } catch { /* An invalid URL is not an integration. */ }
  }
  for (const tag of readme.matchAll(/<script\b[^>]*>/gi)) {
    const src = /\ssrc\s*=\s*["'](https?:\/\/[^"']+)["']/i.exec(tag[0])?.[1];
    const user = /\sdata-user\s*=\s*["']([^"']+)["']/i.exec(tag[0])?.[1];
    if (!src || !user) continue;
    try {
      const url = new URL(src);
      if (["buymeatokens.com", "www.buymeatokens.com"].includes(url.hostname) && url.pathname === "/widget.js" && !url.username && !url.password && !url.port) add(user);
    } catch { /* Invalid widget URL. */ }
  }
  return [...names].sort();
}
