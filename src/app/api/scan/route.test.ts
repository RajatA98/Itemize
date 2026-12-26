import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReceiptReadOutput } from "@/core/reader";
import { handleScanRequest } from "@/lib/scan/handle-scan";

const sampleReceipt: ReceiptReadOutput = {
  contractVersion: "1.0",
  merchantName: "Cafe",
  items: [{ name: "Soup", quantity: 1, lineTotalCents: 900, unsure: false }],
  discounts: [],
  fees: [],
  serviceCharges: [],
  autoGratuity: null,
  taxes: [{ label: "Tax", amountCents: 80, unsure: false, appliesTo: "all" }],
  subtotalCents: 900,
  printedTipCents: null,
  printedTotalCents: 980,
  unsureFields: [],
};

function scanRequest(options: {
  passcode?: string;
  bytes?: Uint8Array;
  type?: string;
  contentLength?: string;
}): Request {
  const form = new FormData();
  if (options.passcode !== undefined) form.set("passcode", options.passcode);
  if (options.bytes) {
    const copy = new Uint8Array(options.bytes);
    form.set(
      "image",
      new File([copy], "receipt.jpg", { type: options.type ?? "image/jpeg" }),
    );
  }
  const headers = new Headers();
  if (options.contentLength) headers.set("content-length", options.contentLength);
  headers.set("x-forwarded-for", "203.0.113.10");
  return new Request("http://localhost/api/scan", { method: "POST", body: form, headers });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/scan", () => {
  it("rejects a missing or wrong friends passcode and never echoes the secret", async () => {
    const consumeQuota = vi.fn();
    const readReceipt = vi.fn();
    const response = await handleScanRequest(scanRequest({ passcode: "wrong", bytes: new Uint8Array([1, 2, 3]) }), {
      env: { FRIENDS_PASSCODE: "table-secret", GEMINI_API_KEY: "k" },
      consumeQuota,
      readReceipt,
    });
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(JSON.stringify(body)).not.toContain("table-secret");
    expect(JSON.stringify(body)).not.toContain("wrong");
    expect(consumeQuota).not.toHaveBeenCalled();
    expect(readReceipt).not.toHaveBeenCalled();
  });

  it("rejects when the scan quota is exhausted", async () => {
    const response = await handleScanRequest(
      scanRequest({ passcode: "table-secret", bytes: new Uint8Array([1, 2, 3]) }),
      {
        env: { FRIENDS_PASSCODE: "table-secret", GEMINI_API_KEY: "k" },
        consumeQuota: async () => ({ allowed: false, reason: "ip_hourly_limit" }),
        readReceipt: vi.fn(),
      },
    );
    expect(response.status).toBe(429);
    const body = await response.json();
    expect(body.error).toBe("quota");
  });

  it("returns manual_only when no AI key is configured so typed entry still works", async () => {
    const consumeQuota = vi.fn();
    const response = await handleScanRequest(
      scanRequest({ passcode: "table-secret", bytes: new Uint8Array([1, 2, 3]) }),
      {
        env: { FRIENDS_PASSCODE: "table-secret" },
        consumeQuota,
        readReceipt: vi.fn(),
      },
    );
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toBe("manual_only");
    expect(consumeQuota).not.toHaveBeenCalled();
  });

  it("rejects payloads above the safe size limit", async () => {
    const response = await handleScanRequest(
      scanRequest({
        passcode: "table-secret",
        bytes: new Uint8Array([1]),
        contentLength: String(5 * 1024 * 1024),
      }),
      {
        env: { FRIENDS_PASSCODE: "table-secret", GEMINI_API_KEY: "k" },
        consumeQuota: vi.fn(),
        readReceipt: vi.fn(),
      },
    );
    expect(response.status).toBe(413);
  });

  it("returns the versioned receipt and add-up report for a valid mocked scan", async () => {
    const consumeQuota = vi.fn(async (ipHash: string) => {
      expect(ipHash).toMatch(/^[0-9a-f]{64}$/);
      expect(ipHash).not.toContain("203.0.113.10");
      return { allowed: true, ip_count: 1, global_count: 1 };
    });
    const readReceipt = vi.fn(async () => sampleReceipt);
    const response = await handleScanRequest(
      scanRequest({ passcode: "table-secret", bytes: new Uint8Array([9, 8, 7]) }),
      {
        env: { FRIENDS_PASSCODE: "table-secret", GEMINI_API_KEY: "gemini-secret" },
        consumeQuota,
        readReceipt,
      },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.receipt.contractVersion).toBe("1.0");
    expect(body.receipt.items[0].name).toBe("Soup");
    expect(body.check.ok).toBe(true);
    expect(JSON.stringify(body)).not.toContain("gemini-secret");
    expect(JSON.stringify(body)).not.toContain("table-secret");
    expect(readReceipt).toHaveBeenCalledTimes(1);
  });
});
