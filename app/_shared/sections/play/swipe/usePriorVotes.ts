import { useEffect, useEffectEvent, useRef } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { statusKey, statusRequest } from "@/lib/swipe/swipeLogic";
import { loadPriorVotes } from "../actions";
import type { SwipeDeck } from "./useSwipeDeck";

/** The vote-status read takes at most this many pairs a call. */
const BATCH = 50;

/**
 * For a signed-in fan, which nominations in the deck they voted on before (`loadPriorVotes`, the
 * batch vote-status read for the session's own address). Those leave the part of the deck they have
 * not reached yet, and the card on top unless the fan is mid-way through it (`holdCurrent`), so a
 * returning fan is never asked twice. Asked once per deck; the answer is applied to the deck as it
 * is when the read lands, not as it was when it was asked.
 */
export function usePriorVotes(deck: SwipeDeck, holdCurrent: () => boolean): void {
  const { userSignedIn, isLoaded } = useAuthState();
  const signedIn = isLoaded && userSignedIn;
  const applied = useRef(false);
  const { rooms, ready } = deck;
  const apply = useEffectEvent((voted: string[]) => deck.applyPrior(voted, holdCurrent()));

  useEffect(() => {
    if (!signedIn || !ready || applied.current) return undefined;
    applied.current = true;
    void (async () => {
      const asked = rooms.map((room) => ({ room, req: statusRequest(room), key: statusKey(room) })).filter((a) => a.req && a.key);
      const voted: string[] = [];
      for (let i = 0; i < asked.length; i += BATCH) {
        const slice = asked.slice(i, i + BATCH);
        const result = await loadPriorVotes(slice.map((a) => a.req)).catch(() => null);
        // Not knowing is not "voted": a failed read leaves the deck as it is.
        if (!result?.success || !result.data) return;
        for (const a of slice) if (result.data.statuses[a.key!]) voted.push(a.room.id);
      }
      if (voted.length) apply(voted);
    })();
    return undefined;
  }, [signedIn, ready, rooms]);
}
