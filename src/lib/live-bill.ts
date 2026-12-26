import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import type { GetBillResult } from "@/lib/supabase/database.types";
import { getBill } from "@/lib/supabase/rpc";

export async function fetchBill(slug: string): Promise<GetBillResult> {
  const client = createBrowserSupabaseClient();
  return getBill(client, slug);
}

export function subscribeToBill(
  slug: string,
  onChange: () => void,
): () => void {
  const client = createBrowserSupabaseClient();
  const channel = client.channel(`bill:${slug}`);
  channel.on("broadcast", { event: "changed" }, () => {
    onChange();
  });
  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") onChange();
  });
  return () => {
    void client.removeChannel(channel);
  };
}
