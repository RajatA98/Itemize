import type { ReceiptCharge, ReceiptReadOutput } from "./contract";

export interface AddUpResult {
  ok: boolean;
  itemsSumCents: number | null;
  subtotalDiscrepancyCents: number | null;
  computedTotalCents: number | null;
  totalDiscrepancyCents: number | null;
  unsureLines: string[];
  messages: string[];
}

function sumKnown(amounts: Array<number | null>): { sum: number; missing: boolean } {
  let sum = 0;
  let missing = false;
  for (const amount of amounts) {
    if (amount === null || !Number.isInteger(amount)) {
      missing = true;
    } else {
      sum += amount;
    }
  }
  return { sum, missing };
}

function chargeAmounts(charges: ReceiptCharge[]): Array<number | null> {
  return charges.map((charge) => charge.amountCents);
}

export function checkAddUp(receipt: ReceiptReadOutput): AddUpResult {
  const messages: string[] = [];
  const unsureLines: string[] = [...receipt.unsureFields];

  for (const item of receipt.items) {
    if (item.unsure || item.lineTotalCents === null || item.quantity === null) {
      unsureLines.push(item.name);
    }
  }
  const labeledCharges: Array<[string, ReceiptCharge[]]> = [
    ["discount", receipt.discounts],
    ["fee", receipt.fees],
    ["service charge", receipt.serviceCharges],
    ["tax", receipt.taxes],
  ];
  for (const [kind, charges] of labeledCharges) {
    for (const charge of charges) {
      if (charge.unsure || charge.amountCents === null) {
        unsureLines.push(`${kind}: ${charge.label}`);
      }
    }
  }
  if (receipt.autoGratuity && (receipt.autoGratuity.unsure || receipt.autoGratuity.amountCents === null)) {
    unsureLines.push(`auto-grat: ${receipt.autoGratuity.label}`);
  }
  if (receipt.subtotalCents === null) unsureLines.push("subtotal");
  if (receipt.printedTotalCents === null) unsureLines.push("printed total");

  const itemSum = sumKnown(receipt.items.map((item) => item.lineTotalCents));
  const itemsSumCents = itemSum.missing ? null : itemSum.sum;
  let subtotalDiscrepancyCents: number | null = null;
  if (itemsSumCents !== null && receipt.subtotalCents !== null) {
    subtotalDiscrepancyCents = itemsSumCents - receipt.subtotalCents;
    if (subtotalDiscrepancyCents !== 0) {
      messages.push(
        `Line items sum to ${itemsSumCents} cents but the printed subtotal is ${receipt.subtotalCents} cents (off by ${subtotalDiscrepancyCents} cents).`,
      );
    }
  } else {
    messages.push("Cannot check items against the subtotal because an amount is missing.");
  }

  const discounts = sumKnown(chargeAmounts(receipt.discounts));
  const fees = sumKnown(chargeAmounts(receipt.fees));
  const services = sumKnown(chargeAmounts(receipt.serviceCharges));
  const taxes = sumKnown(chargeAmounts(receipt.taxes));
  const autoGrat =
    receipt.autoGratuity === null
      ? { sum: 0, missing: false }
      : sumKnown([receipt.autoGratuity.amountCents]);
  const tipCents = receipt.printedTipCents ?? 0;

  let computedTotalCents: number | null = null;
  let totalDiscrepancyCents: number | null = null;
  if (
    receipt.subtotalCents !== null &&
    receipt.printedTotalCents !== null &&
    !discounts.missing &&
    !fees.missing &&
    !services.missing &&
    !taxes.missing &&
    !autoGrat.missing
  ) {
    computedTotalCents =
      receipt.subtotalCents -
      discounts.sum +
      taxes.sum +
      fees.sum +
      services.sum +
      autoGrat.sum +
      tipCents;
    totalDiscrepancyCents = computedTotalCents - receipt.printedTotalCents;
    if (totalDiscrepancyCents !== 0) {
      messages.push(
        `Subtotal, tax, fees, discounts and tip come to ${computedTotalCents} cents but the printed total is ${receipt.printedTotalCents} cents (off by ${totalDiscrepancyCents} cents).`,
      );
    }
  } else {
    messages.push("Cannot check the printed total because an amount is missing.");
  }

  const uniqueUnsure = [...new Set(unsureLines)];
  if (uniqueUnsure.length > 0) {
    messages.push(`Unsure lines: ${uniqueUnsure.join(", ")}.`);
  }

  const ok =
    uniqueUnsure.length === 0 &&
    subtotalDiscrepancyCents === 0 &&
    totalDiscrepancyCents === 0;

  return {
    ok,
    itemsSumCents,
    subtotalDiscrepancyCents,
    computedTotalCents,
    totalDiscrepancyCents,
    unsureLines: uniqueUnsure,
    messages,
  };
}
