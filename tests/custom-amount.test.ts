import { describe, expect, it } from "vitest";
import { MAX_SUPPORT_UNITS, parseCustomUnits } from "../src/lib/pricing";

// The custom amount in the support form: whole dollars from $1 to the maximum, never rounded or capped.

describe("parseCustomUnits", () => {
  it("accepts whole amounts in range", () => {
    expect(parseCustomUnits("1")).toBe(1);
    expect(parseCustomUnits("42")).toBe(42);
    expect(parseCustomUnits(" 7 ")).toBe(7);
    expect(parseCustomUnits(String(MAX_SUPPORT_UNITS))).toBe(MAX_SUPPORT_UNITS);
  });

  it("rejects decimals instead of turning 1.5 into 15", () => {
    expect(parseCustomUnits("1.5")).toBeNull();
    expect(parseCustomUnits("1,5")).toBeNull();
  });

  it("rejects values outside the range instead of capping them", () => {
    expect(parseCustomUnits("0")).toBeNull();
    expect(parseCustomUnits(String(MAX_SUPPORT_UNITS + 1))).toBeNull();
    expect(parseCustomUnits("99999999999999999999")).toBeNull();
  });

  it("rejects empty and non-numeric input", () => {
    expect(parseCustomUnits("")).toBeNull();
    expect(parseCustomUnits("   ")).toBeNull();
    expect(parseCustomUnits("abc")).toBeNull();
    expect(parseCustomUnits("5M")).toBeNull();
    expect(parseCustomUnits("-5")).toBeNull();
  });
});
