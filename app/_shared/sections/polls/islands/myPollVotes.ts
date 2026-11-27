"use client";

import { useSyncExternalStore } from "react";
import { MY_POLL_VOTES_EVENT, readMyPollVotes, readMyPollVotesRaw } from "@/lib/polls/voteStorage";

/**
 * What this browser has answered (poll id -> option id), read without a hydration mismatch. The
 * server snapshot is empty (it knows nothing about an anonymous voter); the client snapshot is
 * localStorage, so React re-renders with it right after hydration. It also follows a vote cast on
 * this page (`rememberMyVote` fires MY_POLL_VOTES_EVENT) and one cast in another tab (`storage`).
 */
const NO_VOTES: Record<string, string> = {};
let snapshotRaw: string | null = null;
let snapshotValue: Record<string, string> = NO_VOTES;

function myVotesSnapshot(): Record<string, string> {
  const raw = readMyPollVotesRaw();
  if (raw !== snapshotRaw) {
    snapshotRaw = raw;
    snapshotValue = raw ? readMyPollVotes() : NO_VOTES;
  }
  return snapshotValue;
}

function subscribeMyVotes(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(MY_POLL_VOTES_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(MY_POLL_VOTES_EVENT, onChange);
  };
}

export function useMyPollVotes(): Record<string, string> {
  return useSyncExternalStore(subscribeMyVotes, myVotesSnapshot, () => NO_VOTES);
}
