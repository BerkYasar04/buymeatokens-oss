import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEMES, renderBadge } from "../src/lib/badge";
import { BADGE_THEMES, parseBadgeTheme } from "../src/lib/badge-options";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("badge themes", () => {
  it("parses every theme name", () => {
    for (const theme of BADGE_THEMES) expect(parseBadgeTheme(theme)).toBe(theme);
  });

  it("gives each theme its own colours", () => {
    const rendered = BADGE_THEMES.map((theme) => renderBadge("12M tokens", "button", theme));
    expect(new Set(rendered).size).toBe(BADGE_THEMES.length);
  });

  it.each(BADGE_THEMES)("keeps the %s theme readable", (theme) => {
    const t = THEMES[theme];
    expect(contrast(t.bg, t.fg)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.tile, t.tileInk)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.chip, t.chipInk)).toBeGreaterThanOrEqual(3);
  });

  it("is offered in the badge builder, the website builder and the website script", () => {
    const widget = source("public/widget.js");
    const widgetThemes = [...widget.matchAll(/^ {4}(\w+): \["#/gm)].map((m) => m[1]);
    expect(widgetThemes.sort()).toEqual([...BADGE_THEMES].sort());

    for (const file of ["src/components/badge-builder.tsx", "src/components/website-builder.tsx"]) {
      const offered = [...source(file).matchAll(/\{ key: "(\w+)", label: "\w+", swatch:/g)].map((m) => m[1]);
      expect(offered.sort(), file).toEqual([...BADGE_THEMES].sort());
    }
  });
});
