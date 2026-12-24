import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { SCHEMA } from "../src/lib/db";

const LEGACY_SCHEMA = readFileSync(new URL("./fixtures/usdc-payments-before-pending.sql", import.meta.url), "utf8");
const NOW = 1_790_000_000_000;
const WALLET = "0x2222222222222222222222222222222222222222";
const TX = `0x${"ab".repeat(32)}`;
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(LEGACY_SCHEMA);
  await db.query("INSERT INTO users (id, auth_id, created_at) VALUES ('maker', 'dev:maker', $1)", [NOW]);
});

afterAll(async () => {
  await db.close();
});

it("upgrades the old USDC constraints without changing existing payments and safely reapplies", async () => {
  const insert = (id: string, txHash: string | null, status: string) =>
    db.query(
      `INSERT INTO usdc_payments (id, creator_id, address, tx_hash, status, created_at, expires_at)
       VALUES ($1, 'maker', $2, $3, $4, $5, $6)`,
      [id, WALLET, txHash, status, NOW, NOW + 3 * 86_400_000],
    );

  // Verify that the fixture still has the constraints the migration must relax.
  await expect(insert("old-null", null, "sent")).rejects.toMatchObject({ code: "23502" });
  await expect(insert("old-pending", TX, "pending")).rejects.toMatchObject({ code: "23514" });

  const statuses = ["sent", "verifying", "confirmed", "failed", "expired"];
  for (const [index, status] of statuses.entries()) {
    await db.query(
      `INSERT INTO usdc_payments (
         id, creator_id, address, network, tx_hash, status, amount_cents, reason,
         supporter_name, message, visit_source, attempts, created_at, expires_at, last_checked_at, confirmed_at
       ) VALUES ($1, 'maker', $2, 'base', $3, $4, $5, $6, 'Ada', 'Thanks', 'direct', $7, $8, $9, $10, $11)`,
      [
        `legacy-${status}`,
        WALLET,
        index === 0 ? TX : `0x${String(index).padStart(64, "0")}`,
        status,
        status === "confirmed" ? 1000 : null,
        status === "failed" ? "no_transfer" : null,
        index,
        NOW - 1000,
        NOW + 3 * 86_400_000,
        index === 0 ? null : NOW,
        status === "confirmed" ? NOW : null,
      ],
    );
  }
  const legacyRows = (await db.query("SELECT * FROM usdc_payments ORDER BY id")).rows;

  await db.exec(SCHEMA);
  expect((await db.query("SELECT * FROM usdc_payments ORDER BY id")).rows).toEqual(legacyRows);

  // NULL hashes must coexist for the same creator without weakening hash uniqueness.
  for (const id of ["pending-a", "pending-b"]) {
    await insert(id, null, "pending");
    await db.query("UPDATE usdc_payments SET amount_cents = 1000 WHERE id = $1", [id]);
  }
  const upgradedRows = (await db.query("SELECT * FROM usdc_payments ORDER BY id")).rows;
  expect(upgradedRows).toHaveLength(7);

  await db.exec(SCHEMA);
  expect((await db.query("SELECT * FROM usdc_payments ORDER BY id")).rows).toEqual(upgradedRows);
  expect((await db.query("SELECT * FROM usdc_payments WHERE status = 'pending' AND tx_hash IS NULL")).rows).toHaveLength(2);
  await expect(insert("duplicate", TX, "sent")).rejects.toMatchObject({ code: "23505" });
  await expect(insert("invalid", null, "invalid")).rejects.toMatchObject({ code: "23514" });
  expect((await db.query("SELECT relrowsecurity FROM pg_class WHERE oid = 'usdc_payments'::regclass")).rows)
    .toEqual([{ relrowsecurity: true }]);
});
