import { isUniqueViolation, num, query, str, type Arg, type Row } from "./db";
import { newId } from "./crypto";
import { earlyAccessOpen } from "./config";
import { SETUP_STEPS } from "./setup";
import { validateProjectName, type GoalPeriod } from "./profile";
import { parseSocials, type Socials } from "./socials";

export type StripeMode = "test" | "live";
export type AccessStatus = "pending" | "approved" | "rejected";

export type User = {
  id: string;
  authId: string;
  login: string | null;
  email: string | null;
  username: string | null;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  stripeKeyEnc: string | null;
  stripeMode: StripeMode | null;
  usdcAddress: string | null;
  paypalEmail: string | null;
  accessStatus: AccessStatus | null;
  lifetimeFreeGrantedAt: number | null;
  projectUrl: string | null;
  projectName: string | null;
  tokenUse: string;
  thankYou: string;
  /** In millions of tokens; null when the creator has no goal. */
  goalUnits: number | null;
  goalStartedAt: number | null;
  goalPeriod: GoalPeriod;
  socials: Socials;
  /** Guided setup steps finished (see src/lib/setup.ts). */
  setupProgress: number;
  setupDoneAt: number | null;
  /** When the creator ticked the Terms/Privacy and tax acknowledgement (Unix ms, UTC), and which version. */
  termsAcceptedAt: number | null;
  termsVersion: string | null;
  /** When the creator confirmed they are at least 18 (Unix ms, UTC). */
  ageConfirmedAt: number | null;
  /** Whether the creator gets an email for each confirmed payment (src/lib/support-emails.ts). */
  supportEmails: boolean;
  /** The creator's Discord webhook URL, encrypted (src/lib/discord-notifications.ts). Never send it to the browser. */
  discordWebhookEnc: string | null;
  /** When it was connected (Unix ms); only support paid after this is announced. */
  discordConnectedAt: number | null;
  /** When Discord said the webhook no longer exists and we disconnected it. */
  discordFailedAt: number | null;
  /** Whether a stream alerts URL is active (src/lib/stream-alerts.ts). Only its hash is stored. */
  alertsEnabled: boolean;
  /** When the creator listed their project in the directory (Unix ms), or null (src/lib/directory.ts). */
  listedAt: number | null;
  projectCategory: string | null;
  projectLanguage: string | null;
  /** Whether the creator's project is listed on the public leaderboard (src/lib/leaderboard.ts). On for new pages. */
  leaderboardOptIn: boolean;
  /** When the creator last changed their page address (Unix ms), or null (see changeUsername). */
  usernameChangedAt: number | null;
  createdAt: number;
};

export type Creator = User & { username: string };

function mapUser(r: Row): User {
  const mode = str(r.stripe_mode);
  return {
    id: String(r.id),
    authId: String(r.auth_id),
    login: str(r.login),
    email: str(r.email),
    username: str(r.username),
    displayName: str(r.display_name) ?? "",
    bio: str(r.bio) ?? "",
    avatarUrl: str(r.avatar_url),
    stripeKeyEnc: str(r.stripe_key_enc),
    stripeMode: mode === "test" || mode === "live" ? mode : null,
    usdcAddress: str(r.usdc_address),
    paypalEmail: str(r.paypal_email),
    accessStatus: ((s) => (s === "pending" || s === "approved" || s === "rejected" ? s : null))(str(r.access_status)),
    lifetimeFreeGrantedAt: num(r.lifetime_free_granted_at),
    projectUrl: str(r.project_url),
    projectName: str(r.project_name),
    tokenUse: str(r.token_use) ?? "",
    thankYou: str(r.thank_you) ?? "",
    goalUnits: num(r.goal_units),
    goalStartedAt: num(r.goal_started_at),
    goalPeriod: r.goal_period === "monthly" ? "monthly" : "one-time",
    socials: parseSocials(r.socials),
    setupProgress: num(r.setup_progress) ?? 0,
    setupDoneAt: num(r.setup_done_at),
    termsAcceptedAt: num(r.terms_accepted_at),
    termsVersion: str(r.terms_version),
    ageConfirmedAt: num(r.age_confirmed_at),
    supportEmails: r.support_emails !== false,
    discordWebhookEnc: str(r.discord_webhook_enc),
    discordConnectedAt: num(r.discord_connected_at),
    discordFailedAt: num(r.discord_failed_at),
    alertsEnabled: Boolean(str(r.alerts_token_hash)),
    listedAt: num(r.listed_at),
    projectCategory: str(r.project_category),
    projectLanguage: str(r.project_language),
    leaderboardOptIn: r.leaderboard_opt_in === true,
    usernameChangedAt: num(r.username_changed_at),
    createdAt: num(r.created_at) ?? 0,
  };
}

async function findOne(sql: string, args: Arg[]): Promise<User | null> {
  const rs = await query(sql, args);
  return rs.rows[0] ? mapUser(rs.rows[0]) : null;
}

async function run(sql: string, args: Arg[]): Promise<number> {
  const rs = await query(sql, args);
  return rs.rowsAffected;
}

export function getUserById(id: string) {
  return findOne("SELECT * FROM users WHERE id = ?", [id]);
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** A creator can change their page address once every this many days. */
export const USERNAME_CHANGE_COOLDOWN_DAYS = 90;
export const USERNAME_CHANGE_COOLDOWN_MS = USERNAME_CHANGE_COOLDOWN_DAYS * DAY_MS;
/** For this many days after a change the old handle still leads to its creator. After that anyone can take it. */
export const USERNAME_REDIRECT_DAYS = 10;
export const USERNAME_REDIRECT_MS = USERNAME_REDIRECT_DAYS * DAY_MS;

/**
 * Finds a creator by their current handle, or by a handle they left in the last 10 days (see changeUsername). The
 * current one wins.
 */
export function getUserByUsername(username: string, now = Date.now()) {
  const name = username.toLowerCase();
  return findOne(
    `SELECT * FROM users
     WHERE username = ? OR id = (SELECT user_id FROM username_redirects WHERE old_username = ? AND created_at > ?)
     ORDER BY (username = ?) DESC LIMIT 1`,
    [name, name, now - USERNAME_REDIRECT_MS, name],
  );
}

/** Until when a handle the creator left at `changedAt` still leads to them, or null once it's free. */
export function oldHandleRedirectsUntil(changedAt: number | null, now = Date.now()): number | null {
  if (changedAt === null) return null;
  const until = changedAt + USERNAME_REDIRECT_MS;
  return until > now ? until : null;
}

/** When the creator may change their page address again, or null if they may now. */
export function nextUsernameChangeAt(user: Pick<User, "usernameChangedAt">, now = Date.now()): number | null {
  if (user.usernameChangedAt === null) return null;
  const next = user.usernameChangedAt + USERNAME_CHANGE_COOLDOWN_MS;
  return next > now ? next : null;
}

/**
 * Moves the creator's page to a new handle in one statement. For 10 days the old handle still leads to them, then
 * anyone can take it. Refused (null) when the new handle is someone else's current handle or one they left in the
 * last 10 days, or the last change was under 90 days ago. Returns the old handle on success.
 *
 * username_redirects keeps one row per handle: whoever left it last. A handle that was freed and taken again gets
 * its row overwritten when its new owner leaves it in turn.
 */
export async function changeUsername(id: string, username: string, now = Date.now()): Promise<string | null> {
  try {
    const rs = await query(
      `WITH me AS (
         SELECT id, username AS old FROM users
         WHERE id = ? AND username IS NOT NULL AND username <> ?
           AND (username_changed_at IS NULL OR username_changed_at <= ?)
           AND NOT EXISTS (
             SELECT 1 FROM username_redirects WHERE old_username = ? AND user_id <> ? AND created_at > ?
           )
         FOR UPDATE
       ),
       moved AS (
         UPDATE users u SET username = ?, username_changed_at = ? FROM me WHERE u.id = me.id RETURNING me.old
       ),
       logged AS (
         INSERT INTO username_redirects (old_username, user_id, created_at)
         SELECT old, ?, ? FROM moved
         ON CONFLICT (old_username) DO UPDATE SET user_id = EXCLUDED.user_id, created_at = EXCLUDED.created_at
       )
       SELECT old FROM moved`,
      [id, username, now - USERNAME_CHANGE_COOLDOWN_MS, username, id, now - USERNAME_REDIRECT_MS, username, now, id, now],
    );
    return str(rs.rows[0]?.old);
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

/** Creates the user on first login, refreshes profile basics afterwards. */
export async function upsertAuthUser(input: {
  authId: string;
  login: string | null;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
}): Promise<User & { newlyCreated: boolean }> {
  const inserted = await run(
    `INSERT INTO users (id, auth_id, login, email, display_name, avatar_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(auth_id) DO NOTHING`,
    [
      newId(),
      input.authId,
      input.login,
      input.email,
      input.name || input.login || "",
      input.avatarUrl,
      Date.now(),
    ],
  );
  if (!inserted) {
    await run(
      `UPDATE users SET login = ?,
         avatar_url = CASE WHEN avatar_uploaded_at IS NULL THEN COALESCE(?, avatar_url) ELSE avatar_url END,
         email = COALESCE(?, email)
       WHERE auth_id = ?`,
      [input.login, input.avatarUrl, input.email, input.authId],
    );
  }
  const user = await findOne("SELECT * FROM users WHERE auth_id = ?", [input.authId]);
  if (!user) throw new Error("Failed to load user after login");
  return { ...user, newlyCreated: inserted > 0 };
}

/** The two boxes a creator ticks before their page exists: Terms/Privacy with the tax note, and age. */
export type Consent = { version: string; acceptedAt: number };

/**
 * Returns false if the username is already taken. Claiming the name finishes the first setup step and records
 * the creator's consent in the same update, so a page never exists without it.
 *
 * A new page starts on the leaderboard and in the directory; the creator can turn either off. Both are set only here,
 * where the page is created with the consent joining a public list needs (setDirectoryAction), so pages that already
 * exist keep whatever they chose. The usual rules still decide who actually shows (leaderboard.ts, directory.ts).
 */
export async function claimUsername(id: string, username: string, displayName: string, consent: Consent): Promise<boolean> {
  try {
    const changed = await run(
      `UPDATE users SET username = ?, display_name = ?,
       lifetime_free_granted_at = COALESCE(lifetime_free_granted_at, ?),
       setup_progress = GREATEST(setup_progress, 1),
       terms_accepted_at = ?, terms_version = ?, age_confirmed_at = ?,
       leaderboard_opt_in = true, listed_at = COALESCE(listed_at, ?::bigint)
       WHERE id = ? AND username IS NULL
         AND NOT EXISTS (SELECT 1 FROM username_redirects WHERE old_username = ? AND created_at > ?)`,
      [
        username,
        displayName,
        earlyAccessOpen() ? Date.now() : null,
        consent.acceptedAt,
        consent.version,
        consent.acceptedAt,
        Date.now(),
        id,
        username,
        Date.now() - USERNAME_REDIRECT_MS,
      ],
    );
    return changed > 0;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

/** Stores a creator's acceptance of the current Terms and their age confirmation. */
export async function recordConsent(id: string, consent: Consent) {
  await run("UPDATE users SET terms_accepted_at = ?, terms_version = ?, age_confirmed_at = ? WHERE id = ?", [
    consent.acceptedAt,
    consent.version,
    consent.acceptedAt,
    id,
  ]);
}

/**
 * Records that the first `finished` setup steps are done. Progress never goes backwards, so revisiting an
 * earlier step keeps the creator's place. Finishing the last step marks the setup done.
 */
export async function advanceSetup(id: string, finished: number) {
  const total = SETUP_STEPS.length;
  const steps = Math.min(total, Math.max(0, Math.floor(finished)));
  await run(
    `UPDATE users SET setup_progress = GREATEST(setup_progress, ?::int),
     setup_done_at = CASE WHEN ?::int >= ?::int THEN COALESCE(setup_done_at, ?::bigint) ELSE setup_done_at END
     WHERE id = ?`,
    [steps, steps, total, Date.now(), id],
  );
}

export async function setDisplayName(id: string, displayName: string) {
  await run("UPDATE users SET display_name = ? WHERE id = ?", [displayName, id]);
}

// Last line of defence: the forms check names and give a message; this stops any other caller.
function assertProjectName(name: string | null | undefined) {
  if (name && validateProjectName(name)) throw new Error("Project name not allowed");
}

export async function setProject(id: string, projectUrl: string | null, projectName: string | null) {
  assertProjectName(projectName);
  await run("UPDATE users SET project_url = ?, project_name = ? WHERE id = ?", [projectUrl, projectName, id]);
}

export async function setBio(id: string, bio: string) {
  await run("UPDATE users SET bio = ? WHERE id = ?", [bio, id]);
}

export async function setTokenUse(id: string, tokenUse: string) {
  await run("UPDATE users SET token_use = ? WHERE id = ?", [tokenUse, id]);
}

export async function setThankYou(id: string, thankYou: string) {
  await run("UPDATE users SET thank_you = ? WHERE id = ?", [thankYou, id]);
}

// Progress toward a goal counts from when it was first set. Changing the number keeps that start;
// removing the goal clears it, so a new goal starts from zero.
// A new goal starts counting now, and so does a monthly goal switched back to one-time: otherwise support from
// long before ("since the day you set it") would count again. Right-hand columns are the row before the update.
const GOAL_SET = `goal_units = ?::int, goal_period = COALESCE(?::text, goal_period),
  goal_started_at = CASE WHEN ?::int IS NULL THEN NULL WHEN goal_units IS NULL THEN ?::bigint
    WHEN goal_period = 'monthly' AND ?::text = 'one-time' THEN ?::bigint ELSE goal_started_at END`;
const goalArgs = (units: number | null, period: GoalPeriod | undefined, now = Date.now()) => [units, period ?? null, units, now, period ?? null, now];

export async function setGoal(id: string, goalUnits: number | null, period?: GoalPeriod) {
  await run(`UPDATE users SET ${GOAL_SET} WHERE id = ?`, [...goalArgs(goalUnits, period), id]);
}

export async function setSocials(id: string, socials: Socials) {
  await run("UPDATE users SET socials = ? WHERE id = ?", [JSON.stringify(socials), id]);
}

export type ProfileUpdate = {
  displayName?: string;
  bio?: string;
  projectUrl?: string | null;
  projectName?: string | null;
  tokenUse?: string;
  thankYou?: string;
  goalUnits?: number | null;
  goalPeriod?: GoalPeriod;
  socials?: Socials;
};

/** Each row on the settings page saves its own fields. Fields left out keep their current value. */
export async function updateProfile(id: string, profile: ProfileUpdate) {
  const sets: string[] = [];
  const args: Arg[] = [];
  if (profile.displayName !== undefined) {
    sets.push("display_name = ?");
    args.push(profile.displayName);
  }
  if (profile.bio !== undefined) {
    sets.push("bio = ?");
    args.push(profile.bio);
  }
  if (profile.projectUrl !== undefined) {
    assertProjectName(profile.projectName);
    sets.push("project_url = ?", "project_name = ?");
    args.push(profile.projectUrl, profile.projectName ?? null);
  }
  if (profile.tokenUse !== undefined) {
    sets.push("token_use = ?");
    args.push(profile.tokenUse);
  }
  if (profile.thankYou !== undefined) {
    sets.push("thank_you = ?");
    args.push(profile.thankYou);
  }
  if (profile.goalUnits !== undefined) {
    sets.push(GOAL_SET);
    args.push(...goalArgs(profile.goalUnits, profile.goalPeriod));
  }
  if (profile.socials !== undefined) {
    sets.push("socials = ?");
    args.push(JSON.stringify(profile.socials));
  }
  if (!sets.length) return;
  await run(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, [...args, id]);
}

export async function setStripeKey(id: string, encryptedKey: string | null, mode: StripeMode | null) {
  await run("UPDATE users SET stripe_key_enc = ?, stripe_mode = ? WHERE id = ?", [encryptedKey, mode, id]);
}

export async function setUsdcAddress(id: string, address: string | null) {
  await run("UPDATE users SET usdc_address = ? WHERE id = ?", [address, id]);
}

export async function setSupportEmails(id: string, on: boolean) {
  await run("UPDATE users SET support_emails = (?::int = 1) WHERE id = ?", [on ? 1 : 0, id]);
}

/**
 * Connects (or replaces) the Discord webhook, or disconnects it with null. Clears the "stopped working" notice.
 * Replacing a connected webhook keeps the connect time, so support still waiting goes to the new channel; a fresh
 * connect (or one after a disconnect) only announces what comes after it.
 */
export async function setDiscordWebhook(id: string, encrypted: string | null, now = Date.now()) {
  await run(
    `UPDATE users SET discord_webhook_enc = ?::text,
       discord_connected_at = CASE WHEN ?::text IS NULL THEN NULL ELSE COALESCE(discord_connected_at, ?::bigint) END,
       discord_failed_at = NULL WHERE id = ?`,
    [encrypted, encrypted, now, id],
  );
}

export async function setLeaderboardOptIn(id: string, on: boolean) {
  await run("UPDATE users SET leaderboard_opt_in = (?::int = 1) WHERE id = ?", [on ? 1 : 0, id]);
}

export async function setAccessStatus(id: string, status: AccessStatus) {
  await run("UPDATE users SET access_status = ? WHERE id = ?", [status, id]);
}

export async function setPaypalEmail(id: string, email: string | null) {
  await run("UPDATE users SET paypal_email = ? WHERE id = ?", [email, id]);
}

/** True when the creator can take at least one kind of payment. */
export function hasPaymentMethod(user: Pick<User, "stripeKeyEnc" | "usdcAddress" | "paypalEmail">): boolean {
  return Boolean(user.stripeKeyEnc || user.usdcAddress || user.paypalEmail);
}

/** True when real money can arrive: PayPal, USDC or a live Stripe key. A Stripe test key alone is not enough. */
export function hasLivePaymentMethod(user: Pick<User, "stripeKeyEnc" | "stripeMode" | "usdcAddress" | "paypalEmail">): boolean {
  return Boolean(user.usdcAddress || user.paypalEmail || (user.stripeKeyEnc && user.stripeMode !== "test"));
}
