import { TEST_MARK, goalBadge, renderBadge, supportersBadge } from "@/lib/badge";
import { parseBadgeStyle, parseBadgeTheme } from "@/lib/badge-options";
import { getStats, unitsSince } from "@/lib/donations";
import { formatTokens } from "@/lib/format";
import { getUserByUsername } from "@/lib/users";

/**
 * README badge. `?style=flat` gives a 20px shields-style badge that always shows the count ("0M tokens" before
 * the first support), and `?style=pill` a medium pill; `?style=goal` progress
 * toward the funding goal, and `?style=supporters` the supporter count; the default is a larger button. `?theme=light|iris|lilac|paper|slate|mist`
 * picks the colours (default dark).
 */
export async function GET(req: Request, { params }: { params: Promise<{ username: string }> }) {
  const username = (await params).username.replace(/\.svg$/i, "");
  const search = new URL(req.url).searchParams;
  const style = parseBadgeStyle(search.get("style"));
  const theme = parseBadgeTheme(search.get("theme"));
  const creator = await getUserByUsername(username);
  const mode = creator?.stripeMode ?? "live";
  const test = mode === "test";
  const stats = creator?.username ? await getStats(creator.id, mode) : null;
  const count = stats && stats.units > 0 ? `${test ? TEST_MARK : ""}${formatTokens(stats.units)} tokens` : null;

  let svg: string;
  if (style === "goal") {
    const goal =
      creator && creator.goalUnits !== null && creator.goalStartedAt !== null
        ? { id: creator.id, mode, units: creator.goalUnits, startedAt: creator.goalStartedAt }
        : null;
    const reached = goal ? await unitsSince(goal.id, goal.mode, goal.startedAt) : 0;
    svg = goalBadge(reached, goal?.units ?? 0, theme, count, test);
  } else if (style === "supporters") {
    svg = supportersBadge(stats?.supporters ?? 0, theme, test);
  } else {
    svg = renderBadge(count, style, theme, test);
  }

  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=600",
    },
  });
}
