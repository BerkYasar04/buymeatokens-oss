// Discord roles for the community server, from one button: the Creator role for anyone with a buymeatokens account and
// the Contributor role for anyone with a merged pull request on the source repo. One GitHub sign-in checks both.
//
// The site answers the role message itself. Discord posts every button click to /api/discord/interactions, which
// answers with a private link to /api/discord/verify. That sends the person through GitHub with the site's own OAuth
// app; GitHub returns to the login callback, which hands Discord states to finishDiscordVerification. The person lands
// on /discord/roles with the outcome.
//
// The Discord member travels in a signed ticket and the browser holds a PKCE verifier in a cookie. The only thing
// stored is the private reply's token, so the reply can be deleted 10 seconds after its link is opened.

import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { appUrl, githubConfigured, isProduction, SOURCE_REPO } from "./config";
import { decrypt, encrypt, randomToken, safeEqual, sign } from "./crypto";
import { query } from "./db";
import { logError } from "./redact";
import { reportError } from "./ops";

export const DISCORD_GUILD_ID = "1575540719676817499";
/** The channel with the role message; "Back to Discord" links go here. The button works in any channel of the server. */
export const DISCORD_ROLE_CHANNEL_ID = "1578252118987382865";
export const DISCORD_ROLE_CHANNEL_URL = `https://discord.com/channels/${DISCORD_GUILD_ID}/${DISCORD_ROLE_CHANNEL_ID}`;

export type Role = "creator" | "contributor";
const ROLE_IDS: Record<Role, string> = { creator: "1575546296834724090", contributor: "1575546392821112872" };

/** The role message's button. The two older buttons (one per role) still work and check both roles too. */
export const ROLE_BUTTON = "bmt_roles";
const BUTTONS = new Set([ROLE_BUTTON, "bmt_verify", "bmt_verify_creator"]);

/** Where a verification ends. Each one is a state of /discord/roles. */
export type RoleResult = "both" | "creator" | "contributor" | "none" | "canceled" | "expired" | "unavailable" | "failed";

/** A ticket or state is good for ten minutes, long enough to sign in to GitHub. */
export const VERIFY_TTL_MS = 10 * 60_000;
/** How long after its link is opened the private reply in Discord disappears. */
export const REPLY_DELETE_DELAY_MS = 10_000;
/** Discord expires interaction tokens after 15 minutes. */
const REPLY_TOKEN_TTL_MS = 15 * 60_000;
/** Discord rejects a request whose timestamp is older than this, and so do we. */
const SIGNATURE_WINDOW_SEC = 5 * 60;
const MAX_BODY_BYTES = 64 * 1024;
const TIMEOUT_MS = 5000;
/** GitHub returns to the login callback; a state with this prefix belongs to Discord verification instead. */
const STATE_PREFIX = "discord.";
export const CALLBACK_PATH = "/api/auth/github/callback";
const NONCE_COOKIE = "bmt_discord_roles";
const DISCORD_API = "https://discord.com/api/v10";

/** The bot token and the app's public key, on top of GitHub login. Without them the button says "unavailable". */
export function discordRolesConfigured(): boolean {
  return Boolean(process.env.DISCORD_BOT_TOKEN && discordPublicKey() && githubConfigured());
}

function discordPublicKey(): string | null {
  const key = process.env.DISCORD_PUBLIC_KEY?.trim() ?? "";
  return /^[0-9a-f]{64}$/i.test(key) ? key : null;
}

export function resultUrl(result: RoleResult): string {
  return `${appUrl()}/discord/roles?result=${result}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Signed tickets and states. HMAC with the session secret, under a prefix no session cookie can carry.

/** `reply` names the stored token of the private reply that carried this ticket's link. */
type Ticket = { kind: "ticket"; user: string; reply?: string; exp: number };
type State = { kind: "state"; ticket: Ticket; challenge: string; exp: number };

class Expired extends Error {}

function seal(data: Ticket | State): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(`discord-roles:${payload}`)}`;
}

function unseal<T extends Ticket | State>(value: string | null, kind: T["kind"], now = Date.now()): T {
  const [payload, signature, extra] = (value ?? "").split(".");
  if (!payload || !signature || extra !== undefined || !safeEqual(signature, sign(`discord-roles:${payload}`))) {
    throw new Error("Invalid Discord verification token");
  }
  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as T;
  if (data.kind !== kind || typeof data.exp !== "number") throw new Error("Invalid Discord verification token");
  if (now >= data.exp) throw new Expired("Discord verification link expired");
  return data;
}

export function isDiscordState(state: string | null): boolean {
  return Boolean(state?.startsWith(STATE_PREFIX));
}

// ---------------------------------------------------------------------------------------------------------------
// The private reply: kept so it can be deleted once it has done its job. Purely cosmetic, so failures are only logged.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function saveReply(id: string, applicationId: string, token: string, now: number): Promise<void> {
  try {
    await query("DELETE FROM discord_replies WHERE created_at < ?", [now - REPLY_TOKEN_TTL_MS]);
    await query("INSERT INTO discord_replies (id, application_id, token, created_at) VALUES (?, ?, ?, ?)", [
      id,
      applicationId,
      encrypt(token),
      now,
    ]);
  } catch (error) {
    logError("[discord roles] reply not saved:", error);
  }
}

/** Deletes the private reply. Taking the row first means a link opened twice deletes once. */
async function deleteReply(id: string): Promise<void> {
  try {
    const { rows } = await query("DELETE FROM discord_replies WHERE id = ? RETURNING application_id, token", [id]);
    const row = rows[0];
    if (!row) return;
    const res = await fetch(`${DISCORD_API}/webhooks/${row.application_id}/${decrypt(String(row.token))}/messages/@original`, {
      method: "DELETE",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 404: the person already dismissed it.
    if (!res.ok && res.status !== 404) throw new Error(`Discord reply delete returned HTTP ${res.status}`);
  } catch (error) {
    logError("[discord roles] reply not deleted:", error);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The interactions endpoint.

/** Discord signs timestamp + body with Ed25519; anything else, or anything older than five minutes, is refused. */
export function verifyDiscordSignature(
  body: string,
  signature: string | null,
  timestamp: string | null,
  publicKey: string,
  nowSec = Date.now() / 1000,
): boolean {
  if (!signature || !timestamp || !/^[0-9a-f]{128}$/i.test(signature) || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSec - Number(timestamp)) > SIGNATURE_WINDOW_SEC) return false;
  try {
    const key = createPublicKey({ key: Buffer.from(`302a300506032b6570032100${publicKey}`, "hex"), format: "der", type: "spki" });
    return verify(null, Buffer.from(timestamp + body), key, Buffer.from(signature, "hex"));
  } catch {
    return false;
  }
}

type Interaction = {
  type?: number;
  application_id?: string;
  token?: string;
  guild_id?: string;
  channel_id?: string;
  channel?: { id?: string };
  member?: { user?: { id?: string } };
  data?: { custom_id?: string };
};

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** POST /api/discord/interactions. Answers before calling anyone, well inside Discord's three seconds. */
export async function handleInteraction(req: Request, now = Date.now()): Promise<Response> {
  const publicKey = discordPublicKey();
  if (!publicKey) return json({ error: "Discord interactions are not configured" }, 503);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "Request too large" }, 413);
  const body = await req.text();
  if (Buffer.byteLength(body) > MAX_BODY_BYTES) return json({ error: "Request too large" }, 413);
  const signature = req.headers.get("x-signature-ed25519");
  const timestamp = req.headers.get("x-signature-timestamp");
  if (!verifyDiscordSignature(body, signature, timestamp, publicKey, now / 1000)) {
    return json({ error: "Invalid request signature" }, 401);
  }

  let event: Interaction;
  try {
    event = JSON.parse(body) as Interaction;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (event.type === 1) return json({ type: 1 });

  const user = event.member?.user?.id;
  if (
    event.type !== 3 ||
    !BUTTONS.has(event.data?.custom_id ?? "") ||
    event.guild_id !== DISCORD_GUILD_ID ||
    !user ||
    !/^\d{15,25}$/.test(user)
  ) {
    return json({ error: "Unknown interaction" }, 400);
  }

  // Ephemeral: only the person who clicked sees the reply and its link.
  if (!discordRolesConfigured()) {
    return json({ type: 4, data: { flags: 64, content: "Verification is temporarily unavailable. Please try again later." } });
  }

  // The reply's token is saved after answering, so the database never delays the answer.
  const { application_id: applicationId, token } = event;
  let reply: string | undefined;
  if (applicationId && /^\d{15,25}$/.test(applicationId) && token && /^[\w.-]{20,1000}$/.test(token)) {
    const id = randomToken(12);
    reply = id;
    after(() => saveReply(id, applicationId, token, now));
  }

  const url = new URL("/api/discord/verify", appUrl());
  url.searchParams.set("ticket", seal({ kind: "ticket", user, reply, exp: now + VERIFY_TTL_MS }));
  return json({
    type: 4,
    data: {
      flags: 64,
      content:
        "Sign in with GitHub and we'll check both roles at once: **Creator** if you have a buymeatokens page, " +
        "**Contributor** if you have a merged pull request.",
      components: [{ type: 1, components: [{ type: 2, style: 5, label: "Verify with GitHub", url: url.href }] }],
    },
  });
}

// ---------------------------------------------------------------------------------------------------------------
// GitHub sign-in.

const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url");

/** GET /api/discord/verify?ticket=… Sends the person to GitHub with a PKCE challenge bound to this browser. */
export function startDiscordVerification(req: NextRequest, now = Date.now()): NextResponse {
  if (!discordRolesConfigured()) return NextResponse.redirect(resultUrl("unavailable"));
  let ticket: Ticket;
  try {
    ticket = unseal<Ticket>(req.nextUrl.searchParams.get("ticket"), "ticket", now);
  } catch (error) {
    return NextResponse.redirect(resultUrl(error instanceof Expired ? "expired" : "failed"));
  }

  // The link has been used: the reply in Discord goes 10 seconds later.
  const reply = ticket.reply;
  if (reply) {
    after(async () => {
      await sleep(REPLY_DELETE_DELAY_MS);
      await deleteReply(reply);
    });
  }

  const verifier = randomBytes(32).toString("base64url");
  const challenge = sha256(verifier);
  const github = new URL("https://github.com/login/oauth/authorize");
  github.searchParams.set("client_id", process.env.GITHUB_CLIENT_ID!);
  github.searchParams.set("redirect_uri", `${appUrl()}${CALLBACK_PATH}`);
  // No scope: public profile and public pull requests are all this needs. Someone who already signed in to
  // buymeatokens has authorized the app, so GitHub sends them straight back.
  github.searchParams.set("state", STATE_PREFIX + seal({ kind: "state", ticket, challenge, exp: now + VERIFY_TTL_MS }));
  github.searchParams.set("code_challenge", challenge);
  github.searchParams.set("code_challenge_method", "S256");

  const res = NextResponse.redirect(github);
  res.cookies.set(NONCE_COOKIE, verifier, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: CALLBACK_PATH,
    maxAge: VERIFY_TTL_MS / 1000,
  });
  return res;
}

async function githubApi<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "buymeatokens" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GitHub ${path.split("?")[0]} returned HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function hasAccount(githubId: number): Promise<boolean> {
  const { rows } = await query("SELECT 1 FROM users WHERE auth_id = ? LIMIT 1", [`github:${githubId}`]);
  return rows.length > 0;
}

async function hasMergedPullRequest(token: string, user: { id: number; login: string }): Promise<boolean> {
  const q = new URLSearchParams({ q: `repo:${SOURCE_REPO} is:pr is:merged author:${user.login}`, per_page: "1" });
  const result = await githubApi<{
    incomplete_results?: boolean;
    items?: { user?: { id?: number }; pull_request?: { merged_at?: string | null } }[];
  }>(`/search/issues?${q}`, token);
  if (result.items?.some((item) => item.user?.id === user.id && item.pull_request?.merged_at)) return true;
  if (result.incomplete_results) throw new Error("GitHub returned incomplete search results");
  return false;
}

async function grantRole(member: string, role: Role): Promise<void> {
  const res = await fetch(`${DISCORD_API}/guilds/${DISCORD_GUILD_ID}/members/${member}/roles/${ROLE_IDS[role]}`, {
    method: "PUT",
    headers: {
      Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`,
      "X-Audit-Log-Reason": role === "creator" ? "Verified buymeatokens account" : "Verified merged pull request",
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as { code?: unknown } | null;
    const code = Number.isInteger(error?.code) ? ` (code ${error!.code})` : "";
    throw new Error(`Discord role grant returned HTTP ${res.status}${code}`);
  }
}

/** The login callback, for a state where isDiscordState is true. Grants every role that applies, then shows them. */
export async function finishDiscordVerification(req: NextRequest, now = Date.now()): Promise<NextResponse> {
  const params = req.nextUrl.searchParams;
  let state: State;
  try {
    state = unseal<State>((params.get("state") ?? "").slice(STATE_PREFIX.length), "state", now);
  } catch (error) {
    if (!(error instanceof Expired)) logError("[discord roles]", error);
    return NextResponse.redirect(resultUrl(error instanceof Expired ? "expired" : "failed"));
  }

  const done = (result: RoleResult) => {
    const res = NextResponse.redirect(resultUrl(result));
    res.cookies.set(NONCE_COOKIE, "", { httpOnly: true, secure: isProduction(), sameSite: "lax", path: CALLBACK_PATH, maxAge: 0 });
    return res;
  };

  const verifier = req.cookies.get(NONCE_COOKIE)?.value;
  // A different browser than the one that started, or a replayed link.
  if (!verifier || !safeEqual(state.challenge, sha256(verifier))) return done("failed");
  const code = params.get("code");
  if (!code) return done("canceled");
  if (!discordRolesConfigured()) return done("unavailable");

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: `${appUrl()}${CALLBACK_PATH}`,
        code_verifier: verifier,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { access_token: token } = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
    // An expired or reused code. Starting again from Discord fixes it.
    if (!token) return done("failed");

    const user = await githubApi<{ id?: unknown; login?: unknown }>("/user", token);
    if (typeof user.id !== "number" || !Number.isSafeInteger(user.id) || typeof user.login !== "string") {
      throw new Error("GitHub returned an invalid user");
    }

    // Each check stands on its own: a GitHub search hiccup must not cost someone a Creator role they qualify for.
    const [account, merged] = await Promise.allSettled([
      hasAccount(user.id),
      hasMergedPullRequest(token, { id: user.id, login: user.login }),
    ]);
    const roles: Role[] = [];
    if (account.status === "fulfilled" && account.value) roles.push("creator");
    if (merged.status === "fulfilled" && merged.value) roles.push("contributor");
    for (const check of [account, merged]) {
      if (check.status === "rejected") await reportError("[discord roles]", check.reason);
    }

    await Promise.all(roles.map((role) => grantRole(state.ticket.user, role)));
    if (roles.length === 2) return done("both");
    if (roles.length === 1) return done(roles[0]);
    return done(account.status === "rejected" || merged.status === "rejected" ? "failed" : "none");
  } catch (error) {
    await reportError("[discord roles]", error);
    return done("failed");
  }
}
