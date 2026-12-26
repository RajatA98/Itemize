import { describe, expect, it } from "vitest";
import type { BillEventRow, ParticipantRow } from "@/lib/supabase/database.types";
import { formatBillEvent } from "./history";

const people: ParticipantRow[] = [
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
];

function event(type: string, payload: BillEventRow["payload"], actor = "guest"): BillEventRow {
  return {
    id: "e1",
    bill_id: "bill-1",
    actor_participant_id: actor,
    type,
    payload,
    created_at: "2026-12-26T01:02:03Z",
  };
}

describe("human-readable bill history (FR-34)", () => {
  it("describes joins, claims, covers, and payer edits", () => {
    expect(formatBillEvent(event("participant_joined", { name: "Sam" }), people)).toMatch(/Sam joined/);
    expect(
      formatBillEvent(event("item_claimed", { item_id: "beer", participant_id: "guest" }), people, {
        beer: "Beer",
      }),
    ).toMatch(/Sam claimed Beer/);
    expect(
      formatBillEvent(
        event("participant_covered", { coverer_id: "payer", covered_id: "guest" }, "payer"),
        people,
      ),
    ).toMatch(/Rajat covered Sam/);
    expect(formatBillEvent(event("tip_set", { tip_type: "percent", tip_value: 18 }, "payer"), people)).toMatch(
      /18%/,
    );
  });
});
