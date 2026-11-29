# Search visibility follow-up

## Baseline and interpretation

The operator's Google screenshot for `buy me a tokens` shows a blog post from buymeatokens.com in third place with
a generic globe icon. It is one signed-in user's result on November 29, 2026, not a global ranking measurement.
The screenshot does not establish whether the home page is indexed. Search Console URL inspection is needed for that.

The new Buy Me a Coffee comparison initially returned `URL is unknown to Google` in Search Console. Its live check
completed and `Indexing requested` was confirmed. This is request acceptance, not proof of inclusion in search.
Google also accepted the updated sitemap. IndexNow accepted a batch of all 59 public sitemap URLs with HTTP 200.

## Repeatable query set

Use the following queries on Google and Bing and as prompts in AI tools with web search enabled:

1. buy me a tokens
2. buymeatokens
3. Buy Me a Coffee alternative for developers
4. open-source Buy Me a Coffee alternative
5. Ko-fi alternative for developers
6. open-source Ko-fi alternative
7. developer support page with README badge
8. fund AI tools for open-source projects
9. direct payments support platform for developers
10. one-off funding alternatives for open-source maintainers

For AI answers, repeat the non-brand prompts in three new conversations per tool. Keep the language, country and
web-search setting consistent; record the date, exact prompt, product mentions, cited URLs and factual errors.
Do not average a signed-in search position together with a position from another country or device. Report the
share of answers that mention the product and the share that cite its site separately, with the sample size.
No AI answer benchmark has been completed yet, so there is no baseline citation or recommendation rate.

## Weekly review

- In Search Console, review impressions, clicks, CTR and average position for brand and non-brand queries separately.
  Check the home page, comparison URLs and relevant blog URLs for indexing and the selected canonical.
- In Bing Webmaster, confirm the sitemap status and inspect the same public URLs. Review search performance and the
  AI Performance report if available for the property. An empty report is not proof of a configuration error.
- In Yandex Webmaster, finish the sitemap submission when its read-only incident is resolved; review submitted-page
  statuses before repeating requests. IndexNow already provides a notification route to participating engines.
- Review real-user Core Web Vitals when field data is available. A Lighthouse lab score is not a field-data pass.
- Record actual referral visits and completed creator setups when existing analytics can identify them. Do not treat
  a bot request, a directory listing or an accepted indexing notification as a human referral or a recommendation.

Do not re-submit unchanged URLs repeatedly, add fake review data, or repeat keywords in hidden text. No query,
listing, structured-data tag or AI text file guarantees a recommendation or search position.

## Access constraints

Native interaction with the signed-in Chrome window was stopped at the operator's request to avoid taking game
focus. The remaining Google home-page/Ko-fi inspections and Bing sitemap panel review need a foreground-safe browser
connection or a time when that constraint is lifted. No browser cookies, saved passwords or login tokens have been
extracted or copied to another browser.
