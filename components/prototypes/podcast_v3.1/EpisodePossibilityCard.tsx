"use client";

import React, { useState, useMemo } from "react";
import Image from "next/image";
import { ChevronUp, Vote, MessageCircle, Share2, Repeat, Zap, UserRound, PenLine } from "lucide-react";

import { imageUrlOr } from "@/lib/images/renderable";
import type { V3_1EpisodePossibility } from "./types";

const INITIAL_QUESTIONS = 3;

// ─── Tiny hex→rgb + rgba helpers ─────────────────────────────────────────────
function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [109, 40, 217];
}
function rgba(hex: string, alpha: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

// ─── Per-guest card atmosphere ────────────────────────────────────────────────
function useCardTheme(accentColor: string) {
  return useMemo(() => {
    const lum = luminance(accentColor);
    const blurBrightness = 0.28 + lum * 0.18;
    const blurSaturation = 2.4 - lum * 0.6;
    return {
      glowTopRight:  `radial-gradient(ellipse at 88% 16%, ${rgba(accentColor, 0.30)} 0%, transparent 54%)`,
      glowBottomLeft: `radial-gradient(ellipse at 18% 92%, ${rgba(accentColor, 0.18)} 0%, transparent 48%)`,
      vignette: `radial-gradient(ellipse at 50% 50%, transparent 32%, ${rgba(accentColor, 0.07)} 60%, rgba(0,0,0,0.60) 100%)`,
      bottomShadow: "linear-gradient(to top, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.18) 28%, rgba(0,0,0,0.05) 55%, transparent 72%)",
      borderGlow:   `0 0 0 1px ${rgba(accentColor, 0.18)}, 0 8px 40px ${rgba(accentColor, 0.12)}`,
      accent: accentColor,
      blurBrightness,
      blurSaturation,
      frostedTint: `linear-gradient(135deg, ${rgba(accentColor, 0.12)} 0%, ${rgba(accentColor, 0.04)} 50%, transparent 100%)`,
    };
  }, [accentColor]);
}

// ─── Rank badge colour ────────────────────────────────────────────────────────
const RANK_NUM_CLASS: Record<number, string> = {
  1: "text-amber-300",
  2: "text-slate-300",
  3: "text-orange-400",
};

interface EpisodePossibilityCardProps {
  possibility: V3_1EpisodePossibility;
  votesGap: { votesNeeded: number; targetRank: number } | null;
  onVote?: () => void;
  onVoteQuestion?: (questionId: string) => void;
  onScrollTo?: (sectionId: string) => void;
}

export function EpisodePossibilityCard({ possibility, votesGap, onVote, onVoteQuestion, onScrollTo }: EpisodePossibilityCardProps) {
  const { guest, topic, questions, podcastImage, accentColor } = possibility;
  const [votedQuestions, setVotedQuestions] = useState<Set<string>>(new Set());
  const [hasVotedMain, setHasVotedMain] = useState(false);
  const theme = useCardTheme(accentColor);
  const photoWrapRef = React.useRef<HTMLDivElement>(null);
  const [maskVars, setMaskVars] = React.useState({ rx: 64, ry: 78, cx: 10, cy: 36 });

  React.useEffect(() => {
    const el = photoWrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.offsetWidth;
      const scale = w / 420; // 420px baseline
      setMaskVars({
        rx: Math.round(Math.min(64 * scale, 82)),
        ry: Math.round(Math.min(78 * scale, 96)),
        cx: Math.round(Math.min(10 + (scale - 1) * 6, 18)),
        cy: 36,
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const visibleQuestions = questions.slice(0, INITIAL_QUESTIONS);
  const hasMoreQuestions = questions.length > INITIAL_QUESTIONS;
  const rankNumClass = RANK_NUM_CLASS[guest.rank] ?? "text-white/55";

  const handleVoteQuestion = (questionId: string) => {
    if (votedQuestions.has(questionId)) return;
    setVotedQuestions((prev) => new Set(prev).add(questionId));
    onVoteQuestion?.(questionId);
  };

  const handleVoteMain = () => {
    setHasVotedMain(true);
    onVote?.();
  };

  return (
    <div
      className="relative rounded-2xl overflow-hidden group min-h-[460px] sm:min-h-[520px] lg:min-h-[560px] transition-shadow duration-500 hover:shadow-[var(--card-shadow)]"
      style={{ "--card-shadow": theme.borderGlow } as React.CSSProperties}
    >

      {/* ── L1: Blurred podcast artwork — base atmosphere ─────────── */}
      <div className="absolute inset-0 z-[1]">
        <Image
          src={imageUrlOr(podcastImage)}
          alt=""
          fill
          className="object-cover"
          style={{
            filter: `blur(60px) brightness(${theme.blurBrightness}) saturate(${theme.blurSaturation})`,
            transform: "scale(1.35)",
          }}
          sizes="1px"
          priority={false}
        />
      </div>

      {/* ── L2: Dark base ─────────────────────────────────────────── */}
      <div className="absolute inset-0 z-[1] bg-black/55" />

      {/* ── L3: Accent glows ──────────────────────────────────────── */}
      <div className="absolute inset-0 z-[1] pointer-events-none" style={{ background: theme.glowTopRight }} />
      <div className="absolute inset-0 z-[1] pointer-events-none" style={{ background: theme.glowBottomLeft }} />

      {/* ── L4: Vignette ──────────────────────────────────────────── */}
      <div className="absolute inset-0 z-[1] pointer-events-none" style={{ background: theme.vignette }} />

      {/* ── L5: Bottom shadow for text readability ────────────────── */}
      <div className="absolute inset-0 z-[2] pointer-events-none" style={{ background: theme.bottomShadow }} />

      {/* ── Frosted glass layer ───────────────────────────────────── */}
      <div
        className="absolute inset-0 z-[3] pointer-events-none"
        style={{
          backdropFilter: "blur(1px) saturate(1.1)",
          WebkitBackdropFilter: "blur(1px) saturate(1.1)",
          background: theme.frostedTint,
        }}
      />

      {/* ── Bottom vignette ───────────────────────────────────────── */}
      <div
        className="absolute bottom-0 left-0 right-0 h-2/3 z-[4] pointer-events-none"
        style={{
          background: "linear-gradient(to top, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.07) 52%, transparent 100%)",
        }}
      />

      {/* ── Right-edge fade — always present ──────────────────────── */}
      <div
        className="absolute top-0 right-0 bottom-0 w-2/5 z-[6] pointer-events-none"
        style={{
          background: "linear-gradient(to left, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.20) 45%, transparent 100%)",
        }}
      />

      {/* ── Ghost speaker — blurred, faded, zoomed at bottom-left ─── */}
      <div className="absolute bottom-0 left-0 w-[60%] h-[55%] z-[4] pointer-events-none overflow-hidden">
        <Image
          src={imageUrlOr(guest.image)}
          alt=""
          fill
          className="object-cover object-[20%_bottom]"
          style={{
            filter: "blur(28px) brightness(0.55) saturate(1.4)",
            transform: "scale(1.5) translate(-4%, 8%)",
            opacity: 0.75,
            maskImage: "radial-gradient(ellipse 90% 80% at 20% 100%, black 0%, rgba(0,0,0,0.6) 40%, transparent 70%)",
            WebkitMaskImage: "radial-gradient(ellipse 90% 80% at 20% 100%, black 0%, rgba(0,0,0,0.6) 40%, transparent 70%)",
          }}
          sizes="60vw"
          aria-hidden
        />
      </div>

      {/* ── Speaker image with diagonal gradient mask ─────────────── */}
      <div className="absolute inset-0 z-[5] flex items-end justify-start pointer-events-none">
        <div
          ref={photoWrapRef}
          className="relative w-[75%] sm:w-[68%] h-full"
          style={{
            maskImage: `
              radial-gradient(ellipse ${maskVars.rx}% ${maskVars.ry}% at ${maskVars.cx}% ${maskVars.cy}%, black 26%, rgba(0,0,0,0.55) 44%, rgba(0,0,0,0.10) 60%, transparent 70%),
              linear-gradient(to top, rgba(0,0,0,0.88) 0%, black 18%)
            `,
            WebkitMaskImage: `
              radial-gradient(ellipse ${maskVars.rx}% ${maskVars.ry}% at ${maskVars.cx}% ${maskVars.cy}%, black 26%, rgba(0,0,0,0.55) 44%, rgba(0,0,0,0.10) 60%, transparent 70%),
              linear-gradient(to top, rgba(0,0,0,0.88) 0%, black 18%)
            `,
            maskComposite: "intersect",
            WebkitMaskComposite: "source-in",
          }}
        >
          <Image
            src={imageUrlOr(guest.image)}
            alt={guest.name}
            fill
            className="object-contain"
            style={{ objectPosition: "left bottom" }}
            sizes="(max-width: 768px) 75vw, (max-width: 1200px) 68vw, 800px"
          />
        </div>
      </div>

      {/* ── TOP BADGES ────────────────────────────────────────────── */}

      {/* Podcast badge — top-left corner blur + content */}
      <div className="absolute top-0 left-0 z-20 pointer-events-none"
        style={{
          width: 200, height: 80,
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
          maskImage: "radial-gradient(ellipse 100% 100% at 0% 0%, black 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 100% 100% at 0% 0%, black 30%, transparent 75%)",
        }}
      />
      <div className="absolute top-3 sm:top-4 left-3 sm:left-4 z-20 flex items-center gap-2.5 pointer-events-auto">
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl overflow-hidden flex-shrink-0 shadow-[0_2px_10px_rgba(0,0,0,0.55)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrlOr(podcastImage)} alt="Podcast" className="w-full h-full object-cover" />
        </div>
        <div className="flex flex-col gap-[5px]">
          <span className="text-[10px] font-medium text-white/60 uppercase tracking-[0.1em] leading-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">Possible next episode</span>
          <span className="text-sm font-semibold text-white leading-none drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">Tucker Carlson</span>
        </div>
      </div>

      {/* 1. Rank badge */}
      <div className="absolute top-5 sm:top-6 right-4 sm:right-6 lg:right-8 z-20">
        <div
          className="backdrop-blur-[10px] rounded-full px-3 py-[5px] flex items-center gap-2 cursor-default"
          style={{
            background: `linear-gradient(135deg, ${rgba(accentColor, 0.18)} 0%, rgba(6,3,14,0.60) 100%)`,
            border: `1px solid ${rgba(accentColor, 0.30)}`,
            boxShadow: `0 0 0 1px rgba(255,255,255,0.04) inset, 0 4px 20px rgba(0,0,0,0.5), 0 0 18px ${rgba(accentColor, 0.14)}`,
          }}
        >
          <span className={`text-sm font-black leading-none tracking-tight ${rankNumClass}`}>
            #{guest.rank}
          </span>
          <span className="w-px h-3 rounded-full bg-white/15 flex-shrink-0" />
          <span className="text-[10px] text-white/50 font-medium leading-none tracking-wide uppercase">Community Pick</span>
        </div>
      </div>

      {/* ── CONTENT — right column, above frosted glass ───────────── */}
      <div className="absolute right-0 top-0 bottom-0 w-[58%] sm:w-[63%] z-[10] flex flex-col justify-end p-4 sm:p-6 lg:p-8">

        <div className="mb-10">
        {/* Category tag */}
        <div className="mb-2">
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 backdrop-blur-sm border border-white/10 text-white/60 font-medium uppercase tracking-wider">
            {topic.category}
          </span>
        </div>

        {/* Title */}
        <h3
          className="font-author text-xl sm:text-2xl lg:text-3xl font-bold text-white leading-tight mb-3"
          style={{ textShadow: "0 2px 12px rgba(0,0,0,0.8)" }}
        >
          {guest.name}
          <span className="text-white/55 font-normal"> on </span>
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300">
            {topic.title}
          </span>
        </h3>

        {/* Questions */}
        <div className="space-y-0.5 mb-2">
          {visibleQuestions.map((q) => {
            const hasVoted = votedQuestions.has(q.id);
            return (
              <button
                key={q.id}
                onClick={() => handleVoteQuestion(q.id)}
                className={`flex items-center gap-2.5 w-full text-left rounded-lg px-2.5 py-1.5 -mx-2.5 transition-all ${
                  hasVoted
                    ? "bg-dld-violet/15 border border-dld-violet/20"
                    : "hover:bg-white/5 border border-transparent"
                }`}
              >
                <div className={`flex flex-col items-center flex-shrink-0 w-7 ${hasVoted ? "text-dld-violet" : "text-white/30 hover:text-white/60"} transition-colors`}>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span className="text-[11px] tabular-nums font-medium leading-none">
                    {hasVoted ? q.voteCount + 1 : q.voteCount}
                  </span>
                </div>
                <p className="text-[13px] text-white/70 italic leading-relaxed flex-1 line-clamp-1">{q.text}</p>
              </button>
            );
          })}

          <div className="flex items-center gap-3 pt-1.5 pb-0.5 pl-[calc(0.625rem+28px+10px)]">
            {hasMoreQuestions && (
              <>
                <button
                  onClick={() => onScrollTo?.("topics")}
                  className="flex items-center gap-1.5 text-[11px] text-white/40 hover:text-white/70 transition-colors"
                >
                  <MessageCircle className="w-3 h-3 flex-shrink-0" />
                  <span>+{questions.length - INITIAL_QUESTIONS} more</span>
                </button>
                <span className="text-white/20 text-[10px]">·</span>
              </>
            )}
            <button
              onClick={() => onScrollTo?.("topics")}
              className="flex items-center gap-1.5 text-[11px] text-white/40 hover:text-dld-violet/80 transition-colors"
            >
              <PenLine className="w-3 h-3 flex-shrink-0" />
              <span>Ask a question</span>
            </button>
          </div>
        </div>
        </div>{/* end lifted content wrapper */}

        {/* CTA area */}
        <div className="flex flex-col gap-1.5 mt-3">

          {/* Urgency nudge + primary CTA — centered against each other */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              {!hasVotedMain && (
                <div className="flex items-start gap-1.5">
                  <Zap className="w-3 h-3 flex-shrink-0 text-amber-400 mt-0.5" />
                  {votesGap ? (
                    <p className="text-xs text-white/80 leading-snug">
                      <span className="font-bold text-amber-300">{votesGap.votesNeeded} more votes</span>
                      {" "}and this jumps to{" "}
                      <span className="font-bold text-white">#{votesGap.targetRank}</span>
                      {" "}— yours could tip it.
                    </p>
                  ) : (
                    <p className="text-xs text-white/80 leading-snug">
                      <span className="font-bold text-amber-300">You&#39;re backing #1</span>
                      {" "}— every vote locks this in.
                    </p>
                  )}
                </div>
              )}
              {hasVotedMain && (
                <p className="text-xs text-emerald-400/90 leading-snug">
                  Voted! Share to bring more fans on board.
                </p>
              )}
            </div>

            <div className="flex-shrink-0 flex flex-col items-center gap-1.5">
              {hasVotedMain ? (
                <button className="group/share relative overflow-hidden bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold py-2.5 px-5 rounded-xl text-sm whitespace-nowrap flex items-center gap-2 transition-all duration-300 hover:shadow-[0_0_20px_rgba(16,185,129,0.5)]">
                  <span className="absolute inset-0 bg-white/10 opacity-0 group-hover/share:opacity-100 transition-opacity duration-300" />
                  <Share2 className="w-4 h-4 relative z-10" />
                  <span className="relative z-10">Share to Rally Supporters</span>
                </button>
              ) : (
                <button
                  onClick={handleVoteMain}
                  className="group/vote relative overflow-hidden bg-gradient-to-r from-dld-violet to-purple-600 text-white font-semibold py-2.5 px-5 rounded-xl text-sm whitespace-nowrap flex items-center gap-2 transition-all duration-300 hover:shadow-[0_0_24px_rgba(124,58,237,0.65)] hover:scale-[1.02]"
                >
                  <span className="absolute inset-0 -translate-x-full group-hover/vote:translate-x-full transition-transform duration-500 ease-in-out bg-gradient-to-r from-transparent via-white/20 to-transparent skew-x-12" />
                  <Vote className="w-4 h-4 relative z-10" />
                  <span className="relative z-10">Vote to Make This Happen</span>
                </button>
              )}
              {/* Secondary links — centered under the button */}
              <div className="flex items-center gap-3">
                <button
                  onClick={() => onScrollTo?.("nominations")}
                  className="flex items-center gap-1.5 text-[11px] text-white/35 hover:text-white/65 transition-colors"
                >
                  <UserRound className="w-3 h-3" />
                  Different guest
                </button>
                <span className="text-white/20 text-[10px]">·</span>
                <button
                  onClick={() => onScrollTo?.("topics")}
                  className="flex items-center gap-1.5 text-[11px] text-white/35 hover:text-white/65 transition-colors"
                >
                  <Repeat className="w-3 h-3" />
                  Different topic
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
