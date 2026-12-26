import { verifyCronSecret } from "@/lib/security/cron-secret";

export interface KeepaliveHandlerDeps {
  env?: Record<string, string | undefined>;
  pingDb: () => Promise<void>;
  cleanup: () => Promise<number>;
}

export async function handleKeepaliveRequest(
  request: Request,
  deps: KeepaliveHandlerDeps,
): Promise<Response> {
  const env = deps.env ?? process.env;
  if (!verifyCronSecret(request.headers.get("authorization"), env)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  await deps.pingDb();
  await deps.cleanup();
  return Response.json({ ok: true });
}
