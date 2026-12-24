import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AvailabilityLine, settleAvailability } from "../src/components/use-availability-check";

describe("username availability check", () => {
  it("fails on a network error, then succeeds on retry for the same value", async () => {
    const check = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({ available: true, message: "Available" });

    const failed = await settleAvailability(check, "ada");
    expect(failed).toEqual({ value: "ada", failed: true });

    const retried = await settleAvailability(check, "ada");
    expect(retried).toEqual({ value: "ada", available: true, message: "Available" });
    expect(check.mock.calls).toEqual([["ada"], ["ada"]]);
  });

  it("treats an unusable answer as a failure", async () => {
    expect(await settleAvailability(async () => undefined as never, "ada")).toEqual({ value: "ada", failed: true });
    expect(await settleAvailability(async () => ({ message: "x" }) as never, "ada")).toEqual({ value: "ada", failed: true });
  });

  it("keeps a taken answer as an answer, not a failure", async () => {
    expect(await settleAvailability(async () => ({ available: false, message: "That name is taken." }), "ada")).toEqual({
      value: "ada",
      available: false,
      message: "That name is taken.",
    });
  });

  it("shows checking, a retry button on failure, and the verdict", () => {
    const line = (status: Parameters<typeof AvailabilityLine>[0]["status"]) =>
      renderToStaticMarkup(<AvailabilityLine status={status} retry={() => {}} inputId="username" />);
    expect(line(null)).toContain("Checking…");
    const failed = line({ value: "ada", failed: true });
    expect(failed).toContain("Couldn&#x27;t check availability.");
    expect(failed).toMatch(/<button type="button"[^>]*>Retry<\/button>/);
    expect(failed).not.toContain("Checking…");
    expect(line({ value: "ada", available: true, message: "Available" })).toContain("It&#x27;s available.");
    expect(line({ value: "ada", available: false, message: "Taken." })).toContain("Taken.");
  });
});
