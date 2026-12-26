import { describe, expect, it } from "vitest";
import type { ReceiptReadOutput } from "@/core/reader";
import { mergeReceiptReads } from "./receipt-merge";

function receipt(overrides: Partial<ReceiptReadOutput> = {}): ReceiptReadOutput {
  return {
    contractVersion: "1.0",
    merchantName: null,
    items: [],
    discounts: [],
    fees: [],
    serviceCharges: [],
    autoGratuity: null,
    taxes: [],
    subtotalCents: null,
    printedTipCents: null,
    printedTotalCents: null,
    unsureFields: [],
    ...overrides,
  };
}

describe("multi-photo receipt merge", () => {
  it("concatenates line items and keeps totals from the photo that printed them", () => {
    const merged = mergeReceiptReads([
      receipt({
        items: [{ name: "Burger", quantity: 1, lineTotalCents: 1200, unsure: false }],
      }),
      receipt({
        items: [{ name: "Salad", quantity: 1, lineTotalCents: 800, unsure: false }],
        taxes: [{ label: "Tax", amountCents: 160, unsure: false, appliesTo: "all" }],
        subtotalCents: 2000,
        printedTotalCents: 2160,
      }),
    ]);
    expect(merged.items.map((item) => item.name)).toEqual(["Burger", "Salad"]);
    expect(merged.subtotalCents).toBe(2000);
    expect(merged.printedTotalCents).toBe(2160);
    expect(merged.taxes).toHaveLength(1);
  });

  it("marks disagreeing totals as unsure instead of guessing", () => {
    const merged = mergeReceiptReads([
      receipt({ printedTotalCents: 1000, subtotalCents: 1000 }),
      receipt({ printedTotalCents: 1200, subtotalCents: 1000 }),
    ]);
    expect(merged.printedTotalCents).toBe(1200);
    expect(merged.unsureFields).toContain("printedTotalCents");
  });
});
