// X-handle verification for web-people results. LLM-supplied handles are
// name-pattern guesses often enough that they must never become canonical
// identity (profiles.x_handle) unchecked — see the from-web-search create path.
// Server-only: reads X through `services/xProfiles`; do not import from client components.

import { getProfile, type XProfile } from "@/services/xProfiles";

export type XHandleVerification =
  | { status: "verified"; displayName: string | null; avatarUrl: string | null; followers: number }
  | { status: "not_found" }
  | { status: "name_mismatch"; displayName: string | null }
  | { status: "unavailable" };

export interface VerifyXDeps {
  /** Handle → the X account, null when there is no active one; throws `unavailable` when X cannot be read. */
  getProfile: (handle: string) => Promise<XProfile | null>;
}

const defaultDeps: VerifyXDeps = { getProfile };

const normalize = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** True unless the X display name shares ZERO tokens with the person's name.
 *  Deliberately errs open — display names are freeform ("Clovis VT", emoji,
 *  titles); existence of the account is the primary check, this only catches
 *  a handle that plainly belongs to someone else. */
export function displayNameMatches(personName: string, displayName: string): boolean {
  const allTokens = normalize(personName).split(/[^a-z0-9]+/).filter(Boolean);
  if (allTokens.length === 0) return true;
  const longTokens = allTokens.filter((t) => t.length >= 3);
  const candidates = longTokens.length ? longTokens : allTokens;
  // Concatenate so "Vinant-Tang" still matches a "VinantTang" display name.
  const haystack = normalize(displayName).replace(/[^a-z0-9]+/g, "");
  if (!haystack) return true;
  return candidates.some((t) => haystack.includes(t));
}

/**
 * Verify that an LLM-claimed X handle exists and plausibly belongs to the
 * person. `not_found` / `name_mismatch` are definitive (drop the handle);
 * `unavailable` means the lookup itself failed (no token, the scraper failing) —
 * callers keep the handle in that case (fail-open) so flaky scrapes never
 * strip real handles.
 */
export async function verifyWebPersonXHandle(
  xHandle: string,
  personName: string,
  deps: VerifyXDeps = defaultDeps,
): Promise<XHandleVerification> {
  try {
    const profile = await deps.getProfile(xHandle);
    if (!profile) return { status: "not_found" };
    const displayName = profile.name || null;
    if (displayName && !displayNameMatches(personName, displayName)) {
      return { status: "name_mismatch", displayName };
    }
    return { status: "verified", displayName, avatarUrl: profile.avatarUrl, followers: profile.followers };
  } catch {
    return { status: "unavailable" };
  }
}
