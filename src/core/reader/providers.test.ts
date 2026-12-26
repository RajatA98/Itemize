import { describe, expect, it, vi } from "vitest";
import { createAnthropicReader } from "./anthropic";
import { createOpenAIReader } from "./openai";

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

describe("swappable provider adapters", () => {
  it("maps a Claude Haiku 5.5 structured response onto contract 1.0", async () => {
    const fetchFn = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          content: [{ type: "text", text: JSON.stringify(sampleJson) }],
          stop_reason: "end_turn",
        }),
        { status: 200 },
      );
    });
    const reader = createAnthropicReader({
      apiKey: "secret-anthropic",
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    const output = await reader.read({
      contractVersion: "1.0",
      images: [{ mimeType: "image/png", bytes: new Uint8Array([9, 9]) }],
    });
    expect(reader.provider).toBe("anthropic");
    expect(output.items[0]?.lineTotalCents).toBe(900);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("anthropic.com");
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("claude-haiku-5-5");
    const headers = new Headers(init.headers);
    expect(headers.get("x-api-key")).toBe("secret-anthropic");
    expect(url).not.toContain("secret-anthropic");
    expect(String(init.body)).not.toContain("secret-anthropic");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("maps a GPT-6 Luna structured response onto contract 1.0", async () => {
    const fetchFn = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(sampleJson) } }],
        }),
        { status: 200 },
      );
    });
    const reader = createOpenAIReader({
      apiKey: "secret-openai",
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    const output = await reader.read({
      contractVersion: "1.0",
      images: [{ mimeType: "image/jpeg", bytes: new Uint8Array([7]) }],
    });
    expect(reader.provider).toBe("openai");
    expect(output.printedTotalCents).toBe(980);
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("gpt-6-luna");
    const [url] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer secret-openai");
    expect(url).not.toContain("secret-openai");
    expect(String(init.body)).not.toContain("secret-openai");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("aborts a hung Anthropic request when the timeout elapses", async () => {
    const fetchFn = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason ?? new Error("aborted"));
        });
      });
    });
    const reader = createAnthropicReader({
      apiKey: "secret-anthropic",
      fetchFn: fetchFn as unknown as typeof fetch,
      timeoutMs: 20,
    });
    await expect(
      reader.read({
        contractVersion: "1.0",
        images: [{ mimeType: "image/png", bytes: new Uint8Array([1]) }],
      }),
    ).rejects.toThrow();
  });
});
