import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/[username]/actions", () => ({ startCheckout: vi.fn(), startPaypal: vi.fn() }));

import { SupportForm } from "../src/app/[username]/support-form";

const props = { username: "demo", displayName: "Demo", avatarUrl: null, cardEnabled: true, paypalEnabled: false, usdcAddress: null, disabledReason: null };
const css = readFileSync(fileURLToPath(new URL("../src/app/globals.css", import.meta.url)), "utf8");

/** WCAG contrast of a 6-digit theme color against white. */
function onWhite(name: string) {
  const hex = css.match(new RegExp(String.raw`--color-${name}:\s*#([0-9a-f]{6})`, "i"))![1];
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

describe("supporter name and message fields", () => {
  const html = renderToStaticMarkup(<SupportForm {...props} />);

  it.each([
    ["input", "Your name"],
    ["textarea", "Message"],
  ])("the %s has the persistent visible label %s", (tag, text) => {
    const [, id] = html.match(new RegExp(`<label for="([^"]+)" class="label">${text}</label>`)) ?? [];
    expect(id).toBeDefined();
    expect(html).toContain(`<${tag} id="${id}"`);
  });

  it("draws the message hint at 4.5:1 or better on the white field", () => {
    expect(html).toMatch(/<textarea[^>]* class="field [^"]*placeholder:text-muted/);
    expect(onWhite("muted")).toBeGreaterThanOrEqual(4.5);
  });
});
