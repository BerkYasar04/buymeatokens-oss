# Onboarding payments, price and project selection

Tracks #198, #199 and #200. Changes are split into successive branches after the claim-page update (#195), keeping each screen reviewable separately.

- Payments: setup save buttons use **Save**. The existing server revalidation updates the connected state; **Skip for now** becomes **Continue** after a successful save. The tax notice and FAQ follow the payment controls. Dashboard form defaults keep their existing labels.
- Price: **Set your token price**, with $3 / $5 / $10 / Other and the selected **1M tokens = $X of support for your project** sentence directly underneath.
- Project: **Choose the project people will support**, three repositories ranked by stars, account-scoped name search, manual links, recoverable provider errors, and an explicit project-name suggestion. Editing or searching does not overwrite a custom name.

## Validation

- Typecheck and typography policy passed.
- 54 test files / **1,001 tests passed** on the combined checkout, including 15 repository discovery/endpoint cases and existing payment/consent/setup tests.
- Production build passed using `POSTGRES_URL=postgres://x:y@127.0.0.1:9/none`. Connection-refused leaderboard logs are expected with that intentionally unreachable local URL.
- Chrome/Playwright with local fixture actions: failed payment saves stay skippable; successful saves persist and enable Continue; FAQ is below methods. All price presets, live summary, invalid custom values and reopening a saved custom price were checked.
- Repository checks cover ranked initial choices, finding a repo outside the initial three, explicit name selection, retaining custom names, empty/error states, manual links during failure, retry, stale-response protection and 320/360/390/430/768/1440px layouts. See [project-browser.json](project-browser.json).

The local preview route and its fixture actions are excluded from the submitted changes. Browser interactions use synthetic values; GitHub reads and the authenticated endpoint are tested separately with mocked provider responses. The implementation uses the existing GitHub request timeout and [repository search API](https://docs.github.com/en/rest/search/search#search-repositories), with public visibility and account scope enforced on the server.

## Screenshots

| Screen | Desktop before / after | Mobile before / after |
| --- | --- | --- |
| Payments | [Before](payments-before-1440.png) / [After](payments-after-1440.png) | [Before](payments-before-390.png) / [After](payments-after-390.png) |
| Price | [Before](price-before-1440.png) / [After](price-after-1440.png) | [Before](price-before-390.png) / [After](price-after-390.png) |
| Project | [Before](project-before-1440.png) / [After](project-after-1440.png) | [Before](project-before-390.png) / [After](project-after-390.png) |
