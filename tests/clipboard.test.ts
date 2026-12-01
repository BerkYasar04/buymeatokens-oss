import { afterEach, describe, expect, it, vi } from "vitest";
import { copyToClipboard } from "../src/lib/clipboard";

afterEach(() => vi.unstubAllGlobals());

describe("copyToClipboard", () => {
  it("reports success only after writing the exact text", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyToClipboard("https://example.com/홍유석?ref=copy")).toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith("https://example.com/홍유석?ref=copy");
  });

  it("reports denied access as a failure and permits a later retry", async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error("Permission denied")).mockResolvedValueOnce(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyToClipboard("text")).toBe(false);
    expect(await copyToClipboard("text")).toBe(true);
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it.each([{}, { clipboard: {} }])("reports an unavailable clipboard as a failure (%j)", async (navigator) => {
    vi.stubGlobal("navigator", navigator);
    expect(await copyToClipboard("text")).toBe(false);
  });
});
