import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Where each payment stands, on the Account page and in the CSV. The states are reached the way they are in production:
// through the functions that the PayPal IPN, Stripe reconciliation, the USDC check and the expiry jobs call. Real SQL,
// in memory; only the answer from Base is made up.
const mocks = vi.hoisted(() => ({ db: null as unknown as PGlite, base: null as unknown as () => unknown }));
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
vi.mock("../src/lib/usdc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/usdc")>()),
  checkUsdcTransfer: async () => mocks.base(),
}));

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
import { CONFIRMED_SHOWN, UNRESOLVED_SHOWN, paymentHistory } from "../src/lib/payment-history";
import { attemptUsdcPayment, createUsdcPayment, openUsdcPayment, recheckUsdcPayments } from "../src/lib/usdc-payments";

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
/** A supporter submits a transaction, and the site asks Base about it once. */
async function submitTransfer(base: () => unknown) {
  mocks.base = base;
  const input = { creatorId: "maker", address: "0xwallet", txHash: `0x${++transfers}`, supporterName: "Kai", message: "" };
  await attemptUsdcPayment(await openUsdcPayment(input, now), now);
}
const rpcDown = () => {
  throw new Error("RPC down");
};
const neverSeen = () => ({ ok: false, reason: "pending" });
const tooOld = () => ({ ok: false, reason: "too_old" });

const history = () => paymentHistory("maker", now);
/** The states of the payments, and how much isn't confirmed. */
const summary = async () => {
  const { confirmed, unresolvedTotal, pending } = await history();
  return { confirmed: confirmed.map((payment) => payment.state), unresolved: unresolvedTotal, pending };
};
const NOTHING = { confirmed: [], unresolved: 0, pending: 0 };
const html = async () => renderToStaticMarkup(<PaymentHistory history={await history()} />);

beforeAll(async () => {
  mocks.db = new PGlite();
  await mocks.db.exec(SCHEMA);
});
beforeEach(async () => {
  await mocks.db.exec("TRUNCATE users CASCADE; TRUNCATE paypal_refunds");
  now = START;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const id of ["maker", "other"]) {
    await query("INSERT INTO users (id, auth_id, username, created_at) VALUES (?, ?, ?, 1)", [id, `github:${id}`, id]);
  }
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => mocks.db.close());

describe("a PayPal payment", () => {
  const paid = async (txn = "TXN1") => markPaypalPaid(await paypalCheckout(), txn, 1000, 10);

  it("is pending, settled, partially refunded, then reversed", async () => {
    const id = await paypalCheckout();
    expect(await summary()).toEqual({ ...NOTHING, pending: 1 });

    now += HOUR;
    await markPaypalPaid(id, "TXN1", 1000, 10);
    expect(await summary()).toEqual({ ...NOTHING, confirmed: ["settled"] });
    expect((await history()).confirmed).toEqual([
      { id, state: "settled", method: "paypal", at: now, sentCents: 1000, refundedCents: 0, supporterName: "Ada" },
    ]);

    await markPaypalReversed("TXN1", "REFUND1", 200);
    expect((await history()).confirmed[0]).toMatchObject({ state: "partially_refunded", sentCents: 1000, refundedCents: 200 });

    await markPaypalReversed("TXN1", "REFUND2", 800);
    expect((await history()).confirmed[0]).toMatchObject({ state: "reversed", sentCents: 1000, refundedCents: 1000 });
  });

  it("doesn't claim to know what went back when nobody recorded it", async () => {
    const reversed = { state: "reversed", sentCents: 1000, refundedCents: null };
    // PayPal's message didn't say how much, first at once and then after a refund that did say.
    await paid();
    await markPaypalReversed("TXN1");
    expect((await history()).confirmed[0]).toMatchObject(reversed);
    now += HOUR;
    await paid("TXN2");
    await markPaypalReversed("TXN2", "REFUND1", 200);
    await markPaypalReversed("TXN2");
    expect((await history()).confirmed[0]).toMatchObject(reversed);

    // Before partial refunds were tracked, a $2 refund took the whole payment off and left no other trace. One that
    // arrives now is recorded, but doesn't say what the first one was.
    now += HOUR;
    await paid("OLD");
    await query("UPDATE donations SET status = 'failed' WHERE tx_hash = 'OLD'");
    expect((await history()).confirmed[0]).toMatchObject(reversed);
    await markPaypalReversed("OLD", "REFUND2", 1000);
    expect((await history()).confirmed[0]).toMatchObject(reversed);

    expect((await listExportRows("maker")).map((r) => [r.amount, r.status, r.refundedAmount])).toEqual(Array(3).fill(["10.00", "reversed", ""]));
    expect(await html()).toContain("PayPal · refund amount not recorded");
  });

  it("is gone when nobody finished it, because PayPal never says so", async () => {
    await paypalCheckout();
    now += 49 * HOUR;
    await expire();
    expect(await summary()).toEqual(NOTHING);
  });
});

describe("a Stripe payment", () => {
  it("is unresolved once we stop waiting, and settled when Stripe says it was paid after all", async () => {
    const id = await stripeCheckout();
    expect(await summary()).toEqual({ ...NOTHING, pending: 1 });

    now += 49 * HOUR;
    await expire();
    expect(await history()).toMatchObject({ unresolved: [{ id, method: "stripe", at: START, cents: 1000 }], unresolvedTotal: 1, pending: 0 });

    await markPaid(id);
    expect(await history()).toMatchObject({ confirmed: [{ id, state: "settled", at: START }], unresolvedTotal: 0 });
  });

  it("is gone when Stripe says nobody paid", async () => {
    const id = await stripeCheckout();
    now += 49 * HOUR;
    await expire();
    await markStripeClosed(id);
    expect(await summary()).toEqual(NOTHING);
  });

  it("is unresolved only for as long as the daily job keeps asking", async () => {
    await stripeCheckout();
    now += 30 * DAY;
    await expire();
    expect((await summary()).unresolved).toBe(1);
    now += 1;
    expect((await summary()).unresolved).toBe(0);
  });

  it("never shows a checkout that couldn't be opened, though it is stored as failed like a reversal", async () => {
    await markStatus(await checkout(), "failed");
    expect(await summary()).toEqual(NOTHING);
    expect(await listExportRows("maker")).toEqual([]);
  });
});

describe("a USDC transfer", () => {
  it("is pending while Base can't be asked, then unresolved", async () => {
    await submitTransfer(rpcDown);
    expect(await summary()).toEqual({ ...NOTHING, pending: 1 });
    now += 3 * DAY;
    await recheckUsdcPayments(now);
    expect(await history()).toMatchObject({ unresolved: [{ method: "usdc", at: START, cents: null }], pending: 0 });
  });

  it("is counted once it is confirmed, and gone when Base refuses it", async () => {
    await submitTransfer(() => ({ ok: true, amountCents: 1250 }));
    await submitTransfer(() => ({ ok: false, reason: "no_transfer" }));
    expect(await history()).toMatchObject({ confirmed: [{ state: "settled", method: "usdc", sentCents: 1250 }], unresolvedTotal: 0, pending: 0 });
  });

  it("can't claim to have been paid when Base never saw it, or it is too old to count", async () => {
    // Anyone can submit these: a made-up hash, or any old transfer to the creator's public address.
    await submitTransfer(neverSeen);
    await submitTransfer(tooOld);
    // The first may still show up. The second already has its answer.
    expect(await summary()).toEqual({ ...NOTHING, pending: 1 });
    now += 3 * DAY;
    await recheckUsdcPayments(now);
    expect(await summary()).toEqual(NOTHING);
  });

  it("isn't one until a transaction is submitted", async () => {
    await createUsdcPayment({ creatorId: "maker", address: "0xwallet", expectedAmountCents: 500, now });
    expect(await summary()).toEqual(NOTHING);
    now += 3 * DAY;
    await recheckUsdcPayments(now);
    expect(await summary()).toEqual(NOTHING);
  });
});

describe("what isn't confirmed", () => {
  it("never hides a payment, or an unresolved one, and never repeats a name typed into it", async () => {
    await markPaypalPaid(await paypalCheckout(), "TXN1", 1000, 10);
    const lost = await stripeCheckout({ supporterName: "Typed and left" });
    now += 49 * HOUR;
    await expire();
    for (let i = 0; i < 30; i++) await stripeCheckout({ supporterName: "Typed and left" });

    const result = await history();
    expect(result.confirmed).toHaveLength(1);
    expect(result.unresolved.map((payment) => payment.id)).toEqual([lost]);
    expect(result.pending).toBe(30);
    expect(JSON.stringify(result)).not.toContain("Typed and left");
  });

  it("lists the newest unresolved ones and counts the rest", async () => {
    for (let i = 0; i < UNRESOLVED_SHOWN + 2; i++) {
      now += 1;
      await stripeCheckout();
    }
    now += 49 * HOUR;
    await expire();
    const { unresolved, unresolvedTotal } = await history();
    expect(unresolved.map((payment) => payment.at)).toEqual([7, 6, 5, 4, 3].map((i) => START + i));
    expect(unresolvedTotal).toBe(UNRESOLVED_SHOWN + 2);
  });
});

describe("the payments", () => {
  it("come newest first, and say when there are older ones", async () => {
    for (let i = 0; i <= CONFIRMED_SHOWN; i++) {
      now += HOUR;
      await markPaypalPaid(await paypalCheckout({ supporterName: `S${i}` }), `TXN${i}`, 1000, 10);
      expect((await history()).more).toBe(i === CONFIRMED_SHOWN);
    }
    const { confirmed } = await history();
    expect(confirmed).toHaveLength(CONFIRMED_SHOWN);
    expect(confirmed[0].supporterName).toBe(`S${CONFIRMED_SHOWN}`);
  });

  it("leave out test mode and other creators", async () => {
    for (const fields of [{ stripeMode: "test" }, { creatorId: "other" }] satisfies Checkout[]) {
      await markPaid(await stripeCheckout(fields));
      await stripeCheckout(fields);
    }
    expect(await summary()).toEqual(NOTHING);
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
  it("add up to the creator's total the way the page and the docs say, on the page and in the file", async () => {
    await oneOfEach();
    const { cents } = await getStats("maker", "live");
    expect(cents).toBe(2500);
    const kept = (await history()).confirmed.filter((p) => p.state !== "reversed");
    expect(kept.reduce((sum, p) => sum + p.sentCents - p.refundedCents!, 0)).toBe(cents);

    const rows = await listExportRows("maker");
    expect(rows.map((r) => [r.supporterLabel, r.amount, r.refundedAmount, r.status])).toEqual([
      ["Ada", "10.00", "0.00", "settled"],
      ["Grace", "10.00", "2.00", "partially_refunded"],
      ["anonymous", "5.00", "5.00", "reversed"],
      ["Lin", "7.00", "0.00", "settled"],
    ]);
    expect(rows.filter((r) => r.status !== "reversed").reduce((sum, r) => sum + Number(r.amount) - Number(r.refundedAmount), 0)).toBe(25);
  });
});

describe("on the Account page", () => {
  it("shows what still counts, what went back and where each payment stands", async () => {
    await oneOfEach();
    const page = await html();
    expect(page).toContain("$2 of $10 refunded");
    for (const text of ["$8", "Settled", "Partially refunded", "Reversed", "Someone", "Dec 1, 2026 · Stripe"]) expect(page).toContain(text);
    expect(page).toMatch(/<s [^>]*>\$5<\/s>/);
    for (const text of ["Unresolved", "pending", "not recorded"]) expect(page).not.toContain(text);
  });

  it("sets apart what isn't confirmed, and says what to do about an unresolved one", async () => {
    await stripeCheckout();
    await submitTransfer(rpcDown);
    expect(await html()).toContain("2 pending.");
    expect(await html()).not.toContain("Unresolved");

    now += 3 * DAY;
    await expire();
    await recheckUsdcPayments(now);
    const page = await html();
    expect(page).toContain("Look for them in your own account.");
    for (const text of ["No confirmed payments yet.", "Stripe checkout", "$10", "USDC transfer", "Amount unknown"]) expect(page).toContain(text);
    expect(page).not.toContain("pending");
    expect(page).not.toContain("Ada");
  });

  it("is one line when there is nothing", async () => {
    const page = await html();
    expect(page).toContain("No confirmed payments yet.");
    for (const text of ["Unresolved", "pending"]) expect(page).not.toContain(text);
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
