import { describe, expect, it } from "vitest";
import { assertCents, isCents } from "./cents";

describe("integer cents", () => {
  it("accepts whole cents, including zero and negatives", () => {
    expect(isCents(0)).toBe(true);
    expect(isCents(1999)).toBe(true);
    expect(isCents(-50)).toBe(true);
  });

  it("rejects floating-point dollars and non-integers", () => {
    expect(isCents(19.99)).toBe(false);
    expect(isCents(1.1)).toBe(false);
    expect(isCents(Number.NaN)).toBe(false);
    expect(isCents(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it("throws when a money amount is not whole cents", () => {
    expect(() => assertCents(12.5, "lineTotalCents")).toThrow(/whole cents/i);
  });
});
