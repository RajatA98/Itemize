import { assertCents } from "./cents";
import type { ExpandedUnit, LineItem } from "./types";

export function expandLineItem(item: LineItem): ExpandedUnit[] {
  assertCents(item.lineTotalCents, "lineTotalCents");
  if (!Number.isInteger(item.quantity) || item.quantity < 1) {
    throw new Error("quantity must be a whole number of at least 1");
  }
  const sign = item.lineTotalCents < 0 ? -1 : 1;
  const abs = Math.abs(item.lineTotalCents);
  const base = Math.floor(abs / item.quantity);
  let leftover = abs - base * item.quantity;
  const units: ExpandedUnit[] = [];
  for (let unitIndex = 0; unitIndex < item.quantity; unitIndex += 1) {
    const extra = leftover > 0 ? 1 : 0;
    leftover -= extra;
    units.push({
      id: `${item.id}:${unitIndex}`,
      parentId: item.id,
      name: item.name,
      quantity: 1,
      unitIndex,
      lineTotalCents: sign * (base + extra),
      taxCategory: item.taxCategory,
    });
  }
  return units;
}
