const SLUG_PATTERN = /^[A-Za-z0-9_-]{22,}$/;

export function parseJoinTarget(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const match = url.pathname.match(/\/t\/([A-Za-z0-9_-]{22,})\/?$/);
      return match?.[1] ?? null;
    }
  } catch {
    return null;
  }

  const pathMatch = trimmed.match(/(?:^|\/)t\/([A-Za-z0-9_-]{22,})\/?$/);
  if (pathMatch?.[1]) return pathMatch[1];
  if (SLUG_PATTERN.test(trimmed)) return trimmed;
  return null;
}
