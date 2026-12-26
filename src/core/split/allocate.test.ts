import { describe, expect, it } from "vitest";
import { allocateEven, allocateProportional, LEFTOVER_CENT_RULE } from "./allocate";

describe("leftover-cent rule (FR-18)", () => {
  it("documents a consistent leftover-cent rule", () => {
    expect(LEFTOVER_CENT_RULE.length).toBeGreaterThan(20);
  });

  it("splits an even amount with leftover cents going to ids in sorted order", () => {
    const shares = allocateEven(100, ["c", "a", "b"]);
    expect(shares.get("a")).toBe(34);
    expect(shares.get("b")).toBe(33);
    expect(shares.get("c")).toBe(33);
    expect([...shares.values()].reduce((sum, n) => sum + n, 0)).toBe(100);
  });

  it("gives every leftover cent to someone so the shares always add up", () => {
    const shares = allocateEven(1, ["p2", "p1", "p3"]);
    expect(shares.get("p1")).toBe(1);
    expect(shares.get("p2")).toBe(0);
    expect(shares.get("p3")).toBe(0);
  });

  it("allocates a tax or fee in proportion and still sums exactly", () => {
    const shares = allocateProportional(10, [
      { id: "a", weight: 1 },
      { id: "b", weight: 1 },
      { id: "c", weight: 1 },
    ]);
    expect([...shares.values()].reduce((sum, n) => sum + n, 0)).toBe(10);
    expect(shares.get("a")).toBe(4);
    expect(shares.get("b")).toBe(3);
    expect(shares.get("c")).toBe(3);
  });

  it("breaks remainder ties by participant id", () => {
    const shares = allocateProportional(5, [
      { id: "b", weight: 1 },
      { id: "a", weight: 1 },
    ]);
    expect(shares.get("a")).toBe(3);
    expect(shares.get("b")).toBe(2);
  });

  it("returns zeros when every weight is zero", () => {
    const shares = allocateProportional(25, [
      { id: "a", weight: 0 },
      { id: "b", weight: 0 },
    ]);
    expect(shares.get("a")).toBe(0);
    expect(shares.get("b")).toBe(0);
  });
});
