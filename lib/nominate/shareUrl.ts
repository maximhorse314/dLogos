import type { Show, Speaker } from "./data";
import type { Payoff } from "./logic";

/**
 * What every share on the rally step points at.
 *
 * payoff.href is only non-null for a pairing that existed BEFORE the vote —
 * but by the rally step the vote HAS committed, so the nomination page exists
 * either way, at the same address useLiveRails builds for existing ones
 * (/podcasts/{show.slug}/guests/{speaker.slug ?? handle}). A bare site-root
 * link here sent people to the homepage instead of the nomination they were
 * just asked to rally for. Only a web pick that failed resolution (no slug,
 * no handle) has no page to point at.
 *
 * Its own module rather than a Steps.tsx export because the pure helper must
 * be unit-testable without dragging in Steps' import graph (useShare pulls
 * the supabase client in at module load, which a jest suite cannot construct).
 */
export function nominationShareUrl(
  payoff: Pick<Payoff, "href">,
  speaker: Pick<Speaker, "slug" | "handle">,
  show: Pick<Show, "slug">,
  origin: string,
): string {
  if (payoff.href) return `${origin}${payoff.href}`;
  const guest = speaker.slug ?? speaker.handle;
  if (guest) return `${origin}/podcasts/${show.slug}/guests/${guest}`;
  return origin;
}
