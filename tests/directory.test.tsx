import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: null as unknown as PGlite,
  user: null as null | { id: string; username: string },
  oldTerms: false,
  fail: false,
}));

vi.mock("../src/lib/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/lib/db")>();
  return {
    ...original,
    query: async (sql: string, args: unknown[] = []) => {
      if (mocks.fail && sql.includes("FROM users")) throw new Error("connection refused");
      let index = 0;
      const result = await mocks.db.query(sql.replace(/\?/g, () => `$${++index}`), args);
      return { rows: result.rows, rowsAffected: result.affectedRows ?? 0 };
    },
  };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("../src/lib/session", async () => {
  const { TERMS_VERSION } = await import("../src/lib/legal/config");
  return {
    requireCreator: async () => {
      if (!mocks.user) throw new Error("not signed in");
      return { ...mocks.user, termsVersion: mocks.oldTerms ? "2000-01-01" : TERMS_VERSION, termsAcceptedAt: 1, ageConfirmedAt: 1 };
    },
  };
});

import { setDirectoryAction } from "../src/app/dashboard/actions";
import { DirectoryView } from "../src/components/directory-view";
import { SiteFooter } from "../src/components/site-footer";
import { metadata as searchMetadata } from "../src/app/directory/search/page";
import sitemap from "../src/app/sitemap";
import { SCHEMA, query } from "../src/lib/db";
import { CATEGORIES, LANGUAGES, MAX_PAGE, PAGE_SIZE, QUERY_MIN, languageFromGitHub, lastPage, listDirectory, loadDirectory, parseFilters, searchQuery } from "../src/lib/directory";

type Seed = Partial<{
  username: string; displayName: string; project: string | null; bio: string; listedAt: number | null; category: string | null;
  language: string | null; paypal: string | null; authId: string; email: string;
}>;
let seq = 0;

async function creator(s: Seed = {}) {
  const n = ++seq;
  const username = s.username ?? `maker${n}`;
  await query(
    `INSERT INTO users (id, auth_id, login, email, username, display_name, bio, project_name, paypal_email, listed_at,
       project_category, project_language, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [`id-${n}`, s.authId ?? `github:${n}`, username, s.email ?? `${username}@example.com`, username, s.displayName ?? `Maker ${n}`,
      s.bio ?? "A small tool.", s.project === undefined ? `Project ${n}` : s.project, s.paypal === undefined ? "pay@example.com" : s.paypal,
      s.listedAt === undefined ? 1_000 + n : s.listedAt, s.category ?? null, s.language ?? null, 1],
  );
  return `id-${n}`;
}
const names = async (input: Parameters<typeof listDirectory>[0]) => (await listDirectory(input)).entries.map((e) => e.username);

beforeAll(async () => {
  mocks.db = new PGlite();
  await mocks.db.exec(SCHEMA);
});
afterAll(() => mocks.db.close());
beforeEach(async () => {
  await mocks.db.exec("TRUNCATE users CASCADE");
  mocks.user = null;
  seq = 0;
});

describe("who is listed", () => {
  it("shows only opted-in, public creators with a project name or a bio", async () => {
    await creator({ username: "listed" });
    await creator({ username: "bioonly", project: null });
    await creator({ username: "optedout", listedAt: null });
    await creator({ username: "nopayment", paypal: null });
    await creator({ username: "devaccount", authId: "dev:x" });
    await creator({ username: "empty", project: " ", bio: "  " });
    expect((await names({})).sort()).toEqual(["bioonly", "listed"]);
  });

  it("lists dev-login accounts only where dev login is on, so the directory can be tried locally", async () => {
    await creator({ username: "devaccount", authId: "dev:x" });
    expect(await names({})).toEqual([]);
    vi.stubEnv("DEV_LOGIN", "true");
    try {
      expect(await names({})).toEqual(["devaccount"]);
      // A production build never has dev login, whatever DEV_LOGIN says.
      vi.stubEnv("NODE_ENV", "production");
      expect(await names({})).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("applying the schema twice changes nothing", async () => {
    await mocks.db.exec(SCHEMA);
    await creator({ username: "again" });
    expect(await names({})).toEqual(["again"]);
  });
});

describe("search", () => {
  beforeEach(async () => {
    await creator({ username: "alpha", displayName: "Ada Lovelace", project: "Engine", bio: "Computes things" });
    await creator({ username: "beta", displayName: "Bob", project: "Zebra", bio: "Mentions engine in passing" });
  });

  it("matches project name, display name, username and bio, ignoring case", async () => {
    expect((await names({ q: "ENGINE" })).sort()).toEqual(["alpha", "beta"]);
    expect(await names({ q: "lovelace" })).toEqual(["alpha"]);
    expect(await names({ q: "BETA" })).toEqual(["beta"]);
    expect(await names({ q: "computes" })).toEqual(["alpha"]);
  });

  it("puts name matches before bio matches, then the newest listing", async () => {
    await creator({ username: "gamma", project: "Other", bio: "engine again", listedAt: 9_000 });
    // alpha matches by project name; gamma (newer) and beta only by bio.
    expect(await names({ q: "engine" })).toEqual(["alpha", "gamma", "beta"]);
  });

  it("matches words by their start, and nothing the user types is query syntax", async () => {
    await creator({ username: "pct", project: "100% done", bio: "x" });
    await creator({ username: "kit", project: "Toolkit for agents", bio: "x" });
    await creator({ username: "quote", project: "it's \"fine\"", bio: "x" });
    await creator({ username: "slash", project: "c:\\tmp", bio: "x" });
    expect(await names({ q: "100% done" })).toEqual(["pct"]);
    expect(await names({ q: "tool agen" })).toEqual(["kit"]);
    expect(await names({ q: "kit" })).toEqual(["kit"]); // the username
    expect(await names({ q: "olkit" })).toEqual([]); // a word's start, not its middle
    expect(await names({ q: "fine" })).toEqual(["quote"]);
    expect(await names({ q: "c:\\tmp" })).toEqual(["slash"]);
    // No word in it: nothing, not everything.
    for (const q of ["%%", "__", "\\\\", "&|!:*()"]) expect(await names({ q })).toEqual([]);
    // tsquery operators and SQL are just words to look for.
    expect(await names({ q: "'; DROP TABLE users; --" })).toEqual([]);
    expect(await names({ q: "fine & !x | (y)" })).toEqual([]);
    expect(searchQuery("Tool  KIT!")).toBe("tool:* & kit:*");
    expect(searchQuery("a b c d e f g h")).toBe("a:* & b:* & c:* & d:* & e:* & f:*");
  });

  it("serves a search from the partial full-text index", async () => {
    const { rows } = await mocks.db.query<{ indexdef: string }>("SELECT indexdef FROM pg_indexes WHERE indexname = 'users_directory_search'");
    expect(rows[0]?.indexdef).toContain("USING gin");
    expect(rows[0]?.indexdef).toContain("WHERE (listed_at IS NOT NULL)");
  });

  it("leaves out a page in Stripe test mode", async () => {
    await creator({ username: "tester", project: "Engine test", bio: "x" });
    await query("UPDATE users SET stripe_mode = 'test' WHERE username = 'tester'");
    expect(await names({ q: "engine" })).not.toContain("tester");
    expect(await names({})).not.toContain("tester");
  });

  it("does not search for queries under two characters, keeps what was typed, and caps long ones", async () => {
    expect(parseFilters({ q: "a" })).toMatchObject({ q: "", typed: "a", tooShort: true });
    expect(parseFilters({ q: " a " })).toMatchObject({ q: "", typed: "a", tooShort: true });
    expect(parseFilters({ q: "ab" })).toMatchObject({ q: "ab", typed: "ab", tooShort: false });
    expect(parseFilters({ q: "x".repeat(500) }).q).toHaveLength(60);
    // Nothing typed (or only spaces) is no query at all, not a too-short one.
    for (const q of [undefined, "", "   "]) expect(parseFilters({ q })).toMatchObject({ q: "", typed: "", tooShort: false });
    // No word in it but long enough: still a search, which finds nothing.
    expect(parseFilters({ q: "%%" })).toMatchObject({ q: "%%", typed: "%%", tooShort: false });
  });

  it("lists the unsearched results for a one-character query, with the filters applied", async () => {
    await creator({ username: "web", category: "Web", language: "Go" });
    await creator({ username: "ml", category: "AI & ML", language: "Python" });
    expect(await names({ q: "z" })).toHaveLength(4);
    const one = await listDirectory({ q: "w", category: "Web", language: "Go" });
    expect(one.entries.map((e) => e.username)).toEqual(["web"]);
    expect(one.filters).toMatchObject({ q: "", typed: "w", tooShort: true, category: "Web", language: "Go" });
    expect((await listDirectory({ q: "w", language: "Python" })).entries.map((e) => e.username)).toEqual(["ml"]);
    // Two characters search as before.
    expect(await names({ q: "ml" })).toEqual(["ml"]);
    expect((await listDirectory({ q: "ml" })).filters.tooShort).toBe(false);
    // Whitespace only is no search; punctuation only (two or more) is a search that finds nothing.
    expect(await names({ q: "   " })).toHaveLength(4);
    expect(await names({ q: "%%" })).toEqual([]);
  });
});

describe("filters", () => {
  it("filter by category and language, and drop values outside the lists", async () => {
    await creator({ username: "web", category: "Web", language: "Go" });
    await creator({ username: "ml", category: "AI & ML", language: "Python" });
    expect(await names({ category: "Web" })).toEqual(["web"]);
    expect(await names({ language: "Python" })).toEqual(["ml"]);
    expect(await names({ category: "Web", language: "Python" })).toEqual([]);
    expect(parseFilters({ category: "Nonsense", language: "Cobol" })).toMatchObject({ category: "", language: "" });
    expect(await names({ category: "Web' OR '1'='1" })).toHaveLength(2);
  });

  it("suggests a language from GitHub's name for it", () => {
    expect(languageFromGitHub("typescript")).toBe("TypeScript");
    expect(languageFromGitHub("Jupyter Notebook")).toBe("Other");
    expect(languageFromGitHub(null)).toBe("");
  });
});

describe("ordering and pages", () => {
  it("lists the most recently listed first and pages by 24 up to the cap", async () => {
    for (let i = 0; i < PAGE_SIZE + 1; i++) await creator({ username: `p${String(i).padStart(2, "0")}`, listedAt: 10_000 + i });
    const one = await listDirectory({});
    expect(one.entries).toHaveLength(PAGE_SIZE);
    expect(one.entries[0].username).toBe("p24");
    expect(one.hasNext).toBe(true);
    const two = await listDirectory({ page: "2" });
    expect(two.entries.map((e) => e.username)).toEqual(["p00"]);
    expect(two.hasNext).toBe(false);
    expect((await listDirectory({ page: "0" })).filters.page).toBe(1);
    expect((await listDirectory({ page: "-3" })).filters.page).toBe(1);
    expect(parseFilters({ page: "999" }).page).toBe(MAX_PAGE);
    expect((await listDirectory({ page: String(MAX_PAGE) })).hasNext).toBe(false);
  });
});

describe("a page past the last one", () => {
  const seed = async (count: number, extra: Seed = {}) => {
    for (let i = 0; i < count; i++) await creator({ listedAt: 10_000 + i, ...extra });
  };
  const html = async (input: Parameters<typeof listDirectory>[0]) => renderToStaticMarkup(<DirectoryView result={await listDirectory(input)} />);

  it("computes the last page from a count, within 1 and the cap", () => {
    expect([0, 1, PAGE_SIZE, PAGE_SIZE + 1, PAGE_SIZE * MAX_PAGE, PAGE_SIZE * MAX_PAGE + 1].map(lastPage)).toEqual([1, 1, 1, 2, MAX_PAGE, MAX_PAGE]);
  });

  it("shows the last page, with its rows and its Previous link, when there are no filters", async () => {
    await seed(PAGE_SIZE + 1);
    const result = await listDirectory({ page: "5" });
    expect(result.filters.page).toBe(2);
    expect(result.entries).toHaveLength(1);
    expect(result.hasNext).toBe(false);
    const out = await html({ page: "5" });
    expect(out).not.toContain("No projects");
    expect(out).toContain('href="/maker1"');
    expect(out).toContain("Previous");
    expect(out).not.toContain("Next");
    expect(await listDirectory({ page: "999" })).toEqual(await listDirectory({ page: "2" }));
  });

  it("keeps the search and the filters, and uses the last page of the filtered set", async () => {
    await seed(PAGE_SIZE + 1, { category: "Web", language: "Go", project: "Engine" });
    await seed(PAGE_SIZE * 2, { category: "Data", project: "Engine" });
    const filters = { q: "engine", category: "Web", language: "Go" };
    const clamped = await listDirectory({ ...filters, page: "7" });
    expect(clamped.filters).toMatchObject({ ...filters, page: 2 });
    expect(clamped.entries).toHaveLength(1);
    expect(await names({ ...filters, page: "7" })).toEqual(await names({ ...filters, page: "2" }));
    const out = await html({ ...filters, page: "7" });
    expect(out).toContain('href="/directory/search?q=engine&amp;category=Web&amp;language=Go"');
    expect(out).not.toContain("No projects");
    // Only the category: its last page is the 3rd (49 rows).
    expect((await listDirectory({ category: "Data", page: "9" })).filters.page).toBe(2);
  });

  it("stays the same on the last page itself, and on page 1", async () => {
    await seed(PAGE_SIZE + 1);
    const last = await listDirectory({ page: "2" });
    expect(last.filters.page).toBe(2);
    expect(last.entries).toHaveLength(1);
    expect((await listDirectory({ page: "1" })).entries).toHaveLength(PAGE_SIZE);
    expect((await listDirectory({ page: "1" })).hasNext).toBe(true);
  });

  it("is empty only when nothing matches, and then it is page 1", async () => {
    expect(await listDirectory({ page: "1" })).toMatchObject({ entries: [], hasNext: false, filters: { page: 1 } });
    expect(await listDirectory({ page: "3" })).toMatchObject({ entries: [], hasNext: false, filters: { page: 1 } });
    expect(await html({ page: "3" })).toContain("No projects listed yet.");
    await seed(PAGE_SIZE + 1);
    const none = { q: "nothing-like-this", page: "3" };
    expect(await listDirectory(none)).toMatchObject({ entries: [], hasNext: false, filters: { q: "nothing-like-this", page: 1 } });
    const out = await html(none);
    expect(out).toContain("No projects match.");
    expect(out).not.toContain("Previous");
    expect(await listDirectory({ category: "Games", page: "4" })).toMatchObject({ entries: [], filters: { page: 1 } });
    expect((await listDirectory({ q: "%%", page: "3" })).filters.page).toBe(1);
  });

  it("combines with a too-short search: the filtered list's last page, the text kept, no `q` in Previous", async () => {
    await seed(PAGE_SIZE + 1, { category: "Web" });
    await seed(PAGE_SIZE * 2, { category: "Data" });
    const input = { q: "w", category: "Web", page: "9" };
    expect(await listDirectory(input)).toMatchObject({ hasNext: false, filters: { q: "", typed: "w", tooShort: true, category: "Web", page: 2 } });
    const out = await html(input);
    expect(out).toContain('value="w"');
    expect(out).toContain('id="directory-q-error"');
    expect(out).toContain('href="/directory/search?category=Web"');
    expect(out).not.toContain("No projects");
  });

  it("treats a page that is not a number as page 1 and a huge one as the cap", async () => {
    await seed(PAGE_SIZE + 1);
    for (const page of ["abc", "0", "-3", "1.5", "1000", "99999", ""]) expect((await listDirectory({ page })).filters.page).toBe(1);
    expect((await listDirectory({ page: "999" })).filters.page).toBe(2);
    expect((await listDirectory({ page: ["4", "2"] })).filters.page).toBe(2);
  });
});

describe("opting in", () => {
  it("lists and unlists the signed-in creator and keeps the first listing time", async () => {
    const id = await creator({ listedAt: null });
    mocks.user = { id, username: "maker1" };
    expect(await setDirectoryAction({ listed: true, category: "Web", language: "Go" })).toEqual({ ok: true });
    const first = (await query("SELECT listed_at, project_category, project_language FROM users WHERE id = ?", [id])).rows[0];
    expect(Number(first.listed_at)).toBeGreaterThan(0);
    expect([first.project_category, first.project_language]).toEqual(["Web", "Go"]);
    await setDirectoryAction({ listed: true, category: "Data", language: "" });
    const again = (await query("SELECT listed_at, project_language FROM users WHERE id = ?", [id])).rows[0];
    expect(again.listed_at).toBe(first.listed_at);
    expect(again.project_language).toBeNull();
    await setDirectoryAction({ listed: false, category: "", language: "" });
    expect((await query("SELECT listed_at FROM users WHERE id = ?", [id])).rows[0].listed_at).toBeNull();
  });

  it("lets a creator leave without accepting new Terms, but not join", async () => {
    const id = await creator();
    mocks.user = { id, username: "maker1" };
    mocks.oldTerms = true;
    try {
      expect(await setDirectoryAction({ listed: false, category: "", language: "" })).toEqual({ ok: true });
      expect((await query("SELECT listed_at FROM users WHERE id = ?", [id])).rows[0].listed_at).toBeNull();
      await expect(setDirectoryAction({ listed: true, category: "", language: "" })).rejects.toThrow(/REDIRECT/);
      expect((await query("SELECT listed_at FROM users WHERE id = ?", [id])).rows[0].listed_at).toBeNull();
    } finally {
      mocks.oldTerms = false;
    }
  });

  it("refuses crafted values and anyone who is not a signed-in creator", async () => {
    const id = await creator({ listedAt: null });
    mocks.user = { id, username: "maker1" };
    for (const bad of [
      { listed: true, category: "Hacking", language: "" },
      { listed: true, category: "", language: "Cobol" },
      { listed: "yes", category: "", language: "" },
      { listed: true, category: ["Web"], language: "" },
      { listed: true, category: null, language: "" },
    ]) {
      expect(await setDirectoryAction(bad as never)).toEqual({ ok: false });
    }
    expect(await setDirectoryAction(null as never)).toEqual({ ok: false });
    expect((await query("SELECT listed_at FROM users WHERE id = ?", [id])).rows[0].listed_at).toBeNull();
    mocks.user = null;
    await expect(setDirectoryAction({ listed: true, category: "", language: "" })).rejects.toThrow();
    expect((await query("SELECT listed_at FROM users WHERE id = ?", [id])).rows[0].listed_at).toBeNull();
  });

  it("only ever changes the signed-in creator's own row", async () => {
    await creator({ listedAt: null });
    const other = await creator({ listedAt: null });
    mocks.user = { id: "id-1", username: "maker1" };
    await setDirectoryAction({ listed: true, category: "", language: "" });
    expect((await query("SELECT listed_at FROM users WHERE id = ?", [other])).rows[0].listed_at).toBeNull();
  });
});

describe("the page", () => {
  it("renders cards with public fields only, and the footer link", async () => {
    await creator({ username: "pub", displayName: "Pat", project: "Pat Tool", bio: "Does **things**.", category: "Web", language: "Go", email: "secret@example.com" });
    await query(
      "INSERT INTO donations (id, creator_id, stripe_mode, method, units, amount_cents, supporter_name, message, status, created_at, paid_at) VALUES ('d', 'id-1', 'live', 'paypal', 3, 1500, 'Zed', 'hi', 'paid', 1, 1)",
    );
    const html = renderToStaticMarkup(<DirectoryView result={await listDirectory({})} />) + renderToStaticMarkup(<SiteFooter />);
    expect(html).toContain('href="/pub"');
    expect(html).toContain("Pat Tool");
    expect(html).toContain("Web");
    expect(html).toContain("Go");
    expect(html).not.toContain("secret@example.com");
    expect(html).not.toContain("pay@example.com");
    expect(html).not.toMatch(/\$\d|1500|15\.00|Zed/);
    expect(html).toContain('href="/directory"');
  });

  it("has an empty state for a launch and for a search without results", async () => {
    expect(renderToStaticMarkup(<DirectoryView result={await listDirectory({})} />)).toContain("No projects listed yet.");
    await creator();
    expect(renderToStaticMarkup(<DirectoryView result={await listDirectory({ q: "nothing-like-this" })} />)).toContain("No projects match.");
  });

  describe("when the query fails", () => {
    afterEach(() => {
      mocks.fail = false;
      vi.restoreAllMocks();
    });

    const failed = async (input: Parameters<typeof loadDirectory>[0]) => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      mocks.fail = true;
      const result = await loadDirectory(input);
      mocks.fail = false;
      return renderToStaticMarkup(<DirectoryView result={result} />);
    };

    it("says the directory is unavailable, with a retry to the same page, not that nothing is listed", async () => {
      await creator();
      const html = await failed({});
      expect(html).toContain("The directory is unavailable.");
      expect(html).toMatch(/<form[^>]*>.*<button type="submit" class="link-arrow[^"]*">Try again<\/button><\/form>/);
      expect(html).toContain('content="noindex"');
      expect(html).not.toContain("No projects listed yet.");
      expect(html).not.toContain("No projects match.");
      expect(html).not.toContain("Create your page");
      expect(html).not.toContain("Clear search");
    });

    it("keeps the search, the filters and the page in the form and in the retry link", async () => {
      const html = await failed({ q: "engine", category: "AI & ML", language: "Go", page: "2" });
      expect(html).toContain("The directory is unavailable.");
      expect(html).toContain('value="engine"');
      expect(html).toContain('<option selected="">AI &amp; ML</option>');
      expect(html).toContain('<option selected="">Go</option>');
      expect(html).toContain('class="link-arrow mt-5" href="/directory/search?q=engine&amp;category=AI+%26+ML&amp;language=Go&amp;page=2">Try again');
      expect(html).not.toContain("No projects match.");
    });

    it("keeps the exact empty copy for a query that succeeded with zero rows", async () => {
      const html = renderToStaticMarkup(<DirectoryView result={await loadDirectory({})} />);
      expect(html).toContain("No projects listed yet.");
      expect(html).not.toContain("unavailable");
      const searched = renderToStaticMarkup(<DirectoryView result={await loadDirectory({ q: "nothing-like-this" })} />);
      expect(searched).toContain("No projects match.");
      expect(searched).toContain("Clear search");
      expect(searched).not.toContain("unavailable");
    });

    it("lists rows as before when the query succeeds", async () => {
      await creator({ username: "pub", project: "Pat Tool" });
      const html = renderToStaticMarkup(<DirectoryView result={await loadDirectory({})} />);
      expect(html).toContain("Pat Tool");
      expect(html).not.toContain("unavailable");
    });
  });

  it("keeps a too-short search in the field with its message, and the filtered list", async () => {
    await creator({ username: "web", category: "Web", language: "Go" });
    await creator({ username: "ml", category: "AI & ML", language: "Python" });
    const html = renderToStaticMarkup(<DirectoryView result={await listDirectory({ q: "w", category: "Web" })} />);
    const input = html.match(/<input[^>]*name="q"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('value="w"');
    expect(input).toContain('aria-invalid="true"');
    expect(input).toContain('aria-describedby="directory-q-error"');
    expect(html).toMatch(new RegExp(`id="directory-q-error"[^>]*>.*Type at least ${QUERY_MIN} characters to search\.`));
    expect(html).toContain('<option selected="">Web</option>');
    expect(html).toContain('href="/web"');
    expect(html).not.toContain('href="/ml"');
    expect(html).not.toContain("No projects match");
    // Previous and Next carry the applied search only, so a too-short text is not repeated on the next page.
    await creator({ username: "web2", category: "Web", listedAt: 5_000 });
    for (let i = 0; i < PAGE_SIZE; i++) await creator({ username: `w${i}`, category: "Web", listedAt: 6_000 + i });
    const next = renderToStaticMarkup(<DirectoryView result={await listDirectory({ q: "w", category: "Web" })} />);
    expect(next).toContain('href="/directory/search?category=Web&amp;page=2"');
  });

  it("shows no message on a plain load, an empty field, spaces, or a search that is long enough", async () => {
    await creator({ username: "web", category: "Web" });
    for (const input of [{}, { q: "" }, { q: "   " }, { q: "we" }, { q: "%%" }]) {
      const html = renderToStaticMarkup(<DirectoryView result={await listDirectory(input)} />);
      expect(html).not.toContain("directory-q-error");
      expect(html).not.toContain("aria-invalid");
      expect(html).not.toContain(`at least ${QUERY_MIN} characters`);
    }
  });

  it("keeps searches out of search engines and the directory in the sitemap", async () => {
    expect(searchMetadata.robots).toMatchObject({ index: false });
    expect((await sitemap()).map((e) => e.url).some((u) => u.endsWith("/directory"))).toBe(true);
    expect(CATEGORIES).toContain("Other");
    expect(LANGUAGES).toContain("Other");
  });
});
