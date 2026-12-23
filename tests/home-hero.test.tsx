import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HERO_SLOGAN, HomeHero } from "../src/components/home-hero";

const html = renderToStaticMarkup(<HomeHero creators={[]} />);
const heading = html.match(/<h1\b[^>]*>/)?.[0] ?? "";

describe("homepage hero heading", () => {
  it("names the heading with the slogan only, not with the coin button inside it", () => {
    expect(heading).toContain(`aria-label="${HERO_SLOGAN}"`);
    expect(heading).not.toContain("Flip");
    expect(HERO_SLOGAN).toBe("You ship the code. They cover the AI tokens.");
  });

  it("keeps the slogan text in the heading for search engines", () => {
    const text = html.slice(html.indexOf("<h1")).split("</h1>")[0].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("You ship the code.");
    expect(text).toContain("AI tokens.");
  });

  it("still renders the coin as its own labelled, focusable button", () => {
    const button = html.match(/<button\b[^>]*aria-label="Flip the BMT token"[^>]*>/)?.[0] ?? "";
    expect(button).toContain('type="button"');
    expect(button).not.toContain("tabindex");
    expect(button).not.toContain("aria-hidden");
    expect(button).not.toMatch(/ disabled/);
  });
});
