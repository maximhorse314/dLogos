import { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import { useAuthState } from "@/hooks/useAuthState";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS, type EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";
import { isNominateFlowOpen } from "@/components/nominate/flowOpen";
import { peekPendingFlow, type PendingFlowRecord } from "@/prototypes/nominate/components/pendingFlow";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

/**
 * The config that reopens a saved flow through the SAME door it was saved
 * from. NominateFlow's own restore does the rest (the pair, the comment, the
 * comment step, the vote replay), and it only accepts a record from its own
 * door, so this has to match it exactly:
 *
 * - "nominate" (the full journey: the hero, the Nav, a "Start a nomination"):
 *   opened unseeded; the restore fills the pair in.
 * - "quick" (a card's Vote): opened LOCKED on the record's own pair, because a
 *   quick flow restores only the pair it is seeded with. Only the keys matter
 *   here; the restore replaces both halves with the record's own.
 */
export function openConfigForRecord(record: PendingFlowRecord): EngageOpenConfig {
  if (record.entry === "quick") {
    return {
      intent: ENGAGE_INTENTS.QUICK_VOTE,
      // QUICK_VOTE is a scoped intent; a scoped config carries its context.
      context: `${record.show.id ?? record.show.slug}:${record.speaker.key}`,
      initialSpeaker: {
        slug: record.speaker.slug,
        x_handle: record.speaker.handle ?? undefined,
        first_name: record.speaker.name,
      } as UserIdentity,
      initialPodcast: {
        id: record.show.id,
        slug: record.show.slug,
        name: record.show.name,
        image_url: record.show.imageUrl,
      } as Podcast,
    };
  }
  return { intent: ENGAGE_INTENTS.START_CAMPAIGN, deferAuthUntilSubmit: true };
}

/**
 * Puts a fan back where they left off after X or Google sign-in.
 *
 * Those are full-page redirects, but the CALLBACK page itself mounts this
 * same layout (AppLayout wraps `/auth/*` too), so this component is already
 * on screen the moment the callback flips `userSignedIn`. That first sign-in
 * is seen on the CALLBACK'S url, not on the page the record was saved for,
 * so the old "check once, ever" version compared the record's path against
 * `/auth/signin-with-google-callback`, always lost, and then never looked
 * again: the callback's `router.replace(returnTo)` back to "/" is a
 * client-side route change, this component stays mounted across it, and
 * nothing re-ran the check. The fan landed on their dashboard with the vote
 * still sitting unwritten in localStorage.
 *
 * The fix is to re-run the check on every route change, keyed to the router
 * (not just sign-in), and only skip if we already attempted this exact saved
 * record (`savedAt`), not "only once ever" and not "once per path", so a
 * route away from "/" and back does not reopen a record we already handled.
 * The flow saves its pair and comment first (pendingFlow.ts); a flow that
 * lives in a modal (the landing hero, the Nav's "Start a nomination", a
 * card's Vote) is not open when the page loads again, so nothing read the
 * record without this. /nominate needs none of this: the flow IS that page
 * and restores itself (and it is a bare page this layout never wraps).
 *
 * The record's own `path` is `window.location.pathname` at save time (no
 * query, no route pattern), so the comparison reads the same off
 * `window.location` rather than `router.pathname` (a route *pattern* like
 * `/podcasts/[slug]`, which would never match a real path) or `router.asPath`
 * (carries the query string). `router.asPath` only serves as the effect's
 * re-run trigger: by the time the effect body runs, `window.location` has
 * already caught up to it.
 *
 * It stands down when a flow is already open. Email sign-in happens in place,
 * so the fan's own flow is still up and replays the vote itself; a leftover
 * record from an abandoned OAuth attempt must not open a second one over it.
 */
export function PendingFlowResume() {
  const { userSignedIn, isLoaded } = useAuthState();
  const { open, modal } = useNominateFlow();
  const { asPath } = useRouter();
  const attemptedFor = useRef<number | null>(null);

  useEffect(() => {
    if (!isLoaded || !userSignedIn) return;
    if (isNominateFlowOpen()) return;
    const record = peekPendingFlow();
    if (!record || record.path !== window.location.pathname) return;
    if (attemptedFor.current === record.savedAt) return;
    attemptedFor.current = record.savedAt;
    open(openConfigForRecord(record), { kind: record.entry });
  }, [isLoaded, userSignedIn, open, asPath]);

  return modal;
}
