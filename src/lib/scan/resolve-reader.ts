import { createReceiptReader, type ReceiptReader } from "@/core/reader";

export function resolveScanReader(
  env: Record<string, string | undefined> = process.env,
): ReceiptReader | null {
  const raw = (env.RECEIPT_READER_PROVIDER ?? "").trim().toLowerCase();
  if (raw === "manual") return null;

  const provider =
    raw === "gemini" || raw === "anthropic" || raw === "openai"
      ? raw
      : env.GEMINI_API_KEY
        ? "gemini"
        : env.ANTHROPIC_API_KEY
          ? "anthropic"
          : env.OPENAI_API_KEY
            ? "openai"
            : null;

  if (!provider) return null;
  if (provider === "gemini" && !env.GEMINI_API_KEY) return null;
  if (provider === "anthropic" && !env.ANTHROPIC_API_KEY) return null;
  if (provider === "openai" && !env.OPENAI_API_KEY) return null;

  return createReceiptReader({
    ...env,
    RECEIPT_READER_PROVIDER: provider,
  });
}
