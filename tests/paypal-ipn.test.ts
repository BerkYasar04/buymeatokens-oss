import { PGlite } from "@electric-sql/pglite";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  db: null as unknown as PGlite,
  revalidatePath: vi.fn(),
}));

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

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { SCHEMA, query } from "../src/lib/db";
import { POST } from "../src/app/api/paypal/ipn/route";
import { deleteAccount } from "../src/lib/account-deletion";
import { getStats } from "../src/lib/donations";

const NOW = Date.now();
const CREATOR_ID = "maker";
const DONATION_ID = "don-1";
const TXN_ID = "TXN-1";
const PAYPAL_EMAIL = "maker@example.com";

const fetchMock = vi.fn<typeof fetch>();

async function creator() {
  await query(
    `INSERT INTO users (id, auth_id, login, username, display_name, paypal_email, unit_price_cents, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 500, ?)`,
    [CREATOR_ID, `github:${CREATOR_ID}`, CREATOR_ID, CREATOR_ID, "Maker", PAYPAL_EMAIL, NOW],
  );
}

async function paypalDonation(id = DONATION_ID, creatorId = CREATOR_ID, asked = { units: 1, amountCents: 500 }) {
  await query(
    `INSERT INTO donations (id, creator_id, stripe_mode, units, amount_cents, supporter_name, message, status, method, created_at)
     VALUES (?, ?, 'live', ?, ?, 'Ada', 'Thanks!', 'pending', 'paypal', ?)`,
    [id, creatorId, asked.units, asked.amountCents, NOW],
  );
}

/** What the operator will be told about, by tag. */
async function alerts(): Promise<string[]> {
  const { rows } = await query("SELECT tag FROM ops_events ORDER BY tag");
  return rows.map((r) => String((r as { tag: string }).tag));
}

async function donationRow(id = DONATION_ID) {
  const { rows } = await query(
    "SELECT status, tx_hash, amount_cents, units FROM donations WHERE id = ?",
    [id],
  );
  return rows[0] as { status: string; tx_hash: string | null; amount_cents: number; units: number };
}

function ipnBody(overrides: Record<string, string> = {}): string {
  return new URLSearchParams({
    payment_status: "Completed",
    txn_id: TXN_ID,
    custom: DONATION_ID,
    business: PAYPAL_EMAIL,
    receiver_email: PAYPAL_EMAIL,
    mc_currency: "USD",
    mc_gross: "15.00",
    ...overrides,
  }).toString();
}

async function postIpn(body: string): Promise<Response> {
  return POST(
    new Request("http://localhost/api/paypal/ipn", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }),
  );
}

describe("POST /api/paypal/ipn", () => {
  beforeAll(async () => {
    mocks.db = new PGlite();
    await mocks.db.exec(SCHEMA);
  });

  beforeEach(async () => {
    await mocks.db.exec("TRUNCATE users CASCADE; TRUNCATE ops_events; TRUNCATE paypal_refunds");
    await creator();
    await paypalDonation();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => new Response("VERIFIED", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    mocks.revalidatePath.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await mocks.db.close();
  });

  it("ignores an unverified message", async () => {
    fetchMock.mockImplementation(async () => new Response("INVALID", { status: 200 }));

    const res = await postIpn(ipnBody());

    expect(res.status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "pending", tx_hash: null });
  });

  it("ignores a payment to a different receiver email", async () => {
    const res = await postIpn(
      ipnBody({ business: "someone-else@example.com", receiver_email: "someone-else@example.com" }),
    );

    expect(res.status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "pending", tx_hash: null });
  });

  it("ignores a currency other than USD", async () => {
    const res = await postIpn(ipnBody({ mc_currency: "EUR" }));

    expect(res.status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "pending", tx_hash: null });
  });

  it("ignores an amount under $1", async () => {
    const res = await postIpn(ipnBody({ mc_gross: "0.50" }));

    expect(res.status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "pending", tx_hash: null });
  });

  it("ignores a Pending payment", async () => {
    const res = await postIpn(ipnBody({ payment_status: "Pending" }));

    expect(res.status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "pending", tx_hash: null });
  });

  it("counts a completed payment once, at 1M AI tokens per dollar paid", async () => {
    const res = await postIpn(ipnBody());

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("OK");
    // The checkout asked for $5 and $15 arrived: the tokens follow the money, at 1M per dollar.
    expect(await donationRow()).toMatchObject({
      status: "paid",
      tx_hash: TXN_ID,
      amount_cents: 1500,
      units: 15,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/maker");
  });

  it("counts the same IPN sent twice only once", async () => {
    expect((await postIpn(ipnBody())).status).toBe(200);
    expect((await postIpn(ipnBody())).status).toBe(200);

    expect(await donationRow()).toMatchObject({
      status: "paid",
      tx_hash: TXN_ID,
      amount_cents: 1500,
      units: 15,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);
  });

  it("counts the same IPN once when both copies arrive at the same time", async () => {
    await query(
      `INSERT INTO webhook_endpoints (id, creator_id, slot, url, secret_enc, created_at)
       VALUES ('ep1', ?, 1, 'https://example.com/hook', 'unused', ?)`,
      [CREATOR_ID, NOW],
    );

    const results = await Promise.all([postIpn(ipnBody()), postIpn(ipnBody())]);

    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await donationRow()).toMatchObject({ status: "paid", tx_hash: TXN_ID, amount_cents: 1500, units: 15 });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);
    const { rows } = await query("SELECT event_type FROM webhook_deliveries");
    expect(rows).toEqual([{ event_type: "support.confirmed" }]);
    expect(await alerts()).toEqual([]);
  });

  it("keeps the amount the supporter picked when the payment is exactly what the checkout asked", async () => {
    // Opened when this creator still charged $5 per 1M: 3M for $15.
    await query("DELETE FROM donations WHERE id = ?", [DONATION_ID]);
    await paypalDonation(DONATION_ID, CREATOR_ID, { units: 3, amountCents: 1500 });
    expect((await postIpn(ipnBody())).status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "paid", amount_cents: 1500, units: 3 });
  });

  it("stops counting a paid donation on a Refunded message", async () => {
    expect((await postIpn(ipnBody())).status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "paid" });

    const res = await postIpn(
      ipnBody({ payment_status: "Refunded", txn_id: "REFUND-1", parent_txn_id: TXN_ID, mc_gross: "-15.00" }),
    );

    expect(res.status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "failed", tx_hash: TXN_ID });
  });

  it("stops counting a paid donation on a Reversed message", async () => {
    expect((await postIpn(ipnBody())).status).toBe(200);

    const res = await postIpn(
      ipnBody({ payment_status: "Reversed", txn_id: "REVERSED-1", parent_txn_id: TXN_ID, mc_gross: "-15.00" }),
    );

    expect(res.status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "failed" });
  });

  describe("tells the operator", () => {
    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    it("about a message PayPal didn't verify", async () => {
      fetchMock.mockImplementation(async () => new Response("INVALID", { status: 200 }));
      await postIpn(ipnBody());
      expect(await alerts()).toEqual(["[paypal ipn] not verified by PayPal"]);
    });

    it("about money that went to another receiver or currency", async () => {
      await postIpn(ipnBody({ mc_currency: "EUR" }));
      await postIpn(ipnBody({ business: "x@example.com", receiver_email: "x@example.com" }));
      expect(await alerts()).toEqual(["[paypal ipn] payment does not match the support"]);
      const { rows } = await query("SELECT count, detail FROM ops_events");
      expect(Number(rows[0].count)).toBe(2);
      expect(String(rows[0].detail)).toContain("other receiver");
    });

    it("about a payment PayPal holds, with the reason", async () => {
      await postIpn(ipnBody({ payment_status: "Pending", pending_reason: "unilateral" }));
      expect(await alerts()).toEqual(["[paypal ipn] pending at PayPal: unilateral"]);
    });

    it("about a completed payment that matches no support", async () => {
      await postIpn(ipnBody({ custom: "no-such-donation" }));
      expect(await alerts()).toEqual(["[paypal ipn] completed payment for no known support"]);
    });

    it("about a completed payment for a creator who removed PayPal", async () => {
      await query("UPDATE users SET paypal_email = NULL WHERE id = ?", [CREATOR_ID]);
      await postIpn(ipnBody());
      expect(await alerts()).toEqual(["[paypal ipn] completed payment for a creator without PayPal"]);
    });

    it("about nothing when a payment is simply counted, even twice", async () => {
      await postIpn(ipnBody());
      await postIpn(ipnBody());
      expect(await alerts()).toEqual([]);
    });

    it("when PayPal can't be reached", async () => {
      fetchMock.mockRejectedValue(new Error("fetch failed"));
      await postIpn(ipnBody());
      expect(await alerts()).toEqual(["[paypal ipn] verify"]);
    });
  });

  it("answers 503 when the payment couldn't be recorded, so PayPal sends it again", async () => {
    await mocks.db.exec(`
      CREATE OR REPLACE FUNCTION ipn_boom() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'disk full'; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER ipn_boom BEFORE UPDATE ON donations FOR EACH ROW EXECUTE FUNCTION ipn_boom();`);
    try {
      const res = await postIpn(ipnBody());
      expect(res.status).toBe(503);
      expect(await donationRow()).toMatchObject({ status: "pending", tx_hash: null });
    } finally {
      await mocks.db.exec("DROP TRIGGER ipn_boom ON donations");
    }
    // PayPal's retry then goes through.
    expect((await postIpn(ipnBody())).status).toBe(200);
    expect(await donationRow()).toMatchObject({ status: "paid", tx_hash: TXN_ID });
  });

  it("answers 503 when PayPal is unreachable so PayPal retries", async () => {
    fetchMock.mockRejectedValue(new Error("fetch failed"));

    const res = await postIpn(ipnBody());

    expect(res.status).toBe(503);
    expect(await res.text()).toBe("Retry");
    expect(await donationRow()).toMatchObject({ status: "pending", tx_hash: null });
  });
});

describe("PayPal refunds", () => {
  beforeAll(async () => {
    mocks.db = new PGlite();
    await mocks.db.exec(SCHEMA);
  });
  afterAll(async () => {
    await mocks.db.close();
  });
  beforeEach(async () => {
    await mocks.db.exec("TRUNCATE users CASCADE; TRUNCATE ops_events; TRUNCATE paypal_refunds");
    await creator();
    await paypalDonation(DONATION_ID, CREATOR_ID, { units: 10, amountCents: 1000 });
    await query(
      `INSERT INTO webhook_endpoints (id, creator_id, slot, url, secret_enc, created_at)
       VALUES ('ep', ?, 1, 'https://hooks.example.com/a', 'x', ?)`,
      [CREATOR_ID, NOW],
    );
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => new Response("VERIFIED", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const completed = () => postIpn(ipnBody({ mc_gross: "10.00" }));
  const refund = (gross: string, txn = "REF-1", status = "Refunded") =>
    postIpn(ipnBody({ payment_status: status, txn_id: txn, parent_txn_id: TXN_ID, mc_gross: gross }));
  const stats = () => getStats(CREATOR_ID, "live");
  const events = async () =>
    (await query("SELECT event_type FROM webhook_deliveries ORDER BY event_type")).rows.map((r) => String(r.event_type));

  it("keeps $8 of $10 after a $2 refund", async () => {
    await completed();
    await refund("-2.00");
    expect(await stats()).toEqual({ cents: 800, units: 8, supporters: 1 });
    expect(await donationRow()).toMatchObject({ status: "paid", amount_cents: 800, units: 8 });
    // The support still stands, so integrations are not told it was reversed.
    expect(await events()).toEqual(["support.confirmed"]);
  });

  it("subtracts a redelivered refund once, also when both copies arrive together", async () => {
    await completed();
    await Promise.all([refund("-2.00"), refund("-2.00")]);
    await refund("-2.00");
    await completed();
    expect(await stats()).toMatchObject({ cents: 800, units: 8 });
  });

  it("adds up separate partial refunds and reverses the support once nothing is left", async () => {
    await completed();
    await refund("-2.00", "REF-1");
    await refund("-3.00", "REF-2");
    expect(await stats()).toMatchObject({ cents: 500, units: 5 });
    await refund("-5.00", "REF-3");
    await refund("-5.00", "REF-3");
    expect(await stats()).toEqual({ cents: 0, units: 0, supporters: 0 });
    expect(await donationRow()).toMatchObject({ status: "failed" });
    expect(await events()).toEqual(["support.confirmed", "support.reversed"]);
  });

  it("removes the whole payment on a full reversal, and a redelivered Completed does not bring it back", async () => {
    await completed();
    await refund("-10.00", "REF-1", "Reversed");
    await completed();
    expect(await stats()).toMatchObject({ cents: 0, supporters: 0 });
  });

  it("applies a refund that arrives before the payment it refunds", async () => {
    await refund("-2.00");
    expect(await stats()).toMatchObject({ cents: 0, supporters: 0 });
    await completed();
    await completed();
    expect(await stats()).toMatchObject({ cents: 800, units: 8 });
  });

  it("removes the whole payment when the refunded amount can't be read", async () => {
    await completed();
    await postIpn(ipnBody({ payment_status: "Refunded", txn_id: "REF-1", parent_txn_id: TXN_ID, mc_gross: "" }));
    expect(await stats()).toMatchObject({ cents: 0, supporters: 0 });
    expect(await alerts()).toContain("[paypal ipn] refund amount unreadable, whole payment removed");
  });

  it("counts two different refunds that arrive together", async () => {
    await completed();
    await Promise.all([refund("-2.00", "REF-1"), refund("-3.00", "REF-2")]);
    expect(await stats()).toMatchObject({ cents: 500, units: 5 });
  });

  it("applies a partial refund to a support recorded before refunds were tracked, after the schema ran again", async () => {
    await query("UPDATE donations SET status = 'paid', tx_hash = ?, paid_at = ? WHERE id = ?", [TXN_ID, NOW, DONATION_ID]);
    await mocks.db.exec(SCHEMA);
    await refund("-2.00");
    expect(await stats()).toMatchObject({ cents: 800, units: 8 });
  });

  it("deletes the refunds with the creator's account", async () => {
    await completed();
    await refund("-2.00");
    await deleteAccount(CREATOR_ID, "self_service");
    expect((await query("SELECT * FROM paypal_refunds")).rows).toEqual([]);
  });

  it("keeps tokens proportional for a support bought at an older rate", async () => {
    await query("UPDATE donations SET units = 2, amount_cents = 1000 WHERE id = ?", [DONATION_ID]);
    await completed();
    await refund("-5.00");
    expect(await stats()).toMatchObject({ cents: 500, units: 1 });
  });
});
