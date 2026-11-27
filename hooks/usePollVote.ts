import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { getUserInfo } from "@/utils/userStorage";
import type { Poll } from "@/services/polls";
import { readMyPollVotes, readOrCreateAnonId, rememberMyVote } from "@/lib/polls/voteStorage";

/**
 * THE way a poll vote is cast from the browser.
 *
 * The write and the analytics event happen together, in here, so a vote
 * literally cannot be recorded without being captured — the same structural
 * guarantee `useShare` gives sharing. Every surface (index card, permalink,
 * podcast-page inline form, rail strip) calls this hook; none of them names an
 * event or knows the endpoint.
 *
 * Do NOT add a second path that POSTs to /vote directly. Two parallel vote
 * writers is exactly how the nomination side ended up with three sets of
 * side effects and two of them missing (g122, d12).
 */

// The two localStorage keys (anon id, what this browser answered) live in one
// pure module so the App Router copy of this hook shares them. Re-exported here
// so existing importers of `readMyPollVotes` are unchanged.
export { readMyPollVotes };

export interface UsePollVoteArgs {
  poll: Poll;
  /** Where the vote was cast from, for the breakdown. */
  surface: string;
  /** Which option this viewer already picked, if any. */
  initialVotedOptionId?: string | null;
  /**
   * Fired with the server-settled poll once a vote lands, so a surface holding
   * several cards can keep its own aggregate honest. Without it a page-level
   * total is frozen at whatever SSR rendered and drifts from the cards below it.
   */
  onVoted?: (poll: Poll) => void;
}

export interface UsePollVoteResult {
  votedOptionId: string | null;
  /** Server-settled poll, once a vote lands. */
  poll: Poll;
  isVoting: boolean;
  error: string | null;
  vote: (optionId: string) => Promise<void>;
}

export function usePollVote({
  poll: initialPoll,
  surface,
  initialVotedOptionId = null,
  onVoted,
}: UsePollVoteArgs): UsePollVoteResult {
  const [poll, setPoll] = useState<Poll>(initialPoll);
  const [votedOptionId, setVotedOptionId] = useState<string | null>(initialVotedOptionId);
  const [isVoting, setIsVoting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Adopt a viewer vote that arrives AFTER mount.
   *
   * `useState(initialVotedOptionId)` only reads its argument on the first
   * render, and the page can only learn what this browser answered in an effect
   * (localStorage during render is a hydration mismatch). Without this the card
   * stayed on "Vote to see results" after a refresh even though the page knew
   * the answer — which is exactly the bug this was meant to fix.
   *
   * Only fills a blank: a vote just cast in this session must never be
   * overwritten by a slower-arriving prop.
   */
  useEffect(() => {
    if (initialVotedOptionId) setVotedOptionId((cur) => cur ?? initialVotedOptionId);
  }, [initialVotedOptionId]);

  // Held in a ref so an inline callback from the caller does not re-create
  // `vote` on every render.
  const onVotedRef = useRef(onVoted);
  useEffect(() => {
    onVotedRef.current = onVoted;
  }, [onVoted]);

  const vote = useCallback(
    async (optionId: string) => {
      if (votedOptionId || isVoting || poll.status !== "open") return;

      // Optimistic: reveal immediately, roll back if the server disagrees. The
      // counts are corrected from the response rather than guessed at.
      const previous = votedOptionId;
      setVotedOptionId(optionId);
      setIsVoting(true);
      setError(null);

      try {
        const res = await fetch(`/api/v2/polls/${encodeURIComponent(poll.slug)}/vote`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ option_id: optionId, anon_id: readOrCreateAnonId() }),
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || `vote failed (${res.status})`);
        }

        if (json.data?.poll) {
          const settledPoll = json.data.poll as Poll;
          setPoll(settledPoll);
          onVotedRef.current?.(settledPoll);
        }
        const settled = (json.data?.viewer?.votedOptionId as string | undefined) ?? optionId;
        setVotedOptionId(settled);
        // Recorded whether or not this request created the row: a duplicate
        // means this browser had already answered, which is exactly what the
        // next page load needs to know.
        rememberMyVote(poll.id, settled);

        // Fires only on a recorded vote, so a double-submit does not inflate the
        // event count the way it would if this sat next to the click.
        if (json.data?.recorded) {
          captureEvent(ANALYTICS_EVENTS.polls.voted, {
            poll_id: poll.id,
            poll_slug: poll.slug,
            option_id: settled,
            kind: poll.kind,
            archetype: poll.archetype,
            subject_type: poll.subject?.type ?? null,
            surface,
            signed_in: Boolean(getUserInfo()?.id),
          });
        }
      } catch (e) {
        setVotedOptionId(previous);
        setError(e instanceof Error ? e.message : "vote failed");
      } finally {
        setIsVoting(false);
      }
    },
    [isVoting, poll, surface, votedOptionId],
  );

  return useMemo(
    () => ({ votedOptionId, poll, isVoting, error, vote }),
    [votedOptionId, poll, isVoting, error, vote],
  );
}
