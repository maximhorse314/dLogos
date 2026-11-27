const ANONYMOUS_ID_KEY = "dlogos_anonymous_id";

/**
 * Get or create an anonymous ID for the current device.
 * Used for anonymous nominations/votes before a user signs the petition.
 */
export function getAnonymousId(): string {
  if (typeof window === "undefined") {
    // Server-side - return a new ID (won't be persisted)
    return crypto.randomUUID();
  }

  let anonymousId = localStorage.getItem(ANONYMOUS_ID_KEY);

  if (!anonymousId) {
    anonymousId = crypto.randomUUID();
    localStorage.setItem(ANONYMOUS_ID_KEY, anonymousId);
  }

  return anonymousId;
}

/**
 * Clear the anonymous ID (e.g., after linking to a signature)
 */
export function clearAnonymousId(): void {
  if (typeof window !== "undefined") {
    localStorage.removeItem(ANONYMOUS_ID_KEY);
  }
}
