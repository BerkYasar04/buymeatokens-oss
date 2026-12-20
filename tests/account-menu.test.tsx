import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/actions/auth", () => ({ logout: async () => {} }));

const { AccountMenu } = await import("../src/app/dashboard/account-menu");

const html = renderToStaticMarkup(<AccountMenu name="Lena Fischer" username="lena" avatarUrl={null} />);
const trigger = /<button[^>]*aria-expanded[^>]*>/.exec(html)![0];

describe("dashboard account menu", () => {
  it("names the trigger without relying on the responsive name text", () => {
    // The visible name is display:none below sm and from lg to xl, so the name has to live on the button itself.
    expect(trigger).toContain('aria-label="Account menu, Lena Fischer"');
    expect(trigger).toContain('aria-expanded="false"');
  });

  it("is a disclosure whose trigger points at an existing panel", () => {
    const id = /aria-controls="([^"]+)"/.exec(trigger)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}"`);
  });

  it("leaves no half-built menu semantics behind", () => {
    expect(html).not.toMatch(/role="menu|menuitem|aria-haspopup/);
  });
});
