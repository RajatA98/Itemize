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

  it("does not count a wrong fee, discount, service charge, or auto-grat as fully correct", () => {
    const truth = sample({
      discounts: [{ label: "Happy hour", amountCents: 100, unsure: false }],
      fees: [{ label: "Card fee", amountCents: 50, unsure: false }],
      serviceCharges: [{ label: "Service", amountCents: 200, unsure: false }],
      autoGratuity: { label: "Auto grat", amountCents: 300, unsure: false },
      printedTotalCents: 890,
    });
    const wrongFee = sample({
      discounts: [{ label: "Happy hour", amountCents: 100, unsure: false }],
      fees: [{ label: "Card fee", amountCents: 75, unsure: false }],
      serviceCharges: [{ label: "Service", amountCents: 200, unsure: false }],
      autoGratuity: { label: "Auto grat", amountCents: 300, unsure: false },
      printedTotalCents: 890,
    });
    const score = scoreReceipt({
      truth,
      first: wrongFee,
      second: wrongFee,
    });
    expect(score.fullyCorrect).toBe(false);
  });

  it("treats fee, discount, service charge, and auto-grat differences as run disagreement", () => {
    const first = sample({
      fees: [{ label: "Card fee", amountCents: 50, unsure: false }],
      printedTotalCents: 490,
    });
    const second = sample({
      fees: [{ label: "Card fee", amountCents: 80, unsure: false }],
      printedTotalCents: 490,
    });
    const score = scoreReceipt({
      truth: first,
      first,
      second,
    });
    expect(score.runsAgree).toBe(false);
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

  const two = () =>
    sample({
      items: [
        { name: "Pulled Pork Sand", quantity: 1, lineTotalCents: 850, unsure: false },
        { name: "Fountain Soda", quantity: 2, lineTotalCents: 450, unsure: false },
      ],
      subtotalCents: 1300,
      printedTotalCents: 1340,
    });
  const score = (truth: ReceiptReadOutput, read: ReceiptReadOutput) =>
    scoreReceipt({ truth, first: read, second: read });

  it("ignores extra $0.00 lines, letter case and line order", () => {
    const read = two();
    read.items = [
      { name: "FOUNTAIN SODA", quantity: 2, lineTotalCents: 450, unsure: false },
      { name: "*Reg", quantity: 1, lineTotalCents: 0, unsure: false },
      { name: "Pulled Pork Sand.", quantity: 1, lineTotalCents: 850, unsure: false },
    ];
    const result = score(two(), read);
    expect(result.fullyCorrect).toBe(true);
    expect(result.wrongLines).toBe(0);
    expect(result.missingOrInventedLines).toBe(0);
  });

  it("counts prices swapped between items as silent mistakes", () => {
    const read = two();
    read.items = [
      { name: "Pulled Pork Sand", quantity: 1, lineTotalCents: 450, unsure: false },
      { name: "Fountain Soda", quantity: 2, lineTotalCents: 850, unsure: false },
    ];
    const result = score(two(), read);
    expect(result.wrongLines).toBe(2);
    expect(result.wrongButPassedChecks).toBe(true);
  });

  it("counts a wrong quantity as a silent mistake", () => {
    const read = two();
    read.items[1].quantity = 1;
    const result = score(two(), read);
    expect(result.wrongLines).toBe(1);
    expect(result.wrongButPassedChecks).toBe(true);
  });

  it("counts one missing and one invented line separately", () => {
    const read = two();
    read.items[1] = { name: "Cheesecake", quantity: 1, lineTotalCents: 450, unsure: false };
    expect(score(two(), read).missingOrInventedLines).toBe(2);
  });

  it("does not care whether a mandatory charge is called service or gratuity", () => {
    const truth = sample({
      serviceCharges: [{ label: "Service Charge (18%)", amountCents: 72, unsure: false }],
      printedTotalCents: 512,
    });
    const read = sample({
      autoGratuity: { label: "Service", amountCents: 72, unsure: false },
      printedTotalCents: 512,
    });
    expect(score(truth, read).fullyCorrect).toBe(true);
  });

  it("does not forgive an invented total", () => {
    const truth = sample({ printedTotalCents: null });
    expect(score(truth, sample()).wrongButPassedChecks).toBe(true);
  });
});
