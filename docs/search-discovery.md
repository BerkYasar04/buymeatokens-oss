# Search and AI discovery

## Audit: November 29, 2026

The reported third-place result is for **buy me a tokens**, a brand query. We have no Search Console or
Webmaster Tools performance export, so this is a reported observation, not a verified global ranking.
Search results vary by location, language and user. Track brand and non-brand queries separately.

Public HTTP checks of buymeatokens.com found:

- The home page, robots.txt, sitemap.xml, llms.txt, Open Graph image and Twitter image returned 200.
- `/favicon.ico` returned 404. An SVG icon was declared and accessible; that is a valid favicon format,
  so the missing ICO alone does not explain why Google omitted a site icon. Raster fallbacks improve compatibility.
- The home page already allowed large image previews and served canonical, Organization, WebSite and
  WebApplication data. AI search crawlers were allowed. Adding these same tags again would not resolve ranking.
- A Buy Me a Coffee alternatives blog post existed, but there were no dedicated product comparisons for
  Buy Me a Coffee or Ko-fi. The blog also needed more precise Ko-fi fee wording.

## What this change provides

- The title, visible home FAQ, WebSite and Organization data identify **Buy Me a Tokens (buymeatokens)**.
- `/alternatives`, `/alternatives/buy-me-a-coffee` and `/alternatives/ko-fi` are rendered as HTML, with
  direct footer links, individual canonicals, sources, current product limitations and matching visible FAQs.
- The sitemap includes comparisons and image references. Both AI discovery text files include comparisons;
  pricing and early-access copy follow the same switch as the app.
- `src/app/favicon.ico` includes 16, 32, 48 and 96px images. `src/app/apple-icon.png` is 180px and
  `public/images/logo.png` is 512px. They are derived from the existing SVG with
  `node scripts/generate-site-icons.mjs`.
- The primary product image renders the actual `CreatorPageBody` component in preview mode with generic
  example data, at 1440 × 1000, saved as `public/images/creator-support-preview.webp`. It contains no real
  creator name, avatar, payment address or supporter information and is visibly labeled as a preview.
  It is shown on `/alternatives`; the example bundle prices are not platform-wide pricing. Refresh it if the UI changes.
- Google, Bing and Yandex ownership meta tags can be configured with `GOOGLE_SITE_VERIFICATION`,
  `BING_SITE_VERIFICATION` and `YANDEX_SITE_VERIFICATION`. DNS ownership verification also works;
  absent meta tags do not prove a site is unverified.
- Yandex Webmaster uses the HTML ownership file `/yandex_95c4dc9679a6efac.html` for the operator's account.
  Keep this public proof file in place after verification; it contains no login credentials.

## After production deployment

1. Verify that the new pages, `/favicon.ico`, `/apple-icon.png`, `/images/logo.png` and the screenshot
   return 200 on the canonical production host. Check rendered HTML with a search crawler user agent;
   a hosting firewall or bot challenge can block otherwise valid pages. Confirm the sitemap includes comparisons.
2. In [Google Search Console](https://search.google.com/search-console), verify the domain if needed,
   submit `https://buymeatokens.com/sitemap.xml`, inspect the home page and both comparisons, and request indexing.
   Check the selected canonical, rendered page and indexing status. Use the
   [Rich Results Test](https://search.google.com/test/rich-results) for supported structured data;
   FAQ markup does not promise an FAQ rich result.
3. In [Bing Webmaster Tools](https://www.bing.com/webmasters), verify or import the site, submit the sitemap,
   inspect the same URLs and review crawl errors. In [Yandex Webmaster](https://webmaster.yandex.com/),
   verify the site and submit the sitemap. Other engines can discover it from robots.txt and public links.
4. The existing IndexNow script can notify participating engines after the changed URLs are live.
   First run `node scripts/indexnow.ts / /alternatives /alternatives/buy-me-a-coffee /alternatives/ko-fi`
   for a dry run. An operator can explicitly authorize the same command with `--apply` to submit.
   Never submit the new URLs before deployment. A successful submission is a receipt, not an indexing guarantee.
5. Record baseline impressions, clicks, CTR and average position for `buy me a tokens`, `buymeatokens`,
   `buy me a coffee alternative` and `ko-fi alternative`, then compare weekly over the following weeks.
   Separate countries, devices, brand queries and comparison URLs. Save dated AI-search examples with their
   cited sources; one generated answer is not a reliable visibility metric.
6. Seek relevant, independent coverage: real developer writeups, accurate software-directory profiles,
   project README funding links and community reviews. Use the prepared first-party listing copy and the
   publisher's actual submission rules; contacting other people requires explicit instruction.
   Do not buy links or fabricate reviews, usage statistics, awards or recommendations.

## Local validation

`npm run typecheck`, `npm run check:typography`, all 874 tests and `npm run build` passed with
`POSTGRES_URL=postgres://x:y@127.0.0.1:9/none` and email delivery disabled. The build intentionally has
no reachable database. The comparison routes are prerendered, their canonical and preview metadata appears
in built HTML, and the sitemap contains the image namespace and image entries.

Headless Edge rendered the built HTML and CSS at 1440px and 390px with no page-level horizontal overflow.
These checks used intercepted local build artifacts, without a running web server or database; they do
not replace production HTTP checks after deployment. The comparison table scrolls within its own container
on narrow screens. These were the initial checks before the operational work below.

## Deployment and operator follow-up

- [PR #129](https://github.com/Renanuya/buymeatokens-oss/pull/129) and
  [PR #130](https://github.com/Renanuya/buymeatokens-oss/pull/130) were merged and deployed.
  Public asset, comparison-page and sitemap checks passed. Forty requests across ten crawler user agents and
  four public pages returned 200 with the intended canonical and no noindex directive. This does not test
  requests from real crawler IP addresses or establish indexing.
- Google Search Console accepted the sitemap submission and the Buy Me a Coffee comparison's indexing request
  after its live check. Home-page and Ko-fi inspections remain pending while native Chrome interaction is stopped
  to preserve the operator's game focus. An invalid Ko-fi inspection was not submitted for indexing.
- Yandex ownership was verified, and five discovery URLs were submitted for reindexing. Its sitemap panel was
  read-only during a service incident, so sitemap submission there remains pending. The file is available at
  `/sitemap.xml` and declared in robots.txt.
- IndexNow accepted all 59 public sitemap URLs with HTTP 200 after explicit operator instruction. This receipt
  does not establish whether participating engines have indexed them. Do not repeatedly submit unchanged URLs.
- Bing's existing site property is accessible, but its sitemap status and URL inspection remain unverified.
  Finish that panel review through a foreground-safe connection or when native Chrome interaction is permitted.
- The supplied Google screenshot shows a blog result with a generic icon. The page declares accessible SVG and
  ICO icons, and Google's favicon service returned the correct code logo during follow-up. That service response
  does not establish that every search result has refreshed its favicon cache.
- A public audit checked all 59 sitemap URLs and seven extra internal links. It found `/apply` missing its own
  canonical and inheriting the home-page description; the follow-up fixes both. No broken internal links or
  duplicate titles were found. Mobile lab checks also identified image-transfer, intro-timing, link-text and
  contrast issues addressed in the follow-up.

See [visual review and lab measurements](reviews/seo-audit-2026-11-29/README.md),
[listing copy and submission dependencies](search-listing-kit.md), and
[repeatable search monitoring](search-monitoring.md). No directory submission, independent customer story,
AI recommendation benchmark or real-user Core Web Vitals pass is claimed. The PageSpeed API and UI returned
quota errors during the field-data check; use Search Console field reports when accessible.

## Practical limits

Search engines choose whether to crawl, index, rank and show a favicon or thumbnail. Social preview metadata
does not force a search thumbnail. A screenshot, accessible assets and accurate page data make the intended
images available; selection still belongs to the search engine. There is no promised first place or AI recommendation.

Google's AI search features use the usual crawlability, indexing and content requirements. No special AI schema
or AI text file is required. The existing llms.txt files are a convenience for tools that read them, not a ranking
mechanism. Third-party references and a clear product fit also matter when assistants recommend alternatives.

## Primary references

- [Google: AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)
- [Google: favicon eligibility and processing](https://developers.google.com/search/docs/appearance/favicon-in-search)
- [Google: image discovery and preferred image metadata](https://developers.google.com/search/docs/appearance/google-images)
- [IndexNow: submission protocol and ownership proof](https://www.indexnow.org/documentation)
- [Buy Me a Coffee: platform, processing and payout fees](https://help.buymeacoffee.com/en/articles/8105744)
- [Ko-fi: pricing, payment destinations and features](https://ko-fi.com/pricing)

Google, IndexNow and Buy Me a Coffee pages were retrieved directly during the audit. Ko-fi blocked direct
automated HTTP requests (403); its official pricing content was read through a text retrieval proxy. Its published
0–5% range depends on payment type and settings; the comparisons avoid claiming that every tip is free.
