import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { slowOperation } from "../src/lib/slow-operation";

describe("slow database diagnostics", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("preserves results and removes the watchdog when an operation finishes", async () => {
    expect(await slowOperation("query", () => Promise.resolve(42))).toBe(42);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(console.warn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports a stalled operation once without completing or retrying it", async () => {
    let finish!: (value: number) => void;
    const run = vi.fn(() => new Promise<number>((resolve) => { finish = resolve; }));
    const pending = slowOperation("schema version", run);
    await vi.advanceTimersByTimeAsync(5000);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith("[database wait] schema version has not completed after 5000ms");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
    finish(7);
    expect(await pending).toBe(7);
  });

  it("preserves a failure and keeps concurrent watchdogs independent", async () => {
    const failure = new Error("test failure");
    await expect(slowOperation("query", () => Promise.reject(failure))).rejects.toBe(failure);
    let finish!: () => void;
    const pending = slowOperation("client initialization", () => new Promise<void>((resolve) => { finish = resolve; }));
    expect(await slowOperation("query", () => Promise.resolve("ok"))).toBe("ok");
    await vi.advanceTimersByTimeAsync(5000);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith("[database wait] client initialization has not completed after 5000ms");
    finish();
    await pending;
    expect(vi.getTimerCount()).toBe(0);
  });
});
