# Dependency updates

How a change to `package.json`, `package-lock.json` or a GitHub Action gets reviewed, what has to pass before it
merges, and how to make an exception.

## What has to pass

These checks are required on `main`, for every pull request:

| Check | What it says about a dependency change |
|---|---|
| **Typecheck, test, build** | The app compiles, passes its tests and builds with the new versions |
| **Secret scan** | No secret was committed along with it |
| **Dependency review** | Nothing the pull request adds has a known **high** or **critical** advisory |

Dependency review compares the lockfile and the workflows with `main`. It looks at the packages the site runs and at
the ones that only build or test it (`fail-on-scopes`), because the production build runs those too: Tailwind and
TypeScript are development dependencies.

It reports on every pull request; one that changes no dependency passes in seconds. Never give its workflow a `paths:`
filter. GitHub leaves a required check that a filter skipped as pending, and the pull request can't be merged.

### What a green check doesn't tell you

- **Low and moderate advisories** don't fail it, and it doesn't mention them.
- **What we already have.** It only looks at what a pull request adds. `npm audit` checks everything installed.
- **Licenses.** Nothing enforces them. Look the package up in `package-lock.json`; it has to be AGPL-compatible.
- **Whether it works in production.** `postgres` 4 passed every check in
  [#140](https://github.com/Renanuya/buymeatokens-oss/pull/140), then the dashboard and creator pages timed out behind
  the Supabase pooler and [#151](https://github.com/Renanuya/buymeatokens-oss/pull/151) took it back.

## Reviewing an update

- **Minor and patch updates** arrive from Dependabot as one pull request a week. Skim the release notes of what the
  site runs, and merge it when the checks pass.
- **Major updates** arrive one at a time. Read the migration notes, try what the tests can't reach (for `postgres`,
  the Supabase pooler), and merge it on its own: merging deploys. Then check the site as in
  [releasing.md](releasing.md#deploying).
- **GitHub Actions** are pinned to a commit. Check that the commit is the release named in the comment next to it.
- **A new package** was agreed in the issue first, and passes the
  [review checklist](review-checklist.md#3-is-it-safe).
- **Changes under `.github/`** come first. A pull request runs its own copy of the workflows, so it can change the
  very checks it has to pass.

**If an update breaks production,** roll back in Vercel, revert the pull request, and add an `ignore` rule to
[`.github/dependabot.yml`](../../.github/dependabot.yml) that says why and what has to happen before it can go. The
one for `postgres` is an example.

## When Dependency review fails

1. **Open the job.** It names the package, the version and the advisory (`GHSA-…`).
2. **Take a version with the fix.** If the package comes in through another one, update that one, or pin the fixed
   version with `overrides` in `package.json`.
3. **No fix yet?** Leave the update out until there is one.
4. **Make an exception** only if the advisory can't affect how we use the package. Add it to
   [`dependency-review.yml`](../../.github/workflows/dependency-review.yml) in the same pull request, with the reason
   and when it can go:

   ```yaml
   with:
     # GHSA-xxxx-xxxx-xxxx: only its command line is affected, and we don't run that. Remove with some-package 2.1.1.
     allow-ghsas: GHSA-xxxx-xxxx-xxxx
   ```

   Explain it in the description too. A maintainer decides. It allows that one advisory and nothing else, so don't
   raise the severity or set `warn-only` to get a single update through.
5. **The job couldn't run** (GitHub didn't answer, or a rate limit)? Run it again. That isn't a reason for an
   exception, or for taking the check out of the branch rules.

## The branch rules

[`.github/rulesets/main.json`](../../.github/rulesets/main.json) is our record of the rules on `main`. GitHub doesn't
read it: the live rules are under *Settings → Rules → Rulesets → Protect main*. After a change to the file is merged, a
maintainer applies it:

```bash
R=Renanuya/buymeatokens-oss
ID=$(gh api repos/$R/rulesets --jq '.[] | select(.name == "Protect main") | .id')
gh api -X PUT repos/$R/rulesets/$ID --input .github/rulesets/main.json
```

Anyone can check that the file on `main` and the live rules say the same. This prints nothing when they do:

```bash
LEAVES='[{name, target, enforcement, conditions, rules} | paths(type != "object" and type != "array") as $p
  | "\($p | map(tostring) | join(".")) = \(getpath($p))"] | sort | .[]'
diff <(gh api repos/$R/contents/.github/rulesets/main.json -H 'Accept: application/vnd.github.raw+json' --jq "$LEAVES") \
     <(gh api repos/$R/rulesets/$ID --jq "$LEAVES")
```

GitHub sometimes adds a setting to existing rulesets. If the comparison shows one we never chose, decide on it and
record it in the file.

A required check is matched by its job's `name:`. Rename a job and the file, the live rules and the workflow have to
change together, or no pull request can be merged. `tests/branch-rules.test.ts` keeps the file and the workflows in
step.
