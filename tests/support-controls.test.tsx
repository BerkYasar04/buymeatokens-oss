import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/[username]/actions", () => ({ confirmUsdcPayment: vi.fn(), startCheckout: vi.fn(), startPaypal: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { SupportForm } from "../src/app/[username]/support-form";
import { DemoSupportCard } from "../src/components/demo-support-card";
import { METHOD_CHOICE, bundleTile } from "../src/components/support-controls";

const live = renderToStaticMarkup(
  <SupportForm username="demo" displayName="Demo" avatarUrl={null} cardEnabled paypalEnabled usdcAddress={null} disabledReason={null} />,
);
const demo = renderToStaticMarkup(<DemoSupportCard />);
const count = (html: string, part: string) => html.split(part).length - 1;

describe("support payment controls", () => {
  it("gives the two tile variants the same shape and only a different height", () => {
    for (const active of [true, false]) {
      expect(bundleTile("compact", active).replace("h-[50px]", "h-[60px]")).toBe(bundleTile("regular", active));
    }
    expect(bundleTile("compact", false)).toContain("rounded-xl");
  });

  it.each([
    ["live form", live, "regular"],
    ["homepage demo", demo, "compact"],
  ] as const)("uses the %s's variant on all four amount choices", (_, html, size) => {
    expect(count(html, bundleTile(size, true))).toBe(1);
    expect(count(html, bundleTile(size, false))).toBe(3);
  });

  it.each([
    ["live form", live],
    ["homepage demo", demo],
  ])("gives both method choices on the %s a 44px minimum", (_, html) => {
    expect(METHOD_CHOICE).toContain("min-h-11");
    expect(count(html, METHOD_CHOICE)).toBe(2);
  });
});
