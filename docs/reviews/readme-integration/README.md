# README integration checker verification

Screenshots use a synthetic creator (Alex Morgan), three fixture repositories and a disposable local PostgreSQL 17
database. GitHub responses were deterministic fixtures loaded only into the local test server; no production
database, GitHub account session, mail service or payment provider was used. The baseline is upstream commit
`13b4f04`; screenshots show the actual baseline and changed Next.js pages in Chrome, not mockups.

A separate unauthenticated smoke check against the live public GitHub API read
`Renanuya/buymeatokens-oss` successfully and detected the `renanuya` creator handle with no rate-limit deferral.
Node 26 validation passed: 910 tests (45 files; `npm test -- --maxWorkers=2`), TypeScript, typography policy and
the production build with an unreachable database URL. The initial default-worker suite hit two existing
five-second timeouts while a build ran concurrently; the complete suite passed with two workers.

The browser run exercised invalid bulk input, case-insensitive duplicates, integrated/absent/failed results,
filtering, a downloaded outreach CSV, removal and preserved history, creator-triggered failure and recovery,
admin/CSV/cron authorization and responsive layouts. There were no browser exceptions or horizontal overflow
at 320, 360, 390, 768, 1024 and 1440 px. See [browser-results.json](browser-results.json).

| Surface | Before desktop | After desktop | Before mobile | After mobile |
| --- | --- | --- | --- | --- |
| Profile | [Before](before-profile-desktop.png) | [After](after-profile-desktop.png) | [Before](before-profile-mobile.png) | [After](after-profile-mobile.png) |
| Admin activity / new checker | [Before](before-admin-desktop.png) | [After](after-admin-desktop.png) | [Before](before-admin-mobile.png) | [After](after-admin-mobile.png) |
| Dashboard | [Before](before-dashboard-desktop.png) | [After](after-dashboard-desktop.png) | [Before](before-dashboard-mobile.png) | [After](after-dashboard-mobile.png) |

Additional evidence: [dashboard desktop](after-dashboard-desktop.png), [dashboard mobile](after-dashboard-mobile.png),
[profile after removal](after-profile-removed-mobile.png), [downloaded outreach CSV](outreach.csv).

To reproduce interactively with local/test data, follow [development.md](../../development.md), use a GitHub admin
account for `/admin/readme`, queue known public repositories, then exercise the status filter and CSV button.
Save a GitHub project on a creator page and use **Check my README** under **Dashboard → Get found**; revisit
the profile to verify the stored result. A successful scan with the link removed should show **Previously
integrated**; a GitHub outage should show **Check failed** and preserve the last positive date. Observe the
five-minute per-repository recheck interval and the shared one-minute worker cooldown. Automated tests cover
these transitions with fresh responses, rate limits, concurrent workers, expired leases and an in-memory schema.
