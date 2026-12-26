import { timingSafeEqualString } from "./timing-safe";

export function verifyCronSecret(
  authorizationHeader: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = env.CRON_SECRET;
  if (!expected || !authorizationHeader) return false;
  const prefix = "Bearer ";
  if (!authorizationHeader.startsWith(prefix)) return false;
  const token = authorizationHeader.slice(prefix.length);
  if (!token) return false;
  return timingSafeEqualString(token, expected);
}
