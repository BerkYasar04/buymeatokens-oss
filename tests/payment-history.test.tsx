import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Where each payment stands, on the Account page and in the CSV. The states are reached the way they are in production:
// through the functions that the PayPal IPN, Stripe reconciliation and the expiry job call. Real SQL, in memory.
const testDb = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock("../src/lib/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/lib/db")>();
  return {
    ...original,
    query: async (sql: string, args: unknown[] = []) => {
      let index = 0;
      const result = await testDb.db.query(sql.replace(/\?/g, () => `$${++index}`), args);
      return { rows: result.rows, rowsAffected: result.affectedRows ?? 0 };
    },
  };
});

import { PaymentHistory } from "../src/app/dashboard/account/payment-history";
import { SupportItem } from "../src/components/creator-profile";
import { SCHEMA, query } from "../src/lib/db";
import {
  attachSession,
  createPendingDonation,
  expireStale,
  getStats,
  markPaid,
  markPaypalPaid,
  markPaypalReversed,
  markStatus,
  markStripeClosed,
} from "../src/lib/donations";
import { listExportRows } from "../src/lib/payment-export";
import { CONFIRMED_SHOWN, UNCONFIRMED_SHOWN, paymentHistory } from "../src/lib/payment-history";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const START = Date.UTC(2026, 11, 1, 12);
let now = START;

type Checkout = Partial<Parameters<typeof createPendingDonation>[0]>;
const checkout = (fields: Checkout = {}) =>
  createPendingDonation({ creatorId: "maker", stripeMode: "live", units: 10, amountCents: 1000, supporterName: "Ada", message: "", ...fields });
const paypalCheckout = (fields: Checkout = {}) => checkout({ method: "paypal", ...fields });
async function stripeCheckout(fields: Checkout = {}) {
  const id = await checkout(fields);
  await attachSession(id, `cs_live_${id}`);
  return id;
}
/** What the daily job does first: anything still pending after 48 hours is expired by age. */
const expire = () => expireStale(now - 48 * HOUR);

let transfers = 0;
async function usdcRecord(status: string, { hash = `0x${++transfers}`, reason = null }: { hash?: string | null; reason?: string | null } = {}) {
  await query(
    `INSERT INTO usdc_payments (id, creator_id, address, tx_hash, status, reason, supporter_name, created_at, expires_at)
     VALUES (?, 'maker', '0xwallet', ?, ?, ?, 'Kai', ?, ?)`,
    [`usdc-${status}-${hash}`, hash, status, reason, now, now + 3 * DAY],
  );
}

const history = () => paymentHistory("maker", now);
const states = async () => {
  const { confirmed, unconfirmed } = await history();
  return [...confirmed, ...unconfirmed].map((payment) => payment.state);
};
const html = async () => renderToStaticMarkup(<PaymentHistory history={await history()} />);

beforeAll(async () => {
  testDb.db = new PGlite();
  await testDb.db.exec(SCHEMA);
});
beforeEach(async () => {
  await testDb.db.exec("TRUNCATE users CASCADE; TRUNCATE paypal_refunds");
  now = START;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  for (const id of ["maker", "other"]) {
    await query("INSERT INTO users (id, auth_id, username, created_at) VALUES (?, ?, ?, 1)", [id, `github:${id}`, id]);
  }
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => testDb.db.close());

describe("a PayPal payment", () => {
  it("is pending, settled, partially refunded, then reversed", async () => {
    const id = await paypalCheckout();
    expect(await states()).toEqual(["pending"]);

    now += HOUR;
    await markPaypalPaid(id, "TXN1", 1000, 10);
    expect((await history()).confirmed).toEqual([
      { id, state: "settled", method: "paypal", at: now, sentCents: 1000, refundedCents: 0, supporterName: "Ada" },
    ]);

    await markPaypalReversed("TXN1", "REFUND1", 200);
    expect((await history()).confirmed[0]).toMatchObject({ state: "partially_refunded", sentCents: 1000, refundedCents: 200 });

    await markPaypalReversed("TXN1", "REFUND2", 800);
    expect(await history()).toMatchObject({
      confirmed: [{ state: "reversed", sentCents: 1000, refundedCents: 1000 }],
      unconfirmed: [],
    });
  });

  it("leaves the list when nobody finished it, because PayPal never says so", async () => {
    await paypalCheckout();
    now += 49 * HOUR;
    await expire();
    expect(await states()).toEqual([]);
  });
});

describe("a Stripe payment", () => {
  it("is unresolved once we stop waiting, and settled when Stripe says it was paid after all", async () => {
    const id = await stripeCheckout();
    expect(await states()).toEqual(["pending"]);

    now += 49 * HOUR;
    await expire();
    expect(await states()).toEqual(["unresolved"]);

    await markPaid(id);
    expect(await history()).toMatchObject({ confirmed: [{ id, state: "settled", at: START }], unconfirmed: [] });
  });

  it("leaves the list when Stripe says nobody paid", async () => {
    const id = await stripeCheckout();
    now += 49 * HOUR;
    await expire();
    await markStripeClosed(id);
    expect(await states()).toEqual([]);
  });

  it("is unresolved only for as long as the daily job keeps asking", async () => {
    await stripeCheckout();
    now += 30 * DAY;
    await expire();
    expect(await states()).toEqual(["unresolved"]);
    now += 1;
    expect(await states()).toEqual([]);
  });

  it("never shows a checkout that couldn't be opened, though it is stored as failed like a reversal", async () => {
    await markStatus(await checkout(), "failed");
    expect(await states()).toEqual([]);
    expect(await listExportRows("maker")).toEqual([]);
  });
});

describe("a USDC transfer", () => {
  it("is listed from its hash until the network answers", async () => {
    await usdcRecord("sent", { reason: "pending" });
    await usdcRecord("verifying");
    await usdcRecord("expired", { reason: "rpc_error" });
    // Settled ones are counted by their donations row; refused ones, and records without a transfer, are nothing.
    for (const status of ["confirmed", "failed"]) await usdcRecord(status);
    for (const status of ["pending", "expired"]) await usdcRecord(status, { hash: null });
    // Anyone can submit a made-up hash. One the network never saw in three days may not claim to have been paid.
    await usdcRecord("expired", { reason: "pending" });
    const { confirmed, unconfirmed, unconfirmedTotal } = await history();
    expect(confirmed).toEqual([]);
    expect(unconfirmed.map((payment) => payment.state)).toEqual(["unresolved", "pending", "pending"]);
    expect(unconfirmed.every((payment) => payment.method === "usdc" && payment.cents === null)).toBe(true);
    expect(unconfirmedTotal).toBe(3);
  });
});

describe("the two lists", () => {
  it("keeps unconfirmed checkouts from hiding a payment, and never repeats a name typed into one", async () => {
    await markPaypalPaid(await paypalCheckout(), "TXN1", 1000, 10);
    await stripeCheckout({ supporterName: "Typed and left" });
    now += 49 * HOUR;
    await expire();
    for (let i = 0; i < 30; i++) await stripeCheckout({ supporterName: "Typed and left" });

    const result = await history();
    expect(result.confirmed).toHaveLength(1);
    expect(result.unconfirmed).toHaveLength(UNCONFIRMED_SHOWN);
    expect(result.unconfirmedTotal).toBe(31);
    // The one that may have been paid comes first, however many checkouts were opened since.
    expect(result.unconfirmed[0].state).toBe("unresolved");
    expect(JSON.stringify(result)).not.toContain("Typed and left");
  });

  it("shows the newest payments first and says when there are older ones", async () => {
    for (let i = 0; i <= CONFIRMED_SHOWN; i++) {
      now += HOUR;
      await markPaypalPaid(await paypalCheckout({ supporterName: `S${i}` }), `TXN${i}`, 1000, 10);
      expect((await history()).more).toBe(i === CONFIRMED_SHOWN);
    }
    const { confirmed } = await history();
    expect(confirmed).toHaveLength(CONFIRMED_SHOWN);
    expect(confirmed[0].supporterName).toBe(`S${CONFIRMED_SHOWN}`);
  });

  it("leaves out test mode and other creators", async () => {
    await markPaid(await stripeCheckout({ stripeMode: "test" }));
    await stripeCheckout({ stripeMode: "test" });
    await markPaid(await stripeCheckout({ creatorId: "other" }));
    await stripeCheckout({ creatorId: "other" });
    expect(await states()).toEqual([]);
  });
});

/** One of each: $10 settled, $10 with $2 back, $5 reversed, $7 by card. $25 still counts. */
async function oneOfEach() {
  await markPaypalPaid(await paypalCheckout(), "SETTLED", 1000, 10);
  now += HOUR;
  await markPaypalPaid(await paypalCheckout({ supporterName: "Grace" }), "PARTIAL", 1000, 10);
  await markPaypalReversed("PARTIAL", "R1", 200);
  now += HOUR;
  await markPaypalPaid(await paypalCheckout({ supporterName: "", amountCents: 500, units: 5 }), "REVERSED", 500, 5);
  await markPaypalReversed("REVERSED", "R2", 500);
  now += HOUR;
  await markPaid(await stripeCheckout({ supporterName: "Lin", amountCents: 700, units: 7 }));
}

describe("the amounts", () => {
  it("add up to the dashboard's total, on the page and in the file", async () => {
    await oneOfEach();
    const { cents } = await getStats("maker", "live");
    expect(cents).toBe(2500);
    const { confirmed } = await history();
    expect(confirmed.reduce((sum, p) => sum + p.sentCents - p.refundedCents, 0)).toBe(cents);

    const rows = await listExportRows("maker");
    expect(rows.map((r) => [r.supporterLabel, r.amount, r.refundedAmount, r.status])).toEqual([
      ["Ada", "10.00", "0.00", "settled"],
      ["Grace", "10.00", "2.00", "partially_refunded"],
      ["anonymous", "5.00", "5.00", "reversed"],
      ["Lin", "7.00", "0.00", "settled"],
    ]);
    expect(rows.reduce((sum, r) => sum + Number(r.amount) - Number(r.refundedAmount), 0)).toBe(25);
  });
});

describe("on the Account page", () => {
  it("shows what still counts, what went back and where each payment stands", async () => {
    await oneOfEach();
    const page = await html();
    expect(page).toContain("$2 of $10 refunded");
    for (const text of ["$8", "Settled", "Partially refunded", "Reversed", "Someone", "Dec 1, 2026 · Stripe"]) expect(page).toContain(text);
    expect(page).toMatch(/<s [^>]*>\$5<\/s>/);
    expect(page).not.toContain("Not confirmed");
  });

  it("sets apart what isn't confirmed, and says what to do about an unresolved one", async () => {
    for (let i = 0; i < 7; i++) await stripeCheckout();
    let page = await html();
    expect(page).toContain("No confirmed payments yet.");
    expect(page).toContain("Not confirmed");
    expect(page).toContain("And 2 more.");
    expect(page).not.toContain("look for it in your own account");

    now += 49 * HOUR;
    await expire();
    await usdcRecord("expired");
    page = await html();
    expect(page).toContain("look for it in your own account");
    expect(page).toContain("USDC transfer");
    expect(page).toContain("Amount unknown");
  });

  it("is one line when there is nothing", async () => {
    const page = await html();
    expect(page).toContain("No confirmed payments yet.");
    expect(page).not.toContain("Not confirmed");
  });
});

describe("recent support on the dashboard", () => {
  const item = (refundedCents?: number) =>
    renderToStaticMarkup(<SupportItem name="Grace" units={8} message="" at={START} amountCents={800} refundedCents={refundedCents} />);

  it("says how much was refunded next to an amount that got smaller", () => {
    expect(item(200)).toContain(" · $2 refunded");
    expect(item(0)).not.toContain("refunded");
    expect(item()).not.toContain("refunded");
  });
});
