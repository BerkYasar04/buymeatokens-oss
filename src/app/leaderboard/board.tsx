import Link from "next/link";
import { retryList } from "@/app/actions/retry-list";
import { Avatar } from "@/components/avatar";
import { ArrowUpRight } from "@/components/icons";
import { SignedInSwitch } from "@/components/signed-in-switch";
import { formatTokens } from "@/lib/format";
import { discoverCreators, topCreators, type Period } from "@/lib/leaderboard";
import { reportError } from "@/lib/ops";

const TABS: { period: Period; label: string; href: string; window: string }[] = [
  { period: "daily", label: "Daily", href: "/leaderboard/daily", window: "the last 24 hours" },
  { period: "weekly", label: "Weekly", href: "/leaderboard/weekly", window: "the last 7 days" },
  { period: "monthly", label: "Monthly", href: "/leaderboard/monthly", window: "the last 30 days" },
  { period: "lifetime", label: "All time", href: "/leaderboard", window: "all time" },
];

/** The rows, or null when the query failed (reported): a failure must never look like zero rows. */
async function load<T>(tag: string, period: Period, rows: Promise<T>): Promise<T | null> {
  return rows.catch(async (error) => {
    await reportError(tag, period, error).catch(() => undefined);
    return null;
  });
}

/** The empty-state card for something that couldn't be loaded. "Try again" reads fresh: the page itself is cached. */
function Unavailable({ title, hint, href }: { title: string; hint: string; href: string }) {
  return (
    <div className="mt-8 rounded-2xl border border-line bg-white p-6">
      {/* Not an empty board, so keep it out of the index (the page may be a cached build). */}
      <meta name="robots" content="noindex" />
      <p className="font-semibold text-ink">{title}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      <div className="mt-4">
        <form action={retryList.bind(null, href)}>
          <button type="submit" className="btn-dark inline-flex cursor-pointer px-5 py-2.5 text-[13px]">Try again</button>
        </form>
      </div>
    </div>
  );
}

// Shared by the ranked and the unranked list. The wrapper's 1px border leaves its inner corners 1px tighter than
// rounded-2xl, so the first and last row fills round to that radius. The focus ring is drawn inside the row (negative
// offset), so it follows those corners and is never cut off by the border.
const LIST = "divide-y divide-line rounded-2xl border border-line bg-white [&>li:first-child>a]:rounded-t-[calc(var(--radius-2xl)-1px)] [&>li:last-child>a]:rounded-b-[calc(var(--radius-2xl)-1px)]";
const ROW = "flex items-center gap-4 p-4 transition hover:bg-lilac-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-iris sm:px-5";

/** One leaderboard view. Pages render it statically and revalidate every few minutes (see their `revalidate`). */
export async function Board({ period }: { period: Period }) {
  // null means the query failed (a build without a database, an outage), which is not the same as nobody on the board.
  const entries = await load("[leaderboard]", period, topCreators(period));
  // Nothing to rank: show some creators to discover instead of an empty card. Not asked when the ranking failed.
  const picks = entries?.length === 0 ? await load("[leaderboard] discover", period, discoverCreators()) : [];
  const tab = TABS.find((t) => t.period === period)!;
  const noSupport = period === "lifetime" ? "No support on the board yet." : `No support in ${tab.window} yet.`;
  return (
    <main className="wrap py-16 md:py-24">
      <div className="max-w-3xl">
        <p className="eyebrow">Leaderboard</p>
        <h1 className="display mt-4 text-[clamp(2.5rem,5vw,4rem)]">Most supported.</h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-ink/75">
          Projects ranked by the AI tokens their supporters bought in {tab.window}. Only creators who chose to be listed are
          ranked.
        </p>
        <nav aria-label="Period" className="mt-8 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.period}
              href={t.href}
              aria-current={t.period === period ? "page" : undefined}
              className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition ${
                t.period === period ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink/40"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {entries === null ? (
          <Unavailable title="The leaderboard is unavailable." hint="We couldn't load the ranking. Try again in a moment." href={tab.href} />
        ) : entries.length === 0 && picks?.length ? (
          <>
            <p className="mt-8 font-semibold text-ink">
              {noSupport} Some projects to
              discover:
            </p>
            <ul className={`mt-4 ${LIST}`}>
              {picks.map((p) => (
                <li key={p.username}>
                  <Link href={`/${p.username}`} className={`group ${ROW}`}>
                    <Avatar name={p.displayName || p.username} url={p.avatarUrl} className="size-11 text-sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{p.displayName || p.username}</span>
                      <span className="block truncate text-[13px] text-muted">{`${p.projectName ? `${p.projectName} · ` : ""}@${p.username}`}</span>
                    </span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted transition group-hover:text-ink" />
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[13px] text-muted">
              Picked at random, not ranked.{" "}
              <SignedInSwitch
                signedOut={
                  <>
                    Want your project here?{" "}
                    <Link href="/apply" className="font-semibold text-ink underline underline-offset-2">Create your page</Link>.
                  </>
                }
                signedIn={
                  <>
                    Join the ranking from{" "}
                    <Link href="/dashboard/account#leaderboard" className="font-semibold text-ink underline underline-offset-2">
                      Account settings
                    </Link>
                    .
                  </>
                }
              />
            </p>
          </>
        ) : entries.length === 0 && picks === null ? (
          // Nobody is ranked, which is true; only the projects to discover couldn't be loaded.
          <Unavailable title={noSupport} hint="Projects to discover are unavailable right now." href={tab.href} />
        ) : entries.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-line bg-white p-6">
            <p className="font-semibold text-ink">Nobody is on the board yet.</p>
            <p className="mt-1 text-sm text-muted">Creators appear once they receive support, and can leave it from their Account page.</p>
            <div className="mt-4">
              <SignedInSwitch
                signedOut={<Link href="/apply" className="btn-dark inline-flex px-5 py-2.5 text-[13px]">Create your page</Link>}
                signedIn={<Link href="/dashboard/account#leaderboard" className="btn-dark inline-flex px-5 py-2.5 text-[13px]">Open Account settings</Link>}
              />
            </div>
          </div>
        ) : (
          <ol className={`mt-8 ${LIST}`}>
            {entries.map((e) => (
              <li key={e.username}>
                <Link href={`/${e.username}`} className={ROW}>
                  <span className="w-7 shrink-0 text-right font-mono text-sm tabular-nums text-muted">{e.rank}</span>
                  <Avatar name={e.displayName || e.username} url={e.avatarUrl} className="size-11 text-sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{e.displayName || e.username}</span>
                    <span className="block truncate text-[13px] text-muted">@{e.username}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-semibold tabular-nums text-ink">{formatTokens(e.units)} tokens</span>
                    <span className="block text-[13px] text-muted">
                      {e.supporters === 1 ? "1 supporter" : `${e.supporters.toLocaleString("en-US")} supporters`}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-4 text-[13px] text-muted">
          Ranked by recorded card and PayPal support, not verified popularity: payments aren't checked, so a creator could
          pay themselves. Windows are rolling, not calendar days. Updated every
          few minutes.
        </p>
      </div>
    </main>
  );
}
