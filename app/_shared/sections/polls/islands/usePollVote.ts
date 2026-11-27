"use client";

import { useOptimistic, useState, useTransition } from "react";
import { readOrCreateAnonId, rememberMyVote } from "@/lib/polls/voteStorage";
import type { Poll } from "@/services/polls";
import { votePoll } from "../actions";

/**
 * THE way a poll vote is cast from an App Router page: the `votePoll` Server Action (which
 * captures `polls.voted` on the server when the vote is recorded), shown at once through
 * `useOptimistic` (the chosen option revealed, its count +1) and reconciled with the counts the
 * action returns. A failed vote rolls back and toasts the action's message; a vote the server did
 * not record (this fan had already voted) settles on their earlier choice and says so.
 */

export interface UsePollVoteArgs {
  poll: Poll;
  /** Where the vote was cast from, for the breakdown. */
  surface: "polls_index" | "polls_permalink" | "polls_permalink_related";
  /** Which option this viewer already picked (the live hole, or this browser's memory). */
  initialVotedOptionId?: string | null;
}

type Settled = { optionId: string; votes: number; options: Record<string, number> };

function withCounts(poll: Poll, votes: number, options: Record<string, number>): Poll {
  return { ...poll, votesCount: votes, options: poll.options.map((o) => ({ ...o, votesCount: options[o.id] ?? o.votesCount })) };
}

export function usePollVote({ poll: initialPoll, surface, initialVotedOptionId = null }: UsePollVoteArgs) {
  const [settled, setSettled] = useState<Settled | null>(null);
  const [isVoting, startVote] = useTransition();
  const base = settled ? withCounts(initialPoll, settled.votes, settled.options) : initialPoll;
  const voted = settled?.optionId ?? initialVotedOptionId;
  const [optimistic, castOptimistic] = useOptimistic({ poll: base, voted }, (state, optionId: string) => ({
    voted: optionId,
    poll: withCounts(
      state.poll,
      state.poll.votesCount + 1,
      Object.fromEntries(state.poll.options.map((o) => [o.id, o.votesCount + (o.id === optionId ? 1 : 0)])),
    ),
  }));

  function vote(optionId: string) {
    if (optimistic.voted || isVoting || initialPoll.status !== "open") return;
    startVote(async () => {
      castOptimistic(optionId);
      const result = await votePoll({ slug: initialPoll.slug, optionId, anonId: readOrCreateAnonId(), surface }).catch(() => null);
      if (result?.success && result.data) {
        // Remembered whether or not this request created the row: a duplicate means this browser had already answered.
        rememberMyVote(initialPoll.id, result.data.optionId);
        setSettled({ optionId: result.data.optionId, votes: result.data.votes, options: result.data.options });
        // Not recorded: the earlier vote stands, and the card swaps to it. Say why (a tab opened before that vote).
        if (!result.data.recorded) {
          const already = result.message || "You had already voted in this poll.";
          void import("sonner").then(({ toast }) => toast.info(already));
        }
        return;
      }
      const message = result?.message || "Couldn't record your vote. Please try again.";
      void import("sonner").then(({ toast }) => toast.error(message));
    });
  }

  return { poll: optimistic.poll, votedOptionId: optimistic.voted, isVoting, vote };
}
