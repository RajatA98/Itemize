import { describe, expect, it } from "vitest";
import { expandLineItem } from "./expand";

describe("multi-quantity expansion (FR-10)", () => {
  it("expands 3 × Beer $21 into three $7 units that sum to the line", () => {
    const units = expandLineItem({
      id: "beer",
      name: "Beer",
      quantity: 3,
      lineTotalCents: 2100,
    });
    expect(units).toHaveLength(3);
    expect(units.map((unit) => unit.lineTotalCents)).toEqual([700, 700, 700]);
    expect(units.reduce((sum, unit) => sum + unit.lineTotalCents, 0)).toBe(2100);
    expect(units.map((unit) => unit.id)).toEqual(["beer:0", "beer:1", "beer:2"]);
  });

  it("puts leftover cents on the earliest units so prices still sum exactly", () => {
    const units = expandLineItem({
      id: "taco",
      name: "Taco",
      quantity: 3,
      lineTotalCents: 1000,
    });
    expect(units.map((unit) => unit.lineTotalCents)).toEqual([334, 333, 333]);
    expect(units.reduce((sum, unit) => sum + unit.lineTotalCents, 0)).toBe(1000);
  });

  it("leaves a quantity of one unchanged", () => {
    const units = expandLineItem({
      id: "steak",
      name: "Steak",
      quantity: 1,
      lineTotalCents: 3200,
    });
    expect(units).toEqual([
      {
        id: "steak:0",
        parentId: "steak",
        name: "Steak",
        quantity: 1,
        unitIndex: 0,
        lineTotalCents: 3200,
      },
    ]);
  });

  it("rejects a non-integer line total", () => {
    expect(() =>
      expandLineItem({
        id: "x",
        name: "X",
        quantity: 2,
        lineTotalCents: 10.5,
      }),
    ).toThrow(/whole cents/i);
  });
});
