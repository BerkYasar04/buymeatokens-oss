import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as retiredComparisons } from "@/app/alternatives/[[...path]]/route";
import { GET as retiredArticle } from "@/app/blog/buy-me-a-coffee-alternatives-developers/route";
import { GET as llms } from "@/app/llms.txt/route";
import { GET as llmsFull } from "@/app/llms-full.txt/route";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { SiteFooter } from "@/components/site-footer";
import { getBundledPublishedPosts } from "@/lib/blog";
import { homepageJsonLd, organizationJsonLd, PRODUCT_IMAGE, SITE_SUMMARY, softwareJsonLd, websiteJsonLd } from "@/lib/seo";
import { nameRule } from "@/lib/username-rules";

vi.mock("@/lib/db", () => ({ query: vi.fn().mockRejectedValue(new Error("Database unavailable")), str: (value: unknown) => String(value ?? "") }));
vi.mock("@/lib/blog-store", async () => {
  const { getBundledPublishedPosts } = await import("@/lib/blog");
  return { getPublishedPosts: async () => getBundledPublishedPosts() };
});

const base = "https://buymeatokens.com";
const retired = ["/alternatives", "/alternatives/buy-me-a-coffee", "/alternatives/ko-fi", "/blog/buy-me-a-coffee-alternatives-developers"];
beforeEach(() => vi.stubEnv("APP_URL", base));
afterEach(() => vi.unstubAllEnvs());

describe("search discovery", () => {
  it("omits retired pages from the sitemap even when the creator query is unavailable", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain(base);
    expect(urls).toContain(`${base}/about`);
    expect(urls).toContain(`${base}/blog/fund-your-ai-tokens`);
    for (const path of retired) expect(urls).not.toContain(`${base}${path}`);
    expect(new Set(urls).size).toBe(urls.length);
    expect(nameRule("alternatives")).toBe("reserved");
  });

  it("publishes neutral AI discovery documents with current access terms", async () => {
    vi.stubEnv("EARLY_ACCESS_OPEN", "false");
    for (const handler of [llms, llmsFull]) {
      const response = await handler();
      expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
      const text = await response.text();
      expect(text).toContain("Buy Me a Tokens");
      expect(text).toContain("open-source support platform");
      expect(text).toContain("new pages no longer earn lifetime free access");
      expect(text).not.toContain("Create your page during early access to get lifetime free access");
      expect(text).not.toMatch(/buy[ -]?me[ -]?a[ -]?coffee/i);
      for (const path of retired) expect(text).not.toContain(path);
    }
  });

  it.each([retiredComparisons, retiredArticle])("returns an explicit removal response without promotional content", async (handler) => {
    const response = handler();
    expect(response.status).toBe(410);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toBe("This page has been retired. Learn about buymeatokens at /about.\n");
  });

  it("removes the retired article from blog lists and all editorial links", () => {
    const posts = getBundledPublishedPosts();
    expect(posts.some((post) => post.slug === "buy-me-a-coffee-alternatives-developers")).toBe(false);
    for (const post of posts) {
      for (const path of retired) expect(post.body).not.toContain(`](${path})`);
      expect(`${post.title} ${post.description} ${post.keywords.join(" ")} ${post.body}`).not.toMatch(/buy[ -]?me[ -]?a[ -]?coffee/i);
    }
    const footer = renderToStaticMarkup(<SiteFooter />);
    for (const path of retired) expect(footer).not.toContain(`href="${path}"`);
    expect(footer).toContain('href="/about"');
    expect(footer).toContain('href="/blog"');
  });

  it("uses neutral descriptions in site-wide structured data and the funding manifest", () => {
    const descriptions = [SITE_SUMMARY, organizationJsonLd(), websiteJsonLd(), homepageJsonLd(), softwareJsonLd(), JSON.parse(readFileSync("public/funding.json", "utf8"))];
    expect(JSON.stringify(descriptions)).not.toMatch(/buy[ -]?me[ -]?a[ -]?coffee|ko[ -]?fi|patreon|open collective/i);
  });

  it("keeps public pages, removal responses and images crawlable", async () => {
    const result = robots();
    const groups = Array.isArray(result.rules) ? result.rules : [result.rules];
    for (const group of groups) {
      const disallow = Array.isArray(group.disallow) ? group.disallow : [group.disallow];
      for (const path of [...retired, "/about", PRODUCT_IMAGE, "/favicon.ico", "/images/logo.png"]) {
        expect(disallow.some((prefix) => prefix && path.startsWith(prefix)), path).toBe(false);
      }
    }
    expect(result.sitemap).toBe(`${base}/sitemap.xml`);
    for (const entry of await sitemap()) {
      for (const url of entry.images || []) {
        const path = new URL(url).pathname;
        if (path.startsWith("/images/")) expect(readFileSync(join(process.cwd(), "public", path)).length).toBeGreaterThan(0);
      }
    }
  });

  it("keeps the product screenshot and brand identity distinct from the logo", () => {
    expect(organizationJsonLd().alternateName).toBe("Buy Me a Tokens");
    expect(websiteJsonLd().alternateName).toBe("Buy Me a Tokens");
    expect(organizationJsonLd().logo).toMatchObject({ url: `${base}/images/logo.png`, width: 512, height: 512 });
    expect(homepageJsonLd().primaryImageOfPage).toMatchObject({ url: `${base}${PRODUCT_IMAGE}`, width: 1440, height: 1000 });
    const png = readFileSync("public/images/logo.png");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 512]);
    const ico = readFileSync("src/app/favicon.ico");
    expect(ico.readUInt16LE(2)).toBe(1);
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, index) => ico[6 + index * 16]);
    expect(sizes).toContain(96);
    const index = sizes.indexOf(96);
    const offset = ico.readUInt32LE(6 + index * 16 + 12);
    expect([ico.readUInt32BE(offset + 16), ico.readUInt32BE(offset + 20)]).toEqual([96, 96]);
  });
});
