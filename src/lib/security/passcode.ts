import { timingSafeEqualString } from "./timing-safe";

export function friendsPasscodeConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.FRIENDS_PASSCODE && env.FRIENDS_PASSCODE.length > 0);
}

export function verifyFriendsPasscode(
  provided: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = env.FRIENDS_PASSCODE;
  if (!expected || !provided) return false;
  return timingSafeEqualString(provided, expected);
}
