import { useEffect, useRef, useState } from "react";
import {
  NOMINATION_VOTE_CAST_EVENT,
  NOMINATION_VOTE_UNCAST_EVENT,
  type NominationVoteCast,
} from "@/lib/nomination/voteCastEvent";

/** How long a board row glows after a vote lands on it. */
export const VOTE_GLOW_MS = 2800;

/** A vote this page just cast, on one board row. */
export interface JustVoted {
  /** The row's count from the server when the vote went in. */
  base: number;
  cast: NominationVoteCast;
}

/**
 * A row's count with this page's new vote in it: one more than it was when the vote went in, until the server's own
 * figure passes that. A refetch that lands before the vote is counted cannot take it back, and one that includes it
 * does not count it twice.
 */
export function countWithVote(serverCount: number, voted: JustVoted | undefined): number {
  return voted ? Math.max(serverCount, voted.base + 1) : serverCount;
}

interface UseJustVotedOptions {
  /** This board's row key for the vote, or null when the vote belongs to another board. */
  keyOf: (cast: NominationVoteCast) => string | null;
  /** The row's server count right now, or null when the board has no such row (the vote started a nomination). */
  countOf: (key: string) => number | null;
  /** Refetch the board from the server. */
  refresh: () => void;
}

/**
 * Votes cast anywhere on the page, applied to one board the moment they are counted: the board reads `voted` to step
 * the row's count up (or add the row) and `glowKey` to light it, then `refresh` reconciles with the server once the
 * vote is written. A vote glows once: Swipe's pending vote glows at the swipe, and its write only refetches.
 */
export function useJustVoted({ keyOf, countOf, refresh }: UseJustVotedOptions): {
  voted: Record<string, JustVoted>;
  glowKey: string | null;
} {
  // The ref is what the listeners read (a second event can arrive before a render); the state is what renders.
  const votedRef = useRef<Record<string, JustVoted>>({});
  const [voted, setVoted] = useState<Record<string, JustVoted>>({});
  const [glowKey, setGlowKey] = useState<string | null>(null);
  // The latest callbacks, read when a vote lands, so the listeners are bound once.
  const latest = useRef({ keyOf, countOf, refresh });
  latest.current = { keyOf, countOf, refresh };
  const glowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const commit = (next: Record<string, JustVoted>) => {
      votedRef.current = next;
      setVoted(next);
    };
    const onCast = (e: Event) => {
      const cast = (e as CustomEvent<NominationVoteCast>).detail;
      const key = cast ? latest.current.keyOf(cast) : null;
      if (!cast || !key) return;
      if (!votedRef.current[key]) {
        commit({ ...votedRef.current, [key]: { base: latest.current.countOf(key) ?? 0, cast } });
        setGlowKey(key);
        if (glowTimer.current) clearTimeout(glowTimer.current);
        glowTimer.current = setTimeout(() => setGlowKey(null), VOTE_GLOW_MS);
      }
      if (!cast.pending) latest.current.refresh();
    };
    const onUncast = (e: Event) => {
      const cast = (e as CustomEvent<NominationVoteCast>).detail;
      const key = cast ? latest.current.keyOf(cast) : null;
      if (!key || !votedRef.current[key]) return;
      const next = { ...votedRef.current };
      delete next[key];
      commit(next);
      setGlowKey((g) => (g === key ? null : g));
    };
    window.addEventListener(NOMINATION_VOTE_CAST_EVENT, onCast);
    window.addEventListener(NOMINATION_VOTE_UNCAST_EVENT, onUncast);
    return () => {
      window.removeEventListener(NOMINATION_VOTE_CAST_EVENT, onCast);
      window.removeEventListener(NOMINATION_VOTE_UNCAST_EVENT, onUncast);
      if (glowTimer.current) clearTimeout(glowTimer.current);
    };
  }, []);

  return { voted, glowKey };
}
