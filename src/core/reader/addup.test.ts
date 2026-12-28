import { describe, expect, it } from "vitest";
import { checkAddUp } from "./addup";
import type { ReceiptReadOutput } from "./contract";

function receipt(overrides: Partial<ReceiptReadOutput> = {}): ReceiptReadOutput {
  return {
    contractVersion: "1.0",
    merchantName: "Test Cafe",
    items: [
      { name: "Burger", quantity: 1, lineTotalCents: 1200, unsure: false },
      { name: "Salad", quantity: 1, lineTotalCents: 800, unsure: false },
    ],
    discounts: [],
    fees: [],
    serviceCharges: [],
    autoGratuity: null,
    taxes: [{ label: "Tax", amountCents: 160, unsure: false, appliesTo: "all" }],
    subtotalCents: 2000,
    printedTipCents: 400,
    printedTotalCents: 2560,
    unsureFields: [],
    ...overrides,
  };
}

describe("fixed-code add-up check (FR-4, FR-5, FR-6b)", () => {
  it("passes when items, tax and tip add up in whole cents", () => {
    const result = checkAddUp(receipt());
    expect(result.ok).toBe(true);
    expect(result.itemsSumCents).toBe(2000);
    expect(result.subtotalDiscrepancyCents).toBe(0);
    expect(result.totalDiscrepancyCents).toBe(0);
  });

  it("reports the exact cent gap when items do not match the subtotal", () => {
    const result = checkAddUp(
      receipt({
        items: [
          { name: "Burger", quantity: 1, lineTotalCents: 1200, unsure: false },
          { name: "Salad", quantity: 1, lineTotalCents: 700, unsure: false },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.subtotalDiscrepancyCents).toBe(-100);
    expect(result.messages.join(" ")).toMatch(/100/);
  });

  it("reports the exact cent gap when the printed total does not add up", () => {
    const result = checkAddUp(receipt({ printedTotalCents: 2500 }));
    expect(result.ok).toBe(false);
    expect(result.computedTotalCents).toBe(2560);
    expect(result.totalDiscrepancyCents).toBe(60);
  });

  it("includes discounts, fees, service charges and auto-grat in the total check", () => {
    const result = checkAddUp(
      receipt({
        discounts: [{ label: "Comp", amountCents: 200, unsure: false }],
        fees: [{ label: "Fee", amountCents: 50, unsure: false }],
        serviceCharges: [{ label: "Service", amountCents: 100, unsure: false }],
        autoGratuity: { label: "Auto grat", amountCents: 360, unsure: false },
        printedTipCents: 0,
        printedTotalCents: 2470,
      }),
    );
    expect(result.ok).toBe(true);
    expect(result.computedTotalCents).toBe(2470);
  });

  it("flags unsure lines and never uses a model confidence score", () => {
    const result = checkAddUp(
      receipt({
        items: [
          { name: "Burger", quantity: 1, lineTotalCents: 1200, unsure: true },
          { name: "Salad", quantity: 1, lineTotalCents: 800, unsure: false },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.unsureLines).toContain("Burger");
    expect(JSON.stringify(result)).not.toMatch(/confidence/i);
  });

  it("fails when a required amount is missing instead of guessing", () => {
    const result = checkAddUp(receipt({ printedTotalCents: null }));
    expect(result.ok).toBe(false);
    expect(result.unsureLines.length).toBeGreaterThan(0);
  });

  it("accepts a printed subtotal that already has the discount taken off", () => {
    const result = checkAddUp(
      receipt({
        discounts: [{ label: "10%", amountCents: 200, unsure: false }],
        serviceCharges: [{ label: "Service 18%", amountCents: 324, unsure: false }],
        subtotalCents: 1800,
        printedTipCents: null,
        printedTotalCents: 2284,
      }),
    );
    expect(result.ok).toBe(true);
    expect(result.computedTotalCents).toBe(2284);
    expect(result.includedInSubtotal).toEqual(["discounts"]);
  });

  it("accepts a printed subtotal that already includes the gratuity", () => {
    const result = checkAddUp(
      receipt({
        autoGratuity: { label: "Gratuity", amountCents: 300, unsure: false },
        subtotalCents: 2300,
        printedTipCents: null,
        printedTotalCents: 2460,
      }),
    );
    expect(result.ok).toBe(true);
    expect(result.includedInSubtotal).toEqual(["autoGratuity"]);
  });

  it("does not excuse a subtotal gap unless the printed total also adds up", () => {
    const result = checkAddUp(
      receipt({
        discounts: [{ label: "10%", amountCents: 200, unsure: false }],
        subtotalCents: 1800,
        printedTipCents: null,
        printedTotalCents: 1961,
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.includedInSubtotal).toEqual([]);
  });

  it("still flags an unsure line when the subtotal already includes a discount", () => {
    const result = checkAddUp(
      receipt({
        discounts: [{ label: "10%", amountCents: 200, unsure: true }],
        subtotalCents: 1800,
        printedTipCents: null,
        printedTotalCents: 1960,
      }),
    );
    expect(result.ok).toBe(false);
  });
});
