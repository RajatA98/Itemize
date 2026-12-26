import { describe, expect, it, vi } from "vitest";
import { handleCreateBillRequest } from "@/lib/bills/handle-create";

function billRequest(body: unknown): Request {
  return new Request("http://localhost/api/bills", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const validBody = {
  passcode: "table-secret",
  payerName: "Rajat",
  subtotalCents: 2000,
  tipType: "percent",
  tipValue: 0,
  printedTotalCents: 2160,
  autoGratCents: 0,
  items: [{ name: "Burger", quantity: 1, line_total_cents: 1200 }],
  charges: [{ kind: "tax", label: "Tax", amount_cents: 160, applies_to: "all" }],
};

describe("POST /api/bills", () => {
  it("rejects a wrong passcode and never returns it", async () => {
    const createBill = vi.fn();
    const response = await handleCreateBillRequest(billRequest({ ...validBody, passcode: "nope" }), {
      env: { FRIENDS_PASSCODE: "table-secret" },
      createBill,
      shareBill: vi.fn(),
    });
    expect(response.status).toBe(401);
    expect(JSON.stringify(await response.json())).not.toContain("table-secret");
    expect(createBill).not.toHaveBeenCalled();
  });

  it("rejects floating-point money", async () => {
    const response = await handleCreateBillRequest(
      billRequest({ ...validBody, subtotalCents: 20.5 }),
      {
        env: { FRIENDS_PASSCODE: "table-secret" },
        createBill: vi.fn(),
        shareBill: vi.fn(),
      },
    );
    expect(response.status).toBe(400);
  });

  it("creates a table and returns slug plus payerToken once", async () => {
    const createBill = vi.fn(async () => ({
      slug: "abcdefghijklmnopqrstuv",
      payer_token: "payer-token-once",
      bill_id: "bill-1",
      payer_participant_id: "payer-1",
    }));
    const shareBill = vi.fn(async () => undefined);
    const response = await handleCreateBillRequest(billRequest(validBody), {
      env: { FRIENDS_PASSCODE: "table-secret" },
      createBill,
      shareBill,
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ slug: "abcdefghijklmnopqrstuv", payerToken: "payer-token-once" });
    expect(createBill).toHaveBeenCalledTimes(1);
    expect(shareBill).toHaveBeenCalledWith("abcdefghijklmnopqrstuv", "payer-token-once");
  });
});
