export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type BillStatus = "draft" | "shared";
export type TipType = "percent" | "cents";
export type ItemKind = "item" | "discount";
export type ChargeKind = "tax" | "fee" | "service_charge" | "auto_grat" | "discount";
export type ChargeAppliesTo = "all" | "food" | "liquor" | "item";
export type TaxCategory = "food" | "liquor" | "other";

export interface BillRow {
  id: string;
  slug: string;
  status: BillStatus;
  subtotal_cents: number;
  tip_type: TipType;
  tip_value: number;
  printed_total_cents: number | null;
  auto_grat_cents: number;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ParticipantRow {
  id: string;
  bill_id: string;
  name: string;
  is_payer: boolean;
  added_by_payer: boolean;
  removed_at: string | null;
  created_at: string;
}

export interface ItemRow {
  id: string;
  bill_id: string;
  position: number;
  name: string;
  quantity: number;
  line_total_cents: number;
  kind: ItemKind;
  tax_category: TaxCategory | null;
  parent_item_id: string | null;
  unsure: boolean;
  confirmed_by_payer: boolean;
  created_at: string;
}

export interface ChargeRow {
  id: string;
  bill_id: string;
  kind: ChargeKind;
  label: string;
  amount_cents: number;
  applies_to: ChargeAppliesTo;
  applies_to_item_id: string | null;
  unsure: boolean;
  created_at: string;
}

export interface ClaimRow {
  item_id: string;
  participant_id: string;
  created_at: string;
}

export interface CoverRow {
  bill_id: string;
  coverer_id: string;
  covered_id: string;
  created_at: string;
}

export interface BillEventRow {
  id: string;
  bill_id: string;
  actor_participant_id: string | null;
  type: string;
  payload: Json;
  created_at: string;
}

export interface GetBillResult {
  bill: BillRow;
  participants: ParticipantRow[];
  items: ItemRow[];
  charges: ChargeRow[];
  claims: ClaimRow[];
  covers: CoverRow[];
  events: BillEventRow[];
}

export interface CreateBillItemInput {
  name: string;
  quantity?: number;
  line_total_cents: number;
  kind?: ItemKind;
  tax_category?: TaxCategory | null;
  unsure?: boolean;
  confirmed_by_payer?: boolean;
  position?: number;
}

export interface CreateBillChargeInput {
  kind: ChargeKind;
  label: string;
  amount_cents: number;
  applies_to?: ChargeAppliesTo;
  applies_to_item_id?: string | null;
  unsure?: boolean;
}

export interface CreateBillInput {
  payerName: string;
  subtotalCents: number;
  tipType?: TipType;
  tipValue?: number;
  printedTotalCents?: number | null;
  autoGratCents?: number;
  items?: CreateBillItemInput[];
  charges?: CreateBillChargeInput[];
}

export interface CreateBillResult {
  slug: string;
  payer_token: string;
  bill_id: string;
  payer_participant_id: string;
}

export interface JoinBillResult {
  participant_id: string;
  participant_token: string;
}

export interface ScanQuotaResult {
  allowed: boolean;
  reason?: "ip_hourly_limit" | "daily_cap";
  ip_count?: number;
  global_count?: number;
}

export interface Database {
  public: {
    Tables: {
      bills: { Row: BillRow };
      participants: { Row: ParticipantRow };
      items: { Row: ItemRow };
      charges: { Row: ChargeRow };
      item_claims: { Row: ClaimRow };
      covers: { Row: CoverRow };
      bill_events: { Row: BillEventRow };
      scan_usage: { Row: { day: string; scope: string; count: number } };
    };
    Functions: {
      create_bill: {
        Args: {
          p_payer_name: string;
          p_subtotal_cents: number;
          p_tip_type?: string;
          p_tip_value?: number;
          p_printed_total_cents?: number | null;
          p_auto_grat_cents?: number;
          p_items?: Json;
          p_charges?: Json;
        };
        Returns: CreateBillResult;
      };
      get_bill: { Args: { p_slug: string }; Returns: GetBillResult };
      join_bill: { Args: { p_slug: string; p_name: string }; Returns: JoinBillResult };
      add_participant: {
        Args: { p_slug: string; p_payer_token: string; p_name: string };
        Returns: { participant_id: string };
      };
      remove_participant: {
        Args: { p_slug: string; p_payer_token: string; p_participant_id: string };
        Returns: { removed: boolean; participant_id: string };
      };
      edit_items: {
        Args: { p_slug: string; p_payer_token: string; p_items: Json };
        Returns: GetBillResult;
      };
      edit_charges: {
        Args: { p_slug: string; p_payer_token: string; p_charges: Json };
        Returns: GetBillResult;
      };
      set_tip: {
        Args: {
          p_slug: string;
          p_payer_token: string;
          p_tip_type: string;
          p_tip_value: number;
        };
        Returns: GetBillResult;
      };
      share_bill: {
        Args: { p_slug: string; p_payer_token: string };
        Returns: GetBillResult;
      };
      claim_item: {
        Args: {
          p_slug: string;
          p_item_id: string;
          p_participant_id?: string | null;
          p_participant_token?: string | null;
          p_payer_token?: string | null;
        };
        Returns: GetBillResult;
      };
      leave_item: {
        Args: {
          p_slug: string;
          p_item_id: string;
          p_participant_id?: string | null;
          p_participant_token?: string | null;
          p_payer_token?: string | null;
        };
        Returns: GetBillResult;
      };
      cover_participant: {
        Args: {
          p_slug: string;
          p_covered_id: string;
          p_coverer_id?: string | null;
          p_participant_token?: string | null;
          p_payer_token?: string | null;
        };
        Returns: GetBillResult;
      };
      uncover_participant: {
        Args: {
          p_slug: string;
          p_covered_id: string;
          p_coverer_id?: string | null;
          p_participant_token?: string | null;
          p_payer_token?: string | null;
        };
        Returns: GetBillResult;
      };
      expand_item: {
        Args: {
          p_slug: string;
          p_item_id: string;
          p_participant_token?: string | null;
          p_payer_token?: string | null;
        };
        Returns: GetBillResult;
      };
      consume_scan_quota: {
        Args: {
          p_ip_hash: string;
          p_hourly_limit: number;
          p_daily_cap: number;
        };
        Returns: ScanQuotaResult;
      };
      cleanup_scan_usage: { Args: Record<string, never>; Returns: number };
    };
  };
}
