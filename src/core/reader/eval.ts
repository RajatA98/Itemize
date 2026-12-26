import { checkAddUp } from "./addup";
import type { ReceiptReadOutput } from "./contract";

export interface ReceiptScore {
  fullyCorrect: boolean;
  wrongLines: number;
  missingOrInventedLines: number;
  asked: boolean;
  wrongButPassedChecks: boolean;
  runsAgree: boolean;
}

export interface EvalSummary {
  receiptCount: number;
  fullyCorrect: number;
  asked: number;
  wrongButPassedChecks: number;
  runsDisagreed: number;
}

function fingerprint(receipt: ReceiptReadOutput): string {
  return JSON.stringify({
    items: receipt.items.map((item) => [item.name, item.quantity, item.lineTotalCents]),
    discounts: receipt.discounts.map((charge) => [charge.label, charge.amountCents]),
    fees: receipt.fees.map((charge) => [charge.label, charge.amountCents]),
    taxes: receipt.taxes.map((charge) => [charge.label, charge.amountCents]),
    subtotalCents: receipt.subtotalCents,
    printedTipCents: receipt.printedTipCents,
    printedTotalCents: receipt.printedTotalCents,
    autoGratuity: receipt.autoGratuity?.amountCents ?? null,
  });
}

export function scoreReceipt(input: {
  truth: ReceiptReadOutput;
  first: ReceiptReadOutput;
  second: ReceiptReadOutput;
}): ReceiptScore {
  const { truth, first, second } = input;
  let wrongLines = 0;
  const compared = Math.max(truth.items.length, first.items.length);
  for (let index = 0; index < compared; index += 1) {
    const expected = truth.items[index];
    const actual = first.items[index];
    if (!expected || !actual) continue;
    if (
      expected.name !== actual.name ||
      expected.quantity !== actual.quantity ||
      expected.lineTotalCents !== actual.lineTotalCents
    ) {
      wrongLines += 1;
    }
  }
  const missingOrInventedLines = Math.abs(truth.items.length - first.items.length);
  const amountsMatch =
    truth.subtotalCents === first.subtotalCents &&
    truth.printedTotalCents === first.printedTotalCents &&
    (truth.printedTipCents ?? 0) === (first.printedTipCents ?? 0) &&
    truth.taxes.reduce((sum, tax) => sum + (tax.amountCents ?? 0), 0) ===
      first.taxes.reduce((sum, tax) => sum + (tax.amountCents ?? 0), 0);
  const fullyCorrect =
    wrongLines === 0 && missingOrInventedLines === 0 && amountsMatch;
  const addUp = checkAddUp(first);
  const asked = !addUp.ok;
  return {
    fullyCorrect,
    wrongLines,
    missingOrInventedLines,
    asked,
    wrongButPassedChecks: !fullyCorrect && addUp.ok,
    runsAgree: fingerprint(first) === fingerprint(second),
  };
}

export function summarizeEval(scores: ReceiptScore[]): EvalSummary {
  return {
    receiptCount: scores.length,
    fullyCorrect: scores.filter((score) => score.fullyCorrect).length,
    asked: scores.filter((score) => score.asked).length,
    wrongButPassedChecks: scores.filter((score) => score.wrongButPassedChecks).length,
    runsDisagreed: scores.filter((score) => !score.runsAgree).length,
  };
}
