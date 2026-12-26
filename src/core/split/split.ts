import { allocateEven, allocateProportional, LEFTOVER_CENT_RULE } from "./allocate";
import { assertCents } from "./cents";
import { expandLineItem } from "./expand";
import type {
  Charge,
  ExpandedUnit,
  PersonBreakdown,
  PersonChargeShare,
  PersonItemShare,
  SplitInput,
  SplitResult,
} from "./types";

export class SplitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SplitError";
  }
}

const UNCLAIMED = "__unclaimed__";

function tipCentsFromInput(subtotalCents: number, tip: SplitInput["tip"]): number {
  if (tip.type === "cents") {
    assertCents(tip.cents, "tip.cents");
    if (tip.cents < 0) {
      throw new SplitError("tip cannot be negative");
    }
    return tip.cents;
  }
  if (!Number.isFinite(tip.percent) || tip.percent < 0) {
    throw new SplitError("tip percent must be a non-negative number");
  }
  const hundredths = Math.round(tip.percent * 100);
  return Math.floor((subtotalCents * hundredths + 5000) / 10000);
}

function chargeApplies(charge: Charge, unit: ExpandedUnit): boolean {
  if (charge.appliesTo.type === "all") return true;
  if (charge.appliesTo.type === "category") {
    return unit.taxCategory === charge.appliesTo.category;
  }
  return (
    charge.appliesTo.itemIds.includes(unit.id) ||
    charge.appliesTo.itemIds.includes(unit.parentId)
  );
}

function addShare(
  target: Map<string, PersonChargeShare[]>,
  participantId: string,
  share: PersonChargeShare,
): void {
  if (share.amountCents === 0) return;
  const list = target.get(participantId) ?? [];
  list.push(share);
  target.set(participantId, list);
}

export function calculateSplit(input: SplitInput): SplitResult {
  try {
    return calculateSplitInner(input);
  } catch (error) {
    if (error instanceof SplitError) throw error;
    throw new SplitError(error instanceof Error ? error.message : "Invalid split input");
  }
}

function calculateSplitInner(input: SplitInput): SplitResult {
  assertCents(input.subtotalCents, "subtotalCents");
  if (input.participants.length === 0) {
    throw new SplitError("at least one participant is required");
  }

  const peopleById = new Map(input.participants.map((person) => [person.id, person]));
  if (peopleById.size !== input.participants.length) {
    throw new SplitError("participant ids must be unique");
  }

  for (const item of input.items) {
    assertCents(item.lineTotalCents, `item ${item.id}`);
  }
  for (const charge of input.charges) {
    assertCents(charge.amountCents, `charge ${charge.id}`);
    if (charge.amountCents < 0) {
      throw new SplitError("charge amounts must be stored as non-negative cents");
    }
  }

  const expandedItems = input.items.flatMap((item) => expandLineItem(item));
  const unitsById = new Map(expandedItems.map((unit) => [unit.id, unit]));
  const unitsByParent = new Map<string, ExpandedUnit[]>();
  for (const unit of expandedItems) {
    const list = unitsByParent.get(unit.parentId) ?? [];
    list.push(unit);
    unitsByParent.set(unit.parentId, list);
  }

  const claimersByUnit = new Map<string, Set<string>>();
  for (const unit of expandedItems) {
    claimersByUnit.set(unit.id, new Set());
  }

  for (const claim of input.claims) {
    if (!peopleById.has(claim.participantId)) {
      throw new SplitError(`unknown participant ${claim.participantId}`);
    }
    const units = unitsById.has(claim.itemId)
      ? [unitsById.get(claim.itemId)!]
      : unitsByParent.get(claim.itemId);
    if (!units) {
      throw new SplitError(`unknown item ${claim.itemId}`);
    }
    for (const unit of units) {
      claimersByUnit.get(unit.id)!.add(claim.participantId);
    }
  }

  const coveredIds = new Set(input.covers.map((cover) => cover.coveredId));
  for (const cover of input.covers) {
    if (!peopleById.has(cover.covererId) || !peopleById.has(cover.coveredId)) {
      throw new SplitError("cover refers to an unknown participant");
    }
    if (cover.covererId === cover.coveredId) {
      throw new SplitError("a person cannot cover themselves");
    }
    if (coveredIds.has(cover.covererId)) {
      throw new SplitError("a covered person cannot cover someone else");
    }
  }

  const itemShares = new Map<string, PersonItemShare[]>();
  const itemsCents = new Map<string, number>();
  for (const person of input.participants) {
    itemShares.set(person.id, []);
    itemsCents.set(person.id, 0);
  }

  const unclaimedItems = [];
  const unitOwnerShare = new Map<string, Map<string, number>>();

  for (const unit of expandedItems) {
    const claimers = [...(claimersByUnit.get(unit.id) ?? [])].sort((a, b) =>
      a.localeCompare(b),
    );
    if (claimers.length === 0) {
      const siblings = unitsByParent.get(unit.parentId) ?? [];
      unclaimedItems.push({
        itemId: siblings.length === 1 ? unit.parentId : unit.id,
        name: unit.name,
        lineTotalCents: unit.lineTotalCents,
      });
      unitOwnerShare.set(unit.id, new Map([[UNCLAIMED, unit.lineTotalCents]]));
      continue;
    }
    const even = allocateEven(unit.lineTotalCents, claimers);
    unitOwnerShare.set(unit.id, even);
    for (const claimer of claimers) {
      const amountCents = even.get(claimer) ?? 0;
      itemShares.get(claimer)!.push({
        itemId: unit.id,
        name: unit.name,
        amountCents,
        sharedWith: claimers.filter((id) => id !== claimer),
      });
      itemsCents.set(claimer, (itemsCents.get(claimer) ?? 0) + amountCents);
    }
  }

  const discounts = new Map<string, PersonChargeShare[]>();
  const taxLines = new Map<string, PersonChargeShare[]>();
  const fees = new Map<string, PersonChargeShare[]>();
  for (const person of input.participants) {
    discounts.set(person.id, []);
    taxLines.set(person.id, []);
    fees.set(person.id, []);
  }

  const allocateCharge = (charge: Charge): Map<string, number> => {
    const weights = new Map<string, number>();
    for (const person of input.participants) {
      weights.set(person.id, 0);
    }
    weights.set(UNCLAIMED, 0);
    let applicable = 0;
    for (const unit of expandedItems) {
      if (!chargeApplies(charge, unit)) continue;
      applicable += unit.lineTotalCents;
      const owners = unitOwnerShare.get(unit.id)!;
      for (const [ownerId, amount] of owners) {
        weights.set(ownerId, (weights.get(ownerId) ?? 0) + amount);
      }
    }
    if (charge.amountCents > 0 && applicable === 0) {
      throw new SplitError(
        `charge ${charge.id} does not apply to any items; the payer must assign it`,
      );
    }
    return allocateProportional(
      charge.amountCents,
      [...weights.entries()].map(([id, weight]) => ({ id, weight })),
    );
  };

  let discountTotal = 0;
  let taxTotal = 0;
  let feeTotal = 0;
  let autoGratCents = 0;

  for (const charge of input.charges) {
    const allocated = allocateCharge(charge);
    if (charge.kind === "discount") discountTotal += charge.amountCents;
    if (charge.kind === "tax") taxTotal += charge.amountCents;
    if (charge.kind === "fee" || charge.kind === "service_charge") {
      feeTotal += charge.amountCents;
    }
    if (charge.kind === "auto_grat") {
      autoGratCents += charge.amountCents;
      feeTotal += charge.amountCents;
    }
    for (const person of input.participants) {
      const share = {
        chargeId: charge.id,
        label: charge.label,
        amountCents: allocated.get(person.id) ?? 0,
      };
      if (charge.kind === "discount") addShare(discounts, person.id, share);
      else if (charge.kind === "tax") addShare(taxLines, person.id, share);
      else addShare(fees, person.id, share);
    }
  }

  const tipCents = tipCentsFromInput(input.subtotalCents, input.tip);
  const tipWeights = input.participants.map((person) => ({
    id: person.id,
    weight: itemsCents.get(person.id) ?? 0,
  }));
  const unclaimedItemCents = unclaimedItems.reduce(
    (sum, item) => sum + item.lineTotalCents,
    0,
  );
  tipWeights.push({ id: UNCLAIMED, weight: unclaimedItemCents });
  const tipAlloc = allocateProportional(tipCents, tipWeights);

  const ownTotal = new Map<string, number>();
  const people: PersonBreakdown[] = input.participants.map((person) => {
    const personDiscounts = discounts.get(person.id) ?? [];
    const personTax = taxLines.get(person.id) ?? [];
    const personFees = fees.get(person.id) ?? [];
    const discountsCents = personDiscounts.reduce((sum, row) => sum + row.amountCents, 0);
    const taxCents = personTax.reduce((sum, row) => sum + row.amountCents, 0);
    const feesCents = personFees.reduce((sum, row) => sum + row.amountCents, 0);
    const personTip = tipAlloc.get(person.id) ?? 0;
    const total =
      (itemsCents.get(person.id) ?? 0) - discountsCents + taxCents + feesCents + personTip;
    ownTotal.set(person.id, total);
    return {
      participantId: person.id,
      name: person.name,
      items: itemShares.get(person.id) ?? [],
      discounts: personDiscounts,
      taxLines: personTax,
      fees: personFees,
      itemsCents: itemsCents.get(person.id) ?? 0,
      discountsCents,
      taxCents,
      feesCents,
      tipCents: personTip,
      covers: [],
      coveredBy: [],
      totalOwedCents: total,
    };
  });

  const byId = new Map(people.map((person) => [person.participantId, person]));
  const coverersByCovered = new Map<string, string[]>();
  for (const cover of input.covers) {
    const list = coverersByCovered.get(cover.coveredId) ?? [];
    if (!list.includes(cover.covererId)) list.push(cover.covererId);
    coverersByCovered.set(cover.coveredId, list);
  }

  for (const [coveredId, coverers] of coverersByCovered) {
    const covered = byId.get(coveredId)!;
    const share = ownTotal.get(coveredId) ?? 0;
    const even = allocateEven(share, coverers);
    covered.coveredBy = [...coverers].sort((a, b) => a.localeCompare(b));
    covered.totalOwedCents = 0;
    for (const covererId of covered.coveredBy) {
      const amountCents = even.get(covererId) ?? 0;
      const coverer = byId.get(covererId)!;
      coverer.covers.push({ participantId: coveredId, amountCents });
      coverer.totalOwedCents += amountCents;
    }
  }

  const itemsSum = expandedItems.reduce((sum, unit) => sum + unit.lineTotalCents, 0);
  const billTotalCents =
    itemsSum - discountTotal + taxTotal + feeTotal + tipCents;
  const tipPercent =
    input.subtotalCents === 0 ? 0 : (tipCents / input.subtotalCents) * 100;

  return {
    people,
    expandedItems,
    unclaimedItems,
    incomplete: unclaimedItems.length > 0,
    billTotalCents,
    tipCents,
    tipPercent,
    autoGratCents,
    autoGratPresent: autoGratCents > 0,
    leftoverCentRule: LEFTOVER_CENT_RULE,
  };
}
