"use client";

import React from "react";
import { Sparkles, Bot, Rocket, Cpu, Brain, Lightbulb, Globe } from "lucide-react";
import { V3SectionHeader } from "@/prototypes/v3-dwarkesh/components/V3SectionHeader";
import { DREAM_GUESTS } from "./helpers";

interface ExploreDreamGuestsProps {
  onNominate?: () => void;
}

/** Map field keywords to icons */
function getFieldIcon(field: string) {
  const f = field.toLowerCase();
  if (f.includes("ai") || f.includes("computing")) return <Bot className="w-4 h-4" />;
  if (f.includes("aerospace") || f.includes("space")) return <Rocket className="w-4 h-4" />;
  if (f.includes("semiconductor")) return <Cpu className="w-4 h-4" />;
  if (f.includes("neuro") || f.includes("safety")) return <Brain className="w-4 h-4" />;
  if (f.includes("progress") || f.includes("engineering")) return <Lightbulb className="w-4 h-4" />;
  return <Globe className="w-4 h-4" />;
}

export function ExploreDreamGuests({ onNominate }: ExploreDreamGuestsProps) {
  return (
    <V3SectionHeader
      title="Dream Guests"
      subtitle="Who should be on your favorite podcast?"
      badge={
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-dld-violet/10 text-dld-violet">
          <Sparkles className="w-3 h-3" />
          Curated
        </span>
      }
    >
      <div className="relative">
        {/* Left fade gradient */}
        <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-white dark:from-[#090909] to-transparent z-10 pointer-events-none" />
        {/* Right fade gradient */}
        <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-white dark:from-[#090909] to-transparent z-10 pointer-events-none" />

        {/* Horizontal scroll container */}
        <div className="overflow-x-auto flex gap-4 pb-4 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] px-2">
          {DREAM_GUESTS.slice(0, 6).map((guest) => (
            <div
              key={guest.id}
              className="min-w-[300px] max-w-[320px] flex-shrink-0 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-dld-violet/20 p-5 transition-all duration-200 hover:bg-gray-50 dark:hover:bg-dld-white/[0.06] hover:border-dld-violet/40 hover:shadow-md dark:hover:shadow-none"
            >
              {/* Top row: field icon + sparkles */}
              <div className="flex items-center justify-between mb-3">
                <div className="w-8 h-8 rounded-lg bg-dld-violet/10 border border-dld-violet/20 flex items-center justify-center text-dld-violet">
                  {getFieldIcon(guest.field)}
                </div>
                <Sparkles className="w-4 h-4 text-dld-violet/40" />
              </div>

              {/* Guest name */}
              <h3 className="font-author text-lg font-bold text-gray-900 dark:text-white">
                {guest.guestName}
              </h3>

              {/* Field tag */}
              <div className="mt-2">
                <span className="px-2.5 py-0.5 text-xs rounded-full bg-dld-violet/10 text-dld-violet border border-dld-violet/20">
                  {guest.field}
                </span>
              </div>

              {/* Podcast subtitle */}
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                on{" "}
                <span className="text-gray-700 dark:text-gray-300 font-medium">
                  {guest.podcastName}
                </span>
              </p>

              {/* Rationale */}
              <p className="mt-3 text-sm text-gray-600 dark:text-gray-400 leading-relaxed line-clamp-3">
                {guest.rationale}
              </p>

              {/* Nominate CTA */}
              <button
                onClick={onNominate}
                className="mt-4 w-full px-4 py-2.5 rounded-lg border border-dld-violet/30 text-dld-violet text-sm font-medium transition-all duration-200 hover:bg-dld-violet/10 hover:border-dld-violet/50 active:scale-[0.98]"
              >
                Nominate
              </button>
            </div>
          ))}
        </div>
      </div>
    </V3SectionHeader>
  );
}
