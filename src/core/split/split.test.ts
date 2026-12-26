import { describe, expect, it } from "vitest";
import { calculateSplit, SplitError } from "./split";
import type { SplitInput } from "./types";

function bill(overrides: Partial<SplitInput> = {}): SplitInput {
  return {
    participants: [
      { id: "alex", name: "Alex" },
      { id: "blair", name: "Blair" },
    ],
    items: [
      {
        id: "burger",
        name: "Burger",
        quantity: 1,
        lineTotalCents: 1000,
        taxCategory: "food",
      },
      {
        id: "salad",
        name: "Salad",
        quantity: 1,
        lineTotalCents: 1000,
        taxCategory: "food",
      },
    ],
    charges: [],
    claims: [
      { itemId: "burger", participantId: "alex" },
      { itemId: "salad", participantId: "blair" },
    ],
    covers: [],
    tip: { type: "cents", cents: 0 },
    subtotalCents: 2000,
    ...overrides,
  };
}

function person(result: ReturnType<typeof calculateSplit>, id: string) {
  const found = result.people.find((entry) => entry.participantId === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

describe("split calculator", () => {
  it("rejects floating-point money (whole cents only)", () => {
    expect(() =>
      calculateSplit(
        bill({
          items: [
            {
              id: "burger",
              name: "Burger",
              quantity: 1,
              lineTotalCents: 10.5,
            },
          ],
        }),
      ),
    ).toThrow(SplitError);
  });

  it("splits a shared item evenly (FR-11)", () => {
    const result = calculateSplit(
      bill({
        items: [
          { id: "nachos", name: "Nachos", quantity: 1, lineTotalCents: 1000 },
        ],
        claims: [
          { itemId: "nachos", participantId: "alex" },
          { itemId: "nachos", participantId: "blair" },
        ],
        subtotalCents: 1000,
      }),
    );
    expect(person(result, "alex").itemsCents).toBe(500);
    expect(person(result, "blair").itemsCents).toBe(500);
    expect(result.billTotalCents).toBe(1000);
    expect(person(result, "alex").totalOwedCents + person(result, "blair").totalOwedCents).toBe(1000);
  });

  it("expands a multi-quantity line and lets units be claimed separately (FR-10)", () => {
    const result = calculateSplit(
      bill({
        items: [
          { id: "beer", name: "Beer", quantity: 3, lineTotalCents: 2100 },
        ],
        claims: [
          { itemId: "beer:0", participantId: "alex" },
          { itemId: "beer:1", participantId: "blair" },
          { itemId: "beer:2", participantId: "alex" },
        ],
        subtotalCents: 2100,
      }),
    );
    expect(person(result, "alex").itemsCents).toBe(1400);
    expect(person(result, "blair").itemsCents).toBe(700);
    expect(result.expandedItems).toHaveLength(3);
  });

  it("moves a covered person's full share to the coverer (FR-12)", () => {
    const result = calculateSplit(
      bill({
        charges: [
          {
            id: "tax",
            kind: "tax",
            label: "Tax",
            amountCents: 200,
            appliesTo: { type: "all" },
          },
        ],
        tip: { type: "cents", cents: 200 },
        covers: [{ covererId: "alex", coveredId: "blair" }],
      }),
    );
    expect(person(result, "blair").totalOwedCents).toBe(0);
    expect(person(result, "blair").coveredBy).toEqual(["alex"]);
    expect(person(result, "alex").covers).toEqual([
      { participantId: "blair", amountCents: 1200 },
    ]);
    expect(person(result, "alex").totalOwedCents).toBe(2400);
    expect(result.billTotalCents).toBe(2400);
  });

  it("divides a covered share evenly when several people cover one person (FR-12)", () => {
    const result = calculateSplit(
      bill({
        participants: [
          { id: "alex", name: "Alex" },
          { id: "blair", name: "Blair" },
          { id: "casey", name: "Casey" },
        ],
        items: [
          { id: "cake", name: "Cake", quantity: 1, lineTotalCents: 1000 },
        ],
        claims: [{ itemId: "cake", participantId: "casey" }],
        covers: [
          { covererId: "blair", coveredId: "casey" },
          { covererId: "alex", coveredId: "casey" },
        ],
        subtotalCents: 1000,
      }),
    );
    expect(person(result, "casey").totalOwedCents).toBe(0);
    expect(person(result, "alex").totalOwedCents).toBe(500);
    expect(person(result, "blair").totalOwedCents).toBe(500);
  });

  it("rejects a covered person covering someone else (FR-12)", () => {
    expect(() =>
      calculateSplit(
        bill({
          participants: [
            { id: "alex", name: "Alex" },
            { id: "blair", name: "Blair" },
            { id: "casey", name: "Casey" },
          ],
          items: [
            { id: "a", name: "A", quantity: 1, lineTotalCents: 500 },
            { id: "b", name: "B", quantity: 1, lineTotalCents: 500 },
            { id: "c", name: "C", quantity: 1, lineTotalCents: 500 },
          ],
          claims: [
            { itemId: "a", participantId: "alex" },
            { itemId: "b", participantId: "blair" },
            { itemId: "c", participantId: "casey" },
          ],
          covers: [
            { covererId: "alex", coveredId: "blair" },
            { covererId: "blair", coveredId: "casey" },
          ],
          subtotalCents: 1500,
        }),
      ),
    ).toThrow(/covered person cannot cover/i);
  });

  it("divides printed tax in proportion to items (FR-13)", () => {
    const result = calculateSplit(
      bill({
        items: [
          { id: "steak", name: "Steak", quantity: 1, lineTotalCents: 3000 },
          { id: "soup", name: "Soup", quantity: 1, lineTotalCents: 1000 },
        ],
        claims: [
          { itemId: "steak", participantId: "alex" },
          { itemId: "soup", participantId: "blair" },
        ],
        charges: [
          {
            id: "tax",
            kind: "tax",
            label: "Sales tax",
            amountCents: 400,
            appliesTo: { type: "all" },
          },
        ],
        subtotalCents: 4000,
      }),
    );
    expect(person(result, "alex").taxLines[0]?.amountCents).toBe(300);
    expect(person(result, "blair").taxLines[0]?.amountCents).toBe(100);
    expect(
      person(result, "alex").taxLines[0]!.amountCents +
        person(result, "blair").taxLines[0]!.amountCents,
    ).toBe(400);
  });

  it("applies separate food and liquor tax lines only to their items (FR-13a)", () => {
    const result = calculateSplit(
      bill({
        items: [
          {
            id: "pasta",
            name: "Pasta",
            quantity: 1,
            lineTotalCents: 2000,
            taxCategory: "food",
          },
          {
            id: "wine",
            name: "Wine",
            quantity: 1,
            lineTotalCents: 2000,
            taxCategory: "liquor",
          },
        ],
        claims: [
          { itemId: "pasta", participantId: "alex" },
          { itemId: "wine", participantId: "blair" },
        ],
        charges: [
          {
            id: "food-tax",
            kind: "tax",
            label: "Food tax",
            amountCents: 100,
            appliesTo: { type: "category", category: "food" },
          },
          {
            id: "liquor-tax",
            kind: "tax",
            label: "Liquor tax",
            amountCents: 300,
            appliesTo: { type: "category", category: "liquor" },
          },
        ],
        subtotalCents: 4000,
      }),
    );
    expect(person(result, "alex").taxLines).toEqual([
      { chargeId: "food-tax", label: "Food tax", amountCents: 100 },
    ]);
    expect(person(result, "blair").taxLines).toEqual([
      { chargeId: "liquor-tax", label: "Liquor tax", amountCents: 300 },
    ]);
  });

  it("divides fees, service charges and auto-grat in proportion to items (FR-14)", () => {
    const result = calculateSplit(
      bill({
        items: [
          { id: "steak", name: "Steak", quantity: 1, lineTotalCents: 3000 },
          { id: "soup", name: "Soup", quantity: 1, lineTotalCents: 1000 },
        ],
        claims: [
          { itemId: "steak", participantId: "alex" },
          { itemId: "soup", participantId: "blair" },
        ],
        charges: [
          {
            id: "fee",
            kind: "fee",
            label: "Kitchen fee",
            amountCents: 200,
            appliesTo: { type: "all" },
          },
          {
            id: "svc",
            kind: "service_charge",
            label: "Service",
            amountCents: 200,
            appliesTo: { type: "all" },
          },
          {
            id: "grat",
            kind: "auto_grat",
            label: "Auto gratuity",
            amountCents: 400,
            appliesTo: { type: "all" },
          },
        ],
        subtotalCents: 4000,
      }),
    );
    expect(person(result, "alex").feesCents).toBe(600);
    expect(person(result, "blair").feesCents).toBe(200);
  });

  it("applies a whole-bill discount in proportion to items (FR-15)", () => {
    const result = calculateSplit(
      bill({
        items: [
          { id: "steak", name: "Steak", quantity: 1, lineTotalCents: 3000 },
          { id: "soup", name: "Soup", quantity: 1, lineTotalCents: 1000 },
        ],
        claims: [
          { itemId: "steak", participantId: "alex" },
          { itemId: "soup", participantId: "blair" },
        ],
        charges: [
          {
            id: "disc",
            kind: "discount",
            label: "Happy hour",
            amountCents: 400,
            appliesTo: { type: "all" },
          },
        ],
        subtotalCents: 4000,
      }),
    );
    expect(person(result, "alex").discountsCents).toBe(300);
    expect(person(result, "blair").discountsCents).toBe(100);
    expect(result.billTotalCents).toBe(3600);
  });

  it("gives an item-level discount to whoever claimed that item (FR-15)", () => {
    const result = calculateSplit(
      bill({
        charges: [
          {
            id: "burger-off",
            kind: "discount",
            label: "Burger promo",
            amountCents: 200,
            appliesTo: { type: "items", itemIds: ["burger"] },
          },
        ],
      }),
    );
    expect(person(result, "alex").discountsCents).toBe(200);
    expect(person(result, "blair").discountsCents).toBe(0);
    expect(result.billTotalCents).toBe(1800);
  });

  it("splits a bill-wide percent tip on each person's items (FR-16)", () => {
    const result = calculateSplit(
      bill({
        tip: { type: "percent", percent: 20 },
      }),
    );
    expect(result.tipCents).toBe(400);
    expect(person(result, "alex").tipCents).toBe(200);
    expect(person(result, "blair").tipCents).toBe(200);
    expect(result.billTotalCents).toBe(2400);
  });

  it("converts a dollar tip to a share of the subtotal (FR-16)", () => {
    const result = calculateSplit(
      bill({
        items: [
          { id: "steak", name: "Steak", quantity: 1, lineTotalCents: 3000 },
          { id: "soup", name: "Soup", quantity: 1, lineTotalCents: 1000 },
        ],
        claims: [
          { itemId: "steak", participantId: "alex" },
          { itemId: "soup", participantId: "blair" },
        ],
        tip: { type: "cents", cents: 800 },
        subtotalCents: 4000,
      }),
    );
    expect(result.tipCents).toBe(800);
    expect(result.tipPercent).toBe(20);
    expect(person(result, "alex").tipCents).toBe(600);
    expect(person(result, "blair").tipCents).toBe(200);
  });

  it("reports auto-grat so extra tip can start at zero (FR-17)", () => {
    const result = calculateSplit(
      bill({
        charges: [
          {
            id: "grat",
            kind: "auto_grat",
            label: "18% gratuity",
            amountCents: 360,
            appliesTo: { type: "all" },
          },
        ],
        tip: { type: "cents", cents: 0 },
      }),
    );
    expect(result.autoGratCents).toBe(360);
    expect(result.autoGratPresent).toBe(true);
    expect(result.tipCents).toBe(0);
  });

  it("always makes per-person totals sum to the bill total (FR-18)", () => {
    const result = calculateSplit(
      bill({
        items: [
          { id: "a", name: "A", quantity: 1, lineTotalCents: 1000 },
          { id: "b", name: "B", quantity: 1, lineTotalCents: 1000 },
          { id: "c", name: "C", quantity: 1, lineTotalCents: 1000 },
        ],
        claims: [
          { itemId: "a", participantId: "alex" },
          { itemId: "b", participantId: "blair" },
          { itemId: "c", participantId: "alex" },
          { itemId: "c", participantId: "blair" },
        ],
        charges: [
          {
            id: "tax",
            kind: "tax",
            label: "Tax",
            amountCents: 101,
            appliesTo: { type: "all" },
          },
        ],
        tip: { type: "percent", percent: 18 },
        subtotalCents: 3000,
      }),
    );
    const sum = result.people.reduce((total, entry) => total + entry.totalOwedCents, 0);
    expect(sum).toBe(result.billTotalCents);
    expect(result.leftoverCentRule.length).toBeGreaterThan(20);
  });

  it("returns a full per-person breakdown (FR-19)", () => {
    const result = calculateSplit(
      bill({
        charges: [
          {
            id: "tax",
            kind: "tax",
            label: "Tax",
            amountCents: 200,
            appliesTo: { type: "all" },
          },
          {
            id: "fee",
            kind: "fee",
            label: "Fee",
            amountCents: 100,
            appliesTo: { type: "all" },
          },
          {
            id: "disc",
            kind: "discount",
            label: "Comp",
            amountCents: 100,
            appliesTo: { type: "all" },
          },
        ],
        tip: { type: "cents", cents: 200 },
        covers: [{ covererId: "alex", coveredId: "blair" }],
      }),
    );
    const alex = person(result, "alex");
    expect(alex.items.length).toBeGreaterThan(0);
    expect(alex.discounts.length).toBeGreaterThan(0);
    expect(alex.taxLines.length).toBeGreaterThan(0);
    expect(alex.fees.length).toBeGreaterThan(0);
    expect(alex.tipCents).toBeGreaterThan(0);
    expect(alex.covers.length).toBeGreaterThan(0);
    expect(alex.totalOwedCents).toBe(result.billTotalCents);
  });

  it("tracks unclaimed items and marks totals incomplete", () => {
    const result = calculateSplit(
      bill({
        claims: [{ itemId: "burger", participantId: "alex" }],
      }),
    );
    expect(result.incomplete).toBe(true);
    expect(result.unclaimedItems.map((item) => item.itemId)).toEqual(["salad"]);
    expect(result.unclaimedItems[0]?.lineTotalCents).toBe(1000);
    expect(person(result, "alex").totalOwedCents).toBe(1000);
    expect(person(result, "blair").totalOwedCents).toBe(0);
  });
});
