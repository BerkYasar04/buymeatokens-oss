import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AUTOPLAY_UNITS, DemoSupportCard, badgeTotalAfter } from "../src/components/demo-support-card";
import { formatTokens } from "../src/lib/format";

// The homepage demo plays itself. The tile it selects, the amount it announces and the badge delta are one value.

describe("homepage demo badge", () => {
  it("adds the selected 25M to the 128M badge", () => {
    expect(AUTOPLAY_UNITS).toBe(25);
    expect(formatTokens(badgeTotalAfter(128, AUTOPLAY_UNITS))).toBe("153M");
  });

  it("starts at 128M before the demo plays", () => {
    expect(renderToStaticMarkup(<DemoSupportCard />)).toContain(">128M<");
  });

  it("pays the autoplay amount, not a hard-coded one", () => {
    // The scripted run lives in an effect, which static rendering never runs, so check the call site.
    const source = readFileSync("src/components/demo-support-card.tsx", "utf8");
    expect(source).toContain("pay(AUTOPLAY_UNITS, timers)");
    expect(source).not.toMatch(/pay\(\d/);
  });
});
