import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Scrolls in the dashboard settings leave the behaviour to CSS, which turns smooth scrolling off for people who ask
// for reduced motion. There is no DOM here, so this reads the sources.

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../src/app/${path}`, import.meta.url)), "utf8");

describe("reduced motion on settings deep links", () => {
  it("turns smooth scrolling off in CSS", () => {
    expect(read("globals.css")).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*html \{ scroll-behavior: auto; \}/);
  });

  it("never forces smooth scrolling from the settings scripts", () => {
    const files = readdirSync(fileURLToPath(new URL("../src/app/dashboard/settings", import.meta.url)));
    for (const file of files) expect(read(`dashboard/settings/${file}`), file).not.toMatch(/behavior:\s*"smooth"/);
  });
});
