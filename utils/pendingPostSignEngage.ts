/**
 * Hand-off between /auth/signin-with-x-callback and the nomination page.
 *
 * After the X OAuth callback successfully POSTs the signature, it writes
 * this flag so the nomination page — once it mounts on the returnTo URL —
 * knows to:
 *   1. invalidate the signature-count SWR key (so the counter updates
 *      without a manual refresh), and
 *   2. open the engage modal at the Comment step in the post-vote
 *      "thank you" state (matching what the email-sign path does).
 *
 * Short TTL (60s): the user typically lands back within a few seconds; if
 * they don't, treat the resume as stale.
 */

const STORAGE_KEY = "pendingPostSignEngage";
export const PENDING_POST_SIGN_ENGAGE_TTL_MS = 60 * 1000;

export interface PendingPostSignEngage {
  podcastId: string;     // uuid of the podcast they just voted on
  xHandle: string;       // lowercase, no @, of the nominee
  expiresAt: number;     // epoch ms
}

export type PendingPostSignEngageInput = Omit<PendingPostSignEngage, "expiresAt">;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function setPendingPostSignEngage(input: PendingPostSignEngageInput): void {
  if (!isBrowser()) return;
  const payload: PendingPostSignEngage = {
    ...input,
    expiresAt: Date.now() + PENDING_POST_SIGN_ENGAGE_TTL_MS,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage disabled or quota exceeded — falling back to "no resume"
    // is acceptable; the user will just have to refresh to see the count.
  }
}

export function getPendingPostSignEngage(): PendingPostSignEngage | null {
  if (!isBrowser()) return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;

  let parsed: PendingPostSignEngage;
  try {
    parsed = JSON.parse(raw) as PendingPostSignEngage;
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return null;
  }

  if (typeof parsed.expiresAt !== "number" || parsed.expiresAt < Date.now()) {
    window.localStorage.removeItem(STORAGE_KEY);
    return null;
  }
  return parsed;
}

export function clearPendingPostSignEngage(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(STORAGE_KEY);
}
