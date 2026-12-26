const PASSCODE_KEY = "itemize:friends-passcode";

export function payerTokenKey(slug: string): string {
  return `itemize:payer:${slug}`;
}

export function participantKey(slug: string): string {
  return `itemize:participant:${slug}`;
}

export interface SavedParticipant {
  participantId: string;
  participantToken: string;
}

export function readPasscode(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(PASSCODE_KEY);
}

export function writePasscode(passcode: string): void {
  window.localStorage.setItem(PASSCODE_KEY, passcode);
}

export function clearPasscode(): void {
  window.localStorage.removeItem(PASSCODE_KEY);
}

export function readPayerToken(slug: string): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(payerTokenKey(slug));
}

export function writePayerToken(slug: string, token: string): void {
  window.localStorage.setItem(payerTokenKey(slug), token);
  window.dispatchEvent(new Event("itemize-session"));
}

const participantCache = new Map<string, { raw: string | null; value: SavedParticipant | null }>();

export function readParticipant(slug: string): SavedParticipant | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(participantKey(slug));
  const cached = participantCache.get(slug);
  if (cached && cached.raw === raw) return cached.value;
  let value: SavedParticipant | null = null;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as SavedParticipant;
      if (parsed.participantId && parsed.participantToken) value = parsed;
    } catch {
      value = null;
    }
  }
  participantCache.set(slug, { raw, value });
  return value;
}

export function writeParticipant(slug: string, value: SavedParticipant): void {
  const raw = JSON.stringify(value);
  window.localStorage.setItem(participantKey(slug), raw);
  participantCache.set(slug, { raw, value });
  window.dispatchEvent(new Event("itemize-session"));
}

export function subscribeSession(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("itemize-session", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("itemize-session", onStoreChange);
  };
}
