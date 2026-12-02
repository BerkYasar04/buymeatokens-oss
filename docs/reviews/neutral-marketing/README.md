# Neutral product positioning and retired comparisons

Implements [#171](https://github.com/Renanuya/buymeatokens-oss/issues/171).
The comparison data and pages and the branded comparison article are removed.
The comparison namespace and former article return HTTP 410 with a noindex
header. These paths remain crawlable so search engines can observe removal.

Current product copy, homepage FAQ, site-wide metadata and structured data,
README, funding manifest, sitemap and AI discovery files use neutral descriptions.
Links to retired content are removed or replaced with existing funding guidance.
Search and listing documentation now prohibits reuse of the withdrawn material.
Historical comparison audit images and reports were removed from the current
tree rather than republished as new marketing assets.

The repository audit retains functional provider references and the technical
list of supported GitHub funding-file integrations. The `alternatives` username
remains reserved. Payment, authentication and database behavior are unchanged.

## Visual review

Real Chrome screenshots use the actual production build at 390px and 1440px,
with a deliberately unreachable loopback database and live email disabled.
Before captures were also inspected locally. For public before/after evidence,
the table links the existing historical captures at the previous main commit;
branded before images are not copied into the current tree.

| Area | Before at previous main | After |
| --- | --- | --- |
| Homepage FAQ, 1440px | [Historical capture](https://github.com/Renanuya/buymeatokens-oss/blob/723eba7f71e5a8f591eea7455a779af84dba644d/docs/reviews/search-discovery/home-faq-after-1440.png) | ![Neutral FAQ on desktop](after-faq-1440.png) |
| Homepage FAQ, 390px | [Historical capture](https://github.com/Renanuya/buymeatokens-oss/blob/723eba7f71e5a8f591eea7455a779af84dba644d/docs/reviews/search-discovery/home-faq-after-390.png) | ![Neutral FAQ on mobile](after-faq-390.png) |
| Footer, 1440px | [Historical capture](https://github.com/Renanuya/buymeatokens-oss/blob/723eba7f71e5a8f591eea7455a779af84dba644d/docs/reviews/search-discovery/home-footer-after-1440.png) | ![Footer on desktop](after-footer-1440.png) |
| Footer, 390px | [Historical capture](https://github.com/Renanuya/buymeatokens-oss/blob/723eba7f71e5a8f591eea7455a779af84dba644d/docs/reviews/search-discovery/home-footer-after-390.png) | ![Footer on mobile](after-footer-390.png) |

## Validation

- Typecheck and typography policy passed.
- All 970 tests across 52 files passed, including updated discovery and editorial-link checks.
- Production build passed without a reachable database.
- HTTP checks cover retired GET/HEAD responses, query strings, trailing slashes
  and nested paths, current public pages, discovery documents and internal links.
- Homepage metadata and visible copy were checked in Chrome. Mobile and desktop
  captures have no horizontal overflow.

See [browser-results.json](browser-results.json) for HTTP and viewport results.
Post-deployment checks and indexing notification receipts are recorded in #171.
Search engines control when their cached results disappear; a successful request
does not establish that removal has already completed.
