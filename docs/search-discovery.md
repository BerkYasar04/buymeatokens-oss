# Search and AI discovery

## Current positioning

Describe buymeatokens as an open-source support platform for developers and makers.
Contributions are framed as AI-token bundles and go directly to the creator's
connected payment account or wallet. Provider and network fees still apply;
token bundles are not AI provider credits.

Branded platform comparisons are retired pending review under
[#171](https://github.com/Renanuya/buymeatokens-oss/issues/171). Do not reuse the
previous comparison copy, keywords, listing pitches or screenshots. Historical
commits are not approved marketing material.

## Published discovery surfaces

- The home page, metadata and structured data share neutral product descriptions.
- `/sitemap.xml` lists current public pages and published guides, with image references.
- `/llms.txt` and `/llms-full.txt` describe the product and current guides. Access
  and pricing statements follow the same switches as the app.
- Logo and favicon assets remain at `/images/logo.png`, `/favicon.ico` and
  `/apple-icon.png`. The generic product preview is at
  `/images/creator-support-preview.webp`.
- Public search ownership proof files and verification settings remain unchanged.

## After deploying the retirement

1. Check that the retired comparison namespace and former comparison article
   return HTTP 410 with `X-Robots-Tag: noindex`, including requests with query strings.
   The exact retired URLs are tracked in #171 and the removal report.
2. Check that current HTML, metadata, sitemap, AI discovery files and funding
   manifest no longer promote or link to retired pages.
3. Keep retired URLs crawlable in `robots.txt` so crawlers can observe HTTP 410.
4. Notify participating search engines through `scripts/indexnow.ts` with the
   retired URLs and updated public pages after deployment. Dry-run first; apply
   only with operator authorization. This does not touch a database.
5. In Google Search Console and other available webmaster tools, inspect the
   retired URLs, request removal where appropriate, and submit the updated sitemap.
   Record which requests actually succeeded; do not treat unavailable account
   access as a completed removal. HTTP 410 and crawler discovery remain in place.

Submission acceptance is not proof of deindexing. Review crawl and indexing status
after search engines revisit the pages. Do not resubmit unchanged URLs repeatedly.

See [approved listing copy](search-listing-kit.md) and
[search monitoring](search-monitoring.md). Structured data and AI discovery files
do not guarantee search placement, a thumbnail or an assistant recommendation.
