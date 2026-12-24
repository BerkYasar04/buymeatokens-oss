import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: null as unknown as PGlite, args: [] as unknown[][] }));

vi.mock("../src/lib/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/lib/db")>();
  return {
    ...original,
    query: async (sql: string, args: unknown[] = []) => {
      mocks.args.push(args);
      let index = 0;
      const result = await mocks.db.query(sql.replace(/\?/g, () => `$${++index}`), args);
      return { rows: result.rows, rowsAffected: result.affectedRows ?? 0 };
    },
  };
});

import { POST } from "../src/app/api/auth/dev/route";
import { DEMO_CREATORS, DEMO_STRIPE_KEY, seedDatabaseUrl, seedDemoData } from "../src/lib/demo-seed";
import { decrypt } from "../src/lib/crypto";
import { SCHEMA, query } from "../src/lib/db";
import { getStats, goalReached, unitsSince } from "../src/lib/donations";
import { SESSION_COOKIE } from "../src/lib/session";
import { getUserByUsername, hasPaymentMethod } from "../src/lib/users";
import { validateUsername } from "../src/lib/validation";

const NOW = Date.UTC(2026, 10, 28, 12);

async function snapshot() {
  const tables = ["users", "donations", "support_notifications", "webhook_deliveries", "discord_notifications"];
  const out: Record<string, unknown[]> = {};
  for (const t of tables) out[t] = (await mocks.db.query(`SELECT * FROM ${t} ORDER BY 1`)).rows;
  return out;
}

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  mocks.db = new PGlite();
  await mocks.db.exec(SCHEMA);
});

afterAll(async () => {
  await mocks.db.close();
});

beforeEach(async () => {
  await mocks.db.exec("TRUNCATE users, donations, support_notifications CASCADE");
});

describe("seedDemoData", () => {
  it("adds every demo creator and its support once; a second run changes nothing", async () => {
    const first = await seedDemoData(NOW);
    expect(first.creators).toBe(DEMO_CREATORS.length);
    expect(first.supports).toBeGreaterThan(0);
    expect(first.skipped).toEqual([]);
    const before = await snapshot();

    const second = await seedDemoData(NOW + 60_000);
    expect(second).toEqual({ creators: 0, supports: 0, skipped: [] });
    expect(await snapshot()).toEqual(before);
  });

  it("uses names the claim and the development login both accept", () => {
    for (const c of DEMO_CREATORS) {
      expect(validateUsername(c.name)).toBeNull();
      expect(c.name).toMatch(/^[a-z0-9-]{1,30}$/);
    }
  });

  it("covers the setup stages: no payments, Stripe test key, PayPal and USDC with a goal, a full page", async () => {
    await seedDemoData(NOW);
    const fresh = (await getUserByUsername("demo-new", NOW))!;
    expect(hasPaymentMethod(fresh)).toBe(false);
    expect(fresh.setupDoneAt).toBeNull();

    const stripe = (await getUserByUsername("demo-stripe", NOW))!;
    expect(stripe.stripeMode).toBe("test");
    expect(decrypt(stripe.stripeKeyEnc!)).toBe(DEMO_STRIPE_KEY);
    expect((await getStats(stripe.id, "test")).units).toBe(8);

    const wallet = (await getUserByUsername("demo-wallet", NOW))!;
    expect([wallet.paypalEmail, wallet.usdcAddress].every(Boolean)).toBe(true);
    expect(wallet.goalPeriod).toBe("one-time");
    expect(await unitsSince(wallet.id, "live", wallet.goalStartedAt!)).toBe(7);

    const full = (await getUserByUsername("demo-full", NOW))!;
    expect(full.goalPeriod).toBe("monthly");
    expect(full.thankYou).not.toBe("");
    expect(full.socials.github).toBe("https://github.com/octocat");
    // Only this month's support counts toward the monthly goal of 50: 8 + 12 + 5.
    expect(await goalReached(full, NOW)).toBe(25);
    const listed = await query("SELECT listed_at, leaderboard_opt_in FROM users WHERE id = ?", [full.id]);
    expect(listed.rows[0]).toMatchObject({ leaderboard_opt_in: true });
    expect(listed.rows[0].listed_at).not.toBeNull();

    const pending = await query("SELECT count(*)::int AS n FROM donations WHERE status = 'pending'");
    expect(pending.rows[0].n).toBe(2);
  });

  it("never sends a boolean as a string, which postgres.js would store as false", async () => {
    // The PGlite mock skips postgres.js's serialization, so reading the column back can't catch this one.
    mocks.args = [];
    await seedDemoData(NOW);
    const sent = mocks.args.flat();
    expect(sent.filter((v) => typeof v === "boolean" || v === "true" || v === "false")).toEqual([]);
  });

  it("never lets the email worker announce demo support", async () => {
    await seedDemoData(NOW);
    const unmarked = await query(
      `SELECT count(*)::int AS n FROM donations d LEFT JOIN support_notifications n ON n.donation_id = d.id
       WHERE d.status = 'paid' AND (n.status IS NULL OR n.status <> 'skipped')`,
    );
    expect(unmarked.rows[0].n).toBe(0);
  });

  it("leaves an existing account with a demo name alone and skips its support", async () => {
    await query("INSERT INTO users (id, auth_id, login, username, created_at) VALUES ('mine', 'dev:demo-full', 'demo-full', 'demo-full', 0)");
    const result = await seedDemoData(NOW);
    expect(result.skipped).toEqual(["demo-full"]);
    const mine = await query("SELECT count(*)::int AS n FROM donations WHERE creator_id = 'mine'");
    expect(mine.rows[0].n).toBe(0);
  });
});

describe("seedDatabaseUrl", () => {
  it("accepts a local database", () => {
    const url = "postgres://postgres:postgres@localhost:5432/buymeatokens";
    expect(seedDatabaseUrl({ POSTGRES_URL: url })).toBe(url);
    expect(seedDatabaseUrl({ POSTGRES_URL: "postgres://u:p@db:5432/x" })).toContain("@db:");
  });

  it("refuses a remote host, a missing URL and any production URL", () => {
    expect(() => seedDatabaseUrl({ POSTGRES_URL: "postgres://u:p@db.example.supabase.co:5432/postgres" })).toThrow(/Refusing/);
    expect(() => seedDatabaseUrl({})).toThrow(/POSTGRES_URL/);
    expect(() =>
      seedDatabaseUrl({ POSTGRES_URL: "postgres://u:p@localhost/x", PROD_POSTGRES_URL: "postgres://u:p@prod.example.com/x" }),
    ).toThrow(/PROD_POSTGRES_URL/);
  });
});

describe("development sample login", () => {
  const appUrl = "http://localhost:3000";

  function login(fields: Record<string, string>) {
    return POST(new NextRequest(appUrl + "/api/auth/dev", {
      method: "POST",
      body: new URLSearchParams(fields),
    }));
  }

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_LOGIN", "true");
    vi.stubEnv("GATED_SIGNUPS", "false");
    vi.stubEnv("APP_URL", appUrl);
    vi.stubEnv("POSTGRES_URL", "postgres://u:p@localhost/demo");
    vi.stubEnv("PROD_POSTGRES_URL", undefined);
    vi.stubEnv("SESSION_SECRET", "test-session-secret".repeat(2));
  });
  afterEach(() => vi.unstubAllEnvs());

  it("still creates an empty account when sample data is not selected", async () => {
    const response = await login({ name: "new-dev" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(appUrl + "/onboarding");
    expect(response.cookies.get(SESSION_COOKIE)?.httpOnly).toBe(true);
    const data = await snapshot();
    expect(data.users).toMatchObject([{ auth_id: "dev:new-dev", username: null }]);
    expect(data.donations).toEqual([]);
  });

  it("opens the populated dashboard on concurrent first logins and preserves edits on retry", async () => {
    const responses = await Promise.all([login({ sample: "demo-full" }), login({ sample: "demo-full" })]);
    for (const response of responses) {
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(appUrl + "/dashboard");
      expect(response.cookies.has(SESSION_COOKIE)).toBe(true);
    }
    expect((await getStats("seed-demo-full", "live")).units).toBe(41);
    await query("UPDATE users SET display_name = 'My edited demo' WHERE id = 'seed-demo-full'");
    await query("UPDATE donations SET reply = 'My reply' WHERE id = 'seed-demo-full-1'");
    const before = await snapshot();
    expect(before.users).toHaveLength(1);
    expect(before.donations).toHaveLength(5);
    expect(before.support_notifications).toHaveLength(5);
    await login({ sample: "demo-full" });
    expect(await snapshot()).toEqual(before);
  });

  it("starts guided setup and resumes the next step after saving progress", async () => {
    expect((await login({ sample: "demo-new" })).headers.get("location")).toBe(appUrl + "/onboarding/project");
    await query("UPDATE users SET setup_progress = 2 WHERE id = 'seed-demo-new'");
    expect((await login({ sample: "demo-new" })).headers.get("location")).toBe(appUrl + "/onboarding/payments");
  });

  it("keeps an existing account with the sample name and issues no session for it", async () => {
    await login({ name: "demo-full" });
    const before = await snapshot();
    const response = await login({ sample: "demo-full" });
    expect(response.headers.get("location")).toBe(appUrl + "/login?error=sample_name_taken");
    expect(response.cookies.has(SESSION_COOKIE)).toBe(false);
    expect(await snapshot()).toEqual(before);
  });

  it.each([
    ["NODE_ENV", "production"],
    ["DEV_LOGIN", "false"],
    ["POSTGRES_URL", "postgres://u:p@remote.example/demo"],
    ["PROD_POSTGRES_URL", "postgres://u:p@prod.example/demo"],
  ])("refuses sample login with %s=%s", async (name, value) => {
    vi.stubEnv(name, value);
    expect((await login({ sample: "demo-full" })).status).toBe(404);
    expect((await snapshot()).users).toEqual([]);
  });
});
