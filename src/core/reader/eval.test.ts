import { describe, expect, it } from "vitest";
import { scoreReceipt, summarizeEval } from "./eval";
import type { ReceiptReadOutput } from "./contract";

function sample(overrides: Partial<ReceiptReadOutput> = {}): ReceiptReadOutput {
  return {
    contractVersion: "1.0",
    merchantName: "Synthetic",
    items: [{ name: "Tea", quantity: 1, lineTotalCents: 400, unsure: false }],
    discounts: [],
    fees: [],
    serviceCharges: [],
    autoGratuity: null,
    taxes: [{ label: "Tax", amountCents: 40, unsure: false, appliesTo: "all" }],
    subtotalCents: 400,
    printedTipCents: 0,
    printedTotalCents: 440,
    unsureFields: [],
    ...overrides,
  };
}

describe("eval harness scoring (FR-40)", () => {
  it("scores a fully correct read", () => {
    const score = scoreReceipt({
      truth: sample(),
      first: sample(),
      second: sample(),
    });
    expect(score.fullyCorrect).toBe(true);
    expect(score.wrongLines).toBe(0);
    expect(score.asked).toBe(false);
    expect(score.wrongButPassedChecks).toBe(false);
    expect(score.runsAgree).toBe(true);
  });

  it("counts a wrong line and a silent failure that still passed the add-up check", () => {
    const wrong = sample({
      items: [{ name: "Tea", quantity: 1, lineTotalCents: 500, unsure: false }],
      subtotalCents: 500,
      printedTotalCents: 540,
    });
    const score = scoreReceipt({
      truth: sample(),
      first: wrong,
      second: wrong,
    });
    expect(score.fullyCorrect).toBe(false);
    expect(score.wrongLines).toBeGreaterThan(0);
    expect(score.wrongButPassedChecks).toBe(true);
  });

  it("counts asking when the add-up check fails or a line is unsure", () => {
    const unsure = sample({
      items: [{ name: "Tea", quantity: 1, lineTotalCents: 400, unsure: true }],
    });
    const score = scoreReceipt({
      truth: sample(),
      first: unsure,
      second: unsure,
    });
    expect(score.asked).toBe(true);
  });

  it("summarizes a batch without inventing accuracy claims", () => {
    const summary = summarizeEval([
      scoreReceipt({ truth: sample(), first: sample(), second: sample() }),
      scoreReceipt({
        truth: sample(),
        first: sample({
          items: [{ name: "Tea", quantity: 1, lineTotalCents: 1, unsure: false }],
        }),
        second: sample(),
      }),
    ]);
    expect(summary.receiptCount).toBe(2);
    expect(summary.fullyCorrect).toBe(1);
    expect(summary.asked).toBeGreaterThanOrEqual(1);
  });
});
