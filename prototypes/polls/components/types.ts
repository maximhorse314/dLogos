/** What the poll decides: the next guest, the episode's shape, or a cause. */
export type PollKind = "guest" | "format" | "cause";

export interface PollOption {
  label: string;
  /** Share of the vote. Integers, summing to 100 per poll (test-enforced). */
  pct: number;
  /** Resolved polls only: the option that carried. */
  won?: boolean;
}

export interface Poll {
  id: string;
  kind: PollKind;
  /** Who asked. A show or dLogos editorial, never a named individual. */
  by: string;
  question: string;
  /** What the result changes. One clause, twelve words or fewer (test-enforced). */
  stake: string;
  options: PollOption[];
  votes: number;
  /** ISO date. For resolved polls, the day it closed. */
  closesAt: string;
  resolved?: boolean;
  /** Resolved polls only: what happened after. */
  outcome?: string;
}
