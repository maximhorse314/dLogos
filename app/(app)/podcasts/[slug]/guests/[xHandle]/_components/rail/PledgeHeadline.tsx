import type { ReactNode } from "react";
import { formatCents } from "@/lib/pledging/shared";

/**
 * The sign card's headline once pledging is live, in GoFundMe's shape (2026-10-07
 * review): "$445 pledged of $500" on one line with the next goal inline, then the
 * backers and verified votes in a quieter line under it. The word is "pledged", never
 * "raised": nothing is collected until the episode is published (d7, D1).
 *
 * The goal is `pledgeMilestoneCents` via `railHeadline`, the ladder the Pledges section
 * and the share cards use. `info` is the votes tooltip trigger, passed in so this stays
 * a server component.
 */
export function PledgeHeadline({
  totalCents,
  goalCents,
  backers,
  votes,
  info,
}: {
  totalCents: number;
  goalCents: number;
  backers: number;
  votes: number;
  info?: ReactNode;
}) {
  return (
    <div className="text-left">
      <p data-testid="rail-pledged-line" className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span data-rail-pledged className="text-[32px] font-black leading-none tracking-tight text-gray-900 dark:text-white">
          {formatCents(totalCents)}
        </span>{" "}
        <span className="text-lg font-bold text-gray-900 dark:text-white">pledged</span>{" "}
        <span className="text-lg text-gray-500 dark:text-gray-400">of {formatCents(goalCents)}</span>
      </p>
      <p data-testid="rail-pledged-sub" className="mt-1.5 flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
        <span>
          {backers.toLocaleString()} {backers === 1 ? "backer" : "backers"} · {votes.toLocaleString()}{" "}
          {votes === 1 ? "verified vote" : "verified votes"}
        </span>
        {info}
      </p>
    </div>
  );
}
