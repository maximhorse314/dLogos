"use client";

import React, { useEffect, useRef, useState } from "react";
import { Sparkles, ArrowUpRight, DollarSign, Mic, Radio, Users } from "lucide-react";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { useRecentPledges } from "@/hooks/useRecentPledges";
import { useKolsCount } from "@/hooks/useKolsCount";
import { useProfilesCount } from "@/hooks/useProfilesCount";

// ─── AnimatedNumber ───
function AnimatedNumber({ value, prefix = "", duration = 1200, initialValue = 0 }: { value: number; prefix?: string; duration?: number; initialValue?: number }) {
  // Seed with initialValue so SSR renders a real number (not 0). React hydration
  // matches because the client first render reads the same initial state. The
  // animation observer below still kicks in on mount and animates toward the
  // current `value` (which may match initialValue, in which case no visible
  // movement — that's fine for the no-JS audit).
  const [displayed, setDisplayed] = useState(initialValue);
  const frameRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLSpanElement>(null);
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (value === 0) { setDisplayed(0); return; }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !hasAnimated.current) {
          hasAnimated.current = true;
          observer.disconnect();
          const animate = (timestamp: number) => {
            if (startTimeRef.current === null) startTimeRef.current = timestamp;
            const elapsed = timestamp - startTimeRef.current;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplayed(Math.round(eased * value));
            if (progress < 1) frameRef.current = requestAnimationFrame(animate);
            else setDisplayed(value);
          };
          frameRef.current = requestAnimationFrame(animate);
        }
      },
      { threshold: 0.2 }
    );
    if (containerRef.current) observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [value, duration]);

  return (
    <span ref={containerRef} className="tabular-nums">
      {prefix}{displayed.toLocaleString()}
    </span>
  );
}

const STATS = [
  { key: "nominations", label: "Nominations", Icon: Sparkles, color: "text-dld-violet" },
  { key: "votes",       label: "Votes cast",  Icon: ArrowUpRight, color: "text-dld-violet" },
  { key: "fans",        label: "Active fans",  Icon: Users, color: "text-dld-goldInk" },
  { key: "podcasts",    label: "Podcasts",     Icon: Radio, color: "text-dld-violet" },
  { key: "speakers",    label: "Speakers",     Icon: Mic, color: "text-dld-goldInk" },
  { key: "pledged",     label: "Pledged",      Icon: DollarSign, color: "text-dld-goldInk" },
] as const;

export interface PlatformStatsBarInitialTotals {
  podcasts?: number;
  nominations?: number;
  votes?: number;
  speakers?: number;
  profiles?: number;
}

export function PlatformStatsBar({ initialTotals }: { initialTotals?: PlatformStatsBarInitialTotals } = {}) {

  const { count: nominationsCount } = usePodcastNominationVotesCount({
    distinct_x_handle: true, distinct_podcast: false, distinct_voter: false,
  });
  const { count: votesCount } = usePodcastNominationVotesCount({
    distinct_x_handle: false, distinct_podcast: false, distinct_voter: false,
  });
  const { totals } = useRecentPledges(1);
  const pledgedDollars = Math.floor((totals.total_amount_cents ?? 0) / 100);
  const { count: kolsCount } = useKolsCount();
  const { count: profilesCount } = useProfilesCount();

  // Prefer SSR-provided totals when client SWR hasn't returned yet. This keeps
  // the no-JS HTML showing real counters (avoids the "0 Nominations 0 Votes"
  // audit failure) while still letting client SWR refresh values once mounted.
  const ssrNominations = initialTotals?.nominations ?? 0;
  const ssrVotes = initialTotals?.votes ?? 0;
  const ssrSpeakers = initialTotals?.speakers ?? 0;
  const ssrProfiles = initialTotals?.profiles ?? 0;

  const values: Record<string, { value: number; prefix: string; initial: number }> = {
    nominations: { value: nominationsCount || ssrNominations, prefix: "", initial: ssrNominations },
    votes:       { value: votesCount || ssrVotes, prefix: "", initial: ssrVotes },
    pledged:     { value: pledgedDollars, prefix: "$", initial: 0 },
    speakers:    { value: kolsCount || ssrSpeakers, prefix: "", initial: ssrSpeakers },
    fans:        { value: profilesCount || ssrProfiles, prefix: "", initial: ssrProfiles },
  };


  return (
    <div className="flex items-center justify-center gap-8 md:gap-14 lg:gap-20 py-10 mb-6 flex-wrap">
      {STATS.map((stat) => {
        const v = values[stat.key];
        return (
          <div key={stat.key} className="flex flex-col items-center">
            <span className="text-3xl md:text-4xl font-bold text-gray-900 dark:text-white leading-none tracking-tight">
              {stat.key === "podcasts" ? (
                // Hardcoded marketing figure, not the real podcasts row count. Rendered
                // as static text (no count-up animation) so it never flashes "0" — the
                // same "0 Nominations 0 Votes" no-JS/SSR problem the other stats guard
                // against via AnimatedNumber's initialValue, but this one has no real
                // value to animate toward in the first place.
                "4M+"
              ) : (
                <AnimatedNumber value={v.value} prefix={v.prefix} initialValue={v.initial} />
              )}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-widest text-gray-400 dark:text-gray-500 mt-1.5">
              {stat.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default PlatformStatsBar;
