"use client";

import React from "react";
import { Share2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import type { ConversationData } from "./types";
import { CountUpNumber } from "./CountUpNumber";

interface VoteCardProps {
  data: ConversationData;
  votesCount: number;
  hasVoted: boolean;
  onVote: () => void;
  onShare: () => void;
}

/**
 * The nomination sign-form, prototype-sized: big verified-votes count, FOMO
 * milestone bar (same helper the real page uses), voter hex stack, and the
 * primary CTA. Lives in the sticky right rail on desktop and inline under the
 * hero on smaller screens — same as NominationSignForm on the real page.
 */
export function VoteCard({ data, votesCount, hasVoted, onVote, onShare }: VoteCardProps) {
  const milestone = getFOMOMilestone(votesCount);
  const pct = Math.min(100, Math.round((votesCount / milestone) * 100));

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="text-center">
        <CountUpNumber
          value={votesCount}
          className="text-5xl font-black tabular-nums tracking-tight text-gray-900 dark:text-white"
        />
        <div className="font-dm-sans mt-1 text-xs uppercase tracking-[0.14em] text-gray-500">
          Verified votes
        </div>
      </div>

      <div className="mt-5">
        <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-dld-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-dld-violet via-purple-400 to-dld-violet/70 transition-all duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="font-dm-sans mt-1.5 flex items-center justify-between text-xs text-gray-500">
          <span>
            {hasVoted ? (
              <>
                You&apos;re voter{" "}
                <span className="font-semibold text-gray-900 dark:text-white">
                  #{votesCount.toLocaleString()}
                </span>
              </>
            ) : (
              `${(milestone - votesCount).toLocaleString()} votes to go`
            )}
          </span>
          <span className="tabular-nums">
            Next goal: <span className="font-semibold text-gray-900 dark:text-white">{milestone.toLocaleString()}</span>
          </span>
        </div>
      </div>

      {hasVoted ? (
        <Button variant="secondary" size="lg" className="mt-5 w-full" onClick={onShare}>
          <Share2 className="h-4 w-4" aria-hidden />
          Voted — now rally more
        </Button>
      ) : (
        <Button variant="primary" size="lg" className="mt-5 w-full" onClick={onVote}>
          <Wand2 className="h-4 w-4" aria-hidden />
          Add your voice
        </Button>
      )}

      <div className="mt-4 flex items-center justify-center gap-3">
        <div className="flex -space-x-2">
          {data.supporters.slice(0, 5).map((s) => (
            <HexagonVoterAvatar
              key={s.id}
              src={s.avatar ?? null}
              alt={s.name}
              initials={s.initials}
              size="sm"
              className="ring-2 ring-white dark:ring-[#090909]"
            />
          ))}
        </div>
        <p className="font-dm-sans text-xs text-gray-500">
          Free to vote · both camps welcome
        </p>
      </div>
    </div>
  );
}
