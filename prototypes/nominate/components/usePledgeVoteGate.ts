import { useEffect, useState } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { useQuickVote } from "@/hooks/useQuickVote";
import { resolvePledgeVoteGate, type PledgeVoteGate } from "./pledgeLogic";
import type { Show, Speaker } from "./data";

/**
 * The vote gate's client half (P5-R2).
 *
 * A pledge backs a nomination the fan has voted for. The gate is enforced
 * server-side (Track B, at the pledge route) and this is the part that keeps a
 * fan from meeting that refusal mid-payment: it decides whether the takeover puts
 * the vote step in front of the pledge step, so the mechanic is never hidden and
 * never dead-ends.
 *
 * THE READ IS `useQuickVote`, READ-ONLY, which is its sanctioned use (d12). Its
 * write methods are a second, deprecated vote path (g122) and are not touched
 * here; casting still goes through the flow's own `useVoteCommit`, i.e. the real
 * chokepoint.
 *
 * THREE ANSWERS, and "unknown" is the one that matters:
 *
 *  - Signed out reads as `needs-vote`, not as a refusal. The pledge step collects
 *    identity and verifies it by email before creating the vote, so a signed-out
 *    visitor reaches payment with the Supabase account the pledge route requires.
 *  - An UNREADABLE state stays `unknown` and does NOT block. The read is keyed on
 *    (podcast, handle), so an X-less nominee has no key at all, and treating that
 *    as "has not voted" would make pledging unreachable for exactly the nominees
 *    P1 made representable. The server gate is the backstop for that case, and its
 *    refusal is rendered as a sentence.
 *  - `voted` opens the pledge step directly.
 */
export function usePledgeVoteGate({
  speaker,
  show,
  enabled,
}: {
  speaker: Speaker | null;
  show: Show | null;
  /** Only reads while a pledge entry is live; every other entry skips it. */
  enabled: boolean;
}): PledgeVoteGate {
  const { userSignedIn, userInfo, isLoaded } = useAuthState();
  const handle = speaker?.handle ?? undefined;
  const podcastId = show?.id ?? undefined;

  /*
   * The read needs all three, and `useQuickVote` builds no SWR key without them —
   * so `readable` is not a convenience, it is what tells a resolved "no" apart
   * from a request that never went out.
   */
  const readable =
    enabled && isLoaded && !!userSignedIn && !!userInfo?.email && !!podcastId && !!handle;

  const { hasVoted, isLoading } = useQuickVote({
    podcastId,
    xHandle: handle,
    enabled: readable,
  });

  const [gate, setGate] = useState<PledgeVoteGate>("unknown");

  useEffect(() => {
    if (!enabled) return;

    const read: PledgeVoteGate = !isLoaded
      ? "unknown"
      : !userSignedIn
      ? "needs-vote"
      : !readable || isLoading
        ? "unknown"
        : hasVoted
          ? "voted"
          : "needs-vote";

    /*
     * Latched, so the rail cannot rearrange itself under a fan already reading
     * the beneficiary card. One extra step is a smaller harm than a moving
     * journey, and the server refuses anyway if the first answer was wrong.
     */
    setGate((previous) => resolvePledgeVoteGate(previous, read));
  }, [enabled, isLoaded, userSignedIn, readable, isLoading, hasVoted]);

  return gate;
}
