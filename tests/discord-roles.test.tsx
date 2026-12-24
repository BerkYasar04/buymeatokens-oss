import { generateKeyPairSync, randomBytes, sign as edSign } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: null as unknown as PGlite,
  reportError: vi.fn(),
  upsertAuthUser: vi.fn(),
  after: [] as (() => unknown)[],
}));

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => unknown) => mocks.after.push(task),
}));
vi.mock("../src/lib/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/lib/db")>();
  return {
    ...original,
    query: async (sql: string, args: unknown[]) => {
      let n = 0;
      const result = await mocks.db.query(sql.replace(/\?/g, () => `$${++n}`), args);
      return { rows: result.rows, rowsAffected: result.affectedRows ?? 0 };
    },
  };
});
vi.mock("../src/lib/ops", () => ({ reportError: mocks.reportError }));
vi.mock("../src/lib/users", () => ({ upsertAuthUser: mocks.upsertAuthUser }));

import { POST as interactions } from "../src/app/api/discord/interactions/route";
import { GET as start } from "../src/app/api/discord/verify/route";
import { GET as callback } from "../src/app/api/auth/github/callback/route";
import DiscordRolesPage from "../src/app/discord/roles/page";
import { SCHEMA } from "../src/lib/db";
import { DISCORD_GUILD_ID, DISCORD_ROLE_CHANNEL_ID, REPLY_DELETE_DELAY_MS, ROLE_BUTTON, VERIFY_TTL_MS } from "../src/lib/discord-roles";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const PUBLIC_KEY = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
const MEMBER = "111111111111111111";
const APP = "1578251593600475136";
const ROLES = { contributor: "1575546392821112872", creator: "1575546296834724090" };
const OLD_BUTTONS = ["bmt_verify", "bmt_verify_creator"];
const MAKER = 42; // has a page
const STRANGER = 7; // has no page

beforeAll(async () => {
  mocks.db = new PGlite();
  await mocks.db.exec(SCHEMA);
  await mocks.db.query(
    "INSERT INTO users (id, auth_id, login, display_name, created_at) VALUES ($1, $2, $3, $4, $5)",
    ["maker", `github:${MAKER}`, "maker", "Maker", Date.now()],
  );
});

afterAll(async () => {
  await mocks.db.close();
});

beforeEach(async () => {
  vi.stubEnv("APP_URL", "https://buymeatokens.com");
  vi.stubEnv("SESSION_SECRET", "test-session-secret-that-is-long-enough");
  vi.stubEnv("ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("GITHUB_CLIENT_ID", "test-client");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "test-secret");
  vi.stubEnv("DISCORD_BOT_TOKEN", "test-bot-token");
  vi.stubEnv("DISCORD_PUBLIC_KEY", PUBLIC_KEY);
  mocks.reportError.mockReset();
  mocks.upsertAuthUser.mockReset();
  mocks.after.length = 0;
  await mocks.db.query("DELETE FROM discord_replies");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs the work a route scheduled with after(), as the platform does once the response has gone out. */
async function runAfter() {
  while (mocks.after.length) await mocks.after.shift()!();
}

function signed(body: string, stamp = Math.floor(Date.now() / 1000).toString()) {
  return new Request("https://buymeatokens.com/api/discord/interactions", {
    method: "POST",
    headers: {
      "x-signature-timestamp": stamp,
      "x-signature-ed25519": edSign(null, Buffer.from(stamp + body), privateKey).toString("hex"),
    },
    body,
  });
}

function click(customId = ROLE_BUTTON, overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    type: 3,
    application_id: APP,
    token: `aW50ZXJhY3Rpb246${"x".repeat(180)}`,
    guild_id: DISCORD_GUILD_ID,
    channel_id: DISCORD_ROLE_CHANNEL_ID,
    member: { user: { id: MEMBER } },
    data: { custom_id: customId },
    ...overrides,
  });
}

/** Click the button in Discord and return the link in the private reply. */
async function replyLink(customId = ROLE_BUTTON) {
  const reply = await (await interactions(signed(click(customId)))).json();
  expect(reply.type).toBe(4);
  expect(reply.data.flags).toBe(64);
  return reply.data.components[0].components[0].url as string;
}

/** Click, follow the private link, and return GitHub's way back plus the browser cookie. */
async function verifyButton(customId = ROLE_BUTTON) {
  const link = new URL(await replyLink(customId));
  expect(link.origin + link.pathname).toBe("https://buymeatokens.com/api/discord/verify");
  const redirect = start(new NextRequest(link));
  expect(redirect.status).toBe(307);
  const github = new URL(redirect.headers.get("location")!);
  const cookie = redirect.cookies.get("bmt_discord_roles")!;
  return { github, cookie: `${cookie.name}=${cookie.value}`, state: github.searchParams.get("state")! };
}

function back(state: string, cookie: string, query = "code=test-code") {
  return callback(
    new NextRequest(`https://buymeatokens.com/api/auth/github/callback?${query}&state=${encodeURIComponent(state)}`, {
      headers: { cookie },
    }),
  );
}

function result(res: Response) {
  const location = new URL(res.headers.get("location")!);
  expect(location.origin + location.pathname).toBe("https://buymeatokens.com/discord/roles");
  return location.searchParams.get("result");
}

type Api = {
  githubId?: number;
  merged?: boolean;
  author?: number;
  search?: () => Response;
  grant?: () => Response;
  deleteReply?: () => Response;
};

/** GitHub and Discord, with the user and pull requests each test needs. Records grants and deleted replies. */
function mockApis({
  githubId = MAKER,
  merged = true,
  author,
  search,
  grant = () => new Response(null, { status: 204 }),
  deleteReply = () => new Response(null, { status: 204 }),
}: Api = {}) {
  const grants: string[] = [];
  const deleted: string[] = [];
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      calls.push(href);
      if (href === "https://github.com/login/oauth/access_token") {
        const body = JSON.parse(String(init?.body));
        expect(body.redirect_uri).toBe("https://buymeatokens.com/api/auth/github/callback");
        expect(body.code_verifier).toMatch(/^[\w-]{43}$/);
        return Response.json({ access_token: "gho_test" });
      }
      if (href === "https://api.github.com/user") return Response.json({ id: githubId, login: "maker" });
      if (href.startsWith("https://api.github.com/search/issues?")) {
        if (search) return search();
        expect(new URL(href).searchParams.get("q")).toBe("repo:Renanuya/buymeatokens-oss is:pr is:merged author:maker");
        return Response.json({
          incomplete_results: false,
          items: merged ? [{ user: { id: author ?? githubId }, pull_request: { merged_at: "2026-12-01T00:00:00Z" } }] : [],
        });
      }
      if (href.startsWith("https://discord.com/api/v10/guilds/") && init?.method === "PUT") {
        expect((init.headers as Record<string, string>).Authorization).toBe("Bot test-bot-token");
        grants.push(href);
        return grant();
      }
      if (href.startsWith(`https://discord.com/api/v10/webhooks/${APP}/`) && init?.method === "DELETE") {
        deleted.push(href);
        return deleteReply();
      }
      throw new Error(`Unexpected request: ${href}`);
    }),
  );
  return { grants, deleted, calls };
}

const grantUrl = (role: keyof typeof ROLES) =>
  `https://discord.com/api/v10/guilds/${DISCORD_GUILD_ID}/members/${MEMBER}/roles/${ROLES[role]}`;

describe("the interactions endpoint", () => {
  it("answers Discord's ping and refuses anything not signed by Discord", async () => {
    expect(await (await interactions(signed(JSON.stringify({ type: 1 })))).json()).toEqual({ type: 1 });

    const forged = signed(JSON.stringify({ type: 1 }));
    const tampered = new Request(forged.url, { method: "POST", headers: forged.headers, body: JSON.stringify({ type: 2 }) });
    expect((await interactions(tampered)).status).toBe(401);
    expect((await interactions(new Request(forged.url, { method: "POST", body: "{}" }))).status).toBe(401);

    const stale = Math.floor(Date.now() / 1000 - 301).toString();
    expect((await interactions(signed(JSON.stringify({ type: 1 }), stale))).status).toBe(401);
  });

  it("refuses requests while the app's public key is missing, and oversized bodies", async () => {
    const body = JSON.stringify({ type: 1, pad: "x".repeat(70_000) });
    expect((await interactions(signed(body))).status).toBe(413);
    vi.stubEnv("DISCORD_PUBLIC_KEY", "");
    expect((await interactions(signed(JSON.stringify({ type: 1 })))).status).toBe(503);
  });

  it("answers the role button and the two older buttons in any channel of our server, and nowhere else", async () => {
    for (const id of [ROLE_BUTTON, ...OLD_BUTTONS]) expect(await replyLink(id)).toMatch(/\/api\/discord\/verify\?ticket=/);
    // !setup can post the role message in any channel of the server.
    const elsewhere = await (await interactions(signed(click(ROLE_BUTTON, { channel_id: "999999999999999999" })))).json();
    expect(elsewhere.data.components[0].components[0].url).toMatch(/\/api\/discord\/verify\?ticket=/);
    for (const body of [
      click("something_else"),
      click(ROLE_BUTTON, { guild_id: "999999999999999999" }),
      click(ROLE_BUTTON, { member: undefined }),
      JSON.stringify({ type: 2, guild_id: DISCORD_GUILD_ID, data: { name: "role" } }),
    ]) {
      expect((await interactions(signed(body))).status).toBe(400);
    }
  });

  it("says verification is unavailable when the bot token is missing, without a link", async () => {
    vi.stubEnv("DISCORD_BOT_TOKEN", "");
    const reply = await (await interactions(signed(click()))).json();
    expect(reply).toEqual({ type: 4, data: { flags: 64, content: expect.stringMatching(/temporarily unavailable/) } });
  });

  it("keeps the link inside Discord's 512-character limit for link buttons", async () => {
    const reply = await (
      await interactions(signed(click(ROLE_BUTTON, { member: { user: { id: "9".repeat(25) } }, token: "t".repeat(1000) })))
    ).json();
    expect(reply.data.components[0].components[0].url.length).toBeLessThan(400);
  });

  it("sends the person to GitHub with the site's app, the login callback, PKCE and no scope", async () => {
    const { github, cookie, state } = await verifyButton();
    expect(github.origin + github.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(github.searchParams.get("client_id")).toBe("test-client");
    expect(github.searchParams.get("redirect_uri")).toBe("https://buymeatokens.com/api/auth/github/callback");
    expect(github.searchParams.get("code_challenge_method")).toBe("S256");
    expect(github.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(github.searchParams.has("scope")).toBe(false);
    expect(state.startsWith("discord.")).toBe(true);
    expect(cookie).toMatch(/^bmt_discord_roles=[\w-]{43}$/);
  });
});

describe("the private reply", () => {
  it("is saved encrypted after answering, and deleted 10 seconds after its link is opened, once", async () => {
    const { deleted } = mockApis();
    const link = await replyLink();
    expect(mocks.after).toHaveLength(1);
    await runAfter();
    const { rows } = await mocks.db.query<{ application_id: string; token: string }>("SELECT * FROM discord_replies");
    expect(rows).toHaveLength(1);
    expect(rows[0].application_id).toBe(APP);
    expect(rows[0].token).not.toContain("aW50ZXJhY3Rpb246");

    const realTimeout = globalThis.setTimeout;
    const waits: number[] = [];
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === REPLY_DELETE_DELAY_MS) {
        waits.push(ms);
        fn();
        return 0;
      }
      return realTimeout(fn, ms);
    }) as typeof setTimeout);

    start(new NextRequest(link));
    expect(deleted).toEqual([]);
    await runAfter();
    expect(waits).toEqual([10_000]);
    expect(deleted).toEqual([`https://discord.com/api/v10/webhooks/${APP}/aW50ZXJhY3Rpb246${"x".repeat(180)}/messages/@original`]);
    expect((await mocks.db.query("SELECT 1 FROM discord_replies")).rows).toHaveLength(0);

    start(new NextRequest(link));
    await runAfter();
    expect(deleted).toHaveLength(1);
  });

  it("stays when its link is never opened, and a failed delete is only logged", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deleted } = mockApis({ deleteReply: () => new Response(null, { status: 500 }) });
    const link = await replyLink();
    await runAfter();
    expect(deleted).toEqual([]);

    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void) => {
      fn();
      return 0;
    }) as typeof setTimeout);
    start(new NextRequest(link));
    await runAfter();
    expect(deleted).toHaveLength(1);
    expect(mocks.reportError).not.toHaveBeenCalled();
  });
});

describe("verification", () => {
  it("grants both roles at once to someone with a page and a merged pull request, and never logs them in", async () => {
    const { grants } = mockApis();
    const flow = await verifyButton();
    const res = await back(flow.state, flow.cookie);
    expect(result(res)).toBe("both");
    expect(grants.sort()).toEqual([grantUrl("contributor"), grantUrl("creator")].sort());
    expect(res.cookies.get("bmt_discord_roles")?.value).toBe("");
    expect(res.cookies.get("bmt_session")).toBeUndefined();
    expect(mocks.upsertAuthUser).not.toHaveBeenCalled();
  });

  it("grants only the roles that apply", async () => {
    const creatorOnly = mockApis({ merged: false });
    let flow = await verifyButton("bmt_verify");
    expect(result(await back(flow.state, flow.cookie))).toBe("creator");
    expect(creatorOnly.grants).toEqual([grantUrl("creator")]);

    const contributorOnly = mockApis({ githubId: STRANGER });
    flow = await verifyButton("bmt_verify_creator");
    expect(result(await back(flow.state, flow.cookie))).toBe("contributor");
    expect(contributorOnly.grants).toEqual([grantUrl("contributor")]);

    const neither = mockApis({ githubId: STRANGER, merged: false });
    flow = await verifyButton();
    expect(result(await back(flow.state, flow.cookie))).toBe("none");
    expect(neither.grants).toEqual([]);
  });

  it("only counts a merged pull request by the same GitHub account", async () => {
    // The search matched the login, but the pull request belongs to another account (a renamed or reused login).
    const { grants } = mockApis({ githubId: STRANGER, author: 99 });
    const flow = await verifyButton();
    expect(result(await back(flow.state, flow.cookie))).toBe("none");
    expect(grants).toEqual([]);
  });

  it("still grants Creator when the pull request search fails, and reports the failure", async () => {
    const flaky = mockApis({ search: () => new Response(null, { status: 502 }) });
    const flow = await verifyButton();
    expect(result(await back(flow.state, flow.cookie))).toBe("creator");
    expect(flaky.grants).toEqual([grantUrl("creator")]);
    expect(mocks.reportError).toHaveBeenCalledWith("[discord roles]", expect.objectContaining({ message: expect.stringMatching(/HTTP 502/) }));

    const nothing = mockApis({ githubId: STRANGER, search: () => Response.json({ incomplete_results: true, items: [] }) });
    const again = await verifyButton();
    expect(result(await back(again.state, again.cookie))).toBe("failed");
    expect(nothing.grants).toEqual([]);
  });

  it("refuses a state from another browser, a replay and a forged state without asking GitHub", async () => {
    const { calls, grants } = mockApis();
    const flow = await verifyButton();
    expect(result(await back(flow.state, "bmt_discord_roles=someone-elses-verifier"))).toBe("failed");
    expect(result(await back(flow.state, ""))).toBe("failed");

    const [payload, signature] = flow.state.slice("discord.".length).split(".");
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    data.ticket.user = "222222222222222222";
    const forged = `discord.${Buffer.from(JSON.stringify(data)).toString("base64url")}.${signature}`;
    expect(result(await back(forged, flow.cookie))).toBe("failed");
    expect(calls).toEqual([]);
    expect(grants).toEqual([]);
  });

  it("shows canceled when the person declines on GitHub, and clears the cookie", async () => {
    const { calls } = mockApis();
    const flow = await verifyButton();
    const res = await back(flow.state, flow.cookie, "error=access_denied");
    expect(result(res)).toBe("canceled");
    expect(res.cookies.get("bmt_discord_roles")?.value).toBe("");
    expect(calls).toEqual([]);
  });

  it("says a link has expired after ten minutes, at either end", async () => {
    mockApis();
    const flow = await verifyButton();
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + VERIFY_TTL_MS + 1);
    expect(result(await back(flow.state, flow.cookie))).toBe("expired");

    vi.spyOn(Date, "now").mockReturnValue(now);
    const link = await replyLink();
    vi.spyOn(Date, "now").mockReturnValue(now + VERIFY_TTL_MS + 1);
    expect(result(start(new NextRequest(link)))).toBe("expired");
    expect(result(start(new NextRequest("https://buymeatokens.com/api/discord/verify?ticket=nope.nope")))).toBe("failed");
  });

  it("reports a failed role grant to the operator and shows failed", async () => {
    const { grants } = mockApis({ merged: false, grant: () => Response.json({ code: 50013 }, { status: 403 }) });
    const flow = await verifyButton();
    expect(result(await back(flow.state, flow.cookie))).toBe("failed");
    expect(grants).toHaveLength(1);
    expect(mocks.reportError).toHaveBeenCalledWith("[discord roles]", expect.objectContaining({ message: expect.stringMatching(/HTTP 403 \(code 50013\)/) }));
  });

  it("is unavailable until the bot is configured", async () => {
    vi.stubEnv("DISCORD_BOT_TOKEN", "");
    expect(result(start(new NextRequest("https://buymeatokens.com/api/discord/verify?ticket=x")))).toBe("unavailable");
  });
});

describe("the result page", () => {
  async function page(result?: string) {
    return renderToStaticMarkup(await DiscordRolesPage({ searchParams: Promise.resolve(result ? { result } : {}) }));
  }

  it("shows each outcome with a way back to the role channel or a way to qualify", async () => {
    const channel = `https://discord.com/channels/${DISCORD_GUILD_ID}/${DISCORD_ROLE_CHANNEL_ID}`;
    expect(await page("both")).toContain("Both roles granted");
    expect(await page("creator")).toContain("https://github.com/Renanuya/buymeatokens-oss/contribute");
    expect(await page("contributor")).toContain('href="/api/auth/github"');
    const none = await page("none");
    expect(none).toContain('href="/api/auth/github"');
    expect(none).toContain("https://github.com/Renanuya/buymeatokens-oss/contribute");
    for (const result of ["both", "creator", "contributor", "canceled", "expired", "failed"]) {
      expect(await page(result)).toContain(channel);
    }
  });

  it("falls back to the start for no or unknown outcomes", async () => {
    for (const result of [undefined, "start", "toString", "__proto__", "<script>", "no-account"]) {
      const html = await page(result);
      expect(html).toContain("Get your Discord roles");
      expect(html).not.toContain("<script>");
    }
  });
});
