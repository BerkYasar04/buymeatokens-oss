import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Logo } from "../src/components/logo";

const layout = readFileSync(
  fileURLToPath(new URL("../src/app/dashboard/layout.tsx", import.meta.url)),
  "utf8",
);

describe("dashboard logo link", () => {
  it("links the logo to the home page by default", () => {
    expect(renderToStaticMarkup(<Logo />)).toContain('href="/"');
  });

  it("does not override the logo link in the dashboard layout", () => {
    expect(layout).toContain("<Logo />");
    expect(layout).not.toContain('href="/dashboard"');
  });
});
