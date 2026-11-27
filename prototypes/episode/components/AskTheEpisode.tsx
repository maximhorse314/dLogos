"use client";

import React from "react";
import { CornerDownLeft, Play, Search } from "lucide-react";
import { GlassCard, V3SectionHeader } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import type { AskAnswer, EpisodeData } from "./types";
import { useEpisodePlayer } from "./playerContext";

export function AskTheEpisode({ data }: { data: EpisodeData }) {
  const { seek } = useEpisodePlayer();
  const [query, setQuery] = React.useState("");
  const [answer, setAnswer] = React.useState<AskAnswer | null>(null);
  const [asked, setAsked] = React.useState(false);

  const run = (q: string) => {
    const text = q.trim().toLowerCase();
    setAsked(true);
    if (!text) return setAnswer(null);
    const tokens = text.split(/\s+/).filter((t) => t.length > 2);
    let best: AskAnswer | null = null;
    let bestScore = 0;
    for (const qa of data.askAnswers) {
      const hay = `${qa.q} ${qa.a}`.toLowerCase();
      const score = tokens.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0);
      if (score > bestScore) { bestScore = score; best = qa; }
    }
    setAnswer(best ?? data.askAnswers[0]);
  };

  const speakerName = (id: string) => data.speakers.find((s) => s.id === id)?.name ?? "";

  return (
    <section className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader title="Ask the episode" subtitle="AI search across the full transcript. Returns the exact passage and seeks the player.">
        <form
          onSubmit={(e) => { e.preventDefault(); run(query); }}
          className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm transition focus-within:border-dld-violet/50 dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:shadow-none"
        >
          <Search className="h-4 w-4 flex-shrink-0 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="What did Dario say about interpretability?"
            className="flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
          />
          <Button type="submit" variant="primary" size="sm" className="!h-8 !px-3 !text-xs">
            Ask
            <CornerDownLeft className="h-3 w-3" />
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap gap-2">
          {data.askAnswers.slice(0, 4).map((qa) => (
            <button
              key={qa.id}
              type="button"
              onClick={() => { setQuery(qa.q); run(qa.q); }}
              className="rounded-full border border-dld-violet/20 bg-dld-violet/10 px-3 py-1 text-xs font-medium text-dld-violet transition hover:bg-dld-violet/20"
            >
              {qa.q}
            </button>
          ))}
        </div>

        {asked && answer && (
          <GlassCard hover={false} className="mt-5 border-dld-violet/30 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-dld-violet">
                {speakerName(answer.speakerId)} · {answer.timestamp}
              </span>
              <Button variant="primary" size="sm" className="!h-7 !px-2.5 !text-[11px]" onClick={() => seek(answer.seconds)}>
                <Play className="h-3 w-3" />
                Play
              </Button>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-gray-800 dark:text-gray-100">{answer.a}</p>
          </GlassCard>
        )}
      </V3SectionHeader>
    </section>
  );
}
