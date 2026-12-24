import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/[username]/actions", () => ({ startCheckout: vi.fn(), startPaypal: vi.fn() }));

import { SupportForm } from "../src/app/[username]/support-form";
import { BundleOptions } from "../src/components/bundle-options";

// Normal-size text must reach 4.5:1 (WCAG AA) on the background it is really drawn on. Colors come from the
// tokens in globals.css, so changing a token or a class that points at one is caught here.
const css = readFileSync(fileURLToPath(new URL("../src/app/globals.css", import.meta.url)), "utf8");
const token = (name: string) => {
  const hex = css.match(new RegExp(String.raw`--color-${name}:\s*(#[0-9a-f]{6})`, "i"))?.[1];
  if (!hex) throw new Error(`Missing token --color-${name}`);
  return hex;
};

const channel = (hex: string, i: number) => {
  const v = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const linkColor = (selector: string) => {
  const rule = css.match(new RegExp(`^\\${selector} a ` + String.raw`\{ color: var\(--color-([a-z-]+)\)`, "m"));
  if (!rule) throw new Error(`No link color rule for ${selector}`);
  return token(rule[1]);
};

const props = { username: "demo", displayName: "Demo", avatarUrl: null, cardEnabled: true, paypalEnabled: false, usdcAddress: null, disabledReason: null };

describe("selected bundle tile subtitle", () => {
  const bundles = renderToStaticMarkup(<BundleOptions value={1} onChange={() => {}} />);
  const form = renderToStaticMarkup(<SupportForm {...props} />);
  // The selected tile is bg-lilac-soft; read the subtitle's color class from what is really rendered.
  const colorOf = (html: string, pattern: RegExp) => html.match(pattern)?.[1] ?? "missing";

  it.each([
    ["BundleOptions", colorOf(bundles, /class="block text-\[11px\][^"]*? text-([a-z-]+)">AI tokens/)],
    ["SupportForm", colorOf(form, /class="mt-1 text-\[11px\] font-medium text-([a-z-]+)"/)],
  ])("%s subtitle reads at 4.5:1 on the selected tile", (_, color) => {
    expect(contrast(token(color), token("lilac-soft"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps unselected subtitles muted and readable on white", () => {
    expect(bundles).toContain("text-muted");
    expect(contrast(token("muted"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("inline prose links", () => {
  // .legal-prose renders on the page (paper) and in the consent dialog (white); .profile-markdown on the page.
  it.each([
    [".legal-prose", "paper"],
    [".legal-prose", "white"],
    [".profile-markdown", "paper"],
  ])("%s links read at 4.5:1 on %s", (selector, bg) => {
    const background = bg === "white" ? "#ffffff" : token(bg);
    expect(contrast(linkColor(selector), background)).toBeGreaterThanOrEqual(4.5);
  });
});
