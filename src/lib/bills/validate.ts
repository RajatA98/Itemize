import type { CreateBillChargeInput, CreateBillItemInput } from "@/lib/supabase/database.types";

export interface CreateBillPayload {
  passcode: string;
  payerName: string;
  subtotalCents: number;
  tipType: "percent" | "cents";
  tipValue: number;
  printedTotalCents: number | null;
  autoGratCents: number;
  items: Array<CreateBillItemInput & { applies_to_item_index?: number }>;
  charges: Array<CreateBillChargeInput & { applies_to_item_index?: number | null }>;
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function parseCreateBillPayload(raw: unknown): CreateBillPayload | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "invalid_json" };
  const body = raw as Record<string, unknown>;
  if (typeof body.passcode !== "string") return { error: "invalid_passcode" };
  if (typeof body.payerName !== "string" || body.payerName.trim() === "") {
    return { error: "payer_name_required" };
  }
  if (!isNonNegInt(body.subtotalCents)) return { error: "invalid_cents" };
  const tipType = body.tipType === "cents" ? "cents" : body.tipType === "percent" ? "percent" : null;
  if (!tipType) return { error: "invalid_tip" };
  if (!isNonNegInt(body.tipValue)) return { error: "invalid_cents" };
  if (body.printedTotalCents !== null && body.printedTotalCents !== undefined && !isNonNegInt(body.printedTotalCents)) {
    return { error: "invalid_cents" };
  }
  if (!isNonNegInt(body.autoGratCents ?? 0)) return { error: "invalid_cents" };
  if (!Array.isArray(body.items) || body.items.length === 0) return { error: "items_required" };

  const items: CreateBillPayload["items"] = [];
  for (const item of body.items) {
    if (!item || typeof item !== "object") return { error: "invalid_item" };
    const row = item as Record<string, unknown>;
    if (typeof row.name !== "string") return { error: "invalid_item" };
    if (!isNonNegInt(row.line_total_cents) && !(typeof row.line_total_cents === "number" && Number.isInteger(row.line_total_cents))) {
      return { error: "invalid_cents" };
    }
    if (typeof row.line_total_cents !== "number" || !Number.isInteger(row.line_total_cents)) {
      return { error: "invalid_cents" };
    }
    const quantity = row.quantity === undefined ? 1 : row.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1) {
      return { error: "invalid_item" };
    }
    items.push({
      name: row.name,
      quantity,
      line_total_cents: row.line_total_cents,
      kind: row.kind === "discount" ? "discount" : "item",
      tax_category:
        row.tax_category === "food" || row.tax_category === "liquor" || row.tax_category === "other"
          ? row.tax_category
          : null,
      unsure: false,
      confirmed_by_payer: true,
      position: typeof row.position === "number" ? row.position : items.length,
    });
  }

  const charges: CreateBillPayload["charges"] = [];
  if (body.charges !== undefined) {
    if (!Array.isArray(body.charges)) return { error: "invalid_charge" };
    for (const charge of body.charges) {
      if (!charge || typeof charge !== "object") return { error: "invalid_charge" };
      const row = charge as Record<string, unknown>;
      if (
        row.kind !== "tax" &&
        row.kind !== "fee" &&
        row.kind !== "service_charge" &&
        row.kind !== "auto_grat" &&
        row.kind !== "discount"
      ) {
        return { error: "invalid_charge" };
      }
      if (typeof row.amount_cents !== "number" || !Number.isInteger(row.amount_cents) || row.amount_cents < 0) {
        return { error: "invalid_cents" };
      }
      charges.push({
        kind: row.kind,
        label: typeof row.label === "string" ? row.label : "Charge",
        amount_cents: row.amount_cents,
        applies_to:
          row.applies_to === "food" || row.applies_to === "liquor" || row.applies_to === "item"
            ? row.applies_to
            : "all",
        applies_to_item_id: typeof row.applies_to_item_id === "string" ? row.applies_to_item_id : null,
        applies_to_item_index:
          typeof row.applies_to_item_index === "number" ? row.applies_to_item_index : null,
        unsure: false,
      });
    }
  }

  return {
    passcode: body.passcode,
    payerName: body.payerName.trim(),
    subtotalCents: body.subtotalCents,
    tipType,
    tipValue: body.tipValue,
    printedTotalCents:
      body.printedTotalCents === undefined || body.printedTotalCents === null
        ? null
        : (body.printedTotalCents as number),
    autoGratCents: (body.autoGratCents as number | undefined) ?? 0,
    items,
    charges,
  };
}
