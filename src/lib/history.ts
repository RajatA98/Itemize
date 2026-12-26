import type { BillEventRow, Json, ParticipantRow } from "@/lib/supabase/database.types";
import { formatCents } from "./money";

function nameOf(people: ParticipantRow[], id: unknown): string {
  if (typeof id !== "string") return "Someone";
  return people.find((person) => person.id === id)?.name ?? "Someone";
}

function payloadRecord(payload: Json): Record<string, Json | undefined> {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return payload as Record<string, Json | undefined>;
  }
  return {};
}

export function formatBillEvent(
  event: BillEventRow,
  people: ParticipantRow[],
  itemNames: Record<string, string> = {},
): string {
  const actor = nameOf(people, event.actor_participant_id);
  const payload = payloadRecord(event.payload);
  const itemName =
    typeof payload.item_id === "string" ? (itemNames[payload.item_id] ?? "an item") : "an item";

  switch (event.type) {
    case "bill_created":
      return `${actor} created the table`;
    case "bill_shared":
      return `${actor} shared the table`;
    case "participant_joined":
      return `${typeof payload.name === "string" ? payload.name : actor} joined`;
    case "participant_added":
      return `${actor} added ${typeof payload.name === "string" ? payload.name : "a diner"}`;
    case "participant_removed":
      return `${actor} removed ${nameOf(people, payload.participant_id)}`;
    case "item_claimed":
      return `${nameOf(people, payload.participant_id)} claimed ${itemName}`;
    case "item_left":
      return `${nameOf(people, payload.participant_id)} left ${itemName}`;
    case "item_expanded":
      return `${actor} expanded ${itemName} into unit rows`;
    case "participant_covered":
      return `${nameOf(people, payload.coverer_id)} covered ${nameOf(people, payload.covered_id)}`;
    case "participant_uncovered":
      return `${nameOf(people, payload.coverer_id)} stopped covering ${nameOf(people, payload.covered_id)}`;
    case "tip_set":
      if (payload.tip_type === "percent" && typeof payload.tip_value === "number") {
        return `${actor} set the tip to ${payload.tip_value}%`;
      }
      if (typeof payload.tip_value === "number") {
        return `${actor} set the tip to ${formatCents(payload.tip_value)}`;
      }
      return `${actor} changed the tip`;
    case "items_edited":
      return `${actor} edited items`;
    case "charges_edited":
      return `${actor} edited charges`;
    default:
      return `${actor} updated the table`;
  }
}
