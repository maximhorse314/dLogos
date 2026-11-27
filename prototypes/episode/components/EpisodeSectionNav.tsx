"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Pause, Play, Share2, Star } from "lucide-react";
import { cn } from "@/utils/utils";
import type { EpisodeData } from "./types";
import { useEpisodePlayer, formatTimestamp } from "./playerContext";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "moments", label: "Moments" },
  { id: "asks", label: "Community" },
  { id: "transcript", label: "Transcript" },
  { id: "facts", label: "Fact-checks" },
  { id: "discussion", label: "Discussion" },
] as const;

const NAV_OFFSET = 140; // scroll target offset below the sticky nav

/**
 * Top section nav. Mirrors V3SectionNav: sticky top on desktop, fixed bottom
 * on mobile, violet active pills, a desktop scroll-progress bar. Once the hero
 * player scrolls out of view, a compact mini-player appears to the right of
 * the pills. Scroll-spies the section ids and keeps the active pill in view.
 */
export function EpisodeSectionNav({ data }: { data: EpisodeData }) {
  const { playing, togglePlay, currentSeconds } = useEpisodePlayer();
  const [active, setActive] = React.useState<string>("overview");
  const [progress, setProgress] = React.useState(0);
  const [pastHero, setPastHero] = React.useState(false);
  const pillRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const guest = data.speakers[1] ?? data.speakers[0];
  const playPct = Math.min(100, (currentSeconds / data.durationSeconds) * 100);

  React.useEffect(() => {
    const scroller =
      (document.querySelector("main.h-screen.overflow-y-auto") as HTMLElement | null) ||
      (document.scrollingElement as HTMLElement) ||
      document.documentElement;

    const onScroll = () => {
      const top = scroller.scrollTop;
      const max = scroller.scrollHeight - scroller.clientHeight;
      setProgress(max > 0 ? Math.min(100, (top / max) * 100) : 0);

      const hero = document.getElementById("episode-hero");
      if (hero) setPastHero(hero.getBoundingClientRect().bottom < 64);

      const probe = scroller.getBoundingClientRect().top + scroller.clientHeight / 3;
      let current: string = SECTIONS[0].id;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= probe) current = s.id;
      }
      setActive(current);
    };

    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);

  React.useEffect(() => {
    pillRefs.current[active]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [active]);

  const jump = (id: string) => {
    const scroller =
      (document.querySelector("main.h-screen.overflow-y-auto") as HTMLElement | null) ||
      (document.scrollingElement as HTMLElement);
    const el = document.getElementById(id);
    if (!el || !scroller) return;
    const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - NAV_OFFSET;
    scroller.scrollTo({ top, behavior: "smooth" });
  };

  return (
    <nav className="max-md:fixed max-md:bottom-0 max-md:inset-x-0 md:sticky md:top-0 z-30 bg-white shadow-sm dark:shadow-none dark:bg-[#0d0718] max-md:border-t max-md:border-gray-200 max-md:dark:border-dld-violet/10 md:border-b md:border-gray-200 md:dark:border-dld-violet/10 pb-[env(safe-area-inset-bottom)] md:pb-0">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 md:px-10">
        <div className="flex items-center gap-1 py-2">
          <Link
            href="/prototypes/episode"
            className="hidden rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-dld-violet/10 dark:hover:text-gray-300 md:inline-flex"
            aria-label="All episodes"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="mx-1 hidden h-4 w-px bg-gray-300 dark:bg-dld-violet/20 md:block" />

          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                ref={(el) => { pillRefs.current[s.id] = el; }}
                onClick={() => jump(s.id)}
                className={cn(
                  "cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all",
                  active === s.id
                    ? "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-white"
                    : "text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-dld-violet/10 dark:hover:text-gray-300"
                )}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* mini-player — appears once the hero player scrolls away (desktop) */}
          <div
            className={cn(
              "ml-1 hidden items-center gap-2 rounded-full border border-gray-200 bg-white/80 py-1 pl-1 pr-3 transition-all dark:border-dld-white/10 dark:bg-dld-white/[0.04] md:flex",
              pastHero ? "max-w-[280px] opacity-100" : "pointer-events-none max-w-0 overflow-hidden border-transparent px-0 opacity-0"
            )}
          >
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? "Pause" : "Play"}
              className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-dld-violet text-white"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
            </button>
            <div className="h-6 w-6 flex-shrink-0 overflow-hidden rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[1.5px]">
              <div className="h-full w-full overflow-hidden rounded-full bg-white dark:bg-neutral-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={guest.image} alt="" className="h-full w-full rounded-full object-cover" />
              </div>
            </div>
            <div className="min-w-0">
              <div className="truncate text-[11px] font-semibold leading-tight text-gray-900 dark:text-white">{guest.name} on {data.podcast.name}</div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <div className="h-1 w-20 overflow-hidden rounded-full bg-gray-200 dark:bg-dld-white/10">
                  <div className="h-full rounded-full bg-dld-violet" style={{ width: `${playPct}%` }} />
                </div>
                <span className="font-mono text-[9px] tabular-nums text-gray-400">{formatTimestamp(currentSeconds)}</span>
              </div>
            </div>
          </div>

          <div className="hidden items-center gap-0.5 md:flex">
            <button type="button" aria-label="Favorite" className="rounded-lg p-1.5 text-dld-gold2 transition hover:bg-gray-100 dark:hover:bg-dld-violet/10">
              <Star className="h-4 w-4 fill-current" />
            </button>
            <button type="button" aria-label="Share" className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-dld-violet/10 dark:hover:text-gray-300">
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* progress bar, desktop only */}
        <div className="mb-1 hidden h-0.5 rounded-full bg-gray-200 dark:bg-dld-violet/10 md:block">
          <div className="h-full rounded-full bg-gradient-to-r from-dld-violet via-purple-400 to-dld-violet/60 transition-[width] duration-150" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </nav>
  );
}
