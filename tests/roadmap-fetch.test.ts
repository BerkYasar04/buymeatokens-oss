import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { labelledIssues } from "../src/lib/github";
import { loadRoadmap } from "../src/lib/roadmap";

beforeEach(() => {
  vi.stubEnv("GITHUB_TOKEN", "");
  vi.stubEnv("NEXT_PHASE", "phase-production-server");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("roadmap failure details", () => {
  it.each([403, 429])("reports HTTP %s and rate-limit timing without replacing the last roadmap", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("rate limited", {
      status,
      headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1795986000", "retry-after": "60" },
    })));

    await expect(loadRoadmap()).rejects.toThrow(
      `GitHub didn't return the roadmap issues; keeping the last roadmap page. page 1, anonymous authentication: HTTP ${status}, x-ratelimit-remaining=0, x-ratelimit-reset=1795986000, retry-after=60`,
    );
  });

  it("identifies token authentication but excludes credentials, response bodies and nonnumeric headers", async () => {
    const token = "ghp_" + "X".repeat(30);
    vi.stubEnv("GITHUB_TOKEN", token);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(`Bad credentials: ${token}`, {
      status: 401,
      headers: { "x-ratelimit-reset": token, "retry-after": token },
    })));
    const failure = vi.fn();

    expect(await labelledIssues("o/r", "roadmap", failure)).toBeNull();
    expect(failure).toHaveBeenCalledExactlyOnceWith("page 1, token authentication: HTTP 401");
  });

  it("reports network failures without exposing the raw exception", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private network diagnostic")));

    await expect(loadRoadmap()).rejects.toThrow(
      "keeping the last roadmap page. page 1, anonymous authentication: network request failed",
    );
  });

  it("distinguishes a timed-out request from a network failure", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")));

    await expect(loadRoadmap()).rejects.toThrow(
      "keeping the last roadmap page. page 1, anonymous authentication: request timed out after 4000ms",
    );
  });

  it.each([
    ["not JSON", "invalid JSON response"],
    [JSON.stringify({ message: "not an issue list" }), "expected an issue list"],
  ])("reports an invalid response (%s)", async (body, reason) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body)));
    const failure = vi.fn();

    expect(await labelledIssues("o/r", "roadmap", failure)).toBeNull();
    expect(failure).toHaveBeenCalledExactlyOnceWith(`page 1, anonymous authentication: ${reason}`);
  });

  it.each([
    [new DOMException("private timeout diagnostic", "AbortError"), "response body timed out after 4000ms"],
    [new TypeError("private connection diagnostic"), "response body could not be read"],
  ])("distinguishes interrupted response bodies from invalid JSON (%s)", async (error, reason) => {
    const response = new Response();
    vi.spyOn(response, "json").mockRejectedValue(error);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const failure = vi.fn();

    expect(await labelledIssues("o/r", "roadmap", failure)).toBeNull();
    expect(failure).toHaveBeenCalledExactlyOnceWith(`page 1, anonymous authentication: ${reason}`);
  });

  it("identifies a failed later page and discards the partial list", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json([{ number: 1 }], { headers: { link: '<https://api.github.com/x?page=2>; rel="next"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 503 })));
    const failure = vi.fn();

    expect(await labelledIssues("o/r", "roadmap", failure)).toBeNull();
    expect(failure).toHaveBeenCalledExactlyOnceWith("page 2, anonymous authentication: HTTP 503");
  });
});

describe("roadmap availability", () => {
  it("keeps the build fallback when GitHub is unavailable", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

    expect(await loadRoadmap()).toBeNull();
  });

  it("treats a successful empty list as an empty roadmap, not a failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([])));

    expect(await loadRoadmap()).toEqual({ current: null, upcoming: [], shipped: [] });
  });
});
