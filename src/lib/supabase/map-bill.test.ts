import { describe, expect, it } from "vitest";
import { calculateSplit } from "@/core/split";
import type { GetBillResult } from "./database.types";
import { assertNoSecrets, mapGetBillToSplitInput } from "./map-bill";

function sampleBill(overrides: Partial<GetBillResult> = {}): GetBillResult {
  return {
    bill: {
      id: "bill-1",
      slug: "abcdefghijklmnopqrstuv",
      status: "shared",
      subtotal_cents: 2100,
      tip_type: "percent",
      tip_value: 20,
      printed_total_cents: 2520,
      auto_grat_cents: 0,
      version: 3,
      created_at: "2026-12-26T00:00:00Z",
      updated_at: "2026-12-26T00:00:00Z",
    },
    participants: [
      {
        id: "payer",
        bill_id: "bill-1",
        name: "Rajat",
        is_payer: true,
        added_by_payer: false,
        removed_at: null,
        created_at: "2026-12-26T00:00:00Z",
      },
      {
        id: "guest",
        bill_id: "bill-1",
        name: "Sam",
        is_payer: false,
        added_by_payer: false,
        removed_at: null,
        created_at: "2026-12-26T00:00:01Z",
      },
    ],
    items: [
      {
        id: "beer",
        bill_id: "bill-1",
        position: 0,
        name: "Beer",
        quantity: 3,
        line_total_cents: 2100,
        kind: "item",
        tax_category: "liquor",
        parent_item_id: null,
        unsure: false,
        confirmed_by_payer: true,
        created_at: "2026-12-26T00:00:00Z",
      },
    ],
    charges: [
      {
        id: "tax-liquor",
        bill_id: "bill-1",
        kind: "tax",
        label: "Liquor tax",
        amount_cents: 210,
        applies_to: "liquor",
        applies_to_item_id: null,
        unsure: false,
        created_at: "2026-12-26T00:00:00Z",
      },
    ],
    claims: [
      { item_id: "beer", participant_id: "payer", created_at: "2026-12-26T00:00:00Z" },
      { item_id: "beer", participant_id: "guest", created_at: "2026-12-26T00:00:01Z" },
    ],
    covers: [],
    events: [],
    ...overrides,
  };
}

describe("get_bill mapper", () => {
  it("maps liquor tax onto the split calculator category contract", () => {
    const input = mapGetBillToSplitInput(sampleBill());
    expect(input.items[0]?.taxCategory).toBe("liquor");
    expect(input.charges[0]?.appliesTo).toEqual({ type: "category", category: "liquor" });
    expect(input.tip).toEqual({ type: "percent", percent: 20 });
    const split = calculateSplit(input);
    expect(split.people.reduce((sum, person) => sum + person.totalOwedCents, 0)).toBe(
      split.billTotalCents,
    );
  });

  it("uses expanded unit rows and drops the parent line from the split", () => {
    const bill = sampleBill({
      items: [
        {
          id: "beer",
          bill_id: "bill-1",
          position: 0,
          name: "Beer",
          quantity: 3,
          line_total_cents: 2100,
          kind: "item",
          tax_category: "liquor",
          parent_item_id: null,
          unsure: false,
          confirmed_by_payer: true,
          created_at: "2026-12-26T00:00:00Z",
        },
        {
          id: "beer-0",
          bill_id: "bill-1",
          position: 0,
          name: "Beer",
          quantity: 1,
          line_total_cents: 700,
          kind: "item",
          tax_category: "liquor",
          parent_item_id: "beer",
          unsure: false,
          confirmed_by_payer: true,
          created_at: "2026-12-26T00:00:02Z",
        },
        {
          id: "beer-1",
          bill_id: "bill-1",
          position: 0,
          name: "Beer",
          quantity: 1,
          line_total_cents: 700,
          kind: "item",
          tax_category: "liquor",
          parent_item_id: "beer",
          unsure: false,
          confirmed_by_payer: true,
          created_at: "2026-12-26T00:00:02Z",
        },
        {
          id: "beer-2",
          bill_id: "bill-1",
          position: 0,
          name: "Beer",
          quantity: 1,
          line_total_cents: 700,
          kind: "item",
          tax_category: "liquor",
          parent_item_id: "beer",
          unsure: false,
          confirmed_by_payer: true,
          created_at: "2026-12-26T00:00:02Z",
        },
      ],
      claims: [
        { item_id: "beer-0", participant_id: "payer", created_at: "2026-12-26T00:00:03Z" },
        { item_id: "beer-1", participant_id: "guest", created_at: "2026-12-26T00:00:03Z" },
      ],
    });
    const input = mapGetBillToSplitInput(bill);
    expect(input.items.map((item) => item.id)).toEqual(["beer-0", "beer-1", "beer-2"]);
    expect(input.claims).toHaveLength(2);
  });

  it("drops removed diners and never accepts token hashes", () => {
    const bill = sampleBill();
    bill.participants.push({
      id: "gone",
      bill_id: "bill-1",
      name: "Gone",
      is_payer: false,
      added_by_payer: true,
      removed_at: "2026-12-26T01:00:00Z",
      created_at: "2026-12-26T00:00:02Z",
    });
    const input = mapGetBillToSplitInput(bill);
    expect(input.participants.map((person) => person.id)).toEqual(["payer", "guest"]);
    expect(() => assertNoSecrets(bill)).not.toThrow();
    expect(() =>
      assertNoSecrets({ ...bill, leak: { payer_token_hash: "abc" } }),
    ).toThrow(/never include tokens/);
  });
});
