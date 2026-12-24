import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: null as unknown as PGlite, userId: "maker", revalidatePath: vi.fn() }));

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
vi.mock("../src/lib/session", async () => {
  const users = await import("../src/lib/users");
  return { requireCreator: async () => users.getUserById(mocks.userId) };
});

import { updateProfileAction } from "../src/app/dashboard/actions";
import { TokenUse } from "../src/components/creator-profile";
import { TokenUseField } from "../src/components/profile-fields";
import { SCHEMA, query } from "../src/lib/db";
import { TERMS_VERSION } from "../src/lib/legal/config";
import { MAX_PHOTO_ZOOM, clampOffset, clampZoom, visibleSquare, zoomOffset } from "../src/lib/photo-crop";
import { parseTokenUse, tokenUseItems, tokenUseLineProblem } from "../src/lib/profile";
import { parseProfileForm } from "../src/lib/profile-form";
import { getUserById } from "../src/lib/users";
import { loadCreatorPage } from "../src/lib/creator-page-data";
import { pageShowsSave } from "../src/lib/page-draft";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const line = (length: number) => "x".repeat(length);

beforeAll(async () => {
  mocks.db = new PGlite();
  await mocks.db.exec(SCHEMA);
});
afterAll(async () => {
  await mocks.db.close();
});
beforeEach(async () => {
  await mocks.db.exec("TRUNCATE users CASCADE");
  await query(
    `INSERT INTO users (id, auth_id, login, display_name, username, created_at, terms_version, terms_accepted_at, age_confirmed_at, token_use)
     VALUES ('maker', 'github:42', 'maker', 'Maker', 'maker', 1, ?, 1, 1, 'keep')`,
    [TERMS_VERSION],
  );
});

describe("where the tokens go, as a list", () => {
  it("reads one line per row, without empty lines or list marks", () => {
    expect(tokenUseItems("- Evals\n\n* Reviews \r\n• Docs\n  Plain  ")).toEqual(["Evals", "Reviews", "Docs", "Plain"]);
    expect(tokenUseItems("-5% of the budget")).toEqual(["-5% of the budget"]);
    expect(tokenUseItems("")).toEqual([]);
  });

  it("takes up to 6 lines of up to 100 characters, an emoji counted as one", () => {
    expect(parseTokenUse(" - Evals \n\n- Reviews")).toEqual({ text: "Evals\nReviews" });
    expect(parseTokenUse(Array.from({ length: 6 }, (_, i) => `Line ${i}`).join("\n"))).toEqual({ text: expect.stringContaining("Line 5") });
    expect(parseTokenUse(Array.from({ length: 7 }, (_, i) => `Line ${i}`).join("\n"))).toEqual({ error: expect.stringContaining("Remove one") });
    expect(parseTokenUse(Array.from({ length: 9 }, (_, i) => `Line ${i}`).join("\n"))).toEqual({ error: expect.stringContaining("Remove 3") });
    expect(parseTokenUse(line(100))).toEqual({ text: line(100) });
    expect(parseTokenUse(line(101))).toEqual({ error: "Keep each line to 100 characters or fewer." });
    expect(tokenUseLineProblem("🚀".repeat(100))).toBeNull();
    expect(tokenUseLineProblem(line(101))).toBe("This line is 101 characters. Keep it to 100 or fewer.");
  });

  it("shows a page's older text as boxes, every line kept and the ones over the limit flagged", () => {
    const html = renderToStaticMarkup(<TokenUseField defaultValue={"- Evals\n- Reviews"} />);
    expect(html).toContain('value="Evals"');
    expect(html).toContain('value="Reviews"');
    expect(html).toContain('name="tokenUse" value="Evals\nReviews"');
    expect(html).toContain("Add a line");

    const old = renderToStaticMarkup(<TokenUseField defaultValue={[line(120), ...Array.from({ length: 6 }, (_, i) => `Line ${i}`)].join("\n")} />);
    expect(old.match(/aria-label="Line \d"/g)).toHaveLength(7);
    expect(old).toContain(`value="${line(120)}"`);
    expect(old).toContain("This line is 120 characters.");
    expect(old).toContain("Remove one line to save.");
    // Full already: no seventh box to add.
    expect(old).not.toContain("Add a line");
  });

  it("puts each line in a row of its own on the page, list marks and all", () => {
    const html = renderToStaticMarkup(<TokenUse text={"- Evals\n\n- Reviews"} />);
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).not.toContain("- Evals");
  });

  it("is saved as clean lines, and an over-long list isn't saved at all", async () => {
    expect(await updateProfileAction({}, form({ tokenUse: "- Evals\n\n- Reviews " }))).toEqual({ message: expect.stringContaining("Saved") });
    expect((await getUserById("maker"))?.tokenUse).toBe("Evals\nReviews");
    expect(await updateProfileAction({}, form({ tokenUse: Array.from({ length: 7 }, (_, i) => `L${i}`).join("\n") }))).toEqual({
      error: expect.stringContaining("up to 6 lines"),
    });
    expect(await updateProfileAction({}, form({ tokenUse: line(101) }))).toEqual({ error: expect.stringContaining("100 characters") });
    expect((await getUserById("maker"))?.tokenUse).toBe("Evals\nReviews");
  });
});

describe("the save bar's one save", () => {
  it("checks a part in the browser exactly as the server will", () => {
    expect(parseProfileForm(form({ bio: " Hi " }))).toEqual({ update: { bio: "Hi" } });
    expect(parseProfileForm(form({ displayName: "  " }))).toEqual({ error: "Display name can't be empty." });
    expect(parseProfileForm(form({ projectUrl: "gitlab.com/x/y", projectName: "" }))).toMatchObject({ error: expect.any(String) });
    expect(parseProfileForm(form({ goal: "abc", goalPeriod: "monthly" }))).toMatchObject({ error: expect.stringContaining("whole number") });
    expect(parseProfileForm(form({ social_website: "javascript:alert(1)" }))).toMatchObject({ error: expect.stringContaining("Website:") });
    expect(parseProfileForm(form({ tokenUse: line(101) }))).toMatchObject({ error: expect.stringContaining("100 characters") });
    expect(parseProfileForm(form({}))).toEqual({ update: {} });
  });

  it("saves every changed part sent together, and leaves the rest alone", async () => {
    const changes = form({ displayName: " New Name ", bio: "About it", tokenUse: "Evals", social_github: "maker" });
    expect(await updateProfileAction({}, changes)).toEqual({ message: expect.stringContaining("Saved") });
    expect(await getUserById("maker")).toMatchObject({
      displayName: "New Name",
      bio: "About it",
      tokenUse: "Evals",
      socials: { github: "https://github.com/maker" },
      thankYou: "",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/maker");
    // One part that can't be saved stops the whole save, so the page never ends up half changed.
    const mixed = form({ bio: "Changed again", goal: "-3", goalPeriod: "one-time" });
    expect(await updateProfileAction({}, mixed)).toMatchObject({ error: expect.any(String) });
    expect((await getUserById("maker"))?.bio).toBe("About it");
  });
});

describe("after Save", () => {
  it("knows when the page from the server shows what was saved, and not before", async () => {
    const changes = form({ displayName: "New Name", bio: "About it", tokenUse: "- Evals", social_github: "maker", goal: "25", goalPeriod: "monthly" });
    const parsed = parseProfileForm(changes);
    if (!("update" in parsed)) throw new Error("expected an update");
    const before = await loadCreatorPage((await getUserById("maker"))!);
    expect(pageShowsSave(before, { update: parsed.update, avatarUrl: null })).toBe(false);
    await updateProfileAction({}, changes);
    const after = await loadCreatorPage((await getUserById("maker"))!);
    expect(pageShowsSave(after, { update: parsed.update, avatarUrl: null })).toBe(true);
    // A photo counts too: until the page has the stored one, it isn't there yet.
    expect(pageShowsSave(after, { update: {}, avatarUrl: "http://localhost:3000/api/avatar/maker?v=1" })).toBe(false);
  });
});

describe("placing a photo", () => {
  // A 1000×500 photo in a 300px frame: at zoom 1 its height fits the frame.
  const W = 1000;
  const H = 500;
  const S = 300;

  it("starts from the middle square and never leaves a gap in the frame", () => {
    expect(visibleSquare(W, H, S, 1, 0, 0)).toEqual({ sx: 250, sy: 0, size: 500 });
    // Dragged all the way: the photo's edge stops at the frame's edge.
    expect(clampOffset(W, H, S, 1, 10_000, 10_000)).toEqual({ x: 150, y: 0 });
    expect(visibleSquare(W, H, S, 1, 150, 0)).toEqual({ sx: 0, sy: 0, size: 500 });
    expect(visibleSquare(W, H, S, 1, -150, 0)).toEqual({ sx: 500, sy: 0, size: 500 });
  });

  it("zooms between 1 and the maximum, around the frame's middle", () => {
    expect(clampZoom(0.2)).toBe(1);
    expect(clampZoom(99)).toBe(MAX_PHOTO_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(1);
    const zoomed = visibleSquare(W, H, S, 2, 0, 0);
    expect(zoomed).toEqual({ sx: 375, sy: 125, size: 250 });
    // The point in the middle stays in the middle when zooming.
    const moved = zoomOffset(1, 2, 60, 0);
    const before = visibleSquare(W, H, S, 1, 60, 0);
    const after = visibleSquare(W, H, S, 2, moved.x, moved.y);
    expect(after.sx + after.size / 2).toBeCloseTo(before.sx + before.size / 2);
  });
});
