import { describe, expect, it } from "vitest";
import { checkAddUp } from "./addup";
import { readManual } from "./manual";

describe("manual entry adapter (FR-8)", () => {
  it("works with zero API keys and returns contract version 1.0", () => {
    const output = readManual({
      items: [
        { name: "Tacos", quantity: 2, lineTotalCents: 1400 },
        { name: "Soda", quantity: 1, lineTotalCents: 300 },
      ],
      subtotalCents: 1700,
      taxes: [{ label: "Tax", amountCents: 140 }],
      printedTipCents: 300,
      printedTotalCents: 2140,
    });
    expect(output.contractVersion).toBe("1.0");
    expect(output.items).toHaveLength(2);
    expect(checkAddUp(output).ok).toBe(true);
  });

  it("marks missing amounts as unsure instead of inventing them", () => {
    const output = readManual({
      items: [{ name: "Mystery", quantity: 1, lineTotalCents: null }],
      subtotalCents: null,
      printedTotalCents: null,
    });
    expect(output.items[0]?.unsure).toBe(true);
    expect(output.unsureFields.length).toBeGreaterThan(0);
    expect(checkAddUp(output).ok).toBe(false);
  });
});
