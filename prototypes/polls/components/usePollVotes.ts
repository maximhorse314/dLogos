import { useCallback, useMemo, useState } from "react";

/**
 * Session-local vote memory, shared by every poll widget a page mounts. Kept
 * out of PollCard so two renderings of the same poll (a card in the grid and
 * a strip in a rail) can never disagree about what you picked.
 */
export function usePollVotes() {
  const [votes, setVotes] = useState<Record<string, number>>({});

  const cast = useCallback((pollId: string, optionIndex: number) => {
    setVotes((v) => ({ ...v, [pollId]: optionIndex }));
  }, []);

  const count = useMemo(() => Object.keys(votes).length, [votes]);

  return { votes, cast, count };
}
