export const CONTRACT_VERSION = "1.0" as const;

export type ContractVersion = typeof CONTRACT_VERSION;

export type ReceiptImageMimeType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif";

export interface ReceiptImage {
  mimeType: ReceiptImageMimeType;
  bytes: Uint8Array;
}

export interface ReceiptReadInput {
  contractVersion: ContractVersion;
  images: ReceiptImage[];
}

export interface ReceiptLineItem {
  name: string;
  quantity: number | null;
  lineTotalCents: number | null;
  unsure: boolean;
}

export interface ReceiptCharge {
  label: string;
  amountCents: number | null;
  unsure: boolean;
  appliesTo?: "all" | "food" | "liquor" | "unknown";
}

export interface ReceiptReadOutput {
  contractVersion: ContractVersion;
  merchantName: string | null;
  items: ReceiptLineItem[];
  discounts: ReceiptCharge[];
  fees: ReceiptCharge[];
  serviceCharges: ReceiptCharge[];
  autoGratuity: ReceiptCharge | null;
  taxes: ReceiptCharge[];
  subtotalCents: number | null;
  printedTipCents: number | null;
  printedTotalCents: number | null;
  unsureFields: string[];
}

export type ReaderProvider = "manual" | "gemini" | "anthropic" | "openai";

export interface ReceiptReader {
  provider: ReaderProvider;
  read(input: ReceiptReadInput): Promise<ReceiptReadOutput>;
}

export const RECEIPT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "merchantName",
    "items",
    "discounts",
    "fees",
    "serviceCharges",
    "autoGratuity",
    "taxes",
    "subtotalCents",
    "printedTipCents",
    "printedTotalCents",
    "unsureFields",
  ],
  properties: {
    merchantName: { type: ["string", "null"] },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "quantity", "lineTotalCents", "unsure"],
        properties: {
          name: { type: "string" },
          quantity: { type: ["integer", "null"] },
          lineTotalCents: { type: ["integer", "null"] },
          unsure: { type: "boolean" },
        },
      },
    },
    discounts: { $ref: "#/$defs/charges" },
    fees: { $ref: "#/$defs/charges" },
    serviceCharges: { $ref: "#/$defs/charges" },
    autoGratuity: {
      anyOf: [{ $ref: "#/$defs/charge" }, { type: "null" }],
    },
    taxes: { $ref: "#/$defs/charges" },
    subtotalCents: { type: ["integer", "null"] },
    printedTipCents: { type: ["integer", "null"] },
    printedTotalCents: { type: ["integer", "null"] },
    unsureFields: { type: "array", items: { type: "string" } },
  },
  $defs: {
    charge: {
      type: "object",
      additionalProperties: false,
      required: ["label", "amountCents", "unsure"],
      properties: {
        label: { type: "string" },
        amountCents: { type: ["integer", "null"] },
        unsure: { type: "boolean" },
        appliesTo: {
          type: "string",
          enum: ["all", "food", "liquor", "unknown"],
        },
      },
    },
    charges: {
      type: "array",
      items: { $ref: "#/$defs/charge" },
    },
  },
} as const;

export const READER_PROMPT = `Read this restaurant receipt. Return JSON only.
Amounts must be integer cents, never dollars.
Extract every line item with name, quantity and line total.
Extract discounts, fees, service charges, automatic gratuity, each tax line, printed tip and printed total separately.
If a value is unreadable, set it to null and mark unsure true. Never guess, drop or invent a line.
Do not include confidence scores.`;
