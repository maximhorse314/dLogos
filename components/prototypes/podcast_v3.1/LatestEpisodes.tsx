"use client";

import React, { useState, useMemo } from "react";
import Image from "next/image";
import { ChevronDown, ChevronUp, Share2 } from "lucide-react";
import { GoldRingAvatar } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import type { V3Episode } from "@/prototypes/v3-dwarkesh/components/types";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components/V3ShareModal";

// ─── Colour helpers ────────────────────────────────────────────────────────────
function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [109, 40, 217];
}
function rgba(hex: string, alpha: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

const ACCENTS = ["#3b82f6", "#dc2626", "#7c3aed", "#ea580c", "#059669", "#d97706"];

const MAX_TOPICS    = 2;
const MAX_QUESTIONS = 2;

// ─── Single card ───────────────────────────────────────────────────────────────
function EpisodeCard({
  episode, index, podcastImage, onShare,
}: {
  episode: V3Episode;
  index: number;
  podcastImage: string;
  onShare?: () => void;
}) {
  const accent      = ACCENTS[index % ACCENTS.length];
  const questions   = episode.questions ?? [];
  const topics      = episode.topics ?? [];
  const visibleQs   = questions.slice(0, MAX_QUESTIONS);
  const moreQs      = Math.max(0, questions.length - MAX_QUESTIONS);
  const visibleTops = topics.slice(0, MAX_TOPICS);
  const moreTops    = Math.max(0, topics.length - MAX_TOPICS);

  const bottomGlow = useMemo(
    () => `radial-gradient(ellipse 88% 50% at 50% 120%, ${rgba(accent, 0.38)} 0%, ${rgba(accent, 0.13)} 50%, transparent 72%)`,
    [accent],
  );
  const borderGlow = useMemo(
    () => `linear-gradient(to right, transparent, ${rgba(accent, 0.68)}, transparent)`,
    [accent],
  );

  return (
    <div
      className="row-span-3 grid grid-rows-subgrid relative rounded-2xl overflow-hidden border border-gray-200/70 dark:border-white/[0.07] cursor-pointer group hover:border-gray-300/80 dark:hover:border-white/[0.13] transition-colors"
      style={{ rowGap: 0 }}
    >

      {/* ══ ZONE 1 — ARTWORK + SPEAKER + TITLE ══════════════════════════════ */}
      <div className="relative overflow-hidden" style={{ height: 192 }}>

        {/* Blurred ambient plate using podcast image */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          <Image src={imageUrlOr(podcastImage)} alt="" fill className="object-cover"
            style={{ filter: "blur(44px) brightness(0.20) saturate(2.0)", transform: "scale(1.6)" }}
            sizes="1px"
          />
        </div>

        <div className="absolute inset-0 z-[1] bg-black/70" />
        <div className="absolute inset-0 z-[2] pointer-events-none" style={{ background: bottomGlow }} />

        {/* Podcast image as main artwork — radial mask fades edges */}
        <div
          className="absolute inset-0 z-[3]"
          style={{
            maskImage:       "radial-gradient(ellipse 96% 100% at 50% 16%, black 26%, rgba(0,0,0,0.74) 46%, rgba(0,0,0,0.18) 66%, transparent 82%)",
            WebkitMaskImage: "radial-gradient(ellipse 96% 100% at 50% 16%, black 26%, rgba(0,0,0,0.74) 46%, rgba(0,0,0,0.18) 66%, transparent 82%)",
          }}
        >
          <Image src={imageUrlOr(podcastImage)} alt="" fill
            className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          />
        </div>

        {/* Share button — top right */}
        <button
          onClick={(e) => { e.stopPropagation(); onShare?.(); }}
          className="absolute top-3 right-3 z-[9] w-7 h-7 flex items-center justify-center rounded-full bg-black/30 backdrop-blur-sm border border-white/10 text-white/50 hover:text-white/90 hover:bg-black/50 transition-all"
        >
          <Share2 className="w-3 h-3" />
        </button>

        {/* Frosted glass bottom fade */}
        <div
          className="absolute inset-0 z-[5] backdrop-blur-xl pointer-events-none"
          style={{
            maskImage:       "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.03) 44%, rgba(0,0,0,0.26) 62%, rgba(0,0,0,0.65) 80%, black 100%)",
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.03) 44%, rgba(0,0,0,0.26) 62%, rgba(0,0,0,0.65) 80%, black 100%)",
            background: "transparent",
          }}
        />

        {/* Date + avatar + title — overlaid at bottom */}
        <div
          className="absolute bottom-0 inset-x-0 z-[8] px-3 pb-3 pt-10"
          style={{ background: "linear-gradient(to top, rgba(0,0,0,0.80) 0%, rgba(0,0,0,0.40) 55%, transparent 100%)" }}
        >
          {/* Date · duration */}
          <p className="text-[10px] text-white/45 tabular-nums mb-2 font-medium">
            {episode.date}&ensp;·&ensp;{episode.duration}
          </p>
          {/* Speaker avatar + title */}
          <div className="flex items-center gap-2.5">
            <div className="flex-shrink-0">
              <GoldRingAvatar
                name={episode.guestName}
                imageUrl={imageUrlOr(episode.guestImage)}
                size="sm"
              />
            </div>
            <h3
              className="flex-1 min-w-0 font-author text-[15px] font-medium leading-snug text-white truncate"
              title={episode.title}
              style={{ textShadow: "0 1px 8px rgba(0,0,0,0.9)" }}
            >
              {episode.title}
            </h3>
          </div>
        </div>
      </div>

      {/* ══ ZONE 2 — TOPICS (single line, +N chip) ════════════════════════════ */}
      <div className="flex flex-col px-4 pt-3 pb-3 bg-white dark:bg-[#141024] border-t border-gray-100 dark:border-white/[0.05]">
        <p className="text-[9.5px] uppercase tracking-[0.11em] font-bold text-gray-400 dark:text-gray-500 mb-1.5">
          Topics
        </p>
        <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden">
          {visibleTops.map((t) => (
            <span
              key={t}
              className="flex-shrink-0 inline-flex items-center text-[11px] font-medium px-2.5 py-[3px] rounded-full border border-gray-200 dark:border-white/[0.10] text-gray-600 dark:text-gray-300 hover:border-gray-400/70 dark:hover:border-white/25 hover:text-gray-900 dark:hover:text-white transition-all cursor-pointer whitespace-nowrap"
            >
              {t}
            </span>
          ))}
          {moreTops > 0 && (
            <span className="flex-shrink-0 inline-flex items-center text-[11px] font-medium px-2.5 py-[3px] rounded-full bg-gray-100 dark:bg-white/[0.05] text-gray-400 dark:text-gray-500 whitespace-nowrap">
              +{moreTops}
            </span>
          )}
        </div>
      </div>

      {/* ══ ZONE 3 — QUESTIONS ANSWERED (bullet points) ══════════════════════ */}
      <div className="flex flex-col px-4 pb-4 bg-white dark:bg-[#141024]">
        <p className="text-[9.5px] uppercase tracking-[0.11em] font-bold text-gray-400 dark:text-gray-500 mb-1.5">
          Questions answered
        </p>
        <ul className="flex flex-col gap-1.5">
          {visibleQs.map((q, i) => {
            const isLast = i === visibleQs.length - 1 && moreQs > 0;
            return (
              <li key={i} className="flex items-center gap-2 min-w-0">
                <span className="w-[5px] h-[5px] rounded-full bg-gray-300 dark:bg-white/20 flex-shrink-0" />
                {isLast ? (
                  <div className="flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden">
                    <p className="text-[12px] text-gray-500 dark:text-gray-400 italic truncate leading-relaxed shrink min-w-0">
                      {q}
                    </p>
                    <span className="flex-shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-white/[0.06] text-[9.5px] font-semibold tabular-nums text-gray-400 dark:text-gray-500">
                      +{moreQs}
                    </span>
                  </div>
                ) : (
                  <p className="text-[12px] text-gray-500 dark:text-gray-400 italic truncate leading-relaxed flex-1 min-w-0">
                    {q}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Hover border glow */}
      <div
        className="absolute bottom-0 inset-x-0 h-px pointer-events-none z-[30] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{ background: borderGlow }}
      />
    </div>
  );
}

const PAGE_SIZE = 6;

// ─── Section ───────────────────────────────────────────────────────────────────
interface LatestEpisodesProps {
  episodes: V3Episode[];
  podcastImage: string;
  onShare?: (context: ShareContext) => void;
}

export function LatestEpisodes({ episodes, podcastImage, onShare }: LatestEpisodesProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  if (!episodes.length) return null;

  const visible     = episodes.slice(0, visibleCount);
  const hasMore     = visibleCount < episodes.length;
  const canCollapse = visibleCount > PAGE_SIZE;

  return (
    <div>
      {/* Section header */}
      <div className="mb-5 sm:mb-8">
        <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white leading-tight">
          Past Episodes
        </h2>
        <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
          Episodes shaped by fan votes, topics, and questions.
        </p>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" style={{ gridAutoRows: "auto" }}>
        {visible.map((ep, i) => (
          <EpisodeCard key={ep.id} episode={ep} index={i} podcastImage={podcastImage} onShare={() => onShare?.({ type: "episode", title: ep.title, guestName: ep.guestName, date: ep.date, duration: ep.duration })} />
        ))}
      </div>

      {/* Show more / Show less */}
      {(hasMore || canCollapse) && (
        <div className="flex items-center justify-center gap-2 mt-6">
          {canCollapse && (
            <button
              onClick={() => setVisibleCount(PAGE_SIZE)}
              className="flex items-center gap-1.5 px-5 py-2 text-sm font-medium rounded-full bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
            >
              Show less <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}
          {hasMore && (
            <button
              onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
              className="flex items-center gap-1.5 px-5 py-2 text-sm font-medium rounded-full bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
            >
              Show more <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
