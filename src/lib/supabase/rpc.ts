import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CreateBillInput,
  CreateBillResult,
  Database,
  GetBillResult,
  JoinBillResult,
  Json,
  ScanQuotaResult,
} from "./database.types";
import { assertNoSecrets } from "./map-bill";

export class RpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RpcError";
  }
}

type Client = SupabaseClient<Database>;

async function callRpc<T>(
  client: Client,
  name: keyof Database["public"]["Functions"],
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(name, args as never);
  if (error) {
    throw new RpcError(error.message);
  }
  return data as T;
}

export async function getBill(client: Client, slug: string): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "get_bill", { p_slug: slug });
  assertNoSecrets(result);
  return result;
}

export async function joinBill(
  client: Client,
  slug: string,
  name: string,
): Promise<JoinBillResult> {
  return callRpc<JoinBillResult>(client, "join_bill", { p_slug: slug, p_name: name });
}

export async function addParticipant(
  client: Client,
  slug: string,
  payerToken: string,
  name: string,
): Promise<{ participant_id: string }> {
  return callRpc(client, "add_participant", {
    p_slug: slug,
    p_payer_token: payerToken,
    p_name: name,
  });
}

export async function removeParticipant(
  client: Client,
  slug: string,
  payerToken: string,
  participantId: string,
): Promise<{ removed: boolean; participant_id: string }> {
  return callRpc(client, "remove_participant", {
    p_slug: slug,
    p_payer_token: payerToken,
    p_participant_id: participantId,
  });
}

export async function editItems(
  client: Client,
  slug: string,
  payerToken: string,
  items: Json,
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "edit_items", {
    p_slug: slug,
    p_payer_token: payerToken,
    p_items: items,
  });
  assertNoSecrets(result);
  return result;
}

export async function editCharges(
  client: Client,
  slug: string,
  payerToken: string,
  charges: Json,
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "edit_charges", {
    p_slug: slug,
    p_payer_token: payerToken,
    p_charges: charges,
  });
  assertNoSecrets(result);
  return result;
}

export async function setTip(
  client: Client,
  slug: string,
  payerToken: string,
  tipType: "percent" | "cents",
  tipValue: number,
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "set_tip", {
    p_slug: slug,
    p_payer_token: payerToken,
    p_tip_type: tipType,
    p_tip_value: tipValue,
  });
  assertNoSecrets(result);
  return result;
}

export async function shareBill(
  client: Client,
  slug: string,
  payerToken: string,
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "share_bill", {
    p_slug: slug,
    p_payer_token: payerToken,
  });
  assertNoSecrets(result);
  return result;
}

export async function claimItem(
  client: Client,
  input: {
    slug: string;
    itemId: string;
    participantId?: string | null;
    participantToken?: string | null;
    payerToken?: string | null;
  },
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "claim_item", {
    p_slug: input.slug,
    p_item_id: input.itemId,
    p_participant_id: input.participantId ?? null,
    p_participant_token: input.participantToken ?? null,
    p_payer_token: input.payerToken ?? null,
  });
  assertNoSecrets(result);
  return result;
}

export async function leaveItem(
  client: Client,
  input: {
    slug: string;
    itemId: string;
    participantId?: string | null;
    participantToken?: string | null;
    payerToken?: string | null;
  },
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "leave_item", {
    p_slug: input.slug,
    p_item_id: input.itemId,
    p_participant_id: input.participantId ?? null,
    p_participant_token: input.participantToken ?? null,
    p_payer_token: input.payerToken ?? null,
  });
  assertNoSecrets(result);
  return result;
}

export async function coverParticipant(
  client: Client,
  input: {
    slug: string;
    coveredId: string;
    covererId?: string | null;
    participantToken?: string | null;
    payerToken?: string | null;
  },
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "cover_participant", {
    p_slug: input.slug,
    p_covered_id: input.coveredId,
    p_coverer_id: input.covererId ?? null,
    p_participant_token: input.participantToken ?? null,
    p_payer_token: input.payerToken ?? null,
  });
  assertNoSecrets(result);
  return result;
}

export async function uncoverParticipant(
  client: Client,
  input: {
    slug: string;
    coveredId: string;
    covererId?: string | null;
    participantToken?: string | null;
    payerToken?: string | null;
  },
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "uncover_participant", {
    p_slug: input.slug,
    p_covered_id: input.coveredId,
    p_coverer_id: input.covererId ?? null,
    p_participant_token: input.participantToken ?? null,
    p_payer_token: input.payerToken ?? null,
  });
  assertNoSecrets(result);
  return result;
}

export async function expandItem(
  client: Client,
  input: {
    slug: string;
    itemId: string;
    participantToken?: string | null;
    payerToken?: string | null;
  },
): Promise<GetBillResult> {
  const result = await callRpc<GetBillResult>(client, "expand_item", {
    p_slug: input.slug,
    p_item_id: input.itemId,
    p_participant_token: input.participantToken ?? null,
    p_payer_token: input.payerToken ?? null,
  });
  assertNoSecrets(result);
  return result;
}

export async function createBill(
  client: Client,
  input: CreateBillInput,
): Promise<CreateBillResult> {
  return callRpc<CreateBillResult>(client, "create_bill", {
    p_payer_name: input.payerName,
    p_subtotal_cents: input.subtotalCents,
    p_tip_type: input.tipType ?? "percent",
    p_tip_value: input.tipValue ?? 0,
    p_printed_total_cents: input.printedTotalCents ?? null,
    p_auto_grat_cents: input.autoGratCents ?? 0,
    p_items: (input.items ?? []) as unknown as Json,
    p_charges: (input.charges ?? []) as unknown as Json,
  });
}

export async function consumeScanQuota(
  client: Client,
  ipHash: string,
  hourlyLimit: number,
  dailyCap: number,
): Promise<ScanQuotaResult> {
  return callRpc<ScanQuotaResult>(client, "consume_scan_quota", {
    p_ip_hash: ipHash,
    p_hourly_limit: hourlyLimit,
    p_daily_cap: dailyCap,
  });
}

export async function cleanupScanUsage(client: Client): Promise<number> {
  return callRpc<number>(client, "cleanup_scan_usage", {});
}
