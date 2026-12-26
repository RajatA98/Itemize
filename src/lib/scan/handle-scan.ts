import {
  checkAddUp,
  CONTRACT_VERSION,
  type ReceiptImageMimeType,
  type ReceiptReadOutput,
} from "@/core/reader";
import { friendsPasscodeConfigured, verifyFriendsPasscode } from "@/lib/security/passcode";
import { sha256Hex } from "@/lib/security/timing-safe";
import type { ScanQuotaResult } from "@/lib/supabase/database.types";
import {
  clientIpFromHeaders,
  MAX_SCAN_BYTES,
  scanDailyCap,
  scanHourlyLimit,
} from "./limits";
import { resolveScanReader } from "./resolve-reader";

const ALLOWED_TYPES = new Set<ReceiptImageMimeType>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export interface ScanHandlerDeps {
  env?: Record<string, string | undefined>;
  consumeQuota: (
    ipHash: string,
    hourlyLimit: number,
    dailyCap: number,
  ) => Promise<ScanQuotaResult>;
  readReceipt: (input: {
    mimeType: ReceiptImageMimeType;
    bytes: Uint8Array;
  }) => Promise<ReceiptReadOutput>;
}

function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status });
}

function mimeTypeOf(file: File): ReceiptImageMimeType | null {
  if (ALLOWED_TYPES.has(file.type as ReceiptImageMimeType)) {
    return file.type as ReceiptImageMimeType;
  }
  return null;
}

export async function handleScanRequest(
  request: Request,
  deps: ScanHandlerDeps,
): Promise<Response> {
  const env = deps.env ?? process.env;
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_SCAN_BYTES) {
    return json(413, { error: "payload_too_large" });
  }

  if (!friendsPasscodeConfigured(env)) {
    return json(503, { error: "scan_unconfigured" });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(400, { error: "invalid_form" });
  }

  const passcode = typeof form.get("passcode") === "string" ? String(form.get("passcode")) : "";
  if (!verifyFriendsPasscode(passcode, env)) {
    return json(401, { error: "invalid_passcode" });
  }

  if (!resolveScanReader(env)) {
    return json(503, { error: "manual_only" });
  }

  const image = form.get("image");
  if (!(image instanceof File)) {
    return json(400, { error: "image_required" });
  }
  if (image.size > MAX_SCAN_BYTES) {
    return json(413, { error: "payload_too_large" });
  }
  const mimeType = mimeTypeOf(image);
  if (!mimeType) {
    return json(400, { error: "unsupported_image" });
  }

  const ipHash = sha256Hex(clientIpFromHeaders(request.headers));
  const quota = await deps.consumeQuota(ipHash, scanHourlyLimit(env), scanDailyCap(env));
  if (!quota.allowed) {
    return json(429, { error: "quota", reason: quota.reason ?? "quota" });
  }

  let bytes: Uint8Array | null = new Uint8Array(await image.arrayBuffer());
  try {
    const receipt = await deps.readReceipt({ mimeType, bytes });
    const check = checkAddUp(receipt);
    return json(200, {
      contractVersion: CONTRACT_VERSION,
      receipt,
      check,
    });
  } catch {
    return json(502, { error: "reader_failed" });
  } finally {
    bytes = null;
  }
}

export async function defaultReadReceipt(
  env: Record<string, string | undefined>,
  input: { mimeType: ReceiptImageMimeType; bytes: Uint8Array },
): Promise<ReceiptReadOutput> {
  const reader = resolveScanReader(env);
  if (!reader) {
    throw new Error("manual_only");
  }
  return reader.read({
    contractVersion: CONTRACT_VERSION,
    images: [{ mimeType: input.mimeType, bytes: input.bytes }],
  });
}
