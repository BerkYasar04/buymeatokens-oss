# Search discovery: visual review

This review compares the exact PR base (`dbe1429`) with the SEO application changes (`eb616e7`).
It captures the same viewport, fonts and signed-out state in both versions, using prerendered HTML and
CSS in headless Edge. Both builds use an unreachable local database, so no real creator data is included.
The existing "intro already played" state hides the loading overlay in both captures; all FAQ items are closed.

## What visibly changed

- Home FAQ: added **What is Buy Me a Tokens?**. The existing two-column layout redistributes the questions.
  The total changes from 10 to 11, including the existing final "more questions" item.
- Footer: added **Buy Me a Coffee alternative**, **Ko-fi alternative** and **Compare platforms**.
- Added `/alternatives`, `/alternatives/buy-me-a-coffee` and `/alternatives/ko-fi`.
- The hero layout and appearance are unchanged. Before/after hero PNGs are byte-identical at both widths.

Technical metadata, the sitemap, AI discovery files and verification tags are not visible in the page body.
These images show site UI, not simulated Google search results or AI recommendations. Nothing was deployed.

## FAQ: desktop

| Before | After |
| --- | --- |
| ![FAQ before, desktop](home-faq-before-1440.png) | ![FAQ after, desktop](home-faq-after-1440.png) |

## Footer: desktop

| Before | After |
| --- | --- |
| ![Footer before, desktop](home-footer-before-1440.png) | ![Footer after, desktop](home-footer-after-1440.png) |

## FAQ: mobile

| Before | After |
| --- | --- |
| ![FAQ before, mobile](home-faq-before-390.png) | ![FAQ after, mobile](home-faq-after-390.png) |

## Footer: mobile

| Before | After |
| --- | --- |
| ![Footer before, mobile](home-footer-before-390.png) | ![Footer after, mobile](home-footer-after-390.png) |

## Hero: unchanged

| Before, desktop | After, desktop |
| --- | --- |
| ![Hero before, desktop](home-hero-before-1440.png) | ![Hero after, desktop](home-hero-after-1440.png) |

| Before, mobile | After, mobile |
| --- | --- |
| ![Hero before, mobile](home-hero-before-390.png) | ![Hero after, mobile](home-hero-after-390.png) |

## New pages

These routes have no previous page layout; the links below show their initial appearance.

| Page | Desktop | Mobile |
| --- | --- | --- |
| Comparison hub | [View](new-alternatives-1440.png) | [View](new-alternatives-390.png) |
| Buy Me a Coffee alternative | [View](desktop.png) | [View](new-buy-me-a-coffee-390.png) |
| Ko-fi alternative | [View](new-ko-fi-1440.png) | [View](mobile.png) |

[Capture checks](capture-checks.json) record viewport sizes, FAQ counts, footer links and hero equality.
