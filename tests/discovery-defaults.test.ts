import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// New pages start on the leaderboard and in the directory (claimUsername); older pages keep their choice. Real SQL on
// an in-memory database; no environment files or network connections are used.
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

import { SCHEMA, query } from "../src/lib/db";
import { listDirectory, setListing } from "../src/lib/directory";
import { topCreators } from "../src/lib/leaderboard";
import { TERMS_VERSION } from "../src/lib/legal/config";
import { claimUsername, getUserById, setLeaderboardOptIn, upsertAuthUser } from "../src/lib/users";

const CONSENT = { version: TERMS_VERSION, acceptedAt: 1 };
const NOW = 1_800_000_000_000;

async function newPage(login: string) {
  const user = await upsertAuthUser({ authId: `github:${login}`, login, email: null, name: login, avatarUrl: null });
  expect(await claimUsername(user.id, login, login, CONSENT)).toBe(true);
  return user.id;
}

const visibility = async (id: string) => {
  const user = await getUserById(id);
  return { leaderboard: user?.leaderboardOptIn, listedAt: user?.listedAt };
};
const listed = async () => (await listDirectory({})).entries.map((e) => e.username);

beforeAll(async () => {
  testDb.db = new PGlite();
  await testDb.db.exec(SCHEMA);
});
beforeEach(async () => {
  await testDb.db.exec("TRUNCATE users CASCADE");
  vi.spyOn(Date, "now").mockReturnValue(NOW);
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await testDb.db.close();
});

describe("discovery defaults", () => {
  it("puts a new page on the leaderboard and in the directory", async () => {
    const id = await newPage("maker");
    expect(await visibility(id)).toEqual({ leaderboard: true, listedAt: NOW });
  });

  it("leaves signing in alone: an account without a page is on neither", async () => {
    const user = await upsertAuthUser({ authId: "github:visitor", login: "visitor", email: null, name: "visitor", avatarUrl: null });
    expect(await visibility(user.id)).toEqual({ leaderboard: false, listedAt: null });
  });

  it("never changes a page that already exists, including explicit opt-outs", async () => {
    await query(
      `INSERT INTO users (id, auth_id, login, username, display_name, leaderboard_opt_in, listed_at, created_at)
       VALUES ('old', 'github:old', 'old', 'old', 'Old', false, NULL, 1)`,
    );
    // Claiming again (a second tab, a replayed form) is refused and changes nothing.
    expect(await claimUsername("old", "another", "Old", CONSENT)).toBe(false);
    expect(await visibility("old")).toEqual({ leaderboard: false, listedAt: null });
  });

  it("lets the creator turn each one off on its own", async () => {
    const id = await newPage("maker");
    expect(await setListing(id, { listed: false, category: "", language: "" })).toBe(true);
    expect(await visibility(id)).toEqual({ leaderboard: true, listedAt: null });

    const other = await newPage("other");
    await setLeaderboardOptIn(other, false);
    expect(await visibility(other)).toEqual({ leaderboard: false, listedAt: NOW });
  });

  it("keeps the existing rules for who actually shows", async () => {
    const id = await newPage("maker");
    await query(
      `INSERT INTO donations (id, creator_id, stripe_mode, method, units, amount_cents, status, created_at, paid_at)
       VALUES ('d1', ?, 'live', 'stripe', 5, 500, 'paid', ?, ?)`,
      [id, NOW, NOW],
    );
    // No payment method yet, and nothing to describe the project: listed in name only.
    expect(await listed()).toEqual([]);
    expect(await topCreators("lifetime", NOW)).toEqual([]);

    await query("UPDATE users SET paypal_email = 'pay@example.com', bio = 'A small tool.' WHERE id = ?", [id]);
    expect(await listed()).toEqual(["maker"]);
    expect((await topCreators("lifetime", NOW)).map((e) => e.username)).toEqual(["maker"]);

    // A page in Stripe test mode takes no real support, so it stays off both.
    await query("UPDATE users SET stripe_mode = 'test' WHERE id = ?", [id]);
    expect(await listed()).toEqual([]);
    expect(await topCreators("lifetime", NOW)).toEqual([]);
  });
});
