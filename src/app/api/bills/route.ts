import { handleCreateBillRequest } from "@/lib/bills/handle-create";
import { createBill, editCharges, getBill, shareBill } from "@/lib/supabase/rpc";
import { createServiceSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request): Promise<Response> {
  const client = createServiceSupabaseClient();
  return handleCreateBillRequest(request, {
    createBill: (input) => createBill(client, input),
    shareBill: (slug, payerToken) => shareBill(client, slug, payerToken),
    getBill: (slug) => getBill(client, slug),
    editCharges: (slug, payerToken, charges) =>
      editCharges(client, slug, payerToken, (charges ?? []) as unknown as import("@/lib/supabase/database.types").Json),
  });
}
