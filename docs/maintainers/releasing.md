# Releasing and deploying

buymeatokens.com deploys continuously: whatever is merged to `main` goes to production. Versions are milestones that
group the changes in between.

## Deploying

Merging to `main` deploys. When CI passes for the push, [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml)
deploys that exact commit to Vercel and checks that the home page and a badge answer 200. It runs for pushes to `main`
only, never for pull requests. If a newer push has already landed, it skips the older commit. *Actions → Deploy → Run
workflow* redeploys the current `main`.

The workflow needs three secrets in the repository's `production` environment (Settings → Environments → production),
which only `main` can use:

| Secret | Value |
|---|---|
| `VERCEL_TOKEN` | A Vercel access token (Vercel → Account settings → Tokens), scoped to the team that owns the project |
| `VERCEL_ORG_ID` | `orgId` from `.vercel/project.json` after `npx vercel link` |
| `VERCEL_PROJECT_ID` | `projectId` from the same file |

Without them the workflow deploys nothing and says so in a notice.

To deploy by hand (if Actions is down, say), use a **clean checkout of `main`**, never a working copy with uncommitted
changes:

```bash
git switch main && git pull --ff-only && git status --short   # must print nothing
npx vercel deploy --prod
```

After a deploy:

1. Smoke-test production: home page, a creator page, the dashboard, and `/api/badge/<username>`.
   If the deploy added or changed public pages (a blog post, say), tell search engines:
   `npx tsx scripts/indexnow.ts --apply /blog/<slug>` (or `--apply` alone for the whole sitemap).
2. If anything is wrong, use **Vercel → Deployments → Instant Rollback** to go back to the previous deployment.
   Rollbacks don't undo schema changes, which is why schema changes must be backward compatible.

### Publishing blog posts

The blog reads the `blog_posts` table in Supabase Postgres. The first blog query imports the original Markdown
posts and records the import in `schema_migrations`. Their slugs stay the same. Edit the table for future content
changes. The old files are the import source.

In the Supabase Table Editor, set the article's slug, title, description, category and Markdown body. Set
`published_on` to today (UTC) or an earlier date and set `draft` to false to publish. Set `updated_on` when you
make a substantive update. The post page, social cards, blog index, RSS and sitemap read those changes without a
deployment. The home page refreshes its guide links on its existing five-minute interval.

For automation, configure a dedicated `BLOG_PUBLISH_TOKEN` in the GitHub production environment. The Deploy
workflow passes it to Vercel at runtime. Send `POST /api/blog/publish` with a bearer token and a JSON object
containing `slug` and `markdown`. The Markdown uses the same frontmatter as the original files. A new article
returns 201, an identical retry returns 200, and a different article with the same slug returns 409. Update any
existing articles in the Table Editor. Keep this token in the automation's secret store.

### Deploying a schema change

- Merge it **on its own**, not bundled with unrelated changes: merging is deploying.
- The schema is applied by the first instance that connects after the deploy ([database.md](../database.md)).
  Watch the logs for the first minutes.
- Never "test" a schema change by running a local dev server against production.

## Operator scripts

The scripts in `scripts/` are dry runs unless you pass `--apply`, and each one starts with a comment that says what
it touches. Your `.env.local` points at a local database, so pass production explicitly, for one command only:

```bash
PROD_POSTGRES_URL='postgres://…' npx tsx scripts/delete-account.ts <login>           # prints the host, then a dry run
PROD_POSTGRES_URL='postgres://…' npx tsx scripts/delete-account.ts <login> --apply
```

They never change the schema of a remote database. If one fails with "Refusing to apply the schema", deploy the
schema change first.

## Cutting a version

When a milestone closes, or after a meaningful batch of changes:

1. Move the `## [Unreleased]` entries in [CHANGELOG.md](../../CHANGELOG.md) under a new heading such as `## [0.2.0] - 2027-01-15`.
2. Bump `version` in `package.json` in the same pull request.
3. After merging, tag and publish. Release notes are generated from PR labels using [`.github/release.yml`](../../.github/release.yml):

   ```bash
   git tag -a v0.2.0 -m "v0.2.0" && git push origin v0.2.0
   gh release create v0.2.0 --generate-notes --verify-tag
   ```

Use semantic versioning loosely. A minor bump marks a milestone and a patch bump marks fixes. Before 1.0,
there's no promise of a stable API.

## Security fixes

1. Fix it in the private fork attached to the GitHub security advisory, not in a public pull request.
2. Deploy production first, then merge the fix publicly.
3. Publish the advisory and credit the reporter. Rotate any secret that might have been exposed.
