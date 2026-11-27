import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import type { SignatureTarget } from "@/lib/nomination/voteCastEvent";
import type { SpinLanding } from "./types";

/**
 * A Spin yes is a real vote, written through the site's one vote action (`castVoteAction`, via
 * `app/_shared/sections/play/spin/playVote.ts`), so a pairing nobody has asked for yet becomes a
 * real nomination the moment someone backs it: a nomination IS the votes on a pairing. Every Spin
 * person is a real dLogos profile and every show a real dLogos podcast, so there is nothing to
 * create first. This module holds the pure parts the play sections share.
 */

/** Where the vote came from, on the vote's analytics event. */
export const SPIN_SURFACE = "spin";

/**
 * The vote target for a pairing. It carries BOTH images and the split name,
 * because the vote mints the nomination's share card from exactly these
 * fields: a target without the show's artwork pinned an initials plate as the
 * nomination's og:image (BLD-2494, g186).
 */
export function voteTarget(landing: SpinLanding): SignatureTarget | null {
  const { speaker, show } = landing;
  if (!speaker.dlogosSlug || !show.dlogosId || !show.dlogosSlug) return null;
  const [first, ...rest] = speaker.name.trim().split(/\s+/);
  const handle = speaker.xHandle?.replace(/^@/, "");
  const identity: UserIdentity = {
    first_name: first,
    last_name: rest.join(" "),
    slug: speaker.dlogosSlug,
    image_url: speaker.imageUrl,
    ...(handle ? { x_handle: `@${handle.toLowerCase()}` } : {}),
  };
  const podcast = { id: show.dlogosId, name: show.name, slug: show.dlogosSlug, image_url: show.imageUrl } as Podcast;
  return { speaker: identity, podcast };
}

export type SpinVoteOutcome =
  | { ok: true; alreadySigned: boolean; number: number | null; /** The signature row, for a clip to attach to. */ signatureId: string | null }
  | { ok: false; reason: "needs-auth" | "unresolvable" | "failed" };

/* ── Surviving an X or Google sign-in ─────────────────────────────── */

/**
 * X and Google sign-in leave the page. The pairing the fan just backed is
 * written down before they go and read back when /spin loads signed in, so
 * they land on say-why for it instead of on the home screen. Ten minutes, the
 * same window as the nominate flow: a stale record re-opening a vote someone
 * abandoned long ago would be a vote they did not ask for.
 */
const PENDING_KEY = "dlogos_pending_spin_vote";
/** A page's own Spin keeps its pending vote under its own key, so it never resumes /spin's, or another page's. */
export function pendingSpinKey(surface: string): string {
  return surface === SPIN_SURFACE ? PENDING_KEY : `${PENDING_KEY}:${surface}`;
}
const PENDING_MS = 10 * 60 * 1000;

export function savePendingSpin(landingId: string, now = Date.now(), key = PENDING_KEY): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({ landingId, at: now }));
  } catch {
    /* private window: the fan starts over after the redirect */
  }
}

/** The pairing to resume, or null (none, unreadable, or older than ten minutes). Reading does not clear it. */
export function peekPendingSpin(now = Date.now(), key = PENDING_KEY): string | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(key) ?? "null") as { landingId?: unknown; at?: unknown } | null;
    if (!raw || typeof raw.landingId !== "string" || typeof raw.at !== "number") return null;
    return now - raw.at <= PENDING_MS ? raw.landingId : null;
  } catch {
    return null;
  }
}

export function clearPendingSpin(key = PENDING_KEY): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* nothing to clear */
  }
}
