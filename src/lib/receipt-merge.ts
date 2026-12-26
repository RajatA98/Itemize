import type { ReceiptCharge, ReceiptReadOutput } from "@/core/reader";

function lastNonNull<T>(values: Array<T | null | undefined>): T | null {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index];
    if (value !== null && value !== undefined) return value;
  }
  return null;
}

function uniqueCharges(charges: ReceiptCharge[]): ReceiptCharge[] {
  const seen = new Set<string>();
  const result: ReceiptCharge[] = [];
  for (const charge of charges) {
    const key = `${charge.label}|${charge.amountCents}|${charge.appliesTo ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(charge);
  }
  return result;
}

function disagreeingField(
  values: Array<number | null>,
  field: string,
  unsure: Set<string>,
): void {
  const known = values.filter((value): value is number => value !== null);
  if (known.length > 1 && known.some((value) => value !== known[0])) {
    unsure.add(field);
  }
}

export function mergeReceiptReads(reads: ReceiptReadOutput[]): ReceiptReadOutput {
  if (reads.length === 0) {
    return {
      contractVersion: "1.0",
      merchantName: null,
      items: [],
      discounts: [],
      fees: [],
      serviceCharges: [],
      autoGratuity: null,
      taxes: [],
      subtotalCents: null,
      printedTipCents: null,
      printedTotalCents: null,
      unsureFields: ["subtotalCents", "printedTotalCents"],
    };
  }
  if (reads.length === 1) return reads[0]!;

  const unsure = new Set<string>();
  for (const read of reads) {
    for (const field of read.unsureFields) unsure.add(field);
  }
  disagreeingField(
    reads.map((read) => read.subtotalCents),
    "subtotalCents",
    unsure,
  );
  disagreeingField(
    reads.map((read) => read.printedTotalCents),
    "printedTotalCents",
    unsure,
  );
  disagreeingField(
    reads.map((read) => read.printedTipCents),
    "printedTipCents",
    unsure,
  );

  return {
    contractVersion: "1.0",
    merchantName: lastNonNull(reads.map((read) => read.merchantName)),
    items: reads.flatMap((read) => read.items),
    discounts: uniqueCharges(reads.flatMap((read) => read.discounts)),
    fees: uniqueCharges(reads.flatMap((read) => read.fees)),
    serviceCharges: uniqueCharges(reads.flatMap((read) => read.serviceCharges)),
    autoGratuity: lastNonNull(reads.map((read) => read.autoGratuity)),
    taxes: uniqueCharges(reads.flatMap((read) => read.taxes)),
    subtotalCents: lastNonNull(reads.map((read) => read.subtotalCents)),
    printedTipCents: lastNonNull(reads.map((read) => read.printedTipCents)),
    printedTotalCents: lastNonNull(reads.map((read) => read.printedTotalCents)),
    unsureFields: [...unsure],
  };
}
