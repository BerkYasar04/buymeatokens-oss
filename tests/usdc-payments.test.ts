import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, onTestFinished } from "vitest";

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
import {
  USDC_MAX_AGE_MS,
  VERIFY_LEASE_MS,
  attemptUsdcPayment,
  createUsdcPayment,
  openUsdcPayment,
  UNCONFIRMED_RETENTION_MS,
  pruneUsdcPayments,
  recheckUsdcPayments,
} from "../src/lib/usdc-payments";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const SENDER = "0x1111111111111111111111111111111111111111";
const WALLET = "0x2222222222222222222222222222222222222222";
const TX = `0x${"ab".repeat(32)}`;
const NOW = Date.now();

const pad = (a: string) => `0x000000000000000000000000${a.slice(2).toLowerCase()}`;
const rpcResult = (result: unknown) =>
  new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });

const fetchMock = vi.fn();

/** Healthy chain: a transfer to the wallet in a fresh block ($10 by default). */
function chainOk(amount = 10_000_000n) {
  fetchMock.mockImplementation(async (_u: unknown, init?: { body?: unknown }) => {
    const { method } = JSON.parse(String(init?.body)) as { method: string };
    if (method === "eth_getTransactionReceipt") {
      return rpcResult({
        status: "0x1",
        blockNumber: "0x10",
        logs: [{ address: USDC, topics: [TRANSFER_TOPIC, pad(SENDER), pad(WALLET)], data: `0x${amount.toString(16)}` }],
      });
    }
    return rpcResult({ timestamp: `0x${Math.floor(Date.now() / 1000).toString(16)}` });
  });
}

const input = (txHash = TX) => ({
  creatorId: "maker",
  address: WALLET,
  txHash,
  supporterName: "Ada",
  message: "Thanks",
});

async function payment(txHash = TX) {
  return (await query("SELECT * FROM usdc_payments WHERE tx_hash = ?", [txHash])).rows[0] as Record<string, unknown>;
}
async function donations() {
  return (await query("SELECT * FROM donations WHERE method = 'usdc'")).rows;
}

beforeAll(async () => {
  mocks.db = new PGlite();
});
afterAll(async () => {
  await mocks.db.close();
});
beforeEach(async () => {
  await mocks.db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await mocks.db.exec(SCHEMA);
  await query(
    "INSERT INTO users (id, auth_id, login, username, display_name, usdc_address, unit_price_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, 500, ?)",
    ["maker", "github:maker", "maker", "maker", "Maker", WALLET, NOW],
  );
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("USDC payment records", () => {
  it("applies the schema twice without error", async () => {
    await mocks.db.exec(SCHEMA);
  });

  it("stores creator, address, network, expiry and starts as sent", async () => {
    await openUsdcPayment(input(), NOW);
    expect(await payment()).toMatchObject({ creator_id: "maker", address: WALLET, network: "base", status: "sent", attempts: 0 });
    expect(Number((await payment()).expires_at)).toBe(NOW + USDC_MAX_AGE_MS);
  });

  it("double submit returns the same record and counts the payment once", async () => {
    chainOk();
    const a = await openUsdcPayment(input(), NOW);
    const b = await openUsdcPayment({ ...input(), supporterName: "Mallory" }, NOW + 1);
    expect(b.id).toBe(a.id);
    expect(b.supporterName).toBe("Ada");

    const first = await attemptUsdcPayment(a, NOW);
    const second = await attemptUsdcPayment(b, NOW + 1000);
    // $10 of USDC is 10M tokens, though this creator once set $5 per 1M (users.unit_price_cents is never read).
    expect(first).toMatchObject({ state: "confirmed", amountCents: 1000, units: 10, counted: true });
    expect(second).toMatchObject({ state: "confirmed", counted: false });
    expect(await donations()).toHaveLength(1);
    expect((await query("SELECT count(*)::int AS n FROM usdc_payments")).rows[0]).toMatchObject({ n: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2); // receipt + block, only for the first
  });

  it("an RPC outage leaves the record to re-check, and the retry confirms it", async () => {
    const p = await openUsdcPayment(input(), NOW);
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await attemptUsdcPayment(p, NOW)).toEqual({ state: "unreachable" });
    expect(await payment()).toMatchObject({ status: "sent", reason: "rpc_error", attempts: 1 });
    expect(await donations()).toHaveLength(0);

    chainOk();
    expect(await attemptUsdcPayment(p, NOW + 5000)).toMatchObject({ state: "confirmed", counted: true });
    expect(await payment()).toMatchObject({ status: "confirmed", attempts: 2 });
  });

  it("a transaction the network doesn't know yet stays open", async () => {
    const p = await openUsdcPayment(input(), NOW);
    fetchMock.mockImplementation(async () => rpcResult(null));
    expect(await attemptUsdcPayment(p, NOW)).toEqual({ state: "pending" });
    expect(await payment()).toMatchObject({ status: "sent" });
  });

  it("closes a record at its expiry and never talks to the chain for it", async () => {
    const p = await openUsdcPayment(input(), NOW);
    expect(await attemptUsdcPayment(p, NOW + USDC_MAX_AGE_MS)).toEqual({ state: "expired" });
    expect(await payment()).toMatchObject({ status: "expired" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("two concurrent confirmations: one checks and records, the other backs off", async () => {
    const p = await openUsdcPayment(input(), NOW);
    chainOk();
    const [a, b] = await Promise.all([attemptUsdcPayment(p, NOW), attemptUsdcPayment(p, NOW)]);
    expect([a.state, b.state].sort()).toEqual(["busy", "confirmed"]);
    expect(await donations()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("takes over a verifying record whose holder died, without double counting", async () => {
    const p = await openUsdcPayment(input(), NOW);
    await query("UPDATE usdc_payments SET status = 'verifying', last_checked_at = ? WHERE id = ?", [NOW, p.id]);
    chainOk();
    expect(await attemptUsdcPayment(p, NOW + 1000)).toEqual({ state: "busy" });
    expect(await attemptUsdcPayment(p, NOW + VERIFY_LEASE_MS + 1)).toMatchObject({ state: "confirmed", counted: true });
    // Crash after the donation was written but before the record was updated: the next take-over must not recount.
    await query("UPDATE usdc_payments SET status = 'verifying', last_checked_at = ? WHERE id = ?", [NOW, p.id]);
    expect(await attemptUsdcPayment(p, NOW + 2 * VERIFY_LEASE_MS)).toMatchObject({ state: "confirmed", counted: false });
    expect(await donations()).toHaveLength(1);
  });

  it("settles transfers under $1 as failed without counting them", async () => {
    const p = await openUsdcPayment(input(), NOW);
    chainOk(500_000n);
    expect(await attemptUsdcPayment(p, NOW)).toEqual({ state: "rejected", reason: "too_small" });
    expect(await donations()).toHaveLength(0);
    expect(await payment()).toMatchObject({ status: "failed", reason: "too_small" });
    fetchMock.mockClear();
    expect(await attemptUsdcPayment(p, NOW + 1)).toEqual({ state: "rejected", reason: "too_small" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the background pass confirms open records and skips fresh ones", async () => {
    await openUsdcPayment(input(), NOW);
    await openUsdcPayment(input(`0x${"cd".repeat(32)}`), NOW + 100_000);
    chainOk();
    expect(await recheckUsdcPayments(NOW + 90_000)).toEqual({ checked: 1, confirmed: 1 });
    expect((await payment()).status).toBe("confirmed");
    expect((await payment(`0x${"cd".repeat(32)}`)).status).toBe("sent");
  });

  it("the background pass stops at the first RPC outage", async () => {
    await openUsdcPayment(input(), NOW);
    await openUsdcPayment(input(`0x${"cd".repeat(32)}`), NOW + 1);
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await recheckUsdcPayments(NOW + 120_000)).toEqual({ checked: 1, confirmed: 0 });
    expect(await payment()).toMatchObject({ status: "sent", attempts: 1 });
    expect(await payment(`0x${"cd".repeat(32)}`)).toMatchObject({ attempts: 0 });
  });

  it("someone else's hash submitted first on another page can't block the real payment", async () => {
    const OTHER_WALLET = "0x5555555555555555555555555555555555555555";
    await query(
      "INSERT INTO users (id, auth_id, login, username, display_name, usdc_address, unit_price_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, 500, ?)",
      ["other", "github:other", "other", "other", "Other", OTHER_WALLET, NOW],
    );
    chainOk(); // the transfer went to WALLET (maker), not OTHER_WALLET
    const wrong = await openUsdcPayment({ ...input(), creatorId: "other", address: OTHER_WALLET }, NOW);
    expect(await attemptUsdcPayment(wrong, NOW)).toEqual({ state: "rejected", reason: "no_transfer" });

    const right = await openUsdcPayment(input(), NOW + 1);
    expect(right.id).not.toBe(wrong.id);
    expect(await attemptUsdcPayment(right, NOW + 2)).toMatchObject({ state: "confirmed", counted: true });
    expect(await donations()).toHaveLength(1);
    expect(await donations()).toMatchObject([{ creator_id: "maker" }]);
  });

  it("the background pass checks the least recently checked record first", async () => {
    await openUsdcPayment(input(), NOW);
    await openUsdcPayment(input(`0x${"cd".repeat(32)}`), NOW + 1);
    // The older record was looked at recently and is still unresolved; the newer one never was.
    await query("UPDATE usdc_payments SET last_checked_at = ? WHERE tx_hash = ?", [NOW + 100_000, TX]);
    chainOk();
    expect(await recheckUsdcPayments(NOW + 300_000, 1)).toEqual({ checked: 1, confirmed: 1 });
    expect((await payment(`0x${"cd".repeat(32)}`)).status).toBe("confirmed");
    expect((await payment()).status).toBe("sent");
  });

  it("the background pass stops when its time budget is used up", async () => {
    await openUsdcPayment(input(), NOW);
    chainOk();
    expect(await recheckUsdcPayments(NOW + 120_000, 20, 0)).toEqual({ checked: 0, confirmed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes failed and expired records after the retention period, keeps the rest", async () => {
    const hash = (n: string) => `0x${n.repeat(32)}`;
    for (const [n, status] of [["a1", "failed"], ["a2", "expired"], ["a3", "confirmed"], ["a4", "sent"]] as const) {
      await openUsdcPayment(input(hash(n)), NOW);
      await query("UPDATE usdc_payments SET status = ? WHERE tx_hash = ?", [status, hash(n)]);
    }
    await pruneUsdcPayments(NOW + UNCONFIRMED_RETENTION_MS - 1);
    expect((await query("SELECT count(*)::int AS n FROM usdc_payments")).rows[0]).toMatchObject({ n: 4 });
    await pruneUsdcPayments(NOW + UNCONFIRMED_RETENTION_MS + 1);
    const left = (await query("SELECT status FROM usdc_payments ORDER BY status")).rows.map((r) => (r as { status: string }).status);
    expect(left).toEqual(["confirmed", "sent"]);
  });

  it("a worker that lost its lease can't release or settle the replacement's claim", async () => {
    const p = await openUsdcPayment(input(), NOW);
    const late = (kind: "reject" | "small") => {
      let finish!: () => void;
      const gate = new Promise<void>((r) => (finish = r));
      fetchMock.mockImplementationOnce(async () => {
        await gate;
        if (kind === "reject") throw new TypeError("fetch failed");
        return rpcResult({
          status: "0x1",
          blockNumber: "0x10",
          logs: [{ address: USDC, topics: [TRANSFER_TOPIC, pad(SENDER), pad(WALLET)], data: "0x1" }],
        });
      });
      return finish;
    };
    for (const kind of ["reject", "small"] as const) {
      await query("UPDATE usdc_payments SET status = 'sent', reason = NULL, last_checked_at = NULL WHERE id = ?", [p.id]);
      fetchMock.mockReset();
      chainOk(1n); // the block lookup after the gated receipt
      const finishA = late(kind);
      const a = attemptUsdcPayment(p, NOW);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

      // A's lease runs out and B takes over; B is still talking to the network.
      let finishB!: () => void;
      const gateB = new Promise<void>((r) => (finishB = r));
      fetchMock.mockImplementationOnce(async () => {
        await gateB;
        return rpcResult(null);
      });
      const b = attemptUsdcPayment(p, NOW + VERIFY_LEASE_MS + 1);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

      finishA();
      await a;
      expect(await payment()).toMatchObject({ status: "verifying", reason: null });

      finishB();
      expect(await b).toEqual({ state: "pending" });
      expect(await payment()).toMatchObject({ status: "sent", reason: "pending" });
    }
  });

  it("reopens a failed record when the creator has fixed the wallet address, and counts once", async () => {
    const OLD_WALLET = "0x5555555555555555555555555555555555555555";
    chainOk(); // the money went to WALLET
    const stale = await openUsdcPayment({ ...input(), address: OLD_WALLET }, NOW);
    expect(await attemptUsdcPayment(stale, NOW)).toEqual({ state: "rejected", reason: "no_transfer" });
    // Same address again: the verdict stands.
    expect(await openUsdcPayment({ ...input(), address: OLD_WALLET }, NOW + 1)).toMatchObject({ status: "failed" });

    const reopened = await openUsdcPayment(input(), NOW + 2);
    expect(reopened).toMatchObject({ id: stale.id, status: "sent", address: WALLET, reason: null });
    expect(await attemptUsdcPayment(reopened, NOW + 3)).toMatchObject({ state: "confirmed", counted: true });
    expect(await attemptUsdcPayment(reopened, NOW + 4)).toMatchObject({ state: "confirmed", counted: false });
    expect(await donations()).toHaveLength(1);
  });

  it("checks the address the record holds now, not the caller's stale copy", async () => {
    const OLD_WALLET = "0x5555555555555555555555555555555555555555";
    chainOk(); // the money went to WALLET
    const stale = await openUsdcPayment({ ...input(), address: OLD_WALLET }, NOW);
    expect(await attemptUsdcPayment(stale, NOW)).toEqual({ state: "rejected", reason: "no_transfer" });
    await openUsdcPayment(input(), NOW + 1); // another request reopens it against WALLET
    // A request still polling with the old copy must not fail it against the old address again.
    expect(await attemptUsdcPayment(stale, NOW + 2)).toMatchObject({ state: "confirmed", counted: true });
  });

  it("settles an amount the columns can't hold as failed, without throwing", async () => {
    chainOk(30_000_000_000_000n); // $30M, more cents than an INTEGER holds
    const p = await openUsdcPayment(input(), NOW);
    expect(await attemptUsdcPayment(p, NOW)).toEqual({ state: "rejected", reason: "too_large" });
    expect(await payment()).toMatchObject({ status: "failed", reason: "too_large" });
    expect(await donations()).toHaveLength(0);
  });

  it("a hash another page already counted is not shown as confirmed here", async () => {
    const OTHER_WALLET = "0x5555555555555555555555555555555555555555";
    await query(
      "INSERT INTO users (id, auth_id, login, username, display_name, usdc_address, unit_price_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, 500, ?)",
      ["other", "github:other", "other", "other", "Other", OTHER_WALLET, NOW],
    );
    // One transaction pays both wallets; a hash can be counted once.
    fetchMock.mockImplementation(async (_u: unknown, init?: { body?: unknown }) => {
      const { method } = JSON.parse(String(init?.body)) as { method: string };
      if (method !== "eth_getTransactionReceipt") return rpcResult({ timestamp: `0x${Math.floor(Date.now() / 1000).toString(16)}` });
      const log = (to: string, amount: bigint) => ({ address: USDC, topics: [TRANSFER_TOPIC, pad(SENDER), pad(to)], data: `0x${amount.toString(16)}` });
      return rpcResult({ status: "0x1", blockNumber: "0x10", logs: [log(WALLET, 10_000_000n), log(OTHER_WALLET, 7_000_000n)] });
    });
    const theirs = await openUsdcPayment({ ...input(), creatorId: "other", address: OTHER_WALLET }, NOW);
    expect(await attemptUsdcPayment(theirs, NOW)).toMatchObject({ state: "confirmed", counted: true });

    const ours = await openUsdcPayment(input(), NOW + 1);
    expect(await attemptUsdcPayment(ours, NOW + 2)).toEqual({ state: "rejected", reason: "claimed_elsewhere" });
    const row = (await query("SELECT * FROM usdc_payments WHERE id = ?", [ours.id])).rows[0];
    expect(row).toMatchObject({ status: "failed", reason: "claimed_elsewhere", amount_cents: null });
    expect(await donations()).toMatchObject([{ creator_id: "other" }]);
  });

  it("one record that throws doesn't stop the background pass", async () => {
    // The donation insert fails for this creator only, as a database error would.
    await query(
      "INSERT INTO users (id, auth_id, login, username, display_name, usdc_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ["broken", "github:broken", "broken", "broken", "Broken", WALLET, NOW],
    );
    await query(`CREATE OR REPLACE FUNCTION test_fail_broken() RETURNS trigger LANGUAGE plpgsql AS $body$
      BEGIN IF NEW.creator_id = 'broken' THEN RAISE EXCEPTION 'insert failed'; END IF; RETURN NEW; END $body$`);
    await query("CREATE TRIGGER test_fail_broken BEFORE INSERT ON donations FOR EACH ROW EXECUTE FUNCTION test_fail_broken()");
    onTestFinished(async () => {
      await query("DROP TRIGGER IF EXISTS test_fail_broken ON donations");
      await query("DROP FUNCTION IF EXISTS test_fail_broken()");
    });
    const other = `0x${"cd".repeat(32)}`;
    await openUsdcPayment({ ...input(other), creatorId: "broken" }, NOW);
    await openUsdcPayment(input(), NOW + 1);
    chainOk();
    expect(await recheckUsdcPayments(NOW + 120_000)).toEqual({ checked: 2, confirmed: 1 });
    expect(await payment(other)).toMatchObject({ status: "sent", reason: "db_error" });
    expect((await payment()).status).toBe("confirmed");
  });

  it("the background pass leaves hashes the network never saw for last", async () => {
    const real = `0x${"cd".repeat(32)}`;
    await openUsdcPayment(input(), NOW);
    await openUsdcPayment(input(real), NOW + 1);
    // The junk hash was looked at longer ago, so by age alone it would go first.
    await query("UPDATE usdc_payments SET reason = 'pending', last_checked_at = ? WHERE tx_hash = ?", [NOW + 10, TX]);
    await query("UPDATE usdc_payments SET reason = 'rpc_error', last_checked_at = ? WHERE tx_hash = ?", [NOW + 100_000, real]);
    chainOk();
    expect(await recheckUsdcPayments(NOW + 300_000, 1)).toEqual({ checked: 1, confirmed: 1 });
    expect((await payment(real)).status).toBe("confirmed");
    expect((await payment()).status).toBe("sent");
  });

  it("the background pass gives up on a check that outlasts its budget", async () => {
    await openUsdcPayment(input(), NOW);
    await openUsdcPayment(input(`0x${"cd".repeat(32)}`), NOW + 1);
    fetchMock.mockImplementation(() => new Promise(() => {})); // the RPC never answers
    expect(await recheckUsdcPayments(NOW + 120_000, 20, 50)).toEqual({ checked: 1, confirmed: 0 });
  });
});

describe("USDC payment records created before the transfer", () => {
  async function byId(id: string) {
    return (await query("SELECT * FROM usdc_payments WHERE id = ?", [id])).rows[0] as Record<string, unknown>;
  }

  const upfront = (overrides: { creatorId?: string; address?: string; expectedAmountCents?: number; expiresInMs?: number } = {}) =>
    createUsdcPayment({ creatorId: "maker", address: WALLET, expectedAmountCents: 1000, now: NOW, ...overrides });

  it("creates a pending record with the expected amount and no hash", async () => {
    const p = await upfront();
    expect(p).toMatchObject({
      creatorId: "maker",
      address: WALLET,
      network: "base",
      status: "pending",
      txHash: null,
      amountCents: 1000,
      createdAt: NOW,
      expiresAt: NOW + USDC_MAX_AGE_MS,
    });
    expect((await byId(p.id)).tx_hash).toBeNull();
  });

  it("keeps two upfront records for the same creator apart", async () => {
    const first = await upfront();
    const second = await upfront();
    expect(first.id).not.toBe(second.id);
    expect((await query("SELECT * FROM usdc_payments")).rows).toHaveLength(2);
  });

  it("keeps concurrent upfront requests separate without counting support", async () => {
    const records = await Promise.all(Array.from({ length: 4 }, () => upfront()));
    expect(new Set(records.map((record) => record.id)).size).toBe(4);
    const stored = (await query("SELECT status, tx_hash, attempts FROM usdc_payments")).rows;
    expect(stored).toHaveLength(4);
    expect(stored.every((row) => row.status === "pending" && row.tx_hash === null && row.attempts === 0)).toBe(true);
    expect(await donations()).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("repeated and concurrent checks of an unsubmitted payment stay pending", async () => {
    const record = await upfront();
    const checks = await Promise.all([
      attemptUsdcPayment(record, NOW + 1),
      attemptUsdcPayment(record, NOW + 1),
    ]);
    expect(checks).toEqual([{ state: "pending" }, { state: "pending" }]);
    expect(await attemptUsdcPayment(record, NOW + 2)).toEqual({ state: "pending" });
    expect(await byId(record.id)).toMatchObject({ status: "pending", attempts: 0, tx_hash: null });
    expect(await donations()).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a bad expected amount and a missing creator", async () => {
    await expect(upfront({ expectedAmountCents: 99 })).rejects.toThrow("expectedAmountCents");
    await expect(upfront({ expectedAmountCents: 2_147_483_648 })).rejects.toThrow("expectedAmountCents");
    await expect(upfront({ creatorId: "" })).rejects.toThrow("creatorId");
  });

  it("is not picked up by the background re-check", async () => {
    const p = await upfront();
    expect(await recheckUsdcPayments(NOW + 120_000)).toEqual({ checked: 0, confirmed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await byId(p.id)).status).toBe("pending");
  });

  it("expires through an attempt without touching the chain", async () => {
    const p = await upfront({ expiresInMs: 1000 });
    expect(await attemptUsdcPayment(p, NOW + 2000)).toEqual({ state: "expired" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await byId(p.id)).status).toBe("expired");
  });
});
