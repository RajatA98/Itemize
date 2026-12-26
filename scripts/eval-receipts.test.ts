import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertExternalReceiptDir, loadEvalCases } from "./eval-receipts";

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
