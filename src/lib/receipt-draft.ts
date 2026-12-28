import { checkAddUp, type AddUpResult, type ReceiptCharge, type ReceiptReadOutput } from "@/core/reader";
import type { CreateBillChargeInput, CreateBillItemInput } from "@/lib/supabase/database.types";

export interface DraftItem {
  id: string;
  name: string;
  quantity: number | null;
  lineTotalCents: number | null;
  unsure: boolean;
  confirmed: boolean;
  taxCategory: "food" | "liquor" | "other" | null;
}

export interface DraftCharge {
  id: string;
  kind: "tax" | "fee" | "service_charge" | "auto_grat" | "discount";
  label: string;
  amountCents: number | null;
  unsure: boolean;
  confirmed: boolean;
  appliesTo: "all" | "food" | "liquor" | "item" | "unknown";
  appliesToItemId: string | null;
}

export interface ReceiptDraft {
  merchantName: string | null;
  items: DraftItem[];
  charges: DraftCharge[];
  subtotalCents: number | null;
  printedTipCents: number | null;
  printedTotalCents: number | null;
  tipType: "percent" | "cents";
  tipValue: number;
  confirmedTotal: boolean;
}

function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function chargeFromReceipt(
  kind: DraftCharge["kind"],
  charge: ReceiptCharge,
  onlyTax = false,
): DraftCharge {
  const appliesTo =
    charge.appliesTo === "food" || charge.appliesTo === "liquor" || charge.appliesTo === "all"
      ? charge.appliesTo
      : kind === "tax" && !(onlyTax && charge.appliesTo === undefined)
        ? "unknown"
        : "all";
  return {
    id: newId(kind),
    kind,
    label: charge.label,
    amountCents: charge.amountCents,
    unsure: charge.unsure || charge.amountCents === null || appliesTo === "unknown",
    confirmed: !(charge.unsure || charge.amountCents === null || appliesTo === "unknown"),
    appliesTo,
    appliesToItemId: null,
  };
}

export function emptyDraft(): ReceiptDraft {
  return {
    merchantName: null,
    items: [
      {
        id: newId("item"),
        name: "",
        quantity: 1,
        lineTotalCents: null,
        unsure: true,
        confirmed: false,
        taxCategory: null,
      },
    ],
    charges: [],
    subtotalCents: null,
    printedTipCents: null,
    printedTotalCents: null,
    tipType: "percent",
    tipValue: 0,
    confirmedTotal: false,
  };
}

export function draftFromReceipt(receipt: ReceiptReadOutput): ReceiptDraft {
  const autoGratPresent = Boolean(receipt.autoGratuity);
  const charges: DraftCharge[] = [
    ...receipt.discounts.map((charge) => chargeFromReceipt("discount", charge)),
    ...receipt.fees.map((charge) => chargeFromReceipt("fee", charge)),
    ...receipt.serviceCharges.map((charge) => chargeFromReceipt("service_charge", charge)),
    ...receipt.taxes.map((charge) => chargeFromReceipt("tax", charge, receipt.taxes.length === 1)),
  ];
  if (receipt.autoGratuity) {
    charges.push(chargeFromReceipt("auto_grat", receipt.autoGratuity));
  }

  const printedTip = receipt.printedTipCents;
  return {
    merchantName: receipt.merchantName,
    items: receipt.items.map((item) => ({
      id: newId("item"),
      name: item.name,
      quantity: item.quantity,
      lineTotalCents: item.lineTotalCents,
      unsure: item.unsure,
      confirmed: !item.unsure,
      taxCategory: null,
    })),
    charges,
    subtotalCents: receipt.subtotalCents,
    printedTipCents: printedTip,
    printedTotalCents: receipt.printedTotalCents,
    tipType: printedTip && printedTip > 0 && !autoGratPresent ? "cents" : "percent",
    tipValue: autoGratPresent ? 0 : printedTip && printedTip > 0 ? printedTip : 0,
    confirmedTotal: false,
  };
}

export function draftToReceipt(draft: ReceiptDraft): ReceiptReadOutput {
  const discounts = draft.charges.filter((charge) => charge.kind === "discount");
  const fees = draft.charges.filter((charge) => charge.kind === "fee");
  const serviceCharges = draft.charges.filter((charge) => charge.kind === "service_charge");
  const taxes = draft.charges.filter((charge) => charge.kind === "tax");
  const auto = draft.charges.find((charge) => charge.kind === "auto_grat") ?? null;

  const toCharge = (charge: DraftCharge): ReceiptCharge => ({
    label: charge.label,
    amountCents: charge.amountCents,
    unsure: !charge.confirmed && (charge.unsure || charge.amountCents === null),
    appliesTo:
      charge.appliesTo === "food" || charge.appliesTo === "liquor" || charge.appliesTo === "all"
        ? charge.appliesTo
        : "unknown",
  });

  return {
    contractVersion: "1.0",
    merchantName: draft.merchantName,
    items: draft.items.map((item) => ({
      name: item.name || "Unnamed item",
      quantity: item.quantity,
      lineTotalCents: item.lineTotalCents,
      unsure: !item.confirmed && (item.unsure || item.quantity === null || item.lineTotalCents === null),
    })),
    discounts: discounts.map(toCharge),
    fees: fees.map(toCharge),
    serviceCharges: serviceCharges.map(toCharge),
    autoGratuity: auto ? toCharge(auto) : null,
    taxes: taxes.map(toCharge),
    subtotalCents: draft.subtotalCents,
    printedTipCents: draft.printedTipCents,
    printedTotalCents: draft.printedTotalCents,
    unsureFields: [],
  };
}

export function checkDraft(draft: ReceiptDraft): AddUpResult {
  const result = checkAddUp(draftToReceipt(draft));
  if (draft.confirmedTotal && result.totalDiscrepancyCents !== 0) {
    const remainingUnsure = result.unsureLines.filter((line) => line !== "printed total");
    return {
      ...result,
      ok: remainingUnsure.length === 0 && result.subtotalDiscrepancyCents === 0,
      unsureLines: remainingUnsure,
      messages: result.messages.filter((message) => !message.includes("printed total")),
    };
  }
  const unknownTax = draft.charges.some(
    (charge) => charge.kind === "tax" && charge.appliesTo === "unknown" && !charge.confirmed,
  );
  if (unknownTax) {
    return {
      ...result,
      ok: false,
      unsureLines: [...result.unsureLines, "tax assignment"],
      messages: [...result.messages, "Assign each tax line to all, food, liquor, or a specific item."],
    };
  }
  return result;
}

export function draftToCreatePayload(draft: ReceiptDraft): {
  subtotalCents: number;
  tipType: "percent" | "cents";
  tipValue: number;
  printedTotalCents: number | null;
  autoGratCents: number;
  items: CreateBillItemInput[];
  charges: Array<CreateBillChargeInput & { applies_to_item_index?: number | null }>;
} {
  if (draft.subtotalCents === null) {
    throw new Error("subtotal is required");
  }
  const items: CreateBillItemInput[] = draft.items.map((item, position) => ({
    name: item.name || "Unnamed item",
    quantity: item.quantity ?? 1,
    line_total_cents: item.lineTotalCents ?? 0,
    kind: "item",
    tax_category: item.taxCategory,
    unsure: false,
    confirmed_by_payer: true,
    position,
  }));
  const charges = draft.charges.map((charge) => {
    const itemIndex =
      charge.appliesTo === "item" && charge.appliesToItemId
        ? draft.items.findIndex((item) => item.id === charge.appliesToItemId)
        : -1;
    return {
      kind: charge.kind,
      label: charge.label,
      amount_cents: charge.amountCents ?? 0,
      applies_to: (charge.appliesTo === "item"
        ? "item"
        : charge.appliesTo === "food" || charge.appliesTo === "liquor"
          ? charge.appliesTo
          : "all") as CreateBillChargeInput["applies_to"],
      applies_to_item_id: null,
      applies_to_item_index: itemIndex >= 0 ? itemIndex : null,
      unsure: false,
    };
  });
  const autoGratCents = draft.charges
    .filter((charge) => charge.kind === "auto_grat")
    .reduce((sum, charge) => sum + (charge.amountCents ?? 0), 0);
  return {
    subtotalCents: draft.subtotalCents,
    tipType: draft.tipType,
    tipValue: draft.tipValue,
    printedTotalCents: draft.printedTotalCents,
    autoGratCents,
    items,
    charges,
  };
}

export function autoGratPresent(draft: ReceiptDraft): boolean {
  return draft.charges.some((charge) => charge.kind === "auto_grat" && (charge.amountCents ?? 0) > 0);
}
