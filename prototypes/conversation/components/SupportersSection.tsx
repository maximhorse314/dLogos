"use client";

import React, { useState } from "react";
import { Quote } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { ConversationData, ConversationSupporter } from "./types";
import { SectionShell } from "./SectionShell";

interface SupportersSectionProps {
  data: ConversationData;
  votesCount: number;
}

function SupporterRow({ supporter }: { supporter: ConversationSupporter }) {
  return (
    <div className="group flex items-start gap-4 border-b border-gray-100 py-5 last:border-0 dark:border-gray-800">
      <HexagonVoterAvatar
        src={supporter.avatar ?? null}
        alt={supporter.name}
        initials={supporter.initials}
        size="sm"
        variant={supporter.early ? "gold" : "teal"}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-author text-sm font-semibold text-gray-900 dark:text-white">
            {supporter.name}
          </span>
          <span className="text-xs text-gray-500">{supporter.handle}</span>
          {supporter.early && (
            <span className="inline-flex items-center rounded-full bg-dld-gold2/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-dld-gold2">
              Early voice
            </span>
          )}
          {supporter.wantsVenue && (
            <span className="inline-flex items-center rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-700 ring-1 ring-violet-500/20 dark:bg-violet-500/10 dark:text-violet-300">
              Wants it on {supporter.wantsVenue}
            </span>
          )}
          <span className="text-xs text-gray-400 dark:text-gray-600">· {supporter.whenLabel}</span>
        </div>
        {supporter.comment && (
          <div className="font-dm-sans mt-1.5 flex items-start gap-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
            <Quote className="mt-0.5 h-3 w-3 flex-shrink-0 text-gray-400 dark:text-gray-700" aria-hidden />
            <span>{supporter.comment}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function SupportersSection({ data, votesCount }: SupportersSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? data.supporters : data.supporters.slice(0, 5);

  return (
    <SectionShell
      id="supporters"
      kicker="The wall"
      title="Supporters"
      subtitle={`${votesCount.toLocaleString()} people catalyzing dialogue`}
    >
      <div className="space-y-1">
        {visible.map((s) => (
          <SupporterRow key={s.id} supporter={s} />
        ))}
      </div>
      {!expanded && data.supporters.length > 5 && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="rounded-full border border-gray-200 bg-gray-100 px-5 py-2 text-sm font-medium text-gray-700 transition hover:border-dld-violet/40 dark:border-dld-white/10 dark:bg-dld-white/[0.06] dark:text-gray-300 dark:backdrop-blur-sm"
          >
            Show more supporters
          </button>
        </div>
      )}
    </SectionShell>
  );
}
