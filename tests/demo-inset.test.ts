import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The panel around the homepage demo and the demo card both widen their side padding on small screens. Together
// they must never add more than the screen grows, or the form narrows as the screen widens.

/** The px value of one of the two `clamp(min, calc(min + (100vw - from) / n), max)` insets, at a screen width. */
function inset(file: string, utility: string) {
  const found = readFileSync(file, "utf8").match(
    new RegExp(String.raw` ${utility}-\[clamp\(([\d.]+)rem,calc\(([\d.]+)rem\+\(100vw-(\d+)px\)/(\d+)\),([\d.]+)rem\)\]`),
  );
  if (!found) throw new Error(`No ${utility} clamp in ${file}`);
  const [min, base, from, divisor, max] = found.slice(1).map(Number);
  return (width: number) => Math.min(max * 16, Math.max(min * 16, base * 16 + (width - from) / divisor));
}

describe("homepage demo insets", () => {
  it("never narrows the form as the screen widens from 320px to the sm breakpoint", () => {
    const panel = inset("src/app/page.tsx", "px");
    const card = inset("src/components/demo-support-card.tsx", "p");
    const usable = (width: number) => width - 2 * panel(width) - 2 * card(width);

    for (let width = 321; width < 640; width++) {
      expect(usable(width), `${width}px`).toBeGreaterThanOrEqual(usable(width - 1) - 1e-9);
    }
    // Unchanged below 360px and from 384px up.
    expect([panel(359), card(359), panel(390), card(390)]).toEqual([16, 16, 24, 20]);
  });
});
