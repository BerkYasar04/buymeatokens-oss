import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/app/readme-badge-actions", () => ({ startReadmeBadgeAction: async () => undefined }));

import { ReadmeQuickAdd } from "../src/components/readme-quick-add";
import { readmeBadgeNotice } from "../src/lib/readme-badge";

const SHA = "b".repeat(40);

describe("Add to README on the Page tab", () => {
  it("offers the saved project's README, coming back to the project", () => {
    const html = renderToStaticMarkup(<ReadmeQuickAdd repo="maker/tool" badgeSrc="/api/badge/maker" notice={null} unsaved={false} />);
    expect(html).toContain("maker/tool");
    expect(html).toContain('src="/api/badge/maker"');
    expect(html).toContain('name="back" value="/dashboard/settings"');
    expect(html).toContain('name="style" value="button"');
    expect(html).toMatch(/<button type="submit"[^>]*>.*Add to README/);
    expect(html).not.toMatch(/<button[^>]*disabled/);
  });

  it("waits for Save while the page has unsaved changes", () => {
    const html = renderToStaticMarkup(<ReadmeQuickAdd repo="maker/tool" badgeSrc="/api/badge/maker" notice={null} unsaved />);
    expect(html).toContain("Save your changes first");
    expect(html).toMatch(/<button[^>]*disabled/);
  });

  it("says how the last try went, with a link to the commit", () => {
    const notice = readmeBadgeNotice({ readme: "added", sha: SHA, place: "links" }, "maker/tool");
    const html = renderToStaticMarkup(<ReadmeQuickAdd repo="maker/tool" badgeSrc="/api/badge/maker" notice={notice} unsaved={false} />);
    expect(html).toContain("next to your other support links");
    expect(html).toContain(`href="https://github.com/maker/tool/commit/${SHA}"`);
    expect(html).toContain('role="status"');
  });
});
