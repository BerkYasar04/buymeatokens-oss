import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/app/globals.css");
const rule = (name: string) => css.match(new RegExp(`\\n  \\.${name} \\{\\s*@apply ([^;]+);`))?.[1];

/** The panels that must take their inset from a named variant: [file, class list that must be in it]. */
function uses(cases: [string, string][]) {
  for (const [file, classes] of cases) expect(read(file), file).toContain(classes);
}

describe("shared card insets", () => {
  it("names the card, compact, field and dialog variants", () => {
    expect(rule("card")).toContain("rounded-2xl");
    expect(rule("card-inset")).toBe("p-5 sm:p-6");
    expect(rule("card-compact")).toBe("p-4");
    expect(rule("field")).toContain("rounded-xl");
    expect(rule("dialog-card")).toContain("rounded-[20px]");
  });

  it("gives the profile's payment and supporter cards the same inset", () => {
    uses([
      ["src/app/[username]/support-form.tsx", '"card-inset rounded-[18px] border border-line bg-white shadow-'],
      ["src/components/creator-page.tsx", '"card-inset mt-4 rounded-[18px] border border-line bg-white"'],
    ]);
  });

  it("uses one form surface for the application and setup, and one inset across the payment accordion", () => {
    expect(rule("form-card")).toContain("rounded-[20px]");
    uses([
      ["src/app/apply/apply-form.tsx", '"form-card form-inset space-y-6"'],
      ["src/app/onboarding/setup-card.tsx", '"form-card relative'],
      ["src/app/onboarding/step-head.tsx", '"stagger form-inset form-inset-step"'],
      ["src/app/onboarding/step-forms.tsx", '"flex w-full items-center gap-3.5 px-4 py-3.5 text-left"'],
      ["src/app/onboarding/step-forms.tsx", '"space-y-4 border-t border-line px-4 pb-5 pt-4"'],
    ]);
  });

  it("draws the directory's and the leaderboard's empty panels with one layout", () => {
    uses([
      ["src/components/directory-view.tsx", "<EmptyState"],
      ["src/app/leaderboard/board.tsx", '<EmptyState title="Nobody is on the board yet."'],
    ]);
  });

  it("gives the dashboard's panels the standard or compact inset, none their own", () => {
    for (const file of [
      "src/app/dashboard/page.tsx",
      "src/app/dashboard/analytics/page.tsx",
      "src/app/dashboard/analytics/visits-card.tsx",
      "src/app/dashboard/earnings-card.tsx",
      "src/app/dashboard/account/page.tsx",
      "src/app/dashboard/account/webhooks-card.tsx",
    ]) {
      expect(read(file), file).toMatch(/\bcard-(inset|compact)\b/);
      // No panel (a bordered card or a filled banner) keeps a hand-written inset beside its corners.
      expect(read(file), file).not.toMatch(/"(card|[^"]*rounded-(2xl|\[18px\]))( [^"]*)? (sm:)?p-[4-8]( [^"]*)?"/);
    }
  });
});
