import { describe, expect, it } from "vitest";
import { compactNumber, formatTokens, formatUsd, initials, oneLine } from "../src/lib/format";

describe("initials", () => {
  it("takes the first letters of the first two words", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("ünal")).toBe("ÜN");
    expect(initials("")).toBe("?");
  });

  // Half an emoji is an invalid character: the server and the browser print it differently and React
  // fails to hydrate the creator page.
  it("never cuts an emoji in half", () => {
    expect(initials("Zoë 🚀")).toBe("Z🚀");
    expect(initials("🚀")).toBe("🚀");
    expect(initials("🚀🎉 x").isWellFormed()).toBe(true);
  });
});

describe("formatUsd", () => {
  it("drops the cents for whole dollar amounts", () => {
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(500)).toBe("$5");
    expect(formatUsd(100000)).toBe("$1,000");
  });

  it("shows two decimals for fractional amounts", () => {
    expect(formatUsd(150)).toBe("$1.50");
    expect(formatUsd(1999)).toBe("$19.99");
    expect(formatUsd(5)).toBe("$0.05");
    expect(formatUsd(123456)).toBe("$1,234.56");
  });
});

describe("formatTokens", () => {
  it("counts in millions below one billion", () => {
    expect(formatTokens(1)).toBe("1M");
    expect(formatTokens(999)).toBe("999M");
  });

  it("switches to billions at 1000 units", () => {
    expect(formatTokens(1000)).toBe("1B");
    expect(formatTokens(1500)).toBe("1.5B");
    expect(formatTokens(2000)).toBe("2B");
    expect(formatTokens(12500)).toBe("12.5B");
  });
});

describe("compactNumber", () => {
  it("leaves numbers below 1000 as they are", () => {
    expect(compactNumber(0)).toBe("0");
    expect(compactNumber(950)).toBe("950");
    expect(compactNumber(999)).toBe("999");
  });

  it("shortens thousands with one decimal below 10k and none above", () => {
    expect(compactNumber(1000)).toBe("1k");
    expect(compactNumber(1234)).toBe("1.2k");
    expect(compactNumber(15000)).toBe("15k");
    expect(compactNumber(250000)).toBe("250k");
  });

  it("shortens millions with at most one decimal", () => {
    expect(compactNumber(1_000_000)).toBe("1m");
    expect(compactNumber(1_200_000)).toBe("1.2m");
    expect(compactNumber(15_000_000)).toBe("15m");
  });
});

describe("oneLine", () => {
  it("collapses whitespace and trims", () => {
    expect(oneLine("  hello   world \n")).toBe("hello world");
    expect(oneLine("first\r\nsecond")).toBe("first second");
  });

  it("turns control characters and line separators into spaces", () => {
    expect(oneLine("a\tb\u0000c\u007fd e f")).toBe("a b c d e f");
  });

  it("keeps text at the limit and truncates longer text with an ellipsis", () => {
    expect(oneLine("x".repeat(40))).toBe("x".repeat(40));
    const cut = oneLine("x".repeat(50));
    expect(cut).toBe(`${"x".repeat(39)}…`);
    expect(Array.from(cut)).toHaveLength(40);
  });

  it("does not leave a space before the ellipsis", () => {
    expect(oneLine("abcd efgh", 6)).toBe("abcd…");
  });

  // Truncation counts code points, so an emoji is never cut in half.
  it("truncates emoji by code point", () => {
    const cut = oneLine("🚀".repeat(50), 10);
    expect(cut).toBe(`${"🚀".repeat(9)}…`);
    expect(cut.isWellFormed()).toBe(true);
  });
});
