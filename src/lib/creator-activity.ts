import { num, query, str } from "./db";
import { first, oneLine } from "./format";
import type { CreatorReadmeSummary } from "./readme-status";

/** What was copied from the dashboard: the button badge, a compact badge (pill or flat), or the supporter wall. */
export type BadgeCopyKind = "button" | "compact" | "wall";
export const REGISTRATIONS_PAGE_SIZE = 25;

export async function recordBadgeCopy(userId: string, style: BadgeCopyKind): Promise<void> {
  const now = Date.now();
  await query(
    `INSERT INTO badge_copy_stats (user_id, style, copy_count, first_copied_at, last_copied_at)
     VALUES (?, ?, 1, ?, ?)
     ON CONFLICT (user_id, style) DO UPDATE SET
       copy_count = badge_copy_stats.copy_count + 1,
       last_copied_at = excluded.last_copied_at`,
    [userId, style, now, now],
  );
}

export type Registration = {
  id: string;
  login: string | null;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  email: string | null;
  createdAt: number;
  badgeCopies: number;
  buttonCopies: number;
  compactCopies: number;
  wallCopies: number;
  lastCopiedAt: number | null;
  welcomeStatus: string | null;
  setupDoneAt: number | null;
  readmeCheck: CreatorReadmeSummary | null;
};

/** Creator pages whose stored Terms acceptance is missing or for another TERMS_VERSION (dev accounts left out). */
export async function creatorsWithoutConsent(version: string): Promise<number> {
  const rs = await query(
    `SELECT COUNT(*)::int AS n FROM users
     WHERE username IS NOT NULL AND auth_id LIKE 'github:%'
       AND (terms_version IS DISTINCT FROM ? OR terms_accepted_at IS NULL OR age_confirmed_at IS NULL)`,
    [version],
  );
  return num(rs.rows[0]?.n) ?? 0;
}

/** The steps between signing up and a page people find, and the creators who are missing each: what the list can show. */
const MISSING = {
  page: "u.username IS NULL",
  project: "u.username IS NOT NULL AND NULLIF(u.project_url, '') IS NULL",
  payment: "u.username IS NOT NULL AND u.stripe_key_enc IS NULL AND u.paypal_email IS NULL AND u.usdc_address IS NULL",
  // What the list calls "README: Not found": checked, and the badge isn't there. Unchecked and failed don't count.
  readme: "u.username IS NOT NULL AND r.status = 'not_integrated'",
};
export type MissingStep = keyof typeof MISSING;
export const MISSING_STEPS = Object.keys(MISSING) as MissingStep[];

const SORT = {
  newest: "u.created_at DESC, u.id DESC",
  oldest: "u.created_at ASC, u.id ASC",
  copies: "COALESCE(b.copies, 0) DESC, u.created_at DESC, u.id DESC",
};
export type RegistrationSort = keyof typeof SORT;

export type RegistrationFilters = { q: string; missing: MissingStep | ""; sort: RegistrationSort };
export const ALL_REGISTRATIONS: RegistrationFilters = { q: "", missing: "", sort: "newest" };
export const REGISTRATION_QUERY_MAX = 60;

/** Query-string values to filters; anything unknown is dropped. A pasted link, "@ada" and "/ada" all mean "ada". */
export function registrationFilters(params: Record<string, string | string[] | undefined>): RegistrationFilters {
  const typed = Array.from(oneLine(first(params.q) ?? "", 1000)).slice(0, REGISTRATION_QUERY_MAX).join("");
  const link = /^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/([^/?#\s]+)/i.exec(typed);
  const missing = first(params.missing) ?? "";
  const sort = first(params.sort) ?? "";
  return {
    q: (link ? link[1] : typed.replace(/^[@/]+/, "")).trim(),
    missing: Object.hasOwn(MISSING, missing) ? (missing as MissingStep) : "",
    sort: Object.hasOwn(SORT, sort) ? (sort as RegistrationSort) : "newest",
  };
}

/**
 * The totals, and one page of registrations. Internal data access; callers must check admin access before requesting
 * private user data. The search doesn't look at emails: it is part of the page's address, and so ends up in the
 * browser's history and the host's request logs.
 */
export async function registrationOverview(requestedPage = 1, filters: RegistrationFilters = ALL_REGISTRATIONS) {
  const summary = await query(`
    SELECT COUNT(*) AS registrations,${MISSING_STEPS.map((step) => `
      COUNT(*) FILTER (WHERE ${MISSING[step]}) AS missing_${step},`).join("")}
      COUNT(*) FILTER (WHERE u.username IS NOT NULL) AS creator_pages,
      COUNT(*) FILTER (WHERE b.copies > 0) AS badge_creators,
      COALESCE(SUM(b.copies), 0) AS badge_copies
    FROM users u
    LEFT JOIN (
      SELECT user_id, SUM(copy_count) AS copies FROM badge_copy_stats GROUP BY user_id
    ) b ON b.user_id = u.id
    LEFT JOIN creator_readme_checks r ON r.user_id = u.id
    WHERE u.auth_id LIKE 'github:%'`);
  const row = summary.rows[0];
  const stats = {
    registrations: num(row?.registrations) ?? 0,
    creatorPages: num(row?.creator_pages) ?? 0,
    badgeCreators: num(row?.badge_creators) ?? 0,
    badgeCopies: num(row?.badge_copies) ?? 0,
  };
  const missing = Object.fromEntries(MISSING_STEPS.map((step) => [step, num(row?.[`missing_${step}`]) ?? 0])) as Record<MissingStep, number>;

  const where = ["u.auth_id LIKE 'github:%'"];
  const args: string[] = [];
  if (filters.missing) where.push(MISSING[filters.missing]);
  if (filters.q) {
    where.push("(u.display_name ILIKE ? OR u.login ILIKE ? OR u.username ILIKE ?)");
    const like = `%${filters.q.replace(/[\\%_]/g, "\\$&")}%`;
    args.push(like, like, like);
  }
  const total = where.length === 1 ? stats.registrations : num((await query(
    `SELECT COUNT(*) AS n FROM users u LEFT JOIN creator_readme_checks r ON r.user_id = u.id WHERE ${where.join(" AND ")}`,
    args,
  )).rows[0]?.n) ?? 0;
  const pages = Math.max(1, Math.ceil(total / REGISTRATIONS_PAGE_SIZE));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(pages, Math.max(1, requestedPage)) : 1;
  const result = await query(
    `SELECT u.id, u.login, u.username, u.display_name, u.avatar_url, u.email, u.created_at,
       COALESCE(b.copies, 0) AS badge_copies,
       COALESCE(b.button_copies, 0) AS button_copies,
       COALESCE(b.compact_copies, 0) AS compact_copies,
       COALESCE(b.wall_copies, 0) AS wall_copies,
       b.last_copied_at, e.status AS welcome_status, u.setup_done_at,
       r.status AS readme_status, r.phase AS readme_phase, r.due_at AS readme_due_at,
       r.completed_at AS readme_completed_at, r.matched_repo
     FROM users u
     LEFT JOIN (
       SELECT user_id, SUM(copy_count) AS copies,
         SUM(copy_count) FILTER (WHERE style = 'button') AS button_copies,
         SUM(copy_count) FILTER (WHERE style = 'compact') AS compact_copies,
         SUM(copy_count) FILTER (WHERE style = 'wall') AS wall_copies,
         MAX(last_copied_at) AS last_copied_at
       FROM badge_copy_stats GROUP BY user_id
     ) b ON b.user_id = u.id
     LEFT JOIN creator_email_deliveries e ON e.user_id = u.id AND e.template = 'creator-welcome-v2'
     LEFT JOIN creator_readme_checks r ON r.user_id = u.id
     WHERE ${where.join(" AND ")}
     ORDER BY ${SORT[filters.sort]} LIMIT ? OFFSET ?`,
    [...args, REGISTRATIONS_PAGE_SIZE, (page - 1) * REGISTRATIONS_PAGE_SIZE],
  );
  const registrations: Registration[] = result.rows.map((r) => ({
    id: String(r.id), login: str(r.login), username: str(r.username), displayName: String(r.display_name),
    avatarUrl: str(r.avatar_url), email: str(r.email), createdAt: num(r.created_at) ?? 0,
    badgeCopies: num(r.badge_copies) ?? 0, buttonCopies: num(r.button_copies) ?? 0,
    compactCopies: num(r.compact_copies) ?? 0, wallCopies: num(r.wall_copies) ?? 0, lastCopiedAt: num(r.last_copied_at),
    welcomeStatus: str(r.welcome_status),
    setupDoneAt: num(r.setup_done_at),
    readmeCheck: r.readme_status ? { status: r.readme_status as CreatorReadmeSummary["status"], phase: r.readme_phase as CreatorReadmeSummary["phase"],
      dueAt: num(r.readme_due_at) ?? 0, completedAt: num(r.readme_completed_at), matchedRepo: str(r.matched_repo) } : null,
  }));
  return { stats, missing, registrations, total, page, pages };
}
