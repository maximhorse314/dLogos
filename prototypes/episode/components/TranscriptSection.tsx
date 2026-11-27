"use client";

import React from "react";
import { ChevronDown, Megaphone } from "lucide-react";
import { GlassCard, GoldRingAvatar, V3SectionHeader } from "@/components/v3";
import type { EpisodeData, TranscriptSegment } from "./types";
import { useEpisodePlayer } from "./playerContext";
import { renderWithEntities } from "./EntityHoverCard";

function Segment({ seg, data, active }: { seg: TranscriptSegment; data: EpisodeData; active: boolean }) {
  const { seek } = useEpisodePlayer();
  const speaker = data.speakers.find((s) => s.id === seg.speakerId);
  return (
    <div className={`flex gap-3 rounded-lg px-3 py-3 transition-colors ${active ? "bg-dld-violet/[0.06]" : ""}`}>
      <div className="flex-shrink-0">
        <GoldRingAvatar name={speaker?.name ?? ""} imageUrl={speaker?.image} size="sm" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-gray-900 dark:text-white">{speaker?.name}</span>
          <button type="button" onClick={() => seek(seg.seconds)} className="font-mono text-[10px] text-gray-400 transition hover:text-dld-violet">{seg.timestamp}</button>
        </div>
        {seg.fanAttribution && (
          <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-teal-500/10 px-2 py-1 text-[10px] font-semibold text-teal-700 dark:text-teal-300">
            <Megaphone className="h-3 w-3" />
            {seg.fanAttribution.avatar && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={seg.fanAttribution.avatar} alt="" className="h-4 w-4 rounded-full object-cover" />
            )}
            {seg.fanAttribution.handle} {seg.fanAttribution.note}
          </div>
        )}
        <p className="mt-1 text-sm leading-relaxed text-gray-700 dark:text-gray-300">{renderWithEntities(seg.text, seg.entities)}</p>
      </div>
    </div>
  );
}

export function TranscriptSection({ data }: { data: EpisodeData }) {
  const { currentSeconds } = useEpisodePlayer();
  const [expanded, setExpanded] = React.useState(false);

  const highlightIds = React.useMemo(
    () => new Set(data.transcript.filter((s) => s.fanAttribution || s.anchorId || (s.entities && s.entities.length > 0)).map((s) => s.id)),
    [data.transcript]
  );
  const shown = expanded ? data.transcript : data.transcript.filter((s) => highlightIds.has(s.id));
  const activeId = React.useMemo(() => {
    let id: string | null = null;
    for (const s of data.transcript) { if (s.seconds <= currentSeconds) id = s.id; else break; }
    return id;
  }, [currentSeconds, data.transcript]);

  return (
    <section id="transcript" className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader
        title="The whole conversation"
        subtitle={`${expanded ? "Full transcript." : "Highlights: fan questions, key moments, detected mentions."} Underlined names are AI-linked. Hover any of them.`}
      >
        <GlassCard hover={false} className="p-2">
          {shown.map((seg) => (
            <Segment key={seg.id} seg={seg} data={data} active={seg.id === activeId} />
          ))}
        </GlassCard>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mx-auto mt-4 flex items-center gap-1.5 rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-200"
        >
          {expanded ? "Collapse transcript" : "Expand full transcript"}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
      </V3SectionHeader>
    </section>
  );
}
