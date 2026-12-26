import { describe, expect, it, vi } from "vitest";
import { createGeminiReader } from "./gemini";

const sampleJson = {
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

describe("Gemini 3.1 Flash-Lite adapter", () => {
  it("sends in-memory image bytes and structured JSON, and never logs the photo or key", async () => {
    const fetchFn = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(sampleJson) }] } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    const logs: string[] = [];
    const reader = createGeminiReader({
      apiKey: "secret-gemini-key",
      fetchFn: fetchFn as unknown as typeof fetch,
      log: (message) => logs.push(message),
    });
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const output = await reader.read({
      contractVersion: "1.0",
      images: [{ mimeType: "image/jpeg", bytes }],
    });
    expect(output.contractVersion).toBe("1.0");
    expect(output.items[0]?.name).toBe("Soup");
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("gemini-3.1-flash-lite");
    expect(url).not.toContain("secret-gemini-key");
    const headers = new Headers(init.headers);
    expect(headers.get("x-goog-api-key")).toBe("secret-gemini-key");
    const body = JSON.parse(String(init.body));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema).toBeTruthy();
    expect(JSON.stringify(body)).toContain("AQIDBA==");
    expect(logs.join("\n")).not.toContain("secret-gemini-key");
    expect(logs.join("\n")).not.toContain("AQIDBA==");
    expect(logs.join("\n")).not.toMatch(/Soup/);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("aborts a hung Gemini request when the timeout elapses", async () => {
    const fetchFn = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason ?? new Error("aborted"));
        });
      });
    });
    const reader = createGeminiReader({
      apiKey: "secret-gemini-key",
      fetchFn: fetchFn as unknown as typeof fetch,
      timeoutMs: 20,
    });
    await expect(
      reader.read({
        contractVersion: "1.0",
        images: [{ mimeType: "image/jpeg", bytes: new Uint8Array([1]) }],
      }),
    ).rejects.toThrow();
  });

  it("requires GEMINI_API_KEY", () => {
    expect(() => createGeminiReader({ apiKey: "" })).toThrow(/GEMINI_API_KEY/);
  });
});
