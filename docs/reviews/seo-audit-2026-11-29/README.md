# SEO audit follow-up review

Captured November 29, 2026. Before: production at `688678f14d8505db5c1167a30f253cc990a9cf05`.
After: the local production build, with an unreachable local database and production canonical origin.
Reduced motion was enabled for deterministic screenshots. The local home page has no creator row without a
database, so the comparisons below cover its header/footer and the static comparison page, not the whole hero.

## Visible changes

The mobile header link reads **Create page** instead of **Start** at widths where it appears. Comparison and
blog links use a darker shade of the existing iris color. The demo amount/payment button and hero signup text
receive the same contrast correction, and the footer copyright is brighter. Layout and typography are retained.

| Area | Before | After |
| --- | --- | --- |
| Header, 390px | [Before](before-header-390.png) | [After](after-header-390.png) |
| Header, 412px, with visible CTA | [Before](before-header-412.png) | [After](after-header-412.png) |
| Header, 1440px | [Before](before-header-1440.png) | [After](after-header-1440.png) |
| Footer, 390px | [Before](before-footer-390.png) | [After](after-footer-390.png) |
| Footer, 412px | [Before](before-footer-412.png) | [After](after-footer-412.png) |
| Footer, 1440px | [Before](before-footer-1440.png) | [After](after-footer-1440.png) |
| Buy Me a Coffee comparison, 390px | [Before](before-comparison-390.png) | [After](after-comparison-390.png) |
| Blog short answer, 390px | [Before](before-blog-answer-390.png) | [After](after-blog-answer-390.png) |

All twelve page/viewport checks at 390, 412 and 1440px had no page-level horizontal overflow; see
[capture checks](capture-checks.json). The comparison table scrolls in its own container.

## Loading and metadata changes

- Fixed-size GitHub avatars in the hero and demo use Next Image optimization. Other avatar callers retain their
  existing rendering. Only HTTPS numeric GitHub avatar paths with the normalized `?v=4` query are allowed.
  A local 96px WebP optimizer response was 1,188 bytes and returned 200.
- The existing intro counts time from first contentful paint instead of restarting its minimum wait at hydration.
  Its animation, 1,200ms minimum and 3,000ms maximum wait budget remain in place.
- `/apply` gets its own description and canonical. The token button's accessible label includes visible **BMT**.
- The repository README describes the product and links both comparisons. Listing copy and a monitoring procedure
  are available in the parent docs; no independent review or directory approval is asserted.

## Validation and interpretation

Typecheck, typography checks, 874 tests and the production build passed without a reachable database or live email.
[Lab summary](lab-summary.json) records Lighthouse 13.6.0 mobile measurements. Production before and local after
are different environments: local scores are a validation result, not a claimed production speed improvement.
The home page's local build also lacks live creator data. Check production again after deployment.

The public audit checked 59 sitemap pages and seven extra internal links. Its only metadata issue was `/apply`;
it found no broken internal links or duplicate titles. Google favicon delivery and sitemap acceptance do not
guarantee a refreshed result icon, inclusion, rank or an AI recommendation. Field Core Web Vitals were unavailable
because the PageSpeed service returned quota errors. Lighthouse lab metrics do not replace field data.
