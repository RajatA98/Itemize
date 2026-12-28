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

function chargeFingerprint(
  charges: ReceiptReadOutput["fees"],
): Array<[string, number | null]> {
  return charges.map((charge) => [charge.label, charge.amountCents]);
}

function amountsOf(charges: ReceiptReadOutput["fees"]): string {
  return charges
    .map((charge) => charge.amountCents)
    .filter((amount) => amount !== 0)
    .sort((a, b) => (a ?? -1) - (b ?? -1))
    .join(",");
}

/** Fees, service charges and gratuity split the same way, so the bucket is not scored. */
function mandatoryCharges(receipt: ReceiptReadOutput): ReceiptReadOutput["fees"] {
  return [
    ...receipt.fees,
    ...receipt.serviceCharges,
    ...(receipt.autoGratuity ? [receipt.autoGratuity] : []),
  ];
}

function plainName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** A diner would recognise it: same name, extra detail, or a few misread letters. */
function namesMatch(a: string, b: string): boolean {
  const left = plainName(a);
  const right = plainName(b);
  if (left === right) return true;
  if (!left || !right) return false;
  if (` ${left} `.includes(` ${right} `) || ` ${right} `.includes(` ${left} `)) return true;
  return editDistance(left, right) <= Math.floor(Math.max(left.length, right.length) * 0.2);
}

type Item = ReceiptReadOutput["items"][number];

function compareItems(
  truth: Item[],
  actual: Item[],
): { wrongLines: number; missingOrInventedLines: number } {
  let expected = truth.filter((item) => item.lineTotalCents !== 0);
  const unmatched = actual.filter((item) => item.lineTotalCents !== 0);
  const take = (matches: (expected: Item, actual: Item) => boolean): number => {
    const before = expected.length;
    expected = expected.filter((item) => {
      const index = unmatched.findIndex((other) => matches(item, other));
      if (index === -1) return true;
      unmatched.splice(index, 1);
      return false;
    });
    return before - expected.length;
  };
  const sameNumbers = (a: Item, b: Item) =>
    a.lineTotalCents === b.lineTotalCents && a.quantity === b.quantity;

  take((a, b) => sameNumbers(a, b) && plainName(a.name) === plainName(b.name));
  take((a, b) => sameNumbers(a, b) && namesMatch(a.name, b.name));
  let wrongLines = take((a, b) => plainName(a.name) === plainName(b.name));
  wrongLines += take((a, b) => namesMatch(a.name, b.name));
  return { wrongLines, missingOrInventedLines: expected.length + unmatched.length };
}

function fingerprint(receipt: ReceiptReadOutput): string {
  return JSON.stringify({
    items: receipt.items.map((item) => [item.name, item.quantity, item.lineTotalCents]),
    discounts: chargeFingerprint(receipt.discounts),
    fees: chargeFingerprint(receipt.fees),
    serviceCharges: chargeFingerprint(receipt.serviceCharges),
    taxes: chargeFingerprint(receipt.taxes),
    subtotalCents: receipt.subtotalCents,
    printedTipCents: receipt.printedTipCents,
    printedTotalCents: receipt.printedTotalCents,
    autoGratuity: receipt.autoGratuity
      ? [receipt.autoGratuity.label, receipt.autoGratuity.amountCents]
      : null,
  });
}

export function scoreReceipt(input: {
  truth: ReceiptReadOutput;
  first: ReceiptReadOutput;
  second: ReceiptReadOutput;
}): ReceiptScore {
  const { truth, first, second } = input;
  const { wrongLines, missingOrInventedLines } = compareItems(truth.items, first.items);
  const itemsSum = truth.items.reduce((sum, item) => sum + (item.lineTotalCents ?? 0), 0);
  const subtotalMatches =
    truth.subtotalCents === first.subtotalCents ||
    // No subtotal is printed, and the reader filled in the exact sum of the items.
    (truth.subtotalCents === null && first.subtotalCents === itemsSum);
  const amountsMatch =
    subtotalMatches &&
    truth.printedTotalCents === first.printedTotalCents &&
    (truth.printedTipCents ?? 0) === (first.printedTipCents ?? 0) &&
    amountsOf(truth.taxes) === amountsOf(first.taxes) &&
    amountsOf(truth.discounts) === amountsOf(first.discounts) &&
    amountsOf(mandatoryCharges(truth)) === amountsOf(mandatoryCharges(first));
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
