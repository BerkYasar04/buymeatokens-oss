# README integration checks

## Automatic signup checks

The existing Supabase minute worker (`POST /api/cron/emails`, authenticated with `EMAIL_CRON_SECRET`)
automatically enrolls completed GitHub setups. Each creator becomes due **one hour after `setup_done_at`**;
an unfinished setup is never scanned. Existing completed setups are also picked up once when this ships.
There is no new scheduler or secret to configure, and no dashboard visit or admin click is needed.

1. Read the creator's currently saved public GitHub project's README.
2. If their own BuyMeATokens username is absent (or that public repo has no README), list their owned public
   repositories, sorted by `updated_at`, and read those updated in the **preceding two hours**. Forks owned by
   the creator are included. The selected project is not scanned twice.
3. Stop when their own profile link, badge, wall or widget is found. Otherwise report **Not found** only after
   the complete eligible list has been checked. Another creator's link does not count for this creator.

The two-hour window is frozen at the first attempt so resumed batches use the same window. Queue and pagination
progress live in the RLS-protected `creator_readme_checks` table and cascade on account deletion. Each tick uses
at most five steps (a README, repo-list page or phase transition) within an eight-second budget. Large accounts
continue on later ticks; concurrent workers share the repository scanner's database lease. A failed request
is retried after five minutes, or GitHub's longer cooldown. Failure is never presented as absence. A completed
signup check runs once; the separate daily scan below continues checking tracked repositories for removals.

**Admin → Registrations → README adoption** shows each creator's scheduled/pending/failed/found/not-found
result and links to the repository where their integration was found. These are creator-specific signup results;
the repository screen and public project status below continue describing adoption by any creator.

## Repository checks

Admins open **Activity → Check README integrations** (`/admin/readme`). Paste one to 100 public GitHub
repository URLs, separated by whitespace or commas, then choose **Queue and check**. URLs are normalized
and deduplicated. An empty input processes the next due batch; each row also has **Recheck**.
Creators can check their saved GitHub project from **Dashboard → Get found → Check my README**.
Their public profile shows the stored result below the project card. Profile visits never trigger a scan.

Checks recognize BuyMeATokens creator links, every generated badge style, supporter-wall images and
`widget.js` snippets with `data-user`. The status describes the repository's adoption, including links to
other creators; it does not prove ownership of a GitHub repository. Detected handles are shown to admins.
Copying a badge is tracked separately and is never treated as proof that it appears in a README.

| Status | Meaning |
| --- | --- |
| Not checked yet | Queued or no stored check for the saved project |
| Integrated | A supported BuyMeATokens destination was found |
| Not integrated | A complete README was read without finding an integration |
| Previously integrated | A successful read no longer contains any integration, after an earlier positive check |
| Check failed | GitHub, the repository or its README could not be read reliably |

Checks save Unix milliseconds for the attempt and most recent positive result. Failures and removals retain
the last detected handles and positive date. A later successful scan can recover either state.
Missing, private and oversized READMEs are failures, not negative results. Only public repositories are scanned,
even if the optional `GITHUB_TOKEN` has private-repository access. A token with no permissions is sufficient.
READMEs larger than 1 MB are rejected rather than partially checked.

**Initial outreach eligible** selects only successfully checked, never-integrated repositories. It excludes
unchecked, failed, integrated and previously integrated records. **Export filtered CSV** downloads all matching
rows, independently of the UI's 50-row pagination; the CSV contains repository URL, status, last detected handles,
last attempt and last positive date. It does not send mail or export account emails.

The daily Vercel job at **05:00 UTC**, `/api/cron/readme-integrations`, queues registered creators' saved public
GitHub projects and checks up to five due repositories, oldest attempt first. A scheduled recheck becomes due
after 24 hours; a per-repository manual recheck after five minutes. Large queues need additional **Queue and
check** runs, or an external scheduler calling the same authenticated endpoint more often. The default daily
job alone processes at most five repositories a day; it does not guarantee a daily refresh of every repository.

Both manual and scheduled scans share a database lease, a minimum one-minute interval and GitHub's rate-limit
cooldown (`Retry-After` / `X-RateLimit-Reset`). A throttle stops the batch immediately and leaves remaining rows
queued. Abandoned leases expire after 90 seconds; stale workers cannot overwrite newer results. Requests use
the fixed GitHub API host with fresh reads, no redirects, a four-second timeout and no fallback request storm.
Cron requires `Authorization: Bearer <CRON_SECRET>`; admin pages, actions and CSV downloads require a GitHub
admin account. The two new tables are additive, idempotent and protected by RLS with no public policies.
