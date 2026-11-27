"use client";

import React, { useEffect, useState } from "react";
import { ChevronUp, HelpCircle, Lightbulb } from "lucide-react";
import type { ConversationData, ConversationSpeaker, ConversationTopic, Duo } from "./types";
import { DuoRingAvatar } from "./DuoRingAvatar";
import { followersLabel } from "./duoTokens";

interface HeroSectionProps {
  data: ConversationData;
  /** Live topic list — the hero chip rotates through these. */
  topics: ConversationTopic[];
  votedTopicIds: ReadonlySet<string>;
  onTopicUpvote: (id: string) => void;
}

function SpeakerColumn({ speaker, duo }: { speaker: ConversationSpeaker; duo: Duo }) {
  return (
    <div className="flex max-w-[240px] flex-col items-center text-center">
      <DuoRingAvatar
        duo={duo}
        src={speaker.image}
        alt={speaker.name}
        size={160}
        sizeClassName="h-24 w-24 sm:h-40 sm:w-40"
      />
      <div className="mt-5 text-lg font-bold text-gray-900 dark:text-white sm:text-xl">{speaker.name}</div>
      <div className="font-dm-sans mt-1 text-sm leading-snug text-gray-600 dark:text-gray-400">
        {speaker.stance}
      </div>
      <div className="mt-2 text-xs text-gray-500 dark:text-gray-600">
        {speaker.handle} · {followersLabel(speaker.followers)} followers
      </div>
    </div>
  );
}

/**
 * Nomination-style hero: left-aligned title block ("Get X and Y …"), the
 * "to discuss" chip with the top-voted topic, then the debate prototype's
 * tale-of-the-tape — two toned ring avatars around a stamped gold ×.
 */
export function HeroSection({ data, topics, votedTopicIds, onTopicUpvote }: HeroSectionProps) {
  const { speakerA, speakerB } = data;

  // Rotating "to discuss" chip — same cadence as the nomination page (2.6s).
  const [rotatingIndex, setRotatingIndex] = useState(0);
  useEffect(() => {
    if (topics.length === 0) return;
    const interval = setInterval(() => {
      setRotatingIndex((prev) => (prev + 1) % topics.length);
    }, 2600);
    return () => clearInterval(interval);
  }, [topics.length]);
  const current: ConversationTopic | undefined = topics[rotatingIndex % Math.max(1, topics.length)];
  const currentVoted = current ? votedTopicIds.has(current.id) : false;

  const scrollToShape = () => {
    document.getElementById("shape")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section className="pt-2">
      <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-dld-gold2">
        The conversation the world wants next
      </div>

      <h1 className="font-author mt-3 text-3xl font-bold leading-tight text-gray-900 dark:text-white sm:text-4xl lg:text-5xl">
        Get {speakerA.name} and {speakerB.name} in one conversation
      </h1>

      <p className="font-dm-sans mt-4 max-w-2xl text-sm leading-relaxed text-gray-600 dark:text-gray-400 sm:text-base">
        {data.context}
      </p>

      {/* Compact rotating topic chip — [↑ votes] [icon  topic text…] */}
      {current && (
        <div className="mt-5 inline-flex max-w-full items-stretch overflow-hidden rounded-xl border border-gray-200/80 dark:border-dld-white/[0.08]">
          <button
            type="button"
            onClick={() => onTopicUpvote(current.id)}
            aria-pressed={currentVoted}
            className={`flex items-center gap-1.5 px-3 py-2 transition-colors ${
              currentVoted
                ? "bg-dld-violet/[0.10] text-dld-violet"
                : "bg-gray-50 text-gray-900 hover:text-dld-violet dark:bg-dld-white/[0.06] dark:text-white dark:hover:text-dld-violet"
            }`}
          >
            <ChevronUp className={`h-3.5 w-3.5 ${currentVoted ? "" : "text-dld-gold2"}`} aria-hidden />
            <span className="text-xs font-semibold tabular-nums">{current.votes.toLocaleString()}</span>
          </button>
          <button
            type="button"
            onClick={scrollToShape}
            className="flex min-w-0 cursor-pointer items-center gap-1.5 px-3 py-2 transition-colors hover:bg-violet-50/50 dark:hover:bg-dld-violet/5"
          >
            {current.type === "question" ? (
              <HelpCircle className="h-3.5 w-3.5 flex-shrink-0 text-violet-500" aria-hidden />
            ) : (
              <Lightbulb className="h-3.5 w-3.5 flex-shrink-0 text-amber-500" aria-hidden />
            )}
            <span className="font-dm-sans truncate text-xs text-gray-600 dark:text-gray-300">
              {current.text}
            </span>
          </button>
        </div>
      )}

      {/* Tale of the tape */}
      <div className="flex items-center justify-center gap-3 pb-6 pt-12 sm:gap-10">
        <SpeakerColumn speaker={speakerA} duo="A" />

        {/* The × centerpiece — stamps in like the debate's VS, but speaks the
            dLogos "Guest x Podcast" language. */}
        <div
          className="dld-x-stamp font-author select-none bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-4xl font-black italic text-transparent sm:text-7xl"
          aria-hidden
        >
          ×
          <style jsx>{`
            .dld-x-stamp {
              animation: dld-x-in 600ms cubic-bezier(0.18, 0.8, 0.32, 1.2) both;
              animation-delay: 320ms;
              filter: drop-shadow(0 0 24px rgba(255, 204, 95, 0.35));
            }
            @keyframes dld-x-in {
              0%   { transform: scale(0.4) rotate(-12deg); opacity: 0; }
              60%  { transform: scale(1.25) rotate(3deg); opacity: 1; }
              100% { transform: scale(1) rotate(0deg); opacity: 1; }
            }
            @media (prefers-reduced-motion: reduce) {
              .dld-x-stamp { animation: none; }
            }
          `}</style>
        </div>

        <SpeakerColumn speaker={speakerB} duo="B" />
      </div>
    </section>
  );
}
