"use client";

import React, { useState } from "react";
import { Check, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { ConversationData, RelatedConversation } from "./types";
import { DuoRingAvatar } from "./DuoRingAvatar";

interface RelatedSectionProps {
  data: ConversationData;
}

function RelatedCard({
  item,
  voted,
  onVote,
}: {
  item: RelatedConversation;
  voted: boolean;
  onVote: () => void;
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-gray-200 bg-white p-6 text-center transition-all duration-300 hover:border-dld-violet/30 hover:shadow-md dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm dark:hover:shadow-none">
      <div className="flex items-center justify-center gap-3">
        <DuoRingAvatar duo="A" src={item.imageA} alt={item.nameA} size={72} sizeClassName="h-[72px] w-[72px]" glow={false} />
        <span
          className="font-author select-none bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-2xl font-black italic text-transparent"
          aria-hidden
        >
          ×
        </span>
        <DuoRingAvatar duo="B" src={item.imageB} alt={item.nameB} size={72} sizeClassName="h-[72px] w-[72px]" glow={false} />
      </div>

      <div className="mt-4 text-base font-bold text-gray-900 dark:text-white">
        {item.nameA} <span className="text-dld-gold2">×</span> {item.nameB}
      </div>
      <p className="font-dm-sans mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        {item.topicLine}
      </p>

      <div className="mt-4 flex items-baseline justify-center gap-2">
        <span className="text-3xl font-black tabular-nums tracking-tight text-gray-900 dark:text-white">
          {(item.votes + (voted ? 1 : 0)).toLocaleString()}
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">Votes</span>
      </div>

      <div className="mt-3 flex items-center justify-center gap-2 text-xs text-gray-500">
        <HexagonVoterAvatar
          src={item.lastVoter.avatar ?? null}
          alt={item.lastVoter.name}
          initials={item.lastVoter.initials}
          size="xs"
        />
        <span>
          <span className="font-medium text-gray-700 dark:text-gray-300">{item.lastVoter.name}</span> voted{" "}
          {item.lastVoter.whenLabel}
        </span>
      </div>

      <button
        type="button"
        onClick={onVote}
        disabled={voted}
        className={`font-author mt-5 flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm font-bold transition-all duration-200 ${
          voted
            ? "bg-dld-violet/20 text-dld-violet"
            : "gradient-btn relative overflow-hidden bg-dld-violet text-white active:scale-95"
        }`}
      >
        {voted ? <Check className="h-4 w-4" aria-hidden /> : <Wand2 className="h-4 w-4" aria-hidden />}
        {voted ? "Voted" : "Vote for this pairing"}
      </button>
    </div>
  );
}

export function RelatedSection({ data }: RelatedSectionProps) {
  const [votedIds, setVotedIds] = useState<ReadonlySet<string>>(new Set());

  const handleVote = (item: RelatedConversation) => {
    if (votedIds.has(item.id)) return;
    setVotedIds((prev) => new Set(prev).add(item.id));
    toast.message(`You're in for ${item.nameA} × ${item.nameB}`, {
      description: "One more conversation the world gets closer to hearing.",
      position: "bottom-right",
      duration: 3500,
    });
  };

  if (data.related.length === 0) return null;

  return (
    <section id="related" className="pb-8 pt-8 sm:pb-14 sm:pt-14">
      {/* Gold hairline divider — same treatment as the real page's closing band */}
      <div className="mb-8 h-px bg-gradient-to-r from-transparent via-dld-gold2/60 to-transparent sm:mb-14" />
      <h2 className="font-author text-3xl font-bold leading-tight text-gray-900 dark:text-white sm:text-4xl">
        You Might Also Enjoy
      </h2>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.related.map((item) => (
          <RelatedCard
            key={item.id}
            item={item}
            voted={votedIds.has(item.id)}
            onVote={() => handleVote(item)}
          />
        ))}
      </div>
    </section>
  );
}
