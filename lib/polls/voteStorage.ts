/**
 * What this browser knows about its poll votes — the two localStorage keys
 * both routers' poll cards share (split out of `hooks/usePollVote.ts` so the
 * App Router copy of the vote hook reads and writes the SAME keys rather than a
 * second definition of them).
 *
 * - `dlogos_poll_anon_id`: a stable per-browser key for signed-out voters, so
 *   one person gets one vote without an account.
 * - `dlogos_poll_votes`: poll id → option id, what this browser has answered.
 *   The index is CDN-cached and carries no viewer identity, so without it a
 *   refresh forgets your vote. An anonymous voter IS the browser, so the
 *   browser is the honest place to remember it.
 *
 * Every read is lazy and never happens during render: touching localStorage
 * while rendering an SSR page is a hydration mismatch (g116).
 */

const ANON_KEY = "dlogos_poll_anon_id";
const MY_VOTES_KEY = "dlogos_poll_votes";

/** Fired on this window after `rememberMyVote` writes (the `storage` event
 *  only reaches OTHER tabs), for a subscriber that wants the change live. */
export const MY_POLL_VOTES_EVENT = "dlogos:poll-votes";

export function readMyPollVotes(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(MY_VOTES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) if (typeof v === "string") out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/** The raw stored value, for a snapshot that must compare by identity. */
export function readMyPollVotesRaw(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(MY_VOTES_KEY);
  } catch {
    return null;
  }
}

export function rememberMyVote(pollId: string, optionId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MY_VOTES_KEY, JSON.stringify({ ...readMyPollVotes(), [pollId]: optionId }));
    window.dispatchEvent(new Event(MY_POLL_VOTES_EVENT));
  } catch {
    // Private browsing with storage off: the vote still counted server-side,
    // it just will not be remembered on the next load.
  }
}

/**
 * Read lazily inside the click handler rather than at module load: touching
 * localStorage during render is an SSR mismatch.
 */
export function readOrCreateAnonId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const existing = window.localStorage.getItem(ANON_KEY);
    if (existing) return existing;
    const minted =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `anon-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    window.localStorage.setItem(ANON_KEY, minted);
    return minted;
  } catch {
    // Private browsing with storage disabled: the vote still goes through as an
    // anonymous one-off, it just cannot be deduplicated for this visitor.
    return null;
  }
}
