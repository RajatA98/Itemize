export const MAX_SCAN_BYTES = Math.floor(3.5 * 1024 * 1024);
export const DEFAULT_SCAN_HOURLY_LIMIT = 20;
export const DEFAULT_SCAN_DAILY_CAP = 200;

export function scanHourlyLimit(env: Record<string, string | undefined> = process.env): number {
  const parsed = Number(env.SCAN_HOURLY_LIMIT ?? DEFAULT_SCAN_HOURLY_LIMIT);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_SCAN_HOURLY_LIMIT;
}

export function scanDailyCap(env: Record<string, string | undefined> = process.env): number {
  const parsed = Number(env.SCAN_DAILY_CAP ?? DEFAULT_SCAN_DAILY_CAP);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_SCAN_DAILY_CAP;
}

export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "0.0.0.0";
}
