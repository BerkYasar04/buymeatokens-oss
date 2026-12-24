import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ down: false, revalidatePath: vi.fn(), refresh: vi.fn(), reads: [] as string[] }));
const read = async (name: string) => {
  mocks.reads.push(name);
  if (mocks.down) throw new Error("connection refused");
  return [];
};

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath, refresh: mocks.refresh }));
vi.mock("../src/lib/directory", () => ({ listDirectory: () => read("directory") }));
vi.mock("../src/lib/leaderboard", () => ({
  topCreators: (period: string) => read(period),
  discoverCreators: () => read("discover"),
}));

const PATHS = ["/directory", "/leaderboard", "/leaderboard/daily", "/leaderboard/weekly", "/leaderboard/monthly"];

// The quiet window lives in the module, so each test loads its own.
let retryList: (path: string) => Promise<void>;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  mocks.down = false;
  mocks.reads = [];
  mocks.revalidatePath.mockClear();
  mocks.refresh.mockClear();
  ({ retryList } = await import("../src/app/actions/retry-list"));
});
afterEach(() => vi.useRealTimers());

describe("Try again on a cached list page", () => {
  it("keeps the cached copy while the database is down, and drops it on the first retry after it recovers", async () => {
    for (const path of PATHS) {
      mocks.down = true;
      await retryList(path);
      expect(mocks.revalidatePath).not.toHaveBeenCalledWith(path);
      mocks.down = false;
      await retryList(path);
      expect(mocks.revalidatePath).toHaveBeenCalledWith(path);
    }
  });

  it("can't be used to skip the cache: one read and one purge per path in the quiet window", async () => {
    for (let i = 0; i < 5; i++) await retryList("/leaderboard/daily");
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);
    expect(mocks.reads).toEqual(["daily", "discover"]);
    expect(mocks.refresh).toHaveBeenCalledTimes(5);
    vi.advanceTimersByTime(10_000);
    await retryList("/leaderboard/daily");
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(2);
  });

  it("ignores any other path", async () => {
    for (const path of ["/", "/dashboard", "/directory/search", "/leaderboard/yearly", "constructor"]) await retryList(path);
    expect(mocks.reads).toEqual([]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
