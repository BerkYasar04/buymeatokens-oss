import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const guestId = vi.hoisted(() => ({ value: null as string | null }));

vi.mock("../src/lib/session", () => ({ getCurrentUser: async () => null }));
vi.mock("../src/lib/referral", () => ({ currentReferrer: async () => null }));
vi.mock("../src/lib/guest-application", () => ({ guestApplicationId: async () => guestId.value }));
vi.mock("../src/lib/applications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/applications")>()),
  getApplicationById: async (id: string) => ({
    id,
    userId: null,
    githubLogin: "octo",
    status: "approved",
    email: "octo@example.com",
    projectName: "Octo",
    projectUrl: "https://example.com/octo",
    description: "A project.",
    tokenUse: "",
    payout: [],
    country: "",
    repoStars: null,
    githubFollowers: null,
    referredBy: null,
    createdAt: 0,
    updatedAt: 0,
    reviewedAt: 0,
    welcomeSentAt: null,
  }),
}));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));

const NOTE = "We read your public GitHub profile and your verified primary email.";

describe("GitHub sign-in disclosure", () => {
  beforeEach(() => {
    guestId.value = null;
    vi.stubEnv("GITHUB_CLIENT_ID", "id");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "secret");
    vi.stubEnv("GATED_SIGNUPS", "false");
  });

  async function render(page: "apply" | "login") {
    const { default: Page } = await import(page === "apply" ? "../src/app/apply/page" : "../src/app/login/page");
    return renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  }

  it("says the same thing on /apply and /login", async () => {
    const apply = await render("apply");
    const login = await render("login");
    for (const html of [apply, login]) expect(html).toContain(NOTE);
    expect(apply).not.toContain("only read your public profile");
  });

  const BUTTON = 'href="/api/auth/github"';
  const readsFirst = (html: string) => {
    expect(html.indexOf(NOTE)).toBeGreaterThan(-1);
    expect(html.indexOf(NOTE)).toBeLessThan(html.indexOf(BUTTON));
  };

  it("comes before the GitHub button in the open-signups card on /apply", async () => {
    readsFirst(await render("apply"));
  });

  it("comes before the GitHub button on /login", async () => {
    readsFirst(await render("login"));
  });

  it("comes before the GitHub button in the approved-guest view on /apply", async () => {
    vi.stubEnv("GATED_SIGNUPS", "true");
    guestId.value = "app_1";
    const html = await render("apply");
    expect(html).toContain("Log in with GitHub");
    readsFirst(html);
  });

  it("sizes the button the same on /apply and /login, with the narrow-screen inset", async () => {
    const button = (html: string) => html.match(/<a href="\/api\/auth\/github" class="([^"]*)"/)?.[1];
    const login = button(await render("login"));
    expect(login).toContain("max-[360px]:px-3");
    expect(button(await render("apply"))).toBe(login);
  });
});
