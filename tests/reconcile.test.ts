import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");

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

import { SCHEMA, query } from "../src/lib/db";
import { encrypt } from "../src/lib/crypto";
import { syncAll, syncCreator, syncDonation } from "../src/lib/reconcile";
import { getUserById, type User } from "../src/lib/users";
import { listPending } from "../src/lib/donations";

const NOW = Date.now();
const CREATOR_ID = "maker";

const fetchMock = vi.fn<typeof fetch>();

async function creator(): Promise<User> {
  await query(
    `INSERT INTO users (id, auth_id, login, username, display_name, stripe_key_enc, stripe_mode, unit_price_cents, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'test', 500, ?)`,
    [CREATOR_ID, `github:${CREATOR_ID}`, CREATOR_ID, CREATOR_ID, "Maker", encrypt("rk_test_123"), NOW],
  );
  return (await getUserById(CREATOR_ID))!;
}

async function stripeDonation(id: string, minutesAgo: number) {
  await query(
    `INSERT INTO donations (id, creator_id, stripe_mode, stripe_session_id, units, amount_cents, supporter_name, message, status, method, created_at)
     VALUES (?, ?, 'test', ?, 1, 500, 'Ada', '', 'pending', 'stripe', ?)`,
    [id, CREATOR_ID, `cs_${id}`, NOW - minutesAgo * 60_000],
  );
}

async function statuses(): Promise<Record<string, string>> {
  const { rows } = await query("SELECT id, status FROM donations ORDER BY id");
  return Object.fromEntries(rows.map((r) => [String((r as { id: string }).id), String((r as { status: string }).status)]));
}

async function alerts(): Promise<string[]> {
  const { rows } = await query("SELECT tag FROM ops_events ORDER BY tag");
  return rows.map((r) => String((r as { tag: string }).tag));
}

/** A Stripe Checkout Session answer for the donation whose session id is in the URL. */
function paidSession(input: RequestInfo | URL): Response {
  const sessionId = decodeURIComponent(String(input).split("/").pop() ?? "");
  return Response.json({
    id: sessionId,
    url: null,
    status: "complete",
    payment_status: "paid",
    metadata: { donation_id: sessionId.replace(/^cs_/, "") },
  });
}

/** Stripe never answers: the request ends only when its signal aborts. */
function hangingFetch(_input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const signal = init?.signal;
    if (!signal) return; // without a signal this would hang forever, which is the bug
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

describe("Stripe reconciliation", () => {
  beforeAll(async () => {
    mocks.db = new PGlite();
    await mocks.db.exec(SCHEMA);
  });

  beforeEach(async () => {
    await mocks.db.exec("TRUNCATE users CASCADE; TRUNCATE ops_events");
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input) => paidSession(input));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await mocks.db.close();
  });

  it("gives every Stripe request a timeout", async () => {
    const user = await creator();
    await stripeDonation("d1", 5);
    const [donation] = await listPending(CREATOR_ID, 0, 10);

    expect(await syncDonation(donation, user)).toBe("paid");

    const init = fetchMock.mock.calls[0][1];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("stops checking when the caller's budget runs out, and leaves the rest pending", async () => {
    const user = await creator();
    await stripeDonation("d1", 30);
    await stripeDonation("d2", 20);
    await stripeDonation("d3", 10);
    fetchMock.mockImplementation(hangingFetch);

    const started = Date.now();
    await syncCreator(user, AbortSignal.timeout(50));

    expect(Date.now() - started).toBeLessThan(2_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await statuses()).toEqual({ d1: "pending", d2: "pending", d3: "pending" });
    // Running out of budget is expected, not an incident.
    expect(await alerts()).toEqual([]);

    // The next visit, with Stripe answering again, picks every one of them up.
    fetchMock.mockImplementation(async (input) => paidSession(input));
    await syncCreator(user, AbortSignal.timeout(5_000));
    expect(await statuses()).toEqual({ d1: "paid", d2: "paid", d3: "paid" });
  });

  it("stops the cron pass when its budget runs out", async () => {
    await creator();
    await stripeDonation("d1", 20);
    await stripeDonation("d2", 10);
    fetchMock.mockImplementation(hangingFetch);

    expect(await syncAll(AbortSignal.timeout(50))).toEqual({ checked: 2, paid: 0 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await statuses()).toEqual({ d1: "pending", d2: "pending" });
    expect(await alerts()).toEqual([]);
  });

  it("keeps checking the other donations when one Stripe request fails", async () => {
    const user = await creator();
    await stripeDonation("d1", 20);
    await stripeDonation("d2", 10);
    fetchMock.mockImplementationOnce(async () => Response.json({ error: { message: "boom" } }, { status: 500 }));

    await syncCreator(user, AbortSignal.timeout(5_000));

    expect(await statuses()).toEqual({ d1: "pending", d2: "paid" });
    expect(await alerts()).toEqual(["[reconcile]"]);
  });

  it("says so when Stripe answers with something unreadable, and picks the donation up on the next pass", async () => {
    const user = await creator();
    await stripeDonation("d1", 5);
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockImplementationOnce(async () => new Response("<html>Bad gateway</html>", { status: 200 }));

    await syncCreator(user, AbortSignal.timeout(5_000));

    expect(await statuses()).toEqual({ d1: "pending" });
    const { rows } = await query("SELECT tag, detail FROM ops_events");
    expect(rows).toHaveLength(1);
    expect(String(rows[0].tag)).toBe("[reconcile]");
    expect(String(rows[0].detail)).toContain("Stripe sent a response we couldn't read");

    await syncCreator(user, AbortSignal.timeout(5_000));
    expect(await statuses()).toEqual({ d1: "paid" });
  });

  it("confirms a paid session once when two dashboard loads reconcile it at the same time", async () => {
    const user = await creator();
    await stripeDonation("d1", 5);
    await query(
      `INSERT INTO webhook_endpoints (id, creator_id, slot, url, secret_enc, created_at)
       VALUES ('ep1', ?, 1, 'https://example.com/hook', ?, ?)`,
      [CREATOR_ID, encrypt("whsec_test"), NOW],
    );

    await Promise.all([syncCreator(user, AbortSignal.timeout(5_000)), syncCreator(user, AbortSignal.timeout(5_000))]);

    expect(await statuses()).toEqual({ d1: "paid" });
    const { rows } = await query("SELECT event_type FROM webhook_deliveries");
    expect(rows).toEqual([{ event_type: "support.confirmed" }]);
    expect(await alerts()).toEqual([]);
  });
});

describe("recovering checkouts that expired without Stripe saying so", () => {
  const DAY = 86_400_000;
  const budget = () => AbortSignal.timeout(5_000);

  beforeAll(async () => {
    mocks.db = new PGlite();
    await mocks.db.exec(SCHEMA);
  });

  beforeEach(async () => {
    await mocks.db.exec("TRUNCATE users CASCADE; TRUNCATE ops_events");
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input) => paidSession(input));
    vi.stubGlobal("fetch", fetchMock);
    await creator();
    await query(
      `INSERT INTO webhook_endpoints (id, creator_id, slot, url, secret_enc, created_at)
       VALUES ('ep1', ?, 1, 'https://example.com/hook', ?, ?)`,
      [CREATOR_ID, encrypt("whsec_test"), NOW],
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await mocks.db.close();
  });

  /** A row as the old code left it: expired by age, nothing else recorded. */
  async function expired(id: string, daysAgo: number) {
    await stripeDonation(id, daysAgo * 24 * 60);
    await query("UPDATE donations SET status = 'expired' WHERE id = ?", [id]);
  }

  const answer = (status: string) => async (input: RequestInfo | URL) =>
    Response.json({ ...(await paidSession(input).json()), status, payment_status: "unpaid" });

  const asked = () => fetchMock.mock.calls.length;
  const aDayLater = () => query("UPDATE donations SET stripe_checked_at = stripe_checked_at - ?", [DAY]);

  it("counts a paid one once, dated at its checkout", async () => {
    await expired("d1", 3);

    await Promise.all([syncAll(budget()), syncAll(budget())]);
    await syncAll(budget());

    const { rows } = await query("SELECT status, paid_at, created_at FROM donations");
    expect(rows[0]).toMatchObject({ status: "paid" });
    expect(rows[0].paid_at).toEqual(rows[0].created_at);
    expect((await query("SELECT event_type FROM webhook_deliveries")).rows).toEqual([{ event_type: "support.confirmed" }]);
  });

  it("never asks again once Stripe says it expired", async () => {
    await expired("d1", 3);
    fetchMock.mockImplementation(answer("expired"));

    await syncAll(budget());
    await aDayLater();
    await syncAll(budget());

    expect(asked()).toBe(1);
    expect(await statuses()).toEqual({ d1: "expired" });
  });

  it("asks at most once a day while Stripe has no final answer", async () => {
    await expired("d1", 3);
    fetchMock.mockImplementation(answer("complete")); // a delayed payment method that hasn't settled

    await syncAll(budget());
    await syncAll(budget());
    expect(asked()).toBe(1);

    await aDayLater();
    fetchMock.mockImplementation(async (input) => paidSession(input));
    await syncAll(budget());
    expect(await statuses()).toEqual({ d1: "paid" });
  });

  it("moves on from one that fails, and leaves alone anything older than 30 days", async () => {
    await expired("old", 31);
    await expired("d1", 4);
    await expired("d2", 3);
    fetchMock.mockImplementationOnce(async () => Response.json({ error: { message: "boom" } }, { status: 500 }));

    await syncAll(budget());
    await syncAll(budget());

    expect(asked()).toBe(2);
    expect(await statuses()).toEqual({ d1: "expired", d2: "paid", old: "expired" });
  });
});
