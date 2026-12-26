import {
  CONTRACT_VERSION,
  READER_PROMPT,
  RECEIPT_JSON_SCHEMA,
  type ReceiptReadInput,
  type ReceiptReader,
} from "./contract";
import { bytesToBase64, parseModelJson } from "./normalize";

import { DEFAULT_READER_TIMEOUT_MS } from "./timeout";

export interface AnthropicReaderOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export function createAnthropicReader(options: AnthropicReaderOptions): ReceiptReader {
  if (!options.apiKey) {
    throw new Error("ANTHROPIC_API_KEY is required for the Anthropic receipt reader");
  }
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_READER_TIMEOUT_MS;

  return {
    provider: "anthropic",
    async read(input: ReceiptReadInput) {
      if (input.contractVersion !== CONTRACT_VERSION) {
        throw new Error(`Unsupported contract version ${input.contractVersion}`);
      }
      const content: Array<Record<string, unknown>> = input.images.map((image) => ({
        type: "image",
        source: {
          type: "base64",
          media_type: image.mimeType,
          data: bytesToBase64(image.bytes),
        },
      }));
      content.push({ type: "text", text: READER_PROMPT });
      const response = await fetchFn("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": options.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-haiku-5-5",
          max_tokens: 4096,
          messages: [{ role: "user", content }],
          output_config: {
            format: {
              type: "json_schema",
              schema: RECEIPT_JSON_SCHEMA,
            },
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`Anthropic receipt read failed with status ${response.status}`);
      }
      const payload = (await response.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = payload.content?.filter((block) => block.type === "text").at(-1)?.text;
      if (!text) {
        throw new Error("Anthropic returned no structured receipt JSON");
      }
      return parseModelJson(text);
    },
  };
}
