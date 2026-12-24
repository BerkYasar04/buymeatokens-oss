import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Every page charges 1M AI tokens = $1. A price a creator saved before (users.unit_price_cents) is never read.

process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.APP_URL = "https://buymeatokens.test";

// A fake key, assembled at runtime so secret scanners don't mistake it for a real one.
const TEST_KEY = ["rk", "test", "51PricingTestKeyNotReal000"].join("_");

const mocks = vi.hoisted(() => ({ db: null as unknown as PGlite }));

vi.mock("../src/lib/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/lib/db")>();
  return {
    ...original,
    query: async (sql: string, args: unknown[] = []) => {
      let index = 0;
      const result = await mocks.db.query(sql.replace(/\?/g, () => `$${++index}`), args);
      return { rows: result.rows, rowsAffected: result.affectedRows ?? 0 };
    },
  };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error(`REDIRECT ${url}`), { url });
  },
}));

import { SCHEMA, query } from "../src/lib/db";
import { encrypt } from "../src/lib/crypto";
import { startCheckout, startPaypal } from "../src/app/[username]/actions";
import { MAX_SUPPORT_UNITS, SUPPORT_BUNDLES, TOKEN_PRICE_CENTS, creditedUnits, supportCents, unitsForCents } from "../src/lib/pricing";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function redirectOf(action: () => Promise<unknown>): Promise<string> {
  try {
    await action();
  } catch (error) {
    const url = (error as { url?: string }).url;
    if (url) return url;
    throw error;
  }
  throw new Error("expected a redirect");
}

const latestDonation = async () =>
  (await query("SELECT units, amount_cents, method FROM donations ORDER BY created_at DESC, id DESC LIMIT 1")).rows[0] as {
    units: number;
    amount_cents: number;
    method: string;
  };

beforeAll(async () => {
  mocks.db = new PGlite();
  await mocks.db.exec(SCHEMA);
});
beforeEach(async () => {
  await mocks.db.exec("TRUNCATE users CASCADE");
  // A creator who picked $5 per 1M back when creators set a price.
  await query(
    `INSERT INTO users (id, auth_id, login, username, display_name, created_at, unit_price_cents, paypal_email, stripe_key_enc, stripe_mode)
     VALUES ('maker', 'github:1', 'maker', 'maker', 'Maker', 1, 500, 'maker@example.com', ?, 'test')`,
    [encrypt(TEST_KEY)],
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
afterAll(async () => mocks.db.close());

describe("the fixed rate", () => {
  it("is 1M AI tokens = $1, with token amounts to pick from and a cap", () => {
    expect(TOKEN_PRICE_CENTS).toBe(100);
    expect(SUPPORT_BUNDLES).toEqual([5, 10, 25]);
    expect(MAX_SUPPORT_UNITS).toBe(500);
    expect(supportCents(5)).toBe(500);
    expect(supportCents(MAX_SUPPORT_UNITS)).toBe(50_000);
    expect(unitsForCents(1500)).toBe(15);
    expect(unitsForCents(149)).toBe(1);
    expect(unitsForCents(150)).toBe(2);
  });

  it("credits the picked amount when the payment matches the checkout, and the paid dollars otherwise", () => {
    expect(creditedUnits(1000, { units: 10, amountCents: 1000 })).toBe(10);
    // A checkout opened under a creator's old $5 price keeps the 3M the supporter picked.
    expect(creditedUnits(1500, { units: 3, amountCents: 1500 })).toBe(3);
    expect(creditedUnits(2000, { units: 3, amountCents: 1500 })).toBe(20);
    expect(creditedUnits(700, null)).toBe(7);
    expect(creditedUnits(700, { units: 0, amountCents: 700 })).toBe(7);
  });
});

describe("checkouts ignore a creator's old price", () => {
  it("PayPal asks for $1 per 1M and records what was picked", async () => {
    const url = new URL(await redirectOf(() => startPaypal(form({ username: "maker", units: "10" }))));
    expect(url.searchParams.get("amount")).toBe("10.00");
    expect(await latestDonation()).toMatchObject({ units: 10, amount_cents: 1000, method: "paypal" });
  });

  it("caps the amount on the server and never goes under 1M", async () => {
    const big = new URL(await redirectOf(() => startPaypal(form({ username: "maker", units: "100000" }))));
    expect(big.searchParams.get("amount")).toBe("500.00");
    expect(await latestDonation()).toMatchObject({ units: MAX_SUPPORT_UNITS, amount_cents: 50_000 });
    const small = new URL(await redirectOf(() => startPaypal(form({ username: "maker", units: "-3" }))));
    expect(small.searchParams.get("amount")).toBe("1.00");
  });

  it("Stripe charges $1 per 1M AI tokens, as many as were picked", async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      void init;
      return new Response(JSON.stringify({ id: "cs_test_1", url: "https://checkout.stripe.test/c/1" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetch);
    expect(await redirectOf(() => startCheckout(form({ username: "maker", units: "25" })))).toBe("https://checkout.stripe.test/c/1");
    const body = new URLSearchParams(String(fetch.mock.calls[0][1]?.body));
    expect(body.get("line_items[0][price_data][unit_amount]")).toBe("100");
    expect(body.get("line_items[0][quantity]")).toBe("25");
    expect(await latestDonation()).toMatchObject({ units: 25, amount_cents: 2500 });
  });
});
