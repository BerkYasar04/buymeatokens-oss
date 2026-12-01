# Automatic signup README checks

The admin screenshots show the actual Next.js `/admin` page, authenticated as a synthetic GitHub admin against
a disposable PostgreSQL database on `127.0.0.1`. Names, addresses and repositories are fixtures. The baseline is
`00f5833`; the after images show this change. No production database, real credentials or account session was used.

| Viewport | Before | After |
| --- | --- | --- |
| Desktop, 1440px | [Before](before-admin-1440.png) | [After](after-admin-1440.png) |
| Mobile, 390px | [Before](before-admin-390.png) | [After](after-admin-390.png) |

Chrome verified the scheduled countdown, found/not-found states, matching repository links, an anonymous 404,
and no horizontal overflow or browser exceptions. See [browser-results.json](browser-results.json).

Validation on Node 26:

- Typography policy and TypeScript checks passed.
- Complete test suite: 954 tests in 51 files passed, with two workers.
- Production build passed with `POSTGRES_URL=postgres://x:y@127.0.0.1:9/none`.
- Native PostgreSQL verified schema upgrade and reapplication, preservation of existing users, RLS, account
  deletion cascade, and concurrent workers performing only one complete two-phase check. The real worker used
  deterministic GitHub fixtures; see [native-results.json](native-results.json).

The behavior tests cover the exact one-hour boundary, unfinished setups, current project selection, own-handle
matching, missing public READMEs, non-GitHub projects, the two-hour update filter, pagination across ticks, network
failures, persistent GitHub cooldown, manual/automatic lease sharing, stale workers, time-budget exhaustion, and
execution through the existing authenticated minute worker while live email delivery is disabled.
