import type { Charge, Claim, Cover, LineItem, SplitInput, TipInput } from "@/core/split";
import type { ChargeRow, GetBillResult, ItemRow } from "./database.types";

function mapTip(tipType: GetBillResult["bill"]["tip_type"], tipValue: number): TipInput {
  if (tipType === "cents") {
    return { type: "cents", cents: tipValue };
  }
  return { type: "percent", percent: tipValue };
}

function mapCharge(charge: ChargeRow): Charge {
  if (charge.applies_to === "item" && charge.applies_to_item_id) {
    return {
      id: charge.id,
      kind: charge.kind,
      label: charge.label,
      amountCents: charge.amount_cents,
      appliesTo: { type: "items", itemIds: [charge.applies_to_item_id] },
    };
  }
  if (charge.applies_to === "food" || charge.applies_to === "liquor") {
    return {
      id: charge.id,
      kind: charge.kind,
      label: charge.label,
      amountCents: charge.amount_cents,
      appliesTo: { type: "category", category: charge.applies_to },
    };
  }
  return {
    id: charge.id,
    kind: charge.kind,
    label: charge.label,
    amountCents: charge.amount_cents,
    appliesTo: { type: "all" },
  };
}

function expandedParentIds(items: ItemRow[]): Set<string> {
  return new Set(
    items
      .map((item) => item.parent_item_id)
      .filter((id): id is string => typeof id === "string"),
  );
}

export function mapGetBillToSplitInput(result: GetBillResult): SplitInput {
  const activeParticipants = result.participants.filter((person) => person.removed_at === null);
  const parents = expandedParentIds(result.items);
  const claimableItems = result.items.filter((item) => !parents.has(item.id));

  const items: LineItem[] = [];
  const itemDiscounts: Charge[] = [];

  for (const item of claimableItems) {
    if (item.kind === "discount") {
      itemDiscounts.push({
        id: item.id,
        kind: "discount",
        label: item.name,
        amountCents: Math.abs(item.line_total_cents),
        appliesTo: item.parent_item_id
          ? { type: "items", itemIds: [item.parent_item_id] }
          : { type: "all" },
      });
      continue;
    }
    items.push({
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      lineTotalCents: item.line_total_cents,
      taxCategory: item.tax_category ?? undefined,
    });
  }

  const claims: Claim[] = result.claims
    .filter((claim) => claimableItems.some((item) => item.id === claim.item_id && item.kind !== "discount"))
    .map((claim) => ({
      itemId: claim.item_id,
      participantId: claim.participant_id,
    }));

  const covers: Cover[] = result.covers.map((cover) => ({
    covererId: cover.coverer_id,
    coveredId: cover.covered_id,
  }));

  return {
    participants: activeParticipants.map((person) => ({
      id: person.id,
      name: person.name,
    })),
    items,
    charges: [...result.charges.map(mapCharge), ...itemDiscounts],
    claims,
    covers,
    tip: mapTip(result.bill.tip_type, result.bill.tip_value),
    subtotalCents: result.bill.subtotal_cents,
  };
}

export function assertNoSecrets(payload: unknown): void {
  const text = JSON.stringify(payload);
  if (
    /payer_token_hash|participant_token_hash|payer_token"|participant_token"/i.test(text)
  ) {
    throw new Error("bill payload must never include tokens or token hashes");
  }
}
