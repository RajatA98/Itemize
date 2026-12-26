import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { calculateSplit } from "./split";
import type { SplitInput } from "./types";

const participantArb = fc.integer({ min: 2, max: 6 }).chain((count) =>
  fc.constant(
    Array.from({ length: count }, (_, index) => ({
      id: `p${index}`,
      name: `Person ${index}`,
    })),
  ),
);

function buildBill(input: {
  participants: { id: string; name: string }[];
  itemCents: number[];
  taxCents: number;
  feeCents: number;
  discountCents: number;
  tipPercent: number;
  shareMask: number[];
}): SplitInput {
  const items = input.itemCents.map((cents, index) => ({
    id: `i${index}`,
    name: `Item ${index}`,
    quantity: 1,
    lineTotalCents: cents,
    taxCategory: index % 2 === 0 ? "food" : "liquor",
  }));
  const claims = items.flatMap((item, itemIndex) => {
    const claimers = input.participants.filter(
      (_, personIndex) => (input.shareMask[itemIndex] ?? 1) & (1 << personIndex),
    );
    const assigned = claimers.length > 0 ? claimers : [input.participants[0]!];
    return assigned.map((person) => ({
      itemId: item.id,
      participantId: person.id,
    }));
  });
  const subtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  return {
    participants: input.participants,
    items,
    claims,
    covers: [],
    subtotalCents,
    tip: { type: "percent", percent: input.tipPercent },
    charges: [
      {
        id: "food-tax",
        kind: "tax",
        label: "Food tax",
        amountCents: input.taxCents,
        appliesTo: { type: "category", category: "food" },
      },
      {
        id: "fee",
        kind: "fee",
        label: "Fee",
        amountCents: input.feeCents,
        appliesTo: { type: "all" },
      },
      {
        id: "disc",
        kind: "discount",
        label: "Discount",
        amountCents: Math.min(input.discountCents, Math.max(0, subtotalCents - 1)),
        appliesTo: { type: "all" },
      },
    ],
  };
}

describe("split calculator properties", () => {
  it("keeps sum(personTotals) === billTotalCents across randomized bills", async () => {
    await fc.assert(
      fc.property(
        participantArb,
        fc.array(fc.integer({ min: 1, max: 5000 }), { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 0, max: 800 }),
        fc.integer({ min: 0, max: 600 }),
        fc.integer({ min: 0, max: 400 }),
        fc.integer({ min: 0, max: 25 }),
        fc.array(fc.integer({ min: 1, max: 63 }), { minLength: 8, maxLength: 8 }),
        (participants, itemCents, taxCents, feeCents, discountCents, tipPercent, shareMask) => {
          const result = calculateSplit(
            buildBill({
              participants,
              itemCents,
              taxCents,
              feeCents,
              discountCents,
              tipPercent,
              shareMask,
            }),
          );
          const sum = result.people.reduce(
            (total, person) => total + person.totalOwedCents,
            0,
          );
          expect(result.incomplete).toBe(false);
          expect(sum).toBe(result.billTotalCents);
          for (const person of result.people) {
            expect(Number.isInteger(person.totalOwedCents)).toBe(true);
          }
        },
      ),
      { numRuns: 500 },
    );
  });

  it("still sums exactly when covering is applied", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 50, max: 4000 }), { minLength: 3, maxLength: 3 }),
        fc.integer({ min: 0, max: 300 }),
        (itemCents, taxCents) => {
          const result = calculateSplit({
            participants: [
              { id: "a", name: "A" },
              { id: "b", name: "B" },
              { id: "c", name: "C" },
            ],
            items: itemCents.map((cents, index) => ({
              id: `i${index}`,
              name: `Item ${index}`,
              quantity: 1,
              lineTotalCents: cents,
            })),
            claims: [
              { itemId: "i0", participantId: "a" },
              { itemId: "i1", participantId: "b" },
              { itemId: "i2", participantId: "c" },
            ],
            covers: [
              { covererId: "a", coveredId: "c" },
              { covererId: "b", coveredId: "c" },
            ],
            charges: [
              {
                id: "tax",
                kind: "tax",
                label: "Tax",
                amountCents: taxCents,
                appliesTo: { type: "all" },
              },
            ],
            tip: { type: "cents", cents: 123 },
            subtotalCents: itemCents.reduce((sum, n) => sum + n, 0),
          });
          expect(result.people.find((person) => person.participantId === "c")?.totalOwedCents).toBe(0);
          const sum = result.people.reduce(
            (total, person) => total + person.totalOwedCents,
            0,
          );
          expect(sum).toBe(result.billTotalCents);
        },
      ),
      { numRuns: 200 },
    );
  });
});
