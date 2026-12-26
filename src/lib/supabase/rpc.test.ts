import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, GetBillResult } from "./database.types";
import { createBill, getBill, joinBill, RpcError } from "./rpc";
import { createBrowserSupabaseClient } from "./browser";
import { createServiceSupabaseClient } from "./server";

const bill: GetBillResult = {
  bill: {
    id: "bill-1",
    slug: "abcdefghijklmnopqrstuv",
    status: "draft",
    subtotal_cents: 1000,
    tip_type: "cents",
    tip_value: 200,
    printed_total_cents: 1200,
    auto_grat_cents: 0,
    version: 1,
    created_at: "2026-12-26T00:00:00Z",
    updated_at: "2026-12-26T00:00:00Z",
  },
  participants: [],
  items: [],
  charges: [],
  claims: [],
  covers: [],
  events: [],
};

function mockClient(rpcImpl: (name: string, args: unknown) => Promise<{ data: unknown; error: { message: string } | null }>) {
  return {
    rpc: vi.fn(rpcImpl),
  } as unknown as SupabaseClient<Database>;
}

describe("typed RPC wrappers", () => {
  it("maps get_bill and rejects payloads that contain token hashes", async () => {
    const client = mockClient(async () => ({ data: bill, error: null }));
    await expect(getBill(client, bill.bill.slug)).resolves.toEqual(bill);

    const leaky = mockClient(async () => ({
      data: { ...bill, participants: [{ participant_token_hash: "abc" }] },
      error: null,
    }));
    await expect(getBill(leaky, bill.bill.slug)).rejects.toThrow(/never include tokens/);
  });

  it("surfaces RPC errors", async () => {
    const client = mockClient(async () => ({
      data: null,
      error: { message: "invalid payer token" },
    }));
    await expect(getBill(client, "missing")).rejects.toBeInstanceOf(RpcError);
  });

  it("calls join_bill and create_bill with the SQL argument names", async () => {
    const client = mockClient(async (name) => {
      if (name === "join_bill") {
        return { data: { participant_id: "p1", participant_token: "tok" }, error: null };
      }
      return {
        data: {
          slug: "abcdefghijklmnopqrstuv",
          payer_token: "payer",
          bill_id: "bill-1",
          payer_participant_id: "payer-1",
        },
        error: null,
      };
    });
    await joinBill(client, "abcdefghijklmnopqrstuv", "Sam");
    await createBill(client, { payerName: "Rajat", subtotalCents: 1000 });
    expect(client.rpc).toHaveBeenCalledWith("join_bill", {
      p_slug: "abcdefghijklmnopqrstuv",
      p_name: "Sam",
    });
    expect(client.rpc).toHaveBeenCalledWith(
      "create_bill",
      expect.objectContaining({
        p_payer_name: "Rajat",
        p_subtotal_cents: 1000,
      }),
    );
  });
});

describe("Supabase client factories", () => {
  it("requires public URL and anon key in the browser", () => {
    expect(() => createBrowserSupabaseClient("", "")).toThrow(/ANON_KEY/);
    const client = createBrowserSupabaseClient("https://example.supabase.co", "anon-key");
    expect(client).toBeTruthy();
  });

  it("requires the service role key on the server and refuses the anon key", () => {
    expect(() => createServiceSupabaseClient("https://example.supabase.co", "")).toThrow(
      /SERVICE_ROLE_KEY/,
    );
    const previous = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "same-key";
    expect(() =>
      createServiceSupabaseClient("https://example.supabase.co", "same-key"),
    ).toThrow(/must not be the anon key/);
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = previous;
  });
});
