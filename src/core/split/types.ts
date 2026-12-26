export type ChargeKind = "tax" | "fee" | "service_charge" | "auto_grat" | "discount";

export type AppliesTo =
  | { type: "all" }
  | { type: "category"; category: string }
  | { type: "items"; itemIds: string[] };

export interface Participant {
  id: string;
  name: string;
}

export interface LineItem {
  id: string;
  name: string;
  quantity: number;
  lineTotalCents: number;
  taxCategory?: string;
}

export interface Charge {
  id: string;
  kind: ChargeKind;
  label: string;
  amountCents: number;
  appliesTo: AppliesTo;
}

export interface Claim {
  itemId: string;
  participantId: string;
}

export interface Cover {
  covererId: string;
  coveredId: string;
}

export type TipInput =
  | { type: "percent"; percent: number }
  | { type: "cents"; cents: number };

export interface SplitInput {
  participants: Participant[];
  items: LineItem[];
  charges: Charge[];
  claims: Claim[];
  covers: Cover[];
  tip: TipInput;
  subtotalCents: number;
}

export interface ExpandedUnit {
  id: string;
  parentId: string;
  name: string;
  quantity: 1;
  unitIndex: number;
  lineTotalCents: number;
  taxCategory?: string;
}

export interface PersonItemShare {
  itemId: string;
  name: string;
  amountCents: number;
  sharedWith: string[];
}

export interface PersonChargeShare {
  chargeId: string;
  label: string;
  amountCents: number;
}

export interface PersonCoverShare {
  participantId: string;
  amountCents: number;
}

export interface PersonBreakdown {
  participantId: string;
  name: string;
  items: PersonItemShare[];
  discounts: PersonChargeShare[];
  taxLines: PersonChargeShare[];
  fees: PersonChargeShare[];
  itemsCents: number;
  discountsCents: number;
  taxCents: number;
  feesCents: number;
  tipCents: number;
  covers: PersonCoverShare[];
  coveredBy: string[];
  totalOwedCents: number;
}

export interface UnclaimedItem {
  itemId: string;
  name: string;
  lineTotalCents: number;
}

export interface SplitResult {
  people: PersonBreakdown[];
  expandedItems: ExpandedUnit[];
  unclaimedItems: UnclaimedItem[];
  incomplete: boolean;
  billTotalCents: number;
  tipCents: number;
  tipPercent: number;
  autoGratCents: number;
  autoGratPresent: boolean;
  leftoverCentRule: string;
}
