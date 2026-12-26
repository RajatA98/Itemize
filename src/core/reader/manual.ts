import { CONTRACT_VERSION, type ReceiptCharge, type ReceiptReadOutput } from "./contract";
import { normalizeReceiptOutput } from "./normalize";

export interface ManualChargeInput {
  label: string;
  amountCents: number | null;
  appliesTo?: ReceiptCharge["appliesTo"];
}

export interface ManualReceiptEntry {
  merchantName?: string | null;
  items: Array<{
    name: string;
    quantity: number | null;
    lineTotalCents: number | null;
  }>;
  discounts?: ManualChargeInput[];
  fees?: ManualChargeInput[];
  serviceCharges?: ManualChargeInput[];
  autoGratuity?: ManualChargeInput | null;
  taxes?: ManualChargeInput[];
  subtotalCents: number | null;
  printedTipCents?: number | null;
  printedTotalCents: number | null;
}

function markCharge(charge: ManualChargeInput): ReceiptCharge {
  return {
    label: charge.label,
    amountCents: charge.amountCents,
    unsure: charge.amountCents === null,
    appliesTo: charge.appliesTo,
  };
}

export function readManual(entry: ManualReceiptEntry): ReceiptReadOutput {
  return normalizeReceiptOutput({
    contractVersion: CONTRACT_VERSION,
    merchantName: entry.merchantName ?? null,
    items: entry.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      lineTotalCents: item.lineTotalCents,
      unsure: item.quantity === null || item.lineTotalCents === null,
    })),
    discounts: (entry.discounts ?? []).map(markCharge),
    fees: (entry.fees ?? []).map(markCharge),
    serviceCharges: (entry.serviceCharges ?? []).map(markCharge),
    autoGratuity: entry.autoGratuity ? markCharge(entry.autoGratuity) : null,
    taxes: (entry.taxes ?? []).map(markCharge),
    subtotalCents: entry.subtotalCents,
    printedTipCents: entry.printedTipCents ?? null,
    printedTotalCents: entry.printedTotalCents,
    unsureFields: [],
  });
}
