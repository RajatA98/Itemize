import { describe, expect, it, vi } from "vitest";
import { handleKeepaliveRequest } from "@/lib/keepalive/handle-keepalive";

describe("GET /api/keepalive", () => {
  it("returns 401 without a valid CRON_SECRET", async () => {
    const pingDb = vi.fn();
    const cleanup = vi.fn();
    const missing = await handleKeepaliveRequest(new Request("http://localhost/api/keepalive"), {
      env: { CRON_SECRET: "cron-secret" },
      pingDb,
      cleanup,
    });
    expect(missing.status).toBe(401);

    const wrong = await handleKeepaliveRequest(
      new Request("http://localhost/api/keepalive", {
        headers: { authorization: "Bearer nope" },
      }),
      { env: { CRON_SECRET: "cron-secret" }, pingDb, cleanup },
    );
    expect(wrong.status).toBe(401);
    expect(pingDb).not.toHaveBeenCalled();
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("returns 200 with a valid bearer token after pinging the DB and cleaning scan usage", async () => {
    const pingDb = vi.fn(async () => undefined);
    const cleanup = vi.fn(async () => 0);
    const response = await handleKeepaliveRequest(
      new Request("http://localhost/api/keepalive", {
        headers: { authorization: "Bearer cron-secret" },
      }),
      { env: { CRON_SECRET: "cron-secret" }, pingDb, cleanup },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(pingDb).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});
