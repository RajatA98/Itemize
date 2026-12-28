import { describe, expect, it } from "vitest";
import type { ReceiptReadOutput } from "@/core/reader";
import { checkDraft, draftFromReceipt } from "./receipt-draft";

function receipt(taxes: ReceiptReadOutput["taxes"]): ReceiptReadOutput {
  return {
    contractVersion: "1.0",
    merchantName: "Test Cafe",
    items: [{ name: "Tea", quantity: 1, lineTotalCents: 400, unsure: false }],
    discounts: [],
    fees: [],
    serviceCharges: [],
    autoGratuity: null,
    taxes,
    subtotalCents: 400,
    printedTipCents: null,
    printedTotalCents: 400 + taxes.reduce((sum, tax) => sum + (tax.amountCents ?? 0), 0),
    unsureFields: [],
  };
}

describe("tax assignment on a scanned receipt (FR-13, FR-13a)", () => {
  it("applies a single tax line to everything without asking", () => {
    const draft = draftFromReceipt(receipt([{ label: "Tax", amountCents: 40, unsure: false }]));
    expect(draft.charges[0].appliesTo).toBe("all");
    expect(checkDraft(draft).ok).toBe(true);
  });

  it("still asks when there is more than one tax line", () => {
    const draft = draftFromReceipt(
      receipt([
        { label: "Food tax", amountCents: 30, unsure: false },
        { label: "Liquor tax", amountCents: 10, unsure: false },
      ]),
    );
    expect(checkDraft(draft).ok).toBe(false);
  });

  it("still asks when the reader says it cannot tell what a single tax covers", () => {
    const draft = draftFromReceipt(
      receipt([{ label: "Tax", amountCents: 40, unsure: false, appliesTo: "unknown" }]),
    );
    expect(checkDraft(draft).ok).toBe(false);
  });
});
