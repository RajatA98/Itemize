import { describe, expect, it } from "vitest";
import { formatCents, parseDollarsToCents } from "./money";

describe("whole-cent money helpers", () => {
  it("parses dollar strings into integer cents without floating point", () => {
    expect(parseDollarsToCents("12.34")).toBe(1234);
    expect(parseDollarsToCents("$8")).toBe(800);
    expect(parseDollarsToCents("0.05")).toBe(5);
    expect(parseDollarsToCents("10.5")).toBe(1050);
    expect(parseDollarsToCents("")).toBeNull();
    expect(parseDollarsToCents("12.345")).toBeNull();
    expect(parseDollarsToCents("abc")).toBeNull();
  });

  it("formats cents as dollars", () => {
    expect(formatCents(1234)).toBe("$12.34");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(0)).toBe("$0.00");
  });
});
