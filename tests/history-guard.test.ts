import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the browser's history: same-document entries, `popstate` for every move, the Navigation API's
// entry keys, and a "router" listening after the guard that records the address it was shown.
const listeners = new Set<(e: any) => void>();
const entryListeners = new Set<(e: any) => void>();
let entries: { key: string; index: number; url: string }[] = [];
let at = 0;
let seen: string[] = [];
const queue: (() => void)[] = [];

function arrive(index: number) {
  if (index < 0 || index >= entries.length || index === at) return;
  const from = entries[at];
  at = index;
  entryListeners.forEach((run) => run({ from }));
  let stopped = false;
  const event = { stopImmediatePropagation: () => (stopped = true) };
  for (const run of listeners) if (!stopped) run(event);
}
const run = () => {
  while (queue.length) queue.shift()!();
};
/** The browser's Back and Forward buttons, pressed `steps` times before anything else runs. */
const press = (...steps: number[]) => {
  for (const step of steps) queue.push(() => arrive(at + step));
  run();
};

vi.stubGlobal("window", {
  addEventListener: (_: string, listener: (e: any) => void) => listeners.add(listener),
  navigation: {
    get currentEntry() {
      return entries[at];
    },
    addEventListener: (_: string, listener: (e: any) => void) => entryListeners.add(listener),
    removeEventListener: (_: string, listener: (e: any) => void) => entryListeners.delete(listener),
    traverseTo: (key: string) => queue.push(() => arrive(entries.findIndex((e) => e.key === key))),
  },
});

const { guardHistory } = await import("../src/lib/history-guard");
listeners.add(() => seen.push(entries[at].url));

const answers: boolean[] = [];
const leave = vi.fn(() => answers.shift()!);
let unguard = () => {};

beforeEach(() => {
  unguard();
  const urls = ["/dashboard/analytics", "/dashboard", "/dashboard/settings", "/dashboard/account"];
  entries = urls.map((url, index) => ({ key: `k${index}`, index, url }));
  at = 2;
  seen = [];
  queue.length = answers.length = 0;
  leave.mockClear();
  unguard = guardHistory(leave);
});

describe("Back and Forward with unsaved changes", () => {
  it.each([
    ["Back", -1],
    ["Forward", 1],
  ])("stays put, unseen by the router, when %s is cancelled", (_, step) => {
    answers.push(false, false);
    press(step);
    press(step);
    expect(leave).toHaveBeenCalledTimes(2);
    expect(at).toBe(2);
    expect(seen).toEqual([]);
  });

  it.each([
    ["Back", -1, "/dashboard"],
    ["Forward", 1, "/dashboard/account"],
  ])("goes on to the page when %s is confirmed", (_, step, url) => {
    answers.push(true);
    press(step);
    expect(seen).toEqual([url]);
    expect(entries[at].url).toBe(url);
  });

  it("returns to the page and asks once after two quick presses", () => {
    answers.push(false);
    press(-1, -1);
    expect(leave).toHaveBeenCalledTimes(1);
    expect(at).toBe(2);
    expect(seen).toEqual([]);
  });

  it("does not ask for a move within the page", () => {
    entries[1].url = "/dashboard/settings#about";
    press(-1);
    expect(leave).not.toHaveBeenCalled();
    expect(seen).toEqual(["/dashboard/settings#about"]);
  });

  it("does not ask once there is nothing unsaved", () => {
    unguard();
    press(-1);
    expect(leave).not.toHaveBeenCalled();
    expect(seen).toEqual(["/dashboard"]);
  });
});
