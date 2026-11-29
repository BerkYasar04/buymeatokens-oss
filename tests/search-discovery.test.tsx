import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AlternativePage, { generateMetadata, generateStaticParams } from "@/app/alternatives/[slug]/page";
import AlternativesPage from "@/app/alternatives/page";
import { GET as llms } from "@/app/llms.txt/route";
import { GET as llmsFull } from "@/app/llms-full.txt/route";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { ALTERNATIVES } from "@/lib/alternatives";
import { homepageJsonLd, organizationJsonLd, PRODUCT_IMAGE, websiteJsonLd } from "@/lib/seo";
import { nameRule } from "@/lib/username-rules";

vi.mock("@/lib/db", () => ({ query: vi.fn().mockRejectedValue(new Error("Database unavailable")), str: (value: unknown) => String(value ?? "") }));

const base = "https://buymeatokens.com";
beforeEach(() => vi.stubEnv("APP_URL", base));
afterEach(() => vi.unstubAllEnvs());

describe("search discovery", () => {
  it("publishes comparison URLs even when the database is unavailable", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain(base);
    expect(urls).toContain(`${base}/alternatives`);
    for (const alternative of ALTERNATIVES) expect(urls).toContain(`${base}/alternatives/${alternative.slug}`);
    expect(new Set(urls).size).toBe(urls.length);
    expect(nameRule("alternatives")).toBe("reserved");
    expect(generateStaticParams()).toEqual([{ slug: "buy-me-a-coffee" }, { slug: "ko-fi" }]);
  });

  it("links comparisons in both AI discovery documents with current access terms", async () => {
    vi.stubEnv("EARLY_ACCESS_OPEN", "false");
    for (const handler of [llms, llmsFull]) {
      const response = handler();
      expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
      const text = await response.text();
      expect(text).toContain("Buy Me a Tokens");
      expect(text).toContain("new pages no longer earn lifetime free access");
      expect(text).not.toContain("Create your page during early access to get lifetime free access");
      for (const alternative of ALTERNATIVES) expect(text).toContain(`${base}/alternatives/${alternative.slug}`);
    }
  });

  it.each(ALTERNATIVES)("renders $name content with matching canonical, sources and visible FAQ data", async (alternative) => {
    const params = Promise.resolve({ slug: alternative.slug });
    const metadata = await generateMetadata({ params });
    expect(metadata.alternates?.canonical).toBe(`/alternatives/${alternative.slug}`);
    expect(metadata.openGraph).toMatchObject({ url: `/alternatives/${alternative.slug}`, images: [{ url: PRODUCT_IMAGE }] });
    const html = renderToStaticMarkup(await AlternativePage({ params }));
    expect(html).toContain(alternative.title);
    expect(html).not.toContain("localhost");
    for (const source of alternative.sources) expect(html).toContain(`href="${source.url}"`);
    const match = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(html);
    const data = JSON.parse(match![1]);
    expect(data.find((item: Record<string, unknown>) => item["@type"] === "WebPage").url).toBe(`${base}/alternatives/${alternative.slug}`);
    const faq = data.find((item: Record<string, unknown>) => item["@type"] === "FAQPage");
    expect(faq.mainEntity).toHaveLength(alternative.faqs.length);
    for (const question of faq.mainEntity) {
      expect(html).toContain(question.name);
      expect(html).toContain(question.acceptedAnswer.text);
    }
  });

  it("rejects unknown comparisons instead of emitting an indexable empty page", async () => {
    await expect(generateMetadata({ params: Promise.resolve({ slug: "unknown" }) })).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    await expect(AlternativePage({ params: Promise.resolve({ slug: "unknown" }) })).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("keeps public pages and their images crawlable for search and AI bots", async () => {
    const result = robots();
    const groups = Array.isArray(result.rules) ? result.rules : [result.rules];
    for (const group of groups) {
      const disallow = Array.isArray(group.disallow) ? group.disallow : [group.disallow];
      for (const path of ["/alternatives/ko-fi", "/alternatives/buy-me-a-coffee", PRODUCT_IMAGE, "/favicon.ico", "/images/logo.png"]) {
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

  it("identifies the spaced brand name and uses a product screenshot separately from the logo", () => {
    expect(organizationJsonLd().alternateName).toBe("Buy Me a Tokens");
    expect(websiteJsonLd().alternateName).toBe("Buy Me a Tokens");
    expect(organizationJsonLd().logo).toMatchObject({ url: `${base}/images/logo.png`, width: 512, height: 512 });
    expect(homepageJsonLd().primaryImageOfPage).toMatchObject({ url: `${base}${PRODUCT_IMAGE}`, width: 1440, height: 1000 });
    expect(renderToStaticMarkup(<AlternativesPage />)).toContain(`src="${PRODUCT_IMAGE}"`);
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
