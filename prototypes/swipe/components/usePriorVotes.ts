import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthState } from "@/hooks/useAuthState";
import { swipeKeys } from "@/lib/queryKeys";
import { getUserInfo } from "@/utils/userStorage";
import { statusKey, statusRequest } from "./swipeLogic";
import type { SwipeDeck } from "./useSwipeDeck";

/** The route takes at most this many pairs a request. */
const BATCH = 50;

/**
 * For a signed-in fan, which nominations in the deck they voted on before,
 * through the same batch route the fan home and the engage flow read
 * (POST /api/v2/batch-vote-status). Those leave the part of the deck they have
 * not reached yet, so a returning fan is never asked twice.
 */
export function usePriorVotes(deck: SwipeDeck): void {
  const { userSignedIn, isLoaded } = useAuthState();
  const email = isLoaded && userSignedIn ? getUserInfo()?.email ?? "" : "";
  const rooms = deck.rooms;

  const { data } = useQuery({
    queryKey: swipeKeys.prior(email, rooms.length),
    enabled: Boolean(email) && deck.ready,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string[]> => {
      const asked = rooms.map((room) => ({ room, req: statusRequest(room), key: statusKey(room) })).filter((a) => a.req && a.key);
      const voted: string[] = [];
      for (let i = 0; i < asked.length; i += BATCH) {
        const slice = asked.slice(i, i + BATCH);
        const res = await fetch("/api/v2/batch-vote-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, nominations: slice.map((a) => a.req) }),
        });
        if (!res.ok) throw new Error("vote_status_unavailable");
        const body = (await res.json()) as { success?: boolean; data?: { statuses?: Record<string, boolean> } };
        const statuses = body.data?.statuses ?? {};
        for (const a of slice) if (statuses[a.key!]) voted.push(a.room.id);
      }
      return voted;
    },
  });

  const applied = useRef(false);
  const apply = deck.applyPrior;
  useEffect(() => {
    if (!data || applied.current) return;
    applied.current = true;
    apply(data);
  }, [apply, data]);
}
