import { handleKeepaliveRequest } from "@/lib/keepalive/handle-keepalive";
import { cleanupScanUsage } from "@/lib/supabase/rpc";
import { createServiceSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request): Promise<Response> {
  return handleKeepaliveRequest(request, {
    pingDb: async () => {
      const client = createServiceSupabaseClient();
      const { error } = await client.from("scan_usage").select("day").limit(1);
      if (error) {
        throw new Error("keepalive query failed");
      }
    },
    cleanup: async () => {
      const client = createServiceSupabaseClient();
      return cleanupScanUsage(client);
    },
  });
}
