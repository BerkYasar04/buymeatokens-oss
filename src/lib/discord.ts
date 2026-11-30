// Discord webhooks: validate the URL a creator pasted, turn support into a message that is safe to post, and post it.
//
// The URL is a credential (anyone holding it can post to the channel) and the server makes a request to it, so it is
// also the SSRF boundary. parseDiscordWebhook runs on save and again right before every request, and the request
// never follows a redirect.

import { decrypt } from "./crypto";
import { formatTokens } from "./format";

/**
 * Hostnames real webhook URLs use: discord.com, the older discordapp.com (still on webhooks created years ago), and
 * the canary and ptb client builds. An exact list, never a suffix match: "discord.com.evil.com" must fail. All four
 * serve the same API, so the URL is saved and requested as discord.com.
 */
const HOSTS = new Set(["discord.com", "discordapp.com", "canary.discord.com", "ptb.discord.com"]);
const PATH_RE = /^\/api\/webhooks\/(\d{15,25})\/([\w-]{20,200})$/;
const SEND_TIMEOUT_MS = 5000;
/** Discord rejects a message over 2000 characters. */
const CONTENT_MAX = 2000;
const NAME_MAX = 40;
const MESSAGE_MAX = 200;
/** After escaping, so a message made only of markdown characters still can't blow up the payload. */
const ESCAPED_NAME_MAX = 60;
const ESCAPED_MESSAGE_MAX = 240;
const LISTED = 5;

export type ParsedWebhook = { id: string; token: string; url: string };

/** The canonical webhook URL, or null if the text isn't exactly a Discord webhook. A query string and fragment are dropped. */
export function parseDiscordWebhook(input: unknown): ParsedWebhook | null {
  if (typeof input !== "string" || input.length > 500) return null;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !HOSTS.has(url.hostname) || url.port || url.username || url.password) return null;
  const match = url.pathname.match(PATH_RE);
  if (!match) return null;
  return { id: match[1], token: match[2], url: `https://discord.com/api/webhooks/${match[1]}/${match[2]}` };
}

/** The only part of a saved webhook the interface shows: the last four characters of its token. */
export function storedDiscordHint(encrypted: string | null): string | null {
  if (!encrypted) return null;
  try {
    return parseDiscordWebhook(decrypt(encrypted))?.token.slice(-4) ?? null;
  } catch {
    return null;
  }
}

// ---- text that is safe to post ----

/** Control, zero-width, bidi-override and tag characters. */
const INVISIBLE_RE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0\ufff9-\ufffb\u{e0000}-\u{e007f}]/gu;
/** More than three marks on one letter is a smear drawn over the channel, not a language. */
const MARK_FLOOD_RE = /(\p{M}{3})\p{M}+/gu;
/** Anything Discord would turn into a link: an address with a scheme, www, or a name with a top-level domain. */
const LINKISH_RE = /https?:\/\/\S+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b(?:\/\S*)?/gi;
const ESCAPE_RE = /[\\*_~`|[\]()#>-]/;

/** Replaces the characters that make a link clickable with look-alikes, so an address stays readable but dead. */
const defang = (text: string) =>
  text.replace(LINKISH_RE, (m) => m.replace(/\./g, "．").replace(/:/g, "："));

/**
 * Text someone typed, as one inert line: no invisible characters, no links, no mentions, no markdown. Cut to `max`
 * characters before and `escapedMax` after escaping (by code point).
 */
export function discordText(text: string, max: number, escapedMax: number): string {
  const line = defang(text.replace(INVISIBLE_RE, " ").replace(MARK_FLOOD_RE, "$1").replace(/\s+/g, " ").trim());
  const chars = Array.from(line);
  // "1. text" at the start would turn into a numbered list, so the dot after a leading number is escaped too.
  const listDot = /^\d+\./.test(line) ? line.indexOf(".") : -1;
  let out = "";
  let used = 0;
  for (const [i, ch] of chars.slice(0, max).entries()) {
    // < and > make mentions, channels, emoji and links; @ makes @everyone. Look-alikes keep them readable.
    const piece = ch === "<" ? "‹" : ch === ">" ? "›" : ch === "@" ? "＠" : ESCAPE_RE.test(ch) || i === listDot ? `\\${ch}` : ch;
    if (used + piece.length > escapedMax) return `${out}…`;
    out += piece;
    used += piece.length;
  }
  return chars.length > max ? `${out}…` : out;
}

/** paidAt (Unix ms) shows on a card as a Discord timestamp; left out when unknown. */
export type DiscordItem = { supporterName: string; message: string; units: number; test: boolean; paidAt?: number | null };

/**
 * The message for one batch of support. Mirrors what the public page shows of a supporter: the name (blank means
 * "Someone"), the public message and the tokens. No dollar amounts: the page shows tokens only, and a Discord server is
 * a wider audience than the creator's inbox.
 */
export function discordPayload(items: DiscordItem[], pageUrl: string, heading = "**New support on buymeatokens**") {
  const line = (i: DiscordItem) => {
    const name = discordText(i.supporterName, NAME_MAX, ESCAPED_NAME_MAX) || "Someone";
    const message = discordText(i.message, MESSAGE_MAX, ESCAPED_MESSAGE_MAX);
    return `• **${name}** bought ${formatTokens(i.units)} AI tokens${i.test ? " (test)" : ""}${message ? `\n> ${message}` : ""}`;
  };
  const build = (shown: number) => {
    const more = items.length - shown;
    return [
      heading,
      ...items.slice(0, shown).map(line),
      ...(more > 0 ? [`…and ${more} more`] : []),
      `<${pageUrl}>`,
    ].join("\n");
  };
  let shown = Math.min(items.length, LISTED);
  while (shown > 0 && build(shown).length > CONTENT_MAX - 100) shown--;
  return {
    content: build(shown).slice(0, CONTENT_MAX),
    // Nothing the supporter typed may ping anyone, whatever got past the escaping.
    allowed_mentions: { parse: [] as string[] },
    // 4 = suppress embeds, so no link preview is fetched for anything in the text.
    flags: 4,
  };
}

// ---- cards (Components V2) ----
//
// The card is what Discord gets first: one container with a title, the supporters, a divider, a line of secondary
// details and a link button. It carries the same supporter text as discordPayload, escaped the same way, and
// discordPayload stays as the plain fallback for when Discord refuses a card (see discord-notifications.ts).

/** Message flag: the message is made only of components; content and embeds are refused with it. */
export const IS_COMPONENTS_V2 = 1 << 15;
/** Discord's limits: all text displays in one message together, and components in one message, nested ones included. */
const CARD_TEXT_MAX = 4000;
const CARD_COMPONENTS_MAX = 40;
const BUTTON_URL_MAX = 512;
/** The site's iris, as the container's accent. */
const ACCENT = 0x5b6cf2;

type TextDisplay = { type: 10; content: string };
type Separator = { type: 14; divider: boolean; spacing: 1 | 2 };
type LinkRow = { type: 1; components: { type: 2; style: 5; label: string; url: string }[] };

const textDisplay = (content: string): TextDisplay => ({ type: 10, content });
const divider = (): Separator => ({ type: 14, divider: true, spacing: 1 });

/** A Discord timestamp, shown in each reader's own time zone, or null for a missing or odd value. */
function discordTime(ms: number | null | undefined): string | null {
  return typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? `<t:${Math.floor(ms / 1000)}:f>` : null;
}

/** A link button, or null when the address isn't a plain http(s) link Discord would take. */
function linkButton(url: string, label: string): LinkRow | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || url.length > BUTTON_URL_MAX) return null;
  return { type: 1, components: [{ type: 2, style: 5, label, url }] };
}

export type DiscordCardKind = "support" | "test";

const CARD_COPY: Record<DiscordCardKind, { title: string; intro: string | null; button: string }> = {
  support: { title: "## New support on buymeatokens", intro: null, button: "View page" },
  test: {
    title: "## Test message from buymeatokens",
    intro: "Your channel is connected. New support will look like this:",
    button: "View page",
  },
};

/**
 * One supporter: number and name, what they bought, their public message, then when (as small text). The dot after the
 * number is escaped: "1. " would start an ordered list, which Discord indents and breaks onto its own line.
 */
function cardEntry(item: DiscordItem, n: number): string {
  const name = discordText(item.supporterName, NAME_MAX, ESCAPED_NAME_MAX) || "Someone";
  const message = discordText(item.message, MESSAGE_MAX, ESCAPED_MESSAGE_MAX);
  const meta = [item.test ? "Test payment" : null, discordTime(item.paidAt)].filter(Boolean).join(" · ");
  return [
    `${n}\\. **${name}** bought ${formatTokens(item.units)} AI tokens`,
    ...(message ? [`> ${message}`] : []),
    ...(meta ? [`-# ${meta}`] : []),
  ].join("\n");
}

/**
 * The card for one batch of support, or for the test message. It shows what the plain message shows: names, public
 * messages and tokens, never dollar amounts. Up to five supporters are listed and the rest counted, fewer if the text
 * would pass Discord's limit. Without a usable page address the card has no button and is otherwise the same.
 */
export function discordCard(items: DiscordItem[], pageUrl: string, kind: DiscordCardKind = "support") {
  const copy = CARD_COPY[kind];
  const total = items.reduce((sum, i) => sum + (Number.isFinite(i.units) ? i.units : 0), 0);
  const details = kind === "test"
    ? "-# Sent from your dashboard. Nobody paid anything."
    : `-# ${items.length} ${items.length === 1 ? "supporter" : "supporters"} · ${formatTokens(total)} AI tokens in total`;
  const button = linkButton(pageUrl, copy.button);
  const build = (shown: number): (TextDisplay | Separator | LinkRow)[] => {
    const more = items.length - shown;
    return [
      textDisplay(copy.title),
      ...(copy.intro ? [textDisplay(copy.intro)] : []),
      divider(),
      ...items.slice(0, shown).map((item, i) => textDisplay(cardEntry(item, i + 1))),
      ...(more > 0 ? [textDisplay(`…and ${more} more`)] : []),
      divider(),
      textDisplay(details),
      ...(button ? [button] : []),
    ];
  };
  const textLength = (parts: ReturnType<typeof build>) => parts.reduce((sum, c) => sum + (c.type === 10 ? c.content.length : 0), 0);
  let shown = Math.min(items.length, LISTED);
  while (shown > 0 && textLength(build(shown)) > CARD_TEXT_MAX - 100) shown--;
  const components = build(shown);
  // The container, its children and the button inside the row: at most 12 with five supporters listed.
  const count = 1 + components.reduce((sum, c) => sum + 1 + (c.type === 1 ? c.components.length : 0), 0);
  if (count > CARD_COMPONENTS_MAX) throw new Error("Discord card has too many components");
  return {
    components: [{ type: 17, accent_color: ACCENT, components }],
    // Nothing the supporter typed may ping anyone, whatever got past the escaping.
    allowed_mentions: { parse: [] as string[] },
    // Components only, and 4 = suppress embeds, so no link preview is fetched for anything in the text.
    flags: IS_COMPONENTS_V2 | 4,
  };
}

/** The made-up supporter in the test message, so the creator sees the real layout. */
const TEST_ITEM: DiscordItem = { supporterName: "A supporter", message: "Thanks for building this!", units: 1, test: false };

/** "Send test message" as a card: the real layout with one made-up supporter, headed so nobody takes it for real support. */
export function discordTestCard(pageUrl: string, now = Date.now()) {
  return discordCard([{ ...TEST_ITEM, paidAt: now }], pageUrl, "test");
}

/** "Send test message" as plain text: the fallback for discordTestCard. */
export function discordTestPayload(pageUrl: string) {
  return discordPayload([TEST_ITEM], pageUrl, "**Test message from buymeatokens.** New support will look like this:");
}

// ---- requests ----

export type DiscordOutcome =
  | { status: "sent" }
  /** Not posted. Try again after this many ms. */
  | { status: "rate_limited"; retryAfterMs: number }
  /** The webhook was deleted or isn't ours to use (401, 403, 404), or the stored URL no longer validates. */
  | { status: "gone" }
  /** Not posted and not worth repeating: any other 4xx, or a redirect (never followed). */
  | { status: "rejected"; code: number }
  /** A 5xx, a timeout or a network error: Discord may have posted it. Never resent. */
  | { status: "unknown" };

const MAX_RETRY_AFTER_MS = 60 * 60 * 1000;

async function request(webhook: ParsedWebhook, init: RequestInit, components = false): Promise<Response> {
  // The URL was rebuilt from validated parts; manual redirects mean nothing can send us to another host. A webhook made
  // in channel settings reads components (non-interactive ones only) when the request asks for them.
  const url = components ? `${webhook.url}?with_components=true` : webhook.url;
  return fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(SEND_TIMEOUT_MS), cache: "no-store" });
}

/** Posts a payload, a card when `components` is set. Validates the URL again first; an invalid one is never requested. */
export async function postToDiscord(rawUrl: string, payload: unknown, options: { components?: boolean } = {}): Promise<DiscordOutcome> {
  const webhook = parseDiscordWebhook(rawUrl);
  if (!webhook) return { status: "gone" };
  try {
    const res = await request(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }, options.components === true);
    if (res.ok) return { status: "sent" };
    if (res.status === 429) {
      const body = await res.json().catch(() => null) as { retry_after?: unknown } | null;
      const seconds = Number(body?.retry_after ?? res.headers.get("retry-after"));
      return { status: "rate_limited", retryAfterMs: Math.min(Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0, MAX_RETRY_AFTER_MS) };
    }
    if (res.status === 401 || res.status === 403 || res.status === 404) return { status: "gone" };
    if (res.status >= 500) return { status: "unknown" };
    return { status: "rejected", code: res.status };
  } catch {
    return { status: "unknown" };
  }
}

export type VerifyResult = "ok" | "missing" | "unreachable";

/** On save: asks Discord about the webhook (a GET posts nothing). The answer is never read, so the token isn't echoed anywhere. */
export async function verifyDiscordWebhook(rawUrl: string): Promise<VerifyResult> {
  const webhook = parseDiscordWebhook(rawUrl);
  if (!webhook) return "missing";
  try {
    const res = await request(webhook, { method: "GET" });
    if (res.ok) return "ok";
    return res.status === 401 || res.status === 403 || res.status === 404 ? "missing" : "unreachable";
  } catch {
    return "unreachable";
  }
}
