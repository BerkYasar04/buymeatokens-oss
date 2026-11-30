# README integration checks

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
