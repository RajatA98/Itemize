import { CONTRACT_VERSION, type ReceiptCharge, type ReceiptLineItem, type ReceiptReadOutput } from "./contract";

function asIntegerOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function asCharge(value: unknown): ReceiptCharge | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const amountCents = asIntegerOrNull(row.amountCents);
  const unsure = row.unsure === true || amountCents === null;
  return {
    label: typeof row.label === "string" ? row.label : "Charge",
    amountCents,
    unsure,
    appliesTo:
      row.appliesTo === "food" ||
      row.appliesTo === "liquor" ||
      row.appliesTo === "all" ||
      row.appliesTo === "unknown"
        ? row.appliesTo
        : undefined,
  };
}

function asCharges(value: unknown): ReceiptCharge[] {
  if (!Array.isArray(value)) return [];
  return value.map(asCharge).filter((charge): charge is ReceiptCharge => charge !== null);
}

export function normalizeReceiptOutput(raw: unknown): ReceiptReadOutput {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const items: ReceiptLineItem[] = Array.isArray(source.items)
    ? source.items.map((item) => {
        const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
        const quantity = asIntegerOrNull(row.quantity);
        const lineTotalCents = asIntegerOrNull(row.lineTotalCents);
        return {
          name: typeof row.name === "string" ? row.name : "Unnamed item",
          quantity,
          lineTotalCents,
          unsure: row.unsure === true || quantity === null || lineTotalCents === null,
        };
      })
    : [];

  const output: ReceiptReadOutput = {
    contractVersion: CONTRACT_VERSION,
    merchantName: typeof source.merchantName === "string" ? source.merchantName : null,
    items,
    discounts: asCharges(source.discounts),
    fees: asCharges(source.fees),
    serviceCharges: asCharges(source.serviceCharges),
    autoGratuity: asCharge(source.autoGratuity),
    taxes: asCharges(source.taxes),
    subtotalCents: asIntegerOrNull(source.subtotalCents),
    printedTipCents: asIntegerOrNull(source.printedTipCents),
    printedTotalCents: asIntegerOrNull(source.printedTotalCents),
    unsureFields: Array.isArray(source.unsureFields)
      ? source.unsureFields.filter((field): field is string => typeof field === "string")
      : [],
  };

  if (output.subtotalCents === null) output.unsureFields.push("subtotalCents");
  if (output.printedTotalCents === null) output.unsureFields.push("printedTotalCents");
  for (const item of output.items) {
    if (item.unsure) output.unsureFields.push(item.name);
  }
  output.unsureFields = [...new Set(output.unsureFields)];
  return output;
}

export function parseModelJson(text: string): ReceiptReadOutput {
  const trimmed = text.trim().replace(/^```json\s*/i, "").replace(/```$/i, "");
  return normalizeReceiptOutput(JSON.parse(trimmed));
}

export function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}
