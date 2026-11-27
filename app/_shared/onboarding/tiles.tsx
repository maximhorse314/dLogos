"use client";

import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { formatCompactNumber, cn, generateDisplayName } from "@/utils/utils";
import type { KOL } from "@/interfaces/kol";
import type { Podcast } from "@/interfaces/podcast";
import { GoldRingAvatar, NomineeAvatar, ShowArtwork, SHOW_TILE_ON_DARK } from "../primitives/avatars";
import onb from "./onboarding.module.css";
import { CheckBadge, EASE_OUT } from "./ui";

/**
 * The pickers' tiles: a show on its violet plate, a person in their gold ring (the house marks, dimmed
 * until picked), with a check when picked. Each rises in as it arrives, a page at a time in turn. Plus the
 * skeletons they load behind, the grid's endless bottom, and the tray of picks in the pinned footer.
 */

const VIOLET_PLATE = "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)";
const TILE_FOCUS =
  "rounded-[20px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#a594ff]";

/** A tile's entrance: up into place, after the tiles before it in its page (`order`: its place in that page). */
const enterStyle = (order: number): React.CSSProperties => ({ animationDelay: `${Math.min(order, 24) * 22}ms` });

/** "26 votes · 2 nominations", leaving out what is zero or unknown. */
export function tileStats(votes?: number | null, nominations?: number | null): string | null {
  const parts: string[] = [];
  if (votes) parts.push(`${formatCompactNumber(votes)} ${votes === 1 ? "vote" : "votes"}`);
  if (nominations) parts.push(`${formatCompactNumber(nominations)} ${nominations === 1 ? "nomination" : "nominations"}`);
  return parts.length ? parts.join(" · ") : null;
}

export function PodcastTile({
  podcast,
  selected,
  onToggle,
  order = 0,
}: {
  podcast: Podcast;
  selected: boolean;
  onToggle: () => void;
  /** Its place in the page it arrived with: the later, the later it rises in. */
  order?: number;
}) {
  const stats = tileStats(podcast.votes_count, podcast.nominations_count);
  const name = podcast.name || "Unnamed podcast";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      aria-label={name}
      className={cn("group flex w-full flex-col text-left", onb.tileIn, TILE_FOCUS)}
      style={enterStyle(order)}
      data-onboarding-podcast
      data-selected={selected ? "" : undefined}
    >
      <span className="relative block w-full transition-transform duration-150 ease-out group-active:scale-[0.96]">
        <span
          className={cn(
            "relative block rounded-[20px] p-[2px] transition-shadow duration-200",
            selected && "shadow-[0_16px_36px_-14px_rgba(130,107,255,0.75)]",
          )}
        >
          <span aria-hidden className="absolute inset-0 rounded-[20px] opacity-[0.28]" style={{ background: VIOLET_PLATE }} />
          <span
            aria-hidden
            className={cn("absolute inset-0 rounded-[20px] transition-opacity duration-200", selected ? "opacity-100" : "opacity-0")}
            style={{ background: VIOLET_PLATE }}
          />
          <span className="relative block rounded-[18px] bg-[#09090b] p-[3px]">
            <ShowArtwork
              name={podcast.name}
              src={podcast.image_url}
              width={240}
              sizes="(min-width: 1024px) 200px, (min-width: 640px) 30vw, 46vw"
              className={cn("rounded-[15px] transition-[filter] duration-200", !selected && "group-hover:brightness-110")}
              initialsClassName={SHOW_TILE_ON_DARK}
            />
          </span>
        </span>
        <CheckBadge show={selected} className="-right-1.5 -top-1.5" />
      </span>
      <span className="mt-3 line-clamp-2 text-[15px] font-medium leading-snug text-white">{name}</span>
      {stats && <span className="mt-1 text-[13px] tabular-nums text-white/45">{stats}</span>}
    </button>
  );
}

export function SpeakerTile({
  kol,
  selected,
  onToggle,
  order = 0,
}: {
  kol: KOL;
  selected: boolean;
  onToggle: () => void;
  /** Its place in the page it arrived with: the later, the later it rises in. */
  order?: number;
}) {
  const name = generateDisplayName(kol) || kol.x_handle || "Speaker";
  const stats = tileStats(kol.votes_count, null);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      aria-label={name}
      className={cn("group flex w-full flex-col items-center text-center", onb.tileIn, TILE_FOCUS)}
      style={enterStyle(order)}
      data-onboarding-speaker
      data-selected={selected ? "" : undefined}
    >
      <span className="relative block w-full max-w-[136px] transition-transform duration-150 ease-out group-active:scale-[0.96]">
        <span
          className={cn(
            "relative block aspect-square rounded-full p-[2px] transition-shadow duration-200",
            selected && "shadow-[0_0_36px_-8px_rgba(255,204,95,0.6)]",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "absolute inset-0 rounded-full bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 transition-opacity duration-200",
              selected ? "opacity-100" : "opacity-[0.32] group-hover:opacity-50",
            )}
          />
          <span className="relative block h-full w-full rounded-full bg-[#09090b] p-[3px]">
            <span className="relative block h-full w-full overflow-hidden rounded-full">
              <NomineeAvatar
                src={kol.image_url}
                name={name}
                sizes="136px"
                initialsClassName="bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-[28px] font-semibold text-dld-gold2"
              />
            </span>
          </span>
        </span>
        <CheckBadge show={selected} className="bottom-1 right-1" />
      </span>
      <span className="mt-3 line-clamp-2 w-full text-[15px] font-medium leading-snug text-white">{name}</span>
      {stats && <span className="mt-1 text-[13px] tabular-nums text-white/45">{stats}</span>}
    </button>
  );
}

export function PodcastTileSkeleton() {
  return (
    <div aria-hidden className="flex flex-col">
      <span className="aspect-square w-full animate-pulse rounded-[20px] bg-white/[0.06] motion-reduce:animate-none" />
      <span className="mt-3 h-4 w-3/4 animate-pulse rounded-md bg-white/[0.06] motion-reduce:animate-none" />
      <span className="mt-2 h-3 w-1/2 animate-pulse rounded-md bg-white/[0.04] motion-reduce:animate-none" />
    </div>
  );
}

export function SpeakerTileSkeleton() {
  return (
    <div aria-hidden className="flex flex-col items-center">
      <span className="aspect-square w-full max-w-[136px] animate-pulse rounded-full bg-white/[0.06] motion-reduce:animate-none" />
      <span className="mt-3 h-4 w-2/3 animate-pulse rounded-md bg-white/[0.06] motion-reduce:animate-none" />
      <span className="mt-2 h-3 w-1/2 animate-pulse rounded-md bg-white/[0.04] motion-reduce:animate-none" />
    </div>
  );
}

/** A pick in the tray: enough to draw its mark. */
export interface TrayPick {
  key: string;
  name: string;
  image: string | null;
}

const TRAY_MARKS = 4;

/**
 * The footer's tray: the picks so far as small marks, then a dashed slot for each pick still needed, then
 * "+N" past four. Speakers are rings and shows are plates, as on the tiles.
 */
export function PicksTray({ picks, needed, kind }: { picks: TrayPick[]; needed: number; kind: "podcast" | "speaker" }) {
  const reduce = useReducedMotion();
  const shown = picks.slice(0, TRAY_MARKS);
  const empty = Math.max(0, Math.min(needed, TRAY_MARKS) - shown.length);
  const more = picks.length - shown.length;
  return (
    <div className="flex shrink-0 items-center gap-1.5" aria-hidden data-onboarding-tray={kind}>
      <AnimatePresence initial={false} mode="popLayout">
        {shown.map((pick) => (
          <motion.span
            key={pick.key}
            layout={!reduce}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="block h-8 w-8 shrink-0"
          >
            {kind === "podcast" ? (
              <ShowArtwork name={pick.name} src={pick.image} width={30} frameClassName="h-8 w-8" initialsClassName={SHOW_TILE_ON_DARK} />
            ) : (
              <GoldRingAvatar name={pick.name} imageUrl={pick.image} size="sm" />
            )}
          </motion.span>
        ))}
      </AnimatePresence>
      {Array.from({ length: empty }, (_, i) => (
        <span
          key={`slot-${i}`}
          className={cn("block h-8 w-8 shrink-0 border border-dashed border-white/20", kind === "podcast" ? "rounded-xl" : "rounded-full")}
        />
      ))}
      {more > 0 && (
        <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] px-2 text-xs font-semibold tabular-nums text-white/70">
          +{more}
        </span>
      )}
    </div>
  );
}

/**
 * The podcast step's category filter: one row that scrolls sideways on a phone and sits centered when it
 * fits. The picked chip is white on the dark field (a picked tile is violet).
 */
export function CategoryChips({
  categories,
  active,
  onChange,
}: {
  categories: string[];
  active: string | null;
  onChange: (category: string | null) => void;
}) {
  return (
    <div
      className="no-scrollbar -mx-5 mt-4 overflow-x-auto px-5 [mask-image:linear-gradient(to_right,transparent,black_20px,black_calc(100%_-_20px),transparent)] sm:-mx-6 sm:px-6"
      data-onboarding-categories
    >
      <div className="mx-auto flex w-max gap-2 py-1">
        {[null, ...categories].map((category) => {
          const on = category === active;
          return (
            <button
              key={category ?? "all"}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(category)}
              className={cn(
                "h-10 shrink-0 select-none rounded-full px-4 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.96]",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a594ff]",
                on ? "bg-white text-[#09090b]" : "bg-white/[0.06] text-white/70 hover:bg-white/[0.1] hover:text-white",
              )}
            >
              {category ?? "All"}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** How far below the step's visible edge the next page starts loading, so the fan rarely sees the bottom. */
const LOAD_AHEAD = "0px 0px 900px 0px";

/**
 * The bottom of an endless grid. The next page loads as the fan scrolls toward it (an observer on the step's
 * scroller, `LOAD_AHEAD`), while skeleton tiles hold its place in the grid. The button is the fallback: no
 * observer, a keyboard, or a page that added nothing new to see (a category filter can do that), when the
 * observer waits for a tap rather than reading page after page. Once everything is shown, a line says so.
 */
export function GridEnd({
  hasMore,
  loading,
  shown,
  onMore,
  more,
  end,
}: {
  hasMore: boolean;
  loading: boolean;
  /** Tiles on screen now. */
  shown: number;
  onMore: () => void;
  /** The button's words. */
  more: string;
  /** The line once there is nothing more. */
  end: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The tile count when the observer last loaded a page: a page that left it unchanged waits for a tap.
  const loadedAt = useRef(-1);

  useEffect(() => {
    const node = ref.current;
    if (!node || !hasMore || loading || loadedAt.current === shown || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        loadedAt.current = shown;
        onMore();
      },
      { root: node.closest("[data-onboarding-scroll]"), rootMargin: LOAD_AHEAD },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, shown, onMore]);

  if (!hasMore) {
    return shown > 0 ? (
      <p className="mx-auto mt-10 max-w-sm text-balance text-center text-sm text-white/45" data-onboarding-grid-end>
        {end}
      </p>
    ) : null;
  }
  return (
    <div ref={ref} className="mt-10 flex min-h-11 justify-center" data-onboarding-more>
      {loading ? (
        <span className="sr-only" role="status">
          Loading more
        </span>
      ) : (
        <button
          type="button"
          onClick={onMore}
          className={cn(
            "flex h-11 items-center gap-2 rounded-full px-5 text-sm font-medium text-white/70",
            "shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)] transition-[background-color,color,transform] duration-150",
            "hover:bg-white/[0.05] hover:text-white active:scale-[0.96]",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a594ff]",
          )}
        >
          {more}
        </button>
      )}
    </div>
  );
}
