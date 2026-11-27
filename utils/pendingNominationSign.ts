/**
 * Persists a "I clicked 'Sign petition with X' and am being redirected to
 * Twitter OAuth right now" intent across the OAuth round-trip via
 * localStorage. After OAuth, the signin-with-x-callback page reads this
 * back and writes the signature.
 *
 * TTL'd so a cancelled OAuth doesn't silently fire a signature next time the
 * user signs in via X from somewhere else.
 */

const STORAGE_KEY = "pendingNominationSign";
export const PENDING_SIGN_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface PendingNominationSign {
  podcastId: string;     // uuid
  xHandle: string;       // lowercase, no leading @
  isPublic: boolean;
  comment: string | null;
  returnTo: string;      // pathname + search to bounce back to
  expiresAt: number;     // epoch ms
  // Optional — populated when the caller has the data handy (NominationSignForm
  // does, via its podcast/speaker props). Lets postPendingNominationSignature
  // refresh the default share images after the OAuth round-trip without an
  // extra fetch; omitted entirely, this just stays a no-op there.
  podcastSlug?: string;
  podcastName?: string;
  podcastImageUrl?: string;
  guestName?: string;
  guestImageUrl?: string;
  // The nominee's profile slug — the canonical share-image storage identity
  // (every profile has one; x_handle doesn't). Deliberately separate from the
  // `xHandle` field above: that one is handle-FIRST (falls back to slug only
  // when the nominee is X-less — see `formattedXHandle` on the guest page),
  // the opposite priority the share-image system wants. Carrying both lets
  // postPendingNominationSignature key the refreshed image on slug even for
  // a handle-bearing nominee, matching every other generation trigger.
  guestSlug?: string;
}

export type PendingNominationSignInput = Omit<PendingNominationSign, "expiresAt">;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function setPendingSign(input: PendingNominationSignInput): void {
  if (!isBrowser()) return;
  const payload: PendingNominationSign = {
    ...input,
    expiresAt: Date.now() + PENDING_SIGN_TTL_MS,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // QuotaExceeded or storage disabled — swallow; the worst case is the user
    // has to re-click after OAuth, which is acceptable.
  }
}

export function getPendingSign(): PendingNominationSign | null {
  if (!isBrowser()) return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;

  let parsed: PendingNominationSign;
  try {
    parsed = JSON.parse(raw) as PendingNominationSign;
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

export function clearPendingSign(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(STORAGE_KEY);
}
