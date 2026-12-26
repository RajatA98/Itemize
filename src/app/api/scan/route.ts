import { consumeScanQuota } from "@/lib/supabase/rpc";
import { createServiceSupabaseClient } from "@/lib/supabase/server";
import { defaultReadReceipt, handleScanRequest } from "@/lib/scan/handle-scan";

export async function POST(request: Request): Promise<Response> {
  return handleScanRequest(request, {
    consumeQuota: async (ipHash, hourlyLimit, dailyCap) => {
      const client = createServiceSupabaseClient();
      return consumeScanQuota(client, ipHash, hourlyLimit, dailyCap);
    },
    readReceipt: async (input) => defaultReadReceipt(process.env, input),
  });
}
