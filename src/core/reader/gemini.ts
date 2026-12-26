import {
  CONTRACT_VERSION,
  READER_PROMPT,
  RECEIPT_JSON_SCHEMA,
  type ReceiptReadInput,
  type ReceiptReader,
} from "./contract";
import { bytesToBase64, parseModelJson } from "./normalize";
import { DEFAULT_READER_TIMEOUT_MS } from "./timeout";

export { DEFAULT_READER_TIMEOUT_MS };

export interface GeminiReaderOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
  log?: (message: string) => void;
  timeoutMs?: number;
}

export function createGeminiReader(options: GeminiReaderOptions): ReceiptReader {
  if (!options.apiKey) {
    throw new Error("GEMINI_API_KEY is required for the Gemini receipt reader");
  }
  const fetchFn = options.fetchFn ?? fetch;
  const log = options.log ?? (() => undefined);
  const timeoutMs = options.timeoutMs ?? DEFAULT_READER_TIMEOUT_MS;

  return {
    provider: "gemini",
    async read(input: ReceiptReadInput) {
      if (input.contractVersion !== CONTRACT_VERSION) {
        throw new Error(`Unsupported contract version ${input.contractVersion}`);
      }
      log("gemini receipt read started");
      const parts: Array<Record<string, unknown>> = [{ text: READER_PROMPT }];
      for (const image of input.images) {
        parts.push({
          inlineData: {
            mimeType: image.mimeType,
            data: bytesToBase64(image.bytes),
          },
        });
      }
      const response = await fetchFn(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": options.apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: RECEIPT_JSON_SCHEMA,
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      if (!response.ok) {
        log("gemini receipt read failed");
        throw new Error(`Gemini receipt read failed with status ${response.status}`);
      }
      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new Error("Gemini returned no structured receipt JSON");
      }
      log("gemini receipt read finished");
      return parseModelJson(text);
    },
  };
}
