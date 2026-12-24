import { devLoginEnabled } from "./config";
import { encrypt } from "./crypto";
import { isLocalDatabaseHost, query, type Arg } from "./db";
import { TERMS_VERSION } from "./legal/config";
import { SETUP_STEPS } from "./setup";
import type { User } from "./users";

// Demo data for local development (npm run db:seed, docs/development.md). Every row has a fixed id and is inserted with
// ON CONFLICT DO NOTHING, so running it again changes nothing. Each creator signs in through the development login
// under its own name (auth_id `dev:<name>`, see src/app/api/auth/dev/route.ts).
//
// Paid support gets a 'skipped' support_notifications row, so the minute email worker never announces demo payments.
// Nothing here goes through the webhook outbox or Discord.

const DAY = 86_400_000;
const HOUR = 3_600_000;

export const DEMO_SETUP_LOGIN = "demo-new";
export const DEMO_DASHBOARD_LOGIN = "demo-full";

/** The Stripe key of demo-stripe. Stripe refuses it; paste your own rk_test_ key to try a real test checkout. */
export const DEMO_STRIPE_KEY = "rk_test_demo_seed_not_a_real_key";

type DemoCreator = {
  name: string;
  displayName: string;
  /** Finished guided setup steps (src/lib/setup.ts); SETUP_STEPS.length is done. */
  setupProgress: number;
  ageDays: number;
  columns: Record<string, Arg | boolean>;
};

export const DEMO_CREATORS: DemoCreator[] = [
  {
    // Claimed a page, stopped before payments: signing in resumes the guided setup.
    name: DEMO_SETUP_LOGIN,
    displayName: "Nova Park",
    setupProgress: 1,
    ageDays: 1,
    columns: {},
  },
  {
    // Stripe in test mode, nothing else. Its page and dashboard show test-mode support.
    name: "demo-stripe",
    displayName: "Sam Rivera",
    setupProgress: SETUP_STEPS.length,
    ageDays: 30,
    columns: {
      stripe_mode: "test",
      project_name: "tiny-lint",
      project_url: "https://github.com/octocat/tiny-lint",
      bio: "A fast, zero-config linter for small TypeScript projects.",
      token_use: "Claude and GPT calls for the autofix suggestions.",
    },
  },
  {
    // PayPal and USDC, with a one-time goal.
    name: "demo-wallet",
    displayName: "Ada Okafor",
    setupProgress: SETUP_STEPS.length,
    ageDays: 45,
    columns: {
      paypal_email: "demo-wallet@example.dev",
      usdc_address: "0x00000000000000000000000000000000000d3e00",
      project_name: "chainwatch",
      project_url: "https://github.com/octocat/chainwatch",
      bio: "Open source alerts for on-chain events, built by one developer in the evenings.",
      token_use: "Embeddings for matching alerts to plain-English rules.",
      goal_units: 25,
      goal_period: "one-time",
    },
  },
  {
    // Everything filled in: monthly goal, thank-you note, socials, directory listing and the leaderboard.
    name: DEMO_DASHBOARD_LOGIN,
    displayName: "Lena Fischer",
    setupProgress: SETUP_STEPS.length,
    ageDays: 90,
    columns: {
      paypal_email: "demo-full@example.dev",
      project_name: "docsmith",
      project_url: "https://github.com/octocat/docsmith",
      bio: "Docsmith turns a repository into readable docs. Free and open source, paid for by its users.",
      token_use: "Every doc page is drafted with an LLM and then checked by hand.",
      thank_you: "Thank you! Every bundle keeps the docs generator running for another week.",
      socials: JSON.stringify({ github: "https://github.com/octocat", website: "https://example.com" }),
      goal_units: 50,
      goal_period: "monthly",
      project_category: "Developer tools",
      project_language: "TypeScript",
      leaderboard_opt_in: true,
    },
  },
];

type DemoSupport = {
  id: string;
  creator: string;
  method: "stripe" | "paypal" | "usdc";
  mode: "test" | "live";
  units: number;
  status: "paid" | "pending";
  at: number;
  supporterName?: string;
  message?: string;
  txHash?: string;
  reply?: string;
  liked?: boolean;
};

function demoSupport(now: number): DemoSupport[] {
  // demo-full's monthly goal counts the current UTC month, so spread "this month" between its start and now.
  const date = new Date(now);
  const monthStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  const thisMonth = (f: number) => Math.round(monthStart + (now - monthStart) * f);
  return [
    { id: "demo-stripe-1", creator: "demo-stripe", method: "stripe", mode: "test", units: 2, status: "paid", at: now - 12 * DAY, supporterName: "Priya", message: "Saved me an afternoon of config." },
    { id: "demo-stripe-2", creator: "demo-stripe", method: "stripe", mode: "test", units: 1, status: "paid", at: now - 3 * DAY },
    { id: "demo-stripe-3", creator: "demo-stripe", method: "stripe", mode: "test", units: 5, status: "paid", at: now - 1 * DAY, supporterName: "Jonas", message: "For the autofix work." },
    { id: "demo-stripe-4", creator: "demo-stripe", method: "stripe", mode: "test", units: 1, status: "pending", at: now - HOUR, supporterName: "Mei" },

    { id: "demo-wallet-1", creator: "demo-wallet", method: "paypal", mode: "live", units: 3, status: "paid", at: now - 15 * DAY, supporterName: "Tomás", message: "Use it at work every day.", txHash: "DEMOPAYPAL0000001" },
    { id: "demo-wallet-2", creator: "demo-wallet", method: "usdc", mode: "live", units: 4, status: "paid", at: now - 6 * DAY, supporterName: "0xkai", txHash: `0x${"d3".repeat(31)}01` },
    { id: "demo-wallet-3", creator: "demo-wallet", method: "paypal", mode: "live", units: 2, status: "pending", at: now - 2 * HOUR, supporterName: "Rosa" },

    { id: "demo-full-1", creator: "demo-full", method: "paypal", mode: "live", units: 10, status: "paid", at: monthStart - 20 * DAY, supporterName: "Hana", message: "The API reference finally makes sense.", txHash: "DEMOPAYPAL0000002", reply: "Thank you, Hana!", liked: true },
    { id: "demo-full-2", creator: "demo-full", method: "paypal", mode: "live", units: 6, status: "paid", at: monthStart - 5 * DAY, supporterName: "Diego", txHash: "DEMOPAYPAL0000003" },
    { id: "demo-full-3", creator: "demo-full", method: "paypal", mode: "live", units: 8, status: "paid", at: thisMonth(0.2), supporterName: "Ines", message: "Keep it free.", txHash: "DEMOPAYPAL0000004", liked: true },
    { id: "demo-full-4", creator: "demo-full", method: "paypal", mode: "live", units: 12, status: "paid", at: thisMonth(0.5), supporterName: "Arjun", message: "From the team at a small startup.", txHash: "DEMOPAYPAL0000005", reply: "That means a lot, thanks!" },
    { id: "demo-full-5", creator: "demo-full", method: "paypal", mode: "live", units: 5, status: "paid", at: thisMonth(0.8), txHash: "DEMOPAYPAL0000006" },
  ];
}

/**
 * The database URL the seed may write to: POSTGRES_URL, and only when it points at this machine or a container next
 * to it. A production URL in the environment is refused outright, even next to a local one.
 */
export function seedDatabaseUrl(env: Record<string, string | undefined> = process.env): string {
  if (env.PROD_POSTGRES_URL) throw new Error("PROD_POSTGRES_URL is set. The seed only writes to a local database; unset it first.");
  const url = env.POSTGRES_URL;
  if (!url) throw new Error("POSTGRES_URL is not set. Point it at your local database (see docs/development.md).");
  const { hostname } = new URL(url);
  if (!isLocalDatabaseHost(hostname)) {
    throw new Error(`Refusing to seed ${hostname}: it isn't a local database. Use the local Postgres from compose.yaml.`);
  }
  return url;
}

export function sampleDemoEnabled(): boolean {
  if (!devLoginEnabled()) return false;
  try {
    seedDatabaseUrl();
    return true;
  } catch {
    return false;
  }
}

export function seedCreatorId(name: string): string {
  return "seed-" + name;
}

export function isSeededDemoCreator(user: Pick<User, "id" | "authId">): boolean {
  return DEMO_CREATORS.some(({ name }) => user.id === seedCreatorId(name) && user.authId === "dev:" + name);
}

export type SeedResult = { creators: number; supports: number; skipped: string[] };

/** Inserts the demo creators and their support. Returns how many rows were new; a second run returns zeros. */
export async function seedDemoData(now = Date.now(), only?: string): Promise<SeedResult> {
  const selected = only === undefined ? DEMO_CREATORS : DEMO_CREATORS.filter((c) => c.name === only);
  if (!selected.length) throw new Error("Unknown demo creator");

  let creators = 0;
  for (const c of selected) {
    const createdAt = now - c.ageDays * DAY;
    const done = c.setupProgress >= SETUP_STEPS.length;
    const values: Record<string, Arg | boolean> = {
      id: seedCreatorId(c.name),
      auth_id: `dev:${c.name}`,
      login: c.name,
      email: `${c.name}@example.dev`,
      username: c.name,
      display_name: c.displayName,
      access_status: "approved",
      lifetime_free_granted_at: createdAt,
      terms_accepted_at: createdAt,
      terms_version: TERMS_VERSION,
      age_confirmed_at: createdAt,
      setup_progress: c.setupProgress,
      setup_done_at: done ? createdAt + HOUR : null,
      created_at: createdAt,
      ...c.columns,
    };
    if (c.name === "demo-stripe") values.stripe_key_enc = encrypt(DEMO_STRIPE_KEY);
    if (values.goal_units !== undefined) values.goal_started_at = createdAt;
    if (values.project_category !== undefined) values.listed_at = createdAt + HOUR;
    const names = Object.keys(values);
    // Booleans go in as 1 or 0 behind `(?::int = 1)`, like setLeaderboardOptIn in src/lib/users.ts: postgres.js sends
    // the string "true" for a boolean parameter as false.
    const rs = await query(
      `INSERT INTO users (${names.join(", ")})
       VALUES (${names.map((n) => (typeof values[n] === "boolean" ? "(?::int = 1)" : "?")).join(", ")})
       ON CONFLICT DO NOTHING`,
      names.map((n) => {
        const v = values[n];
        return typeof v === "boolean" ? (v ? 1 : 0) : v;
      }),
    );
    creators += rs.rowsAffected;
  }

  // A demo name already taken by your own account (same username or login) keeps that account; its support is skipped.
  const ids = selected.map((c) => seedCreatorId(c.name));
  const present = await query(`SELECT id, auth_id FROM users WHERE id IN (${ids.map(() => "?").join(", ")})`, ids);
  const authIds = new Map(present.rows.map((r) => [r.id, r.auth_id]));
  const available = selected.filter((c) => authIds.get(seedCreatorId(c.name)) === "dev:" + c.name);
  const skipped = selected.filter((c) => !available.includes(c)).map((c) => c.name);

  let supports = 0;
  const price = new Map(available.map((c) => [c.name, Number(c.columns.unit_price_cents ?? 500)]));
  for (const s of demoSupport(now)) {
    const unitPrice = price.get(s.creator);
    if (unitPrice === undefined) continue;
    const creatorId = seedCreatorId(s.creator);
    const paid = s.status === "paid";
    // Write the notification marker with the donation so a worker never sees an unmarked paid fixture.
    // Include existing fixture rows so re-running can repair a missing marker from the old seed.
    const rs = await query(
      `WITH added AS (
         INSERT INTO donations (id, creator_id, stripe_mode, method, tx_hash, units, amount_cents, currency, supporter_name,
           message, status, created_at, paid_at, reply, replied_at, liked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO NOTHING RETURNING id, creator_id, status
       ), demo_rows AS (
         SELECT id, creator_id, status FROM added
         UNION ALL
         SELECT id, creator_id, status FROM donations WHERE id = ? AND creator_id = ? AND NOT EXISTS (SELECT 1 FROM added)
       ), notifications AS (
         INSERT INTO support_notifications (donation_id, creator_id, status, attempted_at)
         SELECT id, creator_id, 'skipped', ? FROM demo_rows WHERE status = 'paid' ON CONFLICT DO NOTHING
       )
       SELECT count(*)::int AS count FROM added`,
      [
        `seed-${s.id}`,
        creatorId,
        s.mode,
        s.method,
        s.txHash ?? null,
        s.units,
        s.units * unitPrice,
        s.supporterName ?? "",
        s.message ?? "",
        s.status,
        s.at,
        paid ? s.at : null,
        s.reply ?? null,
        s.reply ? s.at + HOUR : null,
        s.liked ? s.at + HOUR : null,
        `seed-${s.id}`,
        creatorId,
        now,
      ],
    );
    supports += Number(rs.rows[0].count);
  }
  return { creators, supports, skipped };
}
