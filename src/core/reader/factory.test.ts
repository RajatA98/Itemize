import { describe, expect, it } from "vitest";
import { createReceiptReader } from "./factory";

describe("env-driven reader factory", () => {
  it("defaults to manual when no provider is set", () => {
    const reader = createReceiptReader({});
    expect(reader.provider).toBe("manual");
  });

  it("selects gemini, anthropic, or openai from RECEIPT_READER_PROVIDER", () => {
    expect(createReceiptReader({ RECEIPT_READER_PROVIDER: "gemini", GEMINI_API_KEY: "k" }).provider).toBe("gemini");
    expect(createReceiptReader({ RECEIPT_READER_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" }).provider).toBe("anthropic");
    expect(createReceiptReader({ RECEIPT_READER_PROVIDER: "openai", OPENAI_API_KEY: "k" }).provider).toBe("openai");
    expect(createReceiptReader({ RECEIPT_READER_PROVIDER: "manual" }).provider).toBe("manual");
  });

  it("rejects an unknown provider", () => {
    expect(() => createReceiptReader({ RECEIPT_READER_PROVIDER: "magic" })).toThrow(/unknown/i);
  });
});
