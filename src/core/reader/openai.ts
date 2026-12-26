import {
  CONTRACT_VERSION,
  READER_PROMPT,
  RECEIPT_JSON_SCHEMA,
  type ReceiptReadInput,
  type ReceiptReader,
} from "./contract";
import { bytesToBase64, parseModelJson } from "./normalize";

import { DEFAULT_READER_TIMEOUT_MS } from "./timeout";

export interface OpenAIReaderOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export function createOpenAIReader(options: OpenAIReaderOptions): ReceiptReader {
  if (!options.apiKey) {
    throw new Error("OPENAI_API_KEY is required for the OpenAI receipt reader");
  }
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_READER_TIMEOUT_MS;

  return {
    provider: "openai",
    async read(input: ReceiptReadInput) {
      if (input.contractVersion !== CONTRACT_VERSION) {
        throw new Error(`Unsupported contract version ${input.contractVersion}`);
      }
      const content: Array<Record<string, unknown>> = [
        { type: "text", text: READER_PROMPT },
        ...input.images.map((image) => ({
          type: "image_url",
          image_url: {
            url: `data:${image.mimeType};base64,${bytesToBase64(image.bytes)}`,
          },
        })),
      ];
      const response = await fetchFn("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-6-luna",
          reasoning_effort: "none",
          messages: [{ role: "user", content }],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "itemize_receipt",
              strict: true,
              schema: RECEIPT_JSON_SCHEMA,
            },
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`OpenAI receipt read failed with status ${response.status}`);
      }
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content;
      if (!text) {
        throw new Error("OpenAI returned no structured receipt JSON");
      }
      return parseModelJson(text);
    },
  };
}
