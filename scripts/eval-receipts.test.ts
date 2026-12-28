import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertExternalReceiptDir, loadEvalCases, withRetry } from "./eval-receipts";

describe("eval harness paths", () => {
  it("refuses a receipt directory inside the repository", () => {
    expect(() => assertExternalReceiptDir(join(process.cwd(), "receipts"))).toThrow(
      /outside the repo/i,
    );
  });

  it("loads synthetic fixtures from an external directory", () => {
    const dir = join(tmpdir(), `itemize-eval-${Date.now()}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "synthetic-1.jpg"), Buffer.from([0xff, 0xd8, 0xff]));
    writeFileSync(
      join(dir, "synthetic-1.json"),
      JSON.stringify({
        contractVersion: "1.0",
        merchantName: "Synthetic",
        items: [{ name: "Tea", quantity: 1, lineTotalCents: 400, unsure: false }],
        discounts: [],
        fees: [],
        serviceCharges: [],
        autoGratuity: null,
        taxes: [{ label: "Tax", amountCents: 40, unsure: false, appliesTo: "all" }],
        subtotalCents: 400,
        printedTipCents: 0,
        printedTotalCents: 440,
        unsureFields: [],
      }),
    );
    const cases = loadEvalCases(dir);
    expect(cases).toHaveLength(1);
    expect(cases[0]?.id).toBe("synthetic-1");
  });
});

describe("eval retries", () => {
  const noWait = async () => undefined;

  it("retries a rate limit and then returns the read", async () => {
    let calls = 0;
    const result = await withRetry(async () => {
      calls += 1;
      if (calls < 3) throw new Error("Gemini receipt read failed with status 429");
      return "read";
    }, noWait);
    expect(result).toBe("read");
    expect(calls).toBe(3);
  });

  it("retries a timeout", async () => {
    let calls = 0;
    const result = await withRetry(async () => {
      calls += 1;
      if (calls === 1) throw new Error("The operation was aborted due to timeout");
      return "read";
    }, noWait);
    expect(result).toBe("read");
  });

  it("does not retry a rejected key", async () => {
    let calls = 0;
    await expect(
      withRetry(async () => {
        calls += 1;
        throw new Error("Gemini receipt read failed with status 403");
      }, noWait),
    ).rejects.toThrow(/403/);
    expect(calls).toBe(1);
  });
});
