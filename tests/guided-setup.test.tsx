import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: null as unknown as PGlite,
  userId: "maker",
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
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error(`REDIRECT ${url}`), { url });
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("../src/lib/session", async () => {
  const users = await import("../src/lib/users");
  const go = (url: string) => {
    throw Object.assign(new Error(`REDIRECT ${url}`), { url });
  };
  const requireUser = async () => (await users.getUserById(mocks.userId)) ?? go("/login");
  return {
    requireUser,
    getCurrentUser: async () => users.getUserById(mocks.userId),
    requireCreator: async () => {
      const user = await requireUser();
      return user.username ? user : go("/onboarding");
    },
  };
});

import { SCHEMA, query } from "../src/lib/db";
import { TERMS_VERSION } from "../src/lib/legal/config";
import { homePathFor } from "../src/lib/access";
import { GoalProgress, SocialLinks } from "../src/components/creator-profile";
import { goalReached, unitsSince } from "../src/lib/donations";
import { normalizeProjectUrl, parseGoalUnits, parseThankYou, projectNameFromUrl } from "../src/lib/profile";
import { SETUP_STEPS, canOpenStep, resumePath, setupProgress } from "../src/lib/setup";
import { CreatorPageBody } from "../src/components/creator-page";
import { loadCreatorPage } from "../src/lib/creator-page-data";
import { normalizeSocial, parseSocials, socialEntries, socialInputValue } from "../src/lib/socials";
import { getUserById, setGoal } from "../src/lib/users";
import { advanceStepAction, checkUsernameAction, claimUsernameAction, saveProjectAction } from "../src/app/onboarding/actions";
import SetupStepPage from "../src/app/onboarding/[step]/page";
import SetupDonePage from "../src/app/onboarding/done/page";
import { ProjectStep } from "../src/app/onboarding/step-forms";
import { FormMessage } from "../src/components/form-message";
import { ProjectFields } from "../src/components/profile-fields";
import { PROJECT_REPOS_ERROR } from "../src/lib/repo-search";
import { updateProfileAction } from "../src/app/dashboard/actions";

const NOW = 1_800_000_000_000;
/** Both documents accepted and age confirmed, as the page-claim form sends them. */
const AGREED = { acceptTerms: "on", acceptPrivacy: "on", confirmAge: "on" };

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

/** Runs an action and returns where it redirected (or its returned state). */
async function run<T>(action: () => Promise<T>): Promise<{ redirect: string } | { state: T }> {
  try {
    return { state: await action() };
  } catch (error) {
    const url = (error as { url?: string }).url;
    if (url) return { redirect: url };
    throw error;
  }
}

async function signup(id = "maker", login = "maker") {
  await query("INSERT INTO users (id, auth_id, login, display_name, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    `github:${id}`,
    login,
    "Maker Person",
    NOW,
  ]);
  mocks.userId = id;
}

const user = async () => (await getUserById(mocks.userId))!;

/** Sets the goal the way its Settings row does: the row sends only the goal. The guided setup doesn't ask for one. */
const saveGoal = (goal: string, goalPeriod?: string) =>
  run(() => updateProfileAction({}, form({ goal, ...(goalPeriod === undefined ? {} : { goalPeriod }) })));

beforeAll(async () => {
  mocks.db = new PGlite();
  await mocks.db.exec(SCHEMA);
});
beforeEach(async () => {
  await mocks.db.exec("TRUNCATE users CASCADE");
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  mocks.revalidatePath.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await mocks.db.close();
});

describe("social links", () => {
  it.each([
    ["github", "@Octo-Cat", "https://github.com/Octo-Cat"],
    ["github", "https://github.com/octocat/hello-world", "https://github.com/octocat"],
    ["x", "@renan_dev", "https://x.com/renan_dev"],
    ["x", "https://twitter.com/renan_dev/status/1", "https://x.com/renan_dev"],
    ["bluesky", "@Renan.bsky.social", "https://bsky.app/profile/renan.bsky.social"],
    ["bluesky", "https://bsky.app/profile/renan.dev", "https://bsky.app/profile/renan.dev"],
    ["linkedin", "renan-u", "https://www.linkedin.com/in/renan-u"],
    ["linkedin", "https://tr.linkedin.com/in/renan-u/", "https://www.linkedin.com/in/renan-u"],
    ["linkedin", "linkedin.com/company/acme", "https://www.linkedin.com/company/acme"],
    ["youtube", "@channel", "https://www.youtube.com/@channel"],
    ["youtube", "youtube.com/channel/UC1234567890123456789012", "https://www.youtube.com/channel/UC1234567890123456789012"],
    ["discord", "https://discord.com/invite/abc123", "https://discord.gg/abc123"],
    ["website", "renan.dev", "https://renan.dev/"],
  ] as const)("normalizes %s %s", (key, input, url) => {
    expect(normalizeSocial(key, input)).toEqual({ url });
  });

  it.each([
    ["website", "javascript:alert(1)"],
    ["website", "https://user:pass@evil.com"],
    ["website", "localhost"],
    ["x", "this-handle-is-way-too-long"],
    ["github", "-bad-"],
    ["discord", "discord.gg/<script>"],
  ] as const)("rejects %s %s", (key, input) => {
    expect(normalizeSocial(key, input)).toHaveProperty("error");
  });

  it("treats empty input as removal and drops bad stored data", () => {
    expect(normalizeSocial("x", "  ")).toEqual({ url: null });
    expect(parseSocials('{"x":"https://x.com/ok","website":"javascript:alert(1)","evil":"https://e.com"}')).toEqual({
      x: "https://x.com/ok",
    });
    expect(parseSocials("not json")).toEqual({});
    expect(parseSocials("[1,2]")).toEqual({});
  });

  it("round-trips the short input value and renders safe links", () => {
    expect(socialInputValue("github", "https://github.com/octocat")).toBe("octocat");
    expect(socialInputValue("linkedin", "https://www.linkedin.com/in/renan")).toBe("in/renan");
    expect(normalizeSocial("linkedin", "in/renan")).toEqual({ url: "https://www.linkedin.com/in/renan" });
    const entries = socialEntries({ website: "https://renan.dev/", github: "https://github.com/octocat" });
    expect(entries.map((e) => e.key)).toEqual(["github", "website"]);
    const html = renderToStaticMarkup(<SocialLinks socials={{ x: "https://x.com/renan" }} />);
    expect(html).toContain('href="https://x.com/renan"');
    expect(html).toContain('rel="me noopener noreferrer nofollow"');
    expect(html).toContain("@renan");
  });
});

describe("page detail parsing", () => {
  it("validates goals and project links", () => {
    expect(parseGoalUnits("")).toEqual({ units: null });
    expect(parseGoalUnits("50M")).toEqual({ units: 50 });
    expect(parseGoalUnits("1,000")).toEqual({ units: 1000 });
    expect(parseGoalUnits("0")).toHaveProperty("error");
    expect(parseGoalUnits("100001")).toHaveProperty("error");
    expect(normalizeProjectUrl("github.com/me/tool.git")).toEqual({ url: "https://github.com/me/tool" });
    expect(normalizeProjectUrl("https://github.com/me/tool/tree/main?x=1")).toEqual({ url: "https://github.com/me/tool" });
    expect(normalizeProjectUrl("https://github.com/me")).toHaveProperty("error");
    expect(normalizeProjectUrl("ftp://files.example.com")).toHaveProperty("error");
    // A project is a GitHub repository: other sites, YouTube links included, are refused.
    expect(normalizeProjectUrl("mytool.dev/docs")).toEqual({ error: expect.stringContaining("GitHub repository") });
    expect(normalizeProjectUrl("https://www.youtube.com/watch?v=lbNnsLrKqy4")).toEqual({ error: expect.stringContaining("GitHub repository") });
    expect(normalizeProjectUrl("www.github.com/me/tool")).toEqual({ url: "https://github.com/me/tool" });
    expect(projectNameFromUrl("https://github.com/me/tool")).toBe("tool");
    expect(projectNameFromUrl("https://www.mytool.dev/")).toBe("mytool.dev");
  });

  it("draws the goal bar with a floor, a cap and a finished state", () => {
    const empty = renderToStaticMarkup(<GoalProgress reached={0} goal={50} />);
    expect(empty).toContain("width:0%");
    const started = renderToStaticMarkup(<GoalProgress reached={1} goal={1000} />);
    expect(started).toContain("width:3%");
    const done = renderToStaticMarkup(<GoalProgress reached={60} goal={50} />);
    expect(done).toContain("width:100%");
    expect(done).toContain("Goal reached");
  });
});

describe("guided setup", () => {
  it("walks a new creator through the three steps in order and finishes on payments", async () => {
    await signup();
    expect(homePathFor(await user())).toBe("/onboarding");
    expect(resumePath(await user())).toBe("/onboarding/name");

    // Steps ahead of the creator can't be skipped into.
    expect(await run(() => advanceStepAction(form({ step: "payments" })))).toEqual({ redirect: "/onboarding" });

    expect(await run(() => claimUsernameAction({}, form({ username: "Maker", displayName: "  Maker  ", ...AGREED })))).toEqual({
      redirect: "/onboarding/project",
    });
    expect((await user()).username).toBe("maker");
    expect(homePathFor(await user())).toBe("/onboarding/project");
    expect(await run(() => advanceStepAction(form({ step: "payments" })))).toEqual({ redirect: "/onboarding/project" });
    // Only the project and payments steps can be skipped; anything else is ignored.
    for (const step of ["name", "price", "tokens", "done"]) await run(() => advanceStepAction(form({ step })));
    expect((await user()).setupProgress).toBe(1);

    expect(await run(() => saveProjectAction({}, form({ projectUrl: "github.com/maker/tool", projectName: "" })))).toEqual({
      redirect: "/onboarding/payments",
    });
    expect(await user()).toMatchObject({ projectUrl: "https://github.com/maker/tool", projectName: "tool", setupDoneAt: null });

    expect(await run(() => advanceStepAction(form({ step: "payments" })))).toEqual({ redirect: "/onboarding/done" });
    const done = await user();
    expect(done.setupDoneAt).toBe(NOW);
    expect(setupProgress(done)).toBe(3);
    expect(homePathFor(done)).toBe("/dashboard");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/maker");
  });

  it("lets a creator go back without losing their place, and returns finished creators to the summary", async () => {
    await signup();
    await run(() => claimUsernameAction({}, form({ username: "maker", displayName: "Maker", ...AGREED })));
    expect(canOpenStep(await user(), "payments")).toBe(false);
    expect(await run(() => advanceStepAction(form({ step: "project" })))).toEqual({ redirect: "/onboarding/payments" });
    // Back to step 1: the address is kept, only the display name changes, and progress doesn't drop.
    expect(await run(() => claimUsernameAction({}, form({ username: "other", displayName: "New Name", ...AGREED })))).toEqual({
      redirect: "/onboarding/project",
    });
    expect(await user()).toMatchObject({ username: "maker", displayName: "New Name", setupProgress: 2 });
    expect(resumePath(await user())).toBe("/onboarding/payments");
    expect(canOpenStep(await user(), "payments")).toBe(true);

    expect(await run(() => advanceStepAction(form({ step: "payments" })))).toEqual({ redirect: "/onboarding/done" });
    // Editing a step of a finished setup goes back to the summary.
    expect(await run(() => saveProjectAction({}, form({ projectUrl: "github.com/maker/tool", projectName: "Tool" })))).toEqual({
      redirect: "/onboarding/done",
    });
    expect(await run(() => advanceStepAction(form({ step: "payments" })))).toEqual({ redirect: "/onboarding/done" });
    expect((await user()).setupDoneAt).toBe(NOW);
  });

  it("sends old step links to the setup, or to the Settings field the step moved to", async () => {
    await signup();
    const open = (step: string) => run(() => SetupStepPage({ params: Promise.resolve({ step }) }));
    expect(await open("goal")).toEqual({ redirect: "/onboarding/name" });
    await run(() => claimUsernameAction({}, form({ username: "maker", displayName: "Maker", ...AGREED })));
    expect(await open("tokens")).toEqual({ redirect: "/onboarding/project" });
    await run(() => advanceStepAction(form({ step: "project" })));
    expect(await open("description")).toEqual({ redirect: "/onboarding/payments" });
    await run(() => advanceStepAction(form({ step: "payments" })));
    expect(await open("price")).toEqual({ redirect: "/dashboard/settings" });
    expect(await open("description")).toEqual({ redirect: "/dashboard/settings#about" });
    expect(await open("tokens")).toEqual({ redirect: "/dashboard/settings#token-use" });
    expect(await open("goal")).toEqual({ redirect: "/dashboard/settings#goal" });
    expect(await open("socials")).toEqual({ redirect: "/dashboard/settings#links" });
    await expect(open("constructor")).rejects.toThrow("NOT_FOUND");
  });

  it("ends on the summary with Customize page and Open page once somebody can pay", async () => {
    await signup();
    await run(() => claimUsernameAction({}, form({ username: "maker", displayName: "Maker", ...AGREED })));
    await run(() => advanceStepAction(form({ step: "project" })));
    await run(() => advanceStepAction(form({ step: "payments" })));
    const summary = async () => {
      const page = await run(() => SetupDonePage({ searchParams: Promise.resolve({}) }));
      if (!("state" in page)) throw new Error(`summary redirected to ${page.redirect}`);
      return renderToStaticMarkup(page.state);
    };

    await query("UPDATE users SET paypal_email = ? WHERE id = 'maker'", ["maker@example.com"]);
    const live = await summary();
    expect(live).toMatch(/href="\/dashboard\/settings"[^>]*>Customize page</);
    expect(live).toContain("live.");
    expect(live).not.toContain("Add to your page");
    expect(live).not.toContain("Go to dashboard");
    expect(live).not.toContain("/onboarding/payments");
    expect(live).toMatch(/href="\/maker"[^>]*>Open page/);
  });

  it("shows a preview instead of the share actions while nobody can pay for real", async () => {
    await signup();
    await run(() => claimUsernameAction({}, form({ username: "maker", displayName: "Maker", ...AGREED })));
    await run(() => advanceStepAction(form({ step: "project" })));
    await run(() => advanceStepAction(form({ step: "payments" })));
    const summary = async (columns: string) => {
      await query(`UPDATE users SET stripe_key_enc = NULL, stripe_mode = NULL, paypal_email = NULL, usdc_address = NULL WHERE id = 'maker'`);
      await query(`UPDATE users SET ${columns} WHERE id = 'maker'`);
      const page = await run(() => SetupDonePage({ searchParams: Promise.resolve({}) }));
      if (!("state" in page)) throw new Error(`summary redirected to ${page.redirect}`);
      return renderToStaticMarkup(page.state);
    };

    const noProvider = await summary("paypal_email = NULL");
    expect(noProvider).toContain("Your page is a preview");
    expect(noProvider).toContain("Connect a payment method to start receiving support");
    expect(noProvider).not.toContain("test mode");
    expect(noProvider).toMatch(/href="\/dashboard\/stripe"[^>]*>Set up payments</);
    expect(noProvider).toMatch(/href="\/maker"[^>]*>Preview page</);
    expect(noProvider).not.toContain("Your link");
    expect(noProvider).not.toContain("README badge");

    const preview = await summary("stripe_key_enc = 'enc', stripe_mode = 'test'");
    expect(preview).toContain("Your page is a preview");
    expect(preview).toContain("no real money comes in yet");
    expect(preview).not.toContain("Connect a payment method");
    expect(preview).toMatch(/href="\/dashboard\/stripe"[^>]*>Set up payments</);
    expect(preview).toMatch(/href="\/maker"[^>]*>Preview page</);
    expect(preview).not.toContain("Your link");
    expect(preview).not.toContain("README badge");

    for (const columns of [
      "stripe_key_enc = 'enc', stripe_mode = 'live'",
      "stripe_key_enc = 'enc', stripe_mode = 'test', paypal_email = 'maker@example.com'",
      "stripe_key_enc = 'enc', stripe_mode = 'test', usdc_address = '0x00000000000000000000000000000000000d3e00'",
    ]) {
      const live = await summary(columns);
      expect(live, columns).toContain("live.");
      expect(live, columns).toContain("Your link");
      expect(live, columns).not.toContain("a preview");
    }
  });

  it("shows errors and results one way: an icon and the text, with no box", () => {
    const error = renderToStaticMarkup(<FormMessage state={{ error: "Enter your PayPal email address." }} />);
    const saved = renderToStaticMarkup(<FormMessage state={{ message: "Saved." }} />);
    for (const html of [error, saved]) {
      expect(html).toContain("<svg");
      expect(html).not.toMatch(/bg-(red|emerald)-50|border-(red|emerald)-200|rounded-xl|Check your details/);
    }
    expect(error).toContain('role="alert"');
    expect(error).toContain("text-red-700");
    expect(saved).toContain('role="status"');
    expect(renderToStaticMarkup(<FormMessage state={{}} />)).toBe("");
  });

  it("offers Try again once when the repos couldn't load, and not for other search errors", () => {
    const picker = (reposError: string) =>
      renderToStaticMarkup(<ProjectFields defaultUrl="" defaultName="" repos={[]} searchEnabled reposError={reposError} />);
    const failed = picker(PROJECT_REPOS_ERROR);
    expect(failed.match(/Try again/g)).toHaveLength(1);
    expect(failed).toContain("or paste a link.");
    expect(picker("Please sign in again to search your repos.")).not.toContain("Try again");
  });

  it("renders the repo picker as one native radio group: a single Tab stop, arrows pick, Tab leaves for the next field", () => {
    const repos = ["alpha", "beta", "gamma"].map((name, i) => ({ name, url: `https://github.com/maker/${name}`, stars: 30 - i, description: "" }));
    const html = renderToStaticMarkup(<ProjectFields defaultUrl="https://github.com/maker/beta" defaultName="" repos={repos} />);
    // The group is named by its heading.
    expect(html).toMatch(/<p id="repos-label"[^>]*>\s*Pick one of your repos/);
    expect(html).toMatch(/role="radiogroup"[^>]*aria-labelledby="repos-label"/);
    // Native radios in one group (so the browser gives one Tab stop and arrow-key selection), none with its own tabindex or role.
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(3);
    for (const radio of radios) {
      expect(radio).toContain('name="repo-pick"');
      expect(radio).not.toMatch(/tabindex|role=/i);
      // Not submitted with the form that holds the link and name fields.
      expect(radio).toContain('form="repo-pick-unsubmitted"');
    }
    expect(radios.filter((radio) => radio.includes("checked=\"\""))).toEqual([expect.stringContaining('value="https://github.com/maker/beta"')]);
    expect(html).not.toMatch(/<button[^>]*role="radio"/);
    // Tab after the group goes to the next field, the link input, which follows it in the page.
    expect(html.indexOf('id="projectUrl"')).toBeGreaterThan(html.lastIndexOf('type="radio"'));
    expect(html).not.toMatch(/tabindex="[1-9]/i);
    // Nothing picked: no radio is checked, and the browser sends the first Tab to the first radio.
    const none = renderToStaticMarkup(<ProjectFields defaultUrl="" defaultName="" repos={repos} />);
    expect(none.match(/type="radio"/g)).toHaveLength(3);
    expect(none).not.toContain('checked=""');
  });

  it("puts the main button first in the project form, so Enter checks and saves the step instead of skipping it", () => {
    const html = renderToStaticMarkup(
      <ProjectStep defaultUrl="" defaultName="" repos={[]} nav={{ back: "/onboarding/name", finished: false }} />,
    );
    const submits = html.match(/<button[^>]*type="submit"[^>]*>/g) ?? [];
    // Enter presses the first submit button in the form: the form's own action, which checks the link first.
    expect(submits).toHaveLength(3);
    expect(submits[0]).not.toMatch(/formaction|formnovalidate/i);
    expect(submits[0]).toMatch(/tabindex="-1"/i);
    // Skip, which saves nothing and skips the checks, only runs when it's clicked.
    expect(submits[1]).toMatch(/formnovalidate/i);
    expect(submits[2]).not.toMatch(/formaction|formnovalidate/i);
  });

  it("refuses names that are taken, reserved or malformed", async () => {
    await signup("first");
    await run(() => claimUsernameAction({}, form({ username: "taken", displayName: "First", ...AGREED })));
    await signup("second", "second");
    expect(await checkUsernameAction("Taken")).toEqual({ available: false, message: expect.stringContaining("taken") });
    expect(await checkUsernameAction("admin")).toMatchObject({ available: false });
    expect(await checkUsernameAction("a")).toMatchObject({ available: false });
    expect(await checkUsernameAction("free-name")).toEqual({ available: true, message: "Available" });
    expect(await run(() => claimUsernameAction({}, form({ username: "taken", displayName: "Second", ...AGREED })))).toEqual({
      state: { error: expect.stringContaining("taken") },
    });
    expect(await run(() => claimUsernameAction({}, form({ username: "free-name", displayName: "", ...AGREED })))).toEqual({
      state: { error: expect.stringContaining("name supporters will see") },
    });
  });
});

describe("existing creators and goals", () => {
  it("marks pages claimed before the guided setup as done, exactly once", async () => {
    const db = new PGlite();
    await db.exec(SCHEMA.split("-- Guided setup")[0]);
    await db.exec(`INSERT INTO users (id, auth_id, username, created_at) VALUES ('old', 'github:1', 'old', 1)`);
    await db.exec(`INSERT INTO users (id, auth_id, created_at) VALUES ('fresh', 'github:2', 1)`);
    await db.exec(SCHEMA);
    // Someone claims a page after the migration; running the schema again must not skip their setup.
    await db.exec(`UPDATE users SET username = 'fresh' WHERE id = 'fresh'`);
    await db.exec(SCHEMA);
    const rows = (await db.query<{ id: string; setup_done_at: string | null }>("SELECT id, setup_done_at FROM users ORDER BY id")).rows;
    expect(rows.find((r) => r.id === "old")?.setup_done_at).not.toBeNull();
    expect(rows.find((r) => r.id === "fresh")?.setup_done_at).toBeNull();
    await db.close();
  });

  it("puts creators who are partway through the old eight steps on the three-step scale, exactly once", async () => {
    expect(SETUP_STEPS.map((s) => s.slug)).toEqual(["name", "project", "payments"]);
    const db = new PGlite();
    await db.exec(SCHEMA.split("-- The guided setup went from eight steps")[0]);
    // Old positions: 1 name, 2 payments, 3 price, 4 project, 5 description, 6 tokens, 7 goal, 8 socials.
    const old: [string, string | null, number, number | null][] = [
      ["fresh", null, 0, null],
      ["claimed", "claimed", 0, null],
      ["named", "named", 1, null],
      ["priced", "priced", 3, null],
      ["linked", "linked", 4, null],
      ["tokens", "tokens", 5, null],
      ["socials", "socials", 7, null],
      ["done", "done", 8, 1],
      ["legacy", "legacy", 0, 1],
    ];
    for (const [id, username, progress, doneAt] of old) {
      await db.query("INSERT INTO users (id, auth_id, username, setup_progress, setup_done_at, created_at) VALUES ($1, $2, $3, $4, $5, 1)", [
        id,
        `github:${id}`,
        username,
        progress,
        doneAt,
      ]);
    }
    await db.exec(SCHEMA);
    // A creator already on the new scale when the schema is applied again keeps their place.
    await db.exec("UPDATE users SET setup_progress = 2 WHERE id = 'named'");
    await db.exec(SCHEMA);
    const rows = (await db.query<{ id: string; username: string | null; setup_progress: number; setup_done_at: string | null }>(
      "SELECT id, username, setup_progress, setup_done_at FROM users",
    )).rows;
    const resume = Object.fromEntries(
      rows.map((r) => [
        r.id,
        resumePath({ username: r.username, setupProgress: r.setup_progress, setupDoneAt: r.setup_done_at === null ? null : Number(r.setup_done_at) }),
      ]),
    );
    expect(resume).toEqual({
      fresh: "/onboarding/name",
      claimed: "/onboarding/project",
      named: "/onboarding/payments",
      priced: "/onboarding/project",
      // Past the old project step only payments is left, so the step people skipped comes up once more.
      linked: "/onboarding/payments",
      tokens: "/onboarding/payments",
      socials: "/onboarding/payments",
      done: "/dashboard",
      legacy: "/dashboard",
    });
    expect(Object.fromEntries(rows.map((r) => [r.id, r.setup_progress]))).toMatchObject({ priced: 1, linked: 2, tokens: 2, done: 8, legacy: 0 });
    await db.close();
  });

  it("keeps a count saved under the old steps on payments until that step is passed", async () => {
    await signup();
    await run(() => claimUsernameAction({}, form({ username: "maker", displayName: "Maker", ...AGREED })));
    // Written by the old code while a deployment was switching over, after the migration had already run.
    await query("UPDATE users SET setup_progress = 6 WHERE id = 'maker'");
    expect(setupProgress(await user())).toBe(2);
    expect(resumePath(await user())).toBe("/onboarding/payments");
    expect(await run(() => SetupDonePage({ searchParams: Promise.resolve({}) }))).toEqual({ redirect: "/onboarding/payments" });
    // Going back to an earlier step doesn't finish the setup.
    expect(await run(() => claimUsernameAction({}, form({ displayName: "Maker", ...AGREED })))).toEqual({ redirect: "/onboarding/project" });
    expect(await user()).toMatchObject({ setupProgress: 6, setupDoneAt: null });
    expect(await run(() => advanceStepAction(form({ step: "payments" })))).toEqual({ redirect: "/onboarding/done" });
    expect(await user()).toMatchObject({ setupDoneAt: NOW });
    expect(resumePath(await user())).toBe("/dashboard");
  });

  it("counts goal progress from when the goal was set and keeps it when the number changes", async () => {
    await signup();
    await query("UPDATE users SET username = 'maker', setup_done_at = 1, terms_version = ?, terms_accepted_at = 1, age_confirmed_at = 1 WHERE id = 'maker'", [TERMS_VERSION]);
    const pay = (id: string, units: number, paidAt: number, mode = "live") =>
      query(
        `INSERT INTO donations (id, creator_id, stripe_mode, units, amount_cents, status, created_at, paid_at)
         VALUES (?, 'maker', ?, ?, 500, 'paid', ?, ?)`,
        [id, mode, units, paidAt, paidAt],
      );
    await pay("before", 5, NOW - 1000);
    await saveGoal("10");
    await pay("after", 3, NOW + 1000);
    await pay("test", 4, NOW + 2000, "test");
    expect(await unitsSince("maker", "live", (await user()).goalStartedAt!)).toBe(3);

    vi.spyOn(Date, "now").mockReturnValue(NOW + 5000);
    await saveGoal("20");
    expect(await user()).toMatchObject({ goalUnits: 20, goalStartedAt: NOW });
    await saveGoal("");
    expect(await user()).toMatchObject({ goalUnits: null, goalStartedAt: null });
    await saveGoal("20");
    expect((await user()).goalStartedAt).toBe(NOW + 5000);
  });

  it("refuses an offensive project name in the setup step and the settings form, saving and advancing nothing", async () => {
    await signup();
    await run(() => claimUsernameAction({}, form({ username: "maker", displayName: "Maker", ...AGREED })));
    const before = await user();

    for (const projectName of ["f.u.c.k", "Pu55y Tools", "n1gger", "fuuuuuck"]) {
      const result = await run(() => saveProjectAction({}, form({ projectUrl: "github.com/maker/tool", projectName })));
      expect(result).toEqual({
        state: { error: "Please choose a project name without explicit or offensive language." },
      });
      expect(JSON.stringify(result).toLowerCase()).not.toContain(projectName.toLowerCase());
    }
    const after = await user();
    expect(after).toMatchObject({ projectUrl: null, projectName: null, setupProgress: before.setupProgress });
    expect(resumePath(after)).toBe("/onboarding/project");

    // Corrected: the same step goes through, with the link the creator had typed.
    expect(await run(() => saveProjectAction({}, form({ projectUrl: "github.com/maker/tool", projectName: "Tool" })))).toEqual({
      redirect: "/onboarding/payments",
    });
    expect(await user()).toMatchObject({ projectUrl: "https://github.com/maker/tool", projectName: "Tool" });

    // The settings form checks the same rule and keeps the saved name.
    await query("UPDATE users SET terms_version = ?, terms_accepted_at = 1, age_confirmed_at = 1 WHERE id = 'maker'", [TERMS_VERSION]);
    const settings = form({ displayName: "Maker", bio: "", projectUrl: "github.com/maker/other", projectName: "sh1t f u c k" });
    expect(await updateProfileAction({}, settings)).toEqual({
      error: "Please choose a project name without explicit or offensive language.",
    });
    expect(await user()).toMatchObject({ projectUrl: "https://github.com/maker/tool", projectName: "Tool" });
  });

  it("drops a link-derived project name that fails the check instead of blocking the creator", async () => {
    await signup();
    await run(() => claimUsernameAction({}, form({ username: "maker", displayName: "Maker", ...AGREED })));
    expect(await run(() => saveProjectAction({}, form({ projectUrl: "github.com/maker/fuck-tool", projectName: "" })))).toEqual({
      redirect: "/onboarding/payments",
    });
    expect(await user()).toMatchObject({ projectUrl: "https://github.com/maker/fuck-tool", projectName: null });
  });

  it("saves what a settings row sends, and leaves every other detail alone", async () => {
    await signup();
    await query(
      "UPDATE users SET username = 'maker', setup_done_at = 1, token_use = 'keep', socials = ?, terms_version = ?, terms_accepted_at = 1, age_confirmed_at = 1 WHERE id = 'maker'",
      ['{"x":"https://x.com/keep"}', TERMS_VERSION],
    );
    expect(await updateProfileAction({}, form({ displayName: "Maker", bio: "" }))).toEqual({
      message: expect.stringContaining("Saved"),
    });
    expect(await user()).toMatchObject({ tokenUse: "keep", socials: { x: "https://x.com/keep" } });

    // One row, one field: the About row sends only the description.
    expect(await updateProfileAction({}, form({ bio: " Only this " }))).toEqual({ message: expect.stringContaining("Saved") });
    expect(await user()).toMatchObject({ displayName: "Maker", bio: "Only this", tokenUse: "keep", socials: { x: "https://x.com/keep" } });
    expect(await updateProfileAction({}, form({}))).toEqual({ error: "There was nothing to save." });
    // There is no price any more: a crafted one changes nothing.
    const price = async () => Number((await query("SELECT unit_price_cents FROM users WHERE id = 'maker'")).rows[0]?.unit_price_cents);
    const before = await price();
    expect(await updateProfileAction({}, form({ price: "9" }))).toEqual({ error: "There was nothing to save." });
    await updateProfileAction({}, form({ displayName: "Maker", price: "1" }));
    expect(await price()).toBe(before);

    const full = form({
      displayName: "Maker",
      bio: "About",
      projectUrl: "github.com/maker/docsmith",
      projectName: "",
      tokenUse: "Evals",
      goal: "100",
      social_x: "",
      social_youtube: "@maker",
    });
    expect(await updateProfileAction({}, full)).toEqual({ message: expect.stringContaining("Saved") });
    expect(await user()).toMatchObject({
      projectUrl: "https://github.com/maker/docsmith",
      projectName: "docsmith",
      tokenUse: "Evals",
      goalUnits: 100,
      socials: { youtube: "https://www.youtube.com/@maker" },
    });
    full.set("social_website", "javascript:alert(1)");
    expect(await updateProfileAction({}, full)).toEqual({ error: expect.stringContaining("Website:") });
    full.set("social_website", "");
    full.set("projectUrl", "");
    await updateProfileAction({}, full);
    expect(await user()).toMatchObject({ projectUrl: null, projectName: null });
  });
});

describe("goal periods", () => {
  const MAY = Date.UTC(2027, 4, 1);
  const JUNE = Date.UTC(2027, 5, 1);
  const MID_MAY = MAY + 10 * 86_400_000;

  async function pay(id: string, units: number, at: number, extra: { mode?: string; status?: string; created?: number } = {}) {
    await query(
      `INSERT INTO donations (id, creator_id, stripe_mode, units, amount_cents, status, created_at, paid_at)
       VALUES (?, 'maker', ?, ?, 500, ?, ?, ?)`,
      [id, extra.mode ?? "live", units, extra.status ?? "paid", extra.created ?? at, at],
    );
  }
  async function maker() {
    await signup();
    await query("UPDATE users SET username = 'maker', setup_done_at = 1, terms_version = ?, terms_accepted_at = 1, age_confirmed_at = 1 WHERE id = 'maker'", [TERMS_VERSION]);
  }
  const reached = async (now: number) => goalReached(await user(), now);

  it("keeps one-time goals as they were, and applies the schema twice", async () => {
    await maker();
    await mocks.db.exec(SCHEMA);
    await saveGoal("10");
    expect(await user()).toMatchObject({ goalPeriod: "one-time", goalStartedAt: NOW });
    await pay("old", 4, NOW - 1000);
    await pay("new", 3, NOW + 1000);
    expect(await reached(NOW + 400 * 86_400_000)).toBe(3);
  });

  it("counts only this UTC month, with both edges exact", async () => {
    await maker();
    await saveGoal("50", "monthly");
    await pay("before", 1, MAY - 1);
    await pay("first", 2, MAY);
    await pay("last", 4, JUNE - 1);
    await pay("next", 8, JUNE);
    expect(await reached(MID_MAY)).toBe(6);
    expect(await reached(JUNE)).toBe(8);
    expect(await reached(Date.UTC(2027, 6, 1))).toBe(0);
  });

  it("counts a late confirmation in the month it was confirmed, and skips pending, failed and other modes", async () => {
    await maker();
    await setGoal("maker", 50, "monthly");
    await pay("late", 5, MAY + 5, { created: MAY - 5000 });
    await pay("pending", 1, MAY + 6, { status: "pending" });
    await pay("failed", 2, MAY + 7, { status: "failed" });
    await pay("test", 4, MAY + 8, { mode: "test" });
    expect(await reached(MID_MAY)).toBe(5);
    await query("UPDATE users SET stripe_mode = 'test' WHERE id = 'maker'");
    expect(await reached(MID_MAY)).toBe(4);
  });

  it("switching period mid-month counts the whole month, and keeping the field absent keeps the period", async () => {
    await maker();
    await saveGoal("50");
    await pay("early", 3, MAY + 1);
    await query("UPDATE users SET goal_started_at = ? WHERE id = 'maker'", [MAY + 5]); // set after the payment
    vi.spyOn(Date, "now").mockReturnValue(MID_MAY);
    expect(await reached(MID_MAY)).toBe(0);
    await saveGoal("50", "monthly");
    expect(await reached(MID_MAY)).toBe(3);
    await saveGoal("60");
    expect(await user()).toMatchObject({ goalUnits: 60, goalPeriod: "monthly" });

    // Back to one-time: it counts from now, so the payment from before the switch doesn't come back.
    await saveGoal("60", "one-time");
    expect(await user()).toMatchObject({ goalPeriod: "one-time", goalStartedAt: MID_MAY });
    expect(await reached(MID_MAY)).toBe(0);
    // Setting one-time again, or changing only the amount, keeps that start.
    vi.spyOn(Date, "now").mockReturnValue(MID_MAY + 1000);
    await saveGoal("70", "one-time");
    expect(await user()).toMatchObject({ goalUnits: 70, goalStartedAt: MID_MAY });
  });

  it("serves the goal sum from one partial index with statistics for its expression", async () => {
    const { rows } = await mocks.db.query<{ indexdef: string }>("SELECT indexdef FROM pg_indexes WHERE indexname = 'donations_paid_window'");
    expect(rows[0]?.indexdef).toContain("INCLUDE (units, paid_at, created_at) WHERE (status = 'paid'");
    expect((await mocks.db.query("SELECT 1 FROM pg_statistic_ext WHERE stxname = 'donations_paid_at_stats'")).rows).toHaveLength(1);
    expect((await mocks.db.query("SELECT 1 FROM pg_indexes WHERE indexname = 'donations_goal_window'")).rows).toHaveLength(0);
  });

  it("rejects a bad period and changes nothing", async () => {
    await maker();
    for (const bad of ["weekly", "", "MONTHLY"]) {
      expect(await saveGoal("10", bad)).toEqual({ state: { error: expect.stringContaining("one-time or monthly") } });
    }
    expect((await user()).goalUnits).toBeNull();
    await saveGoal("10", "monthly");
    expect(await user()).toMatchObject({ goalUnits: 10, goalPeriod: "monthly" });
  });

  it("says on the bar what the period is", () => {
    const once = renderToStaticMarkup(<GoalProgress reached={1} goal={50} />);
    const monthly = renderToStaticMarkup(<GoalProgress reached={1} goal={50} period="monthly" />);
    expect(once).not.toContain("this month");
    expect(monthly).toContain("Token goal · this month");
    expect(monthly).toContain("AI tokens to go this month");
  });
});

describe("thank-you note", () => {
  async function creatorPage() {
    await query("UPDATE users SET login = NULL WHERE id = 'maker'");
    return renderToStaticMarkup(<CreatorPageBody page={await loadCreatorPage(await user())} />);
  }

  it("cleans the text and enforces the limit", () => {
    expect(parseThankYou("  Thanks \n\n  a lot\t! ")).toEqual({ text: "Thanks a lot !" });
    expect(parseThankYou("a‮b​c\u0000d⁦e﻿")).toEqual({ text: "abc de" });
    expect(parseThankYou(null)).toEqual({ text: "" });
    expect(parseThankYou("x".repeat(280))).toEqual({ text: "x".repeat(280) });
    expect(parseThankYou(`  ${"x".repeat(281)}`)).toEqual({ error: expect.stringContaining("280") });
  });

  it("strips every format character but keeps joined emoji, and flattens towers of accents", () => {
    // Tag characters (U+E0001, U+E0041), an interlinear annotation, an Arabic number sign and a braille blank.
    expect(parseThankYou("a\u{E0001}\u{E0041}b￹c؀d⠀e")).toEqual({ text: "abcde" });
    // The joiners stay: a family emoji and a coder emoji are one picture each.
    const family = "\u{1F468}‍\u{1F469}‍\u{1F467}";
    const coder = "\u{1F469}‍\u{1F4BB}";
    expect(parseThankYou(`Thanks ${family} ${coder}`)).toEqual({ text: `Thanks ${family} ${coder}` });
    // Ordinary accents survive; a flood of marks on one letter is cut to three.
    expect(parseThankYou("Café ở đây")).toEqual({ text: "Café ở đây" });
    expect(parseThankYou(`Z${"́".repeat(266)}!`)).toEqual({ text: `Z${"́".repeat(3)}!` });
  });

  it("is saved from settings, left alone when absent, and survives a crafted submission", async () => {
    await signup();
    await query("UPDATE users SET username = 'maker', setup_done_at = 1, thank_you = 'keep', terms_version = ?, terms_accepted_at = 1, age_confirmed_at = 1 WHERE id = 'maker'", [TERMS_VERSION]);
    await updateProfileAction({}, form({ displayName: "Maker", bio: "", price: "5" }));
    expect((await user()).thankYou).toBe("keep");
    expect(await updateProfileAction({}, form({ displayName: "Maker", price: "5", thankYou: "a‮<b>x</b>\r\n\r\nb" }))).toEqual({
      message: expect.stringContaining("Saved"),
    });
    expect((await user()).thankYou).toBe("a<b>x</b> b");
    expect(await updateProfileAction({}, form({ displayName: "Maker", price: "5", thankYou: "x".repeat(5000) }))).toEqual({
      error: expect.stringContaining("280"),
    });
    expect((await user()).thankYou).toBe("a<b>x</b> b");
    await updateProfileAction({}, form({ displayName: "Maker", price: "5", thankYou: "  " }));
    expect((await user()).thankYou).toBe("");
  });

  it("shows on the public page as text, and nothing when empty", async () => {
    await signup();
    await query("UPDATE users SET username = 'maker', setup_done_at = 1 WHERE id = 'maker'");
    const without = await creatorPage();
    expect(without).not.toContain("Thanks for the fuel");
    await query("UPDATE users SET thank_you = ? WHERE id = 'maker'", ["Thanks for the fuel <script>alert(1)</script> [x](javascript:alert(1))"]);
    const html = await creatorPage();
    expect(html).toContain("Thanks for the fuel &lt;script&gt;alert(1)&lt;/script&gt; [x](javascript:alert(1))");
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain('href="javascript');
    expect(html.length).toBeGreaterThan(without.length);
    // Signed with the creator's name, so it doesn't read like a notice from the site.
    expect(html).toContain("Pinned note from Maker");
    expect(without).toContain("No supporters yet");
  });

  it("applies the schema twice and adds one column", async () => {
    await mocks.db.exec(SCHEMA);
    await mocks.db.exec(SCHEMA);
    const { rows } = await mocks.db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'thank_you'");
    expect(rows).toHaveLength(1);
  });
});
