import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/readme-badge-actions", () => ({ startReadmeBadgeAction: async () => undefined }));

import { ReadmeTools } from "../src/components/readme-tools";
import { nextTabIndex } from "../src/lib/tab-keys";

const html = renderToStaticMarkup(<ReadmeTools username="maker" pageUrl="https://example.com/maker" base="https://example.com" hasGoal={false} />);
const tags = (role: string) => [...html.matchAll(new RegExp(`<[a-z]+[^>]*role="${role}"[^>]*>`, "g"))].map((m) => m[0]);
const attr = (tag: string, name: string) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1];

describe("README tabs", () => {
  it("has a single Tab stop, on the selected tab", () => {
    const tabs = tags("tab");
    expect(tabs).toHaveLength(3);
    const stops = tabs.filter((t) => attr(t, "tabindex") === "0");
    expect(stops).toHaveLength(1);
    expect(attr(stops[0], "aria-selected")).toBe("true");
    for (const t of tabs.filter((t) => t !== stops[0])) expect(attr(t, "tabindex")).toBe("-1");
  });

  it("only points tabs at panels that exist", () => {
    const controls = tags("tab").map((t) => attr(t, "aria-controls")).filter(Boolean) as string[];
    expect(controls).toHaveLength(1);
    for (const id of controls) expect(html).toContain(`id="${id}"`);
  });

  it("names every panel after its tab", () => {
    const panels = tags("tabpanel");
    expect(panels).toHaveLength(1);
    const tabIds = tags("tab").map((t) => attr(t, "id"));
    expect(tabIds).toContain(attr(panels[0], "aria-labelledby"));
    expect(tags("tablist")[0]).toContain('aria-label="Ways to get found"');
  });
});

describe("nextTabIndex", () => {
  it("moves with the arrows and wraps", () => {
    expect(nextTabIndex("ArrowRight", 0, 3)).toBe(1);
    expect(nextTabIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 1, 3)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, 3)).toBe(2);
  });

  it("jumps with Home and End", () => {
    expect(nextTabIndex("Home", 2, 3)).toBe(0);
    expect(nextTabIndex("End", 0, 3)).toBe(2);
  });

  it("ignores other keys", () => {
    expect(nextTabIndex("ArrowDown", 0, 3)).toBeNull();
    expect(nextTabIndex("Enter", 0, 3)).toBeNull();
  });
});
