"use server";

import { refresh, revalidatePath } from "next/cache";
import { listDirectory } from "@/lib/directory";
import { discoverCreators, topCreators, type Period } from "@/lib/leaderboard";

async function readBoard(period: Period) {
  if (!(await topCreators(period)).length) await discoverCreators();
}

// What each cached list page reads. The path comes from the browser, so nothing else is accepted.
const READS = new Map<string, () => Promise<unknown>>([
  ["/directory", () => listDirectory({})],
  ["/leaderboard", () => readBoard("lifetime")],
  ["/leaderboard/daily", () => readBoard("daily")],
  ["/leaderboard/weekly", () => readBoard("weekly")],
  ["/leaderboard/monthly", () => readBoard("monthly")],
]);

const QUIET_MS = 10_000;
const quietUntil = new Map<string, number>();

/**
 * "Try again" on a cached list page. The cached copy is dropped only after a fresh read works, and at most once per
 * path in QUIET_MS (per server instance), so it can't be used to skip the cache or to replace a good page with an
 * unavailable one.
 */
export async function retryList(path: string) {
  const read = READS.get(path);
  if (!read) return;
  if (Date.now() >= (quietUntil.get(path) ?? 0)) {
    quietUntil.set(path, Date.now() + QUIET_MS);
    try {
      await read();
      revalidatePath(path);
    } catch {
      // Still down. The page render that showed "Try again" already reported the failure.
      quietUntil.delete(path);
    }
  }
  refresh();
}
