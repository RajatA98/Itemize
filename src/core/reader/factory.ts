import { createAnthropicReader } from "./anthropic";
import type { ReaderProvider, ReceiptReader } from "./contract";
import { createGeminiReader } from "./gemini";
import { readManual } from "./manual";
import { createOpenAIReader } from "./openai";

const PROVIDERS: ReaderProvider[] = ["manual", "gemini", "anthropic", "openai"];

export function createReceiptReader(
  env: Record<string, string | undefined> = process.env,
): ReceiptReader {
  const raw = (env.RECEIPT_READER_PROVIDER ?? "manual").trim().toLowerCase();
  if (!PROVIDERS.includes(raw as ReaderProvider)) {
    throw new Error(`Unknown RECEIPT_READER_PROVIDER: ${raw}`);
  }
  const provider = raw as ReaderProvider;
  if (provider === "manual") {
    return {
      provider: "manual",
      async read() {
        return readManual({
          items: [],
          subtotalCents: 0,
          printedTotalCents: 0,
        });
      },
    };
  }
  const timeoutRaw = env.RECEIPT_READER_TIMEOUT_MS;
  const timeoutMs =
    timeoutRaw !== undefined && timeoutRaw.trim() !== ""
      ? Number(timeoutRaw)
      : undefined;
  if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs <= 0)) {
    throw new Error("RECEIPT_READER_TIMEOUT_MS must be a positive number of milliseconds");
  }
  if (provider === "gemini") {
    return createGeminiReader({ apiKey: env.GEMINI_API_KEY ?? "", timeoutMs });
  }
  if (provider === "anthropic") {
    return createAnthropicReader({ apiKey: env.ANTHROPIC_API_KEY ?? "", timeoutMs });
  }
  return createOpenAIReader({ apiKey: env.OPENAI_API_KEY ?? "", timeoutMs });
}
