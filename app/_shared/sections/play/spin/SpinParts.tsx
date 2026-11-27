"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Share2 } from "lucide-react";
import { SPIN_HYPE, VERDICT_WORD, formatCount } from "@/lib/spin/spinLogic";
import s from "./spin.module.css";
import type { SpinLanding, Verdict } from "@/lib/spin/types";

/**
 * The pieces of a pull that /spin and a page's own Spin (`SpinMini`) both show: the talk while the reels run, the
 * card a landing reveals, the cheer after a yes, the confetti. One copy of each, sized by `compact`, so the two
 * machines can never tell a pairing's story differently.
 */

export const EASE = [0.2, 0, 0, 1] as const;

export const VERDICT_COLOR: Record<Verdict, string> = {
  hilarious: "#ff5c9a",
  absurd: "#c8ff3d",
  timely: "#4ddcff",
  great_pick: "#ffcc5f",
  jackpot: "#ffcc5f",
  wanted: "#5eead4",
  uncharted: "#d9d2ff",
};

/* ── Top-of-screen language ─────────────────────────────────────────── */

/** While the reels run, the top of the screen keeps talking. */
export function Hype({ still, compact = false }: { still: boolean; compact?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (still) return undefined;
    const t = setInterval(() => setI((n) => n + 1), 520);
    return () => clearInterval(t);
  }, [still]);
  return (
    <motion.div
      className={`h-[1.1em] font-semibold leading-none tracking-[-0.02em] text-gray-800 dark:text-white/85 ${compact ? "text-[clamp(24px,3vw,36px)]" : "text-[clamp(30px,8vw,64px)]"}`}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      data-spin-hype
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={i}
          className="block"
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -22 }}
          transition={{ duration: 0.16, ease: EASE }}
        >
          {SPIN_HYPE[i % SPIN_HYPE.length]}
        </motion.span>
      </AnimatePresence>
    </motion.div>
  );
}

export function RevealCard({ landing, onShare, compact = false }: { landing: SpinLanding; onShare: () => void; compact?: boolean }) {
  const { card } = landing;
  const color = VERDICT_COLOR[card.verdict];
  return (
    <motion.div
      className="flex w-full flex-col items-center"
      initial="hidden"
      animate="show"
      exit={{ opacity: 0, y: -20, transition: { duration: 0.14 } }}
      variants={{ show: { transition: { staggerChildren: compact ? 0.07 : 0.1 } } }}
      data-spin-card={card.verdict}
    >
      <Line>
        <span className="rounded-full px-3 py-1 text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "#0b0814", background: color }}>
          {VERDICT_WORD[card.verdict].replace(".", "")}
          {card.existing ? ` · ${formatCount(card.existing.votes)} ${card.existing.votes === 1 ? "vote" : "votes"}` : ""}
        </span>
      </Line>
      <Line>
        <h2
          className={`font-semibold tracking-[-0.028em] ${
            compact ? "mt-2.5 text-[clamp(26px,2.9vw,40px)] leading-[1.02]" : "mt-3 text-[min(clamp(38px,10vw,84px),7.2dvh)] leading-[0.96]"
          }`}
        >
          {card.headline}
        </h2>
      </Line>
      <Line>
        {/* The receipt rides on the end of the sentence it backs: one source, one tap, no row of its own. */}
        <p
          className={`mx-auto max-w-[32ch] leading-snug text-gray-700 dark:text-white/75 ${
            compact ? "mt-2 text-[15px]" : "mt-3 text-[min(clamp(16px,1.6vw,20px),2.8dvh)]"
          }`}
        >
          {card.line}
          {card.sources[0] && (
            <>
              {" "}
              <a
                href={card.sources[0].url}
                target="_blank"
                rel="noopener noreferrer"
                title={`${card.sources[0].publisher}: ${card.sources[0].title}`}
                aria-label={`Source: ${card.sources[0].publisher}, ${card.sources[0].title}`}
                className="group inline-flex translate-y-[-1px] items-center gap-0.5 whitespace-nowrap rounded-full border border-gray-300 px-2 py-[1px] align-middle text-[12px] font-semibold text-gray-600 transition hover:border-gray-400 hover:text-gray-900 dark:border-white/20 dark:text-white/70 dark:hover:border-white/50 dark:hover:text-white"
                data-spin-source
              >
                source
                <ArrowUpRight className="h-3 w-3 opacity-70 group-hover:opacity-100" aria-hidden />
              </a>
            </>
          )}
        </p>
      </Line>
      <Line>
        {/* Eager: the pairing is worth posting before anyone votes on it. */}
        <button
          type="button"
          onClick={onShare}
          className={`inline-flex items-center gap-2 rounded-full bg-gray-900 font-bold text-white shadow-[0_10px_30px_-10px_rgba(26,20,40,0.45)] transition hover:scale-105 dark:bg-white dark:text-[#0b0814] dark:shadow-[0_10px_30px_-10px_rgba(255,255,255,0.5)] ${
            compact ? "mt-3 h-9 px-3.5 text-[13px]" : "mt-4 h-10 px-4 text-[14px]"
          }`}
          data-spin-action="reveal-share"
        >
          <Share2 className="h-4 w-4" aria-hidden />
          Share this matchup
        </button>
      </Line>
    </motion.div>
  );
}

function Line({ children }: { children: React.ReactNode }) {
  return (
    <motion.div variants={{ hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE } } }}>
      {children}
    </motion.div>
  );
}

/** The verdict word, stamped across the whole machine for one beat. Null lets it go. */
export function Stamp({ landing, pullId }: { landing: SpinLanding | null; pullId: number }) {
  return (
    <AnimatePresence>
      {landing && (
        <motion.div
          key={`stamp-${pullId}`}
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
          initial={{ opacity: 0, scale: 2.8, rotate: -16 }}
          animate={{ opacity: 1, scale: 1, rotate: -5 }}
          exit={{ opacity: 0, scale: 0.6, y: 60 }}
          transition={{ type: "spring", stiffness: 640, damping: 24, mass: 0.9 }}
          data-spin-stamp={landing.card.verdict}
        >
          <span
            className={`${s.stamp} ${landing.card.verdict === "jackpot" ? s.jackpotText : ""}`}
            style={{ color: VERDICT_COLOR[landing.card.verdict] }}
          >
            {VERDICT_WORD[landing.card.verdict]}
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ── After a submit ─────────────────────────────────────────────────── */

export function Cheer({ cheer, fact, compact = false }: { cheer: string; fact: string; compact?: boolean }) {
  return (
    <motion.div
      className="flex flex-col items-center"
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, y: -20, transition: { duration: 0.14 } }}
      transition={{ type: "spring", stiffness: 460, damping: 18 }}
      data-spin-yes
    >
      <h2
        className={`font-semibold leading-[0.92] tracking-[-0.03em] text-dld-goldInk ${
          compact ? "text-[clamp(38px,4.4vw,60px)]" : "text-[clamp(48px,13vw,110px)]"
        }`}
      >
        {cheer}
      </h2>
      <p className={`text-gray-600 dark:text-white/70 ${compact ? "mt-2 text-[15px]" : "mt-3 text-[clamp(16px,1.6vw,20px)]"}`}>{fact}</p>
    </motion.div>
  );
}

/* ── Confetti ───────────────────────────────────────────────────────── */

const BURST_COLORS = ["#ffcc5f", "#826bff", "#ffffff", "#ff5c9a", "#e0c995", "#a78bfa"];

/**
 * Mounted only after a press, so its random numbers never meet the server's HTML. `from` is how far above the
 * bottom of the box the pieces leave from: the arena's button zone, or a page Spin's own floor.
 */
export function Burst({ from = 120, count = 44 }: { from?: number; count?: number }) {
  // Drawn once per mount (a new burst is a new mount), never during a re-render.
  const [pieces] = useState(() => burstPieces(count));
  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden" aria-hidden data-spin-burst>
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className="absolute left-1/2 block"
          style={{ bottom: from, width: p.size, height: p.round ? p.size : p.size * 1.8, background: p.color, borderRadius: p.round ? 9999 : 2 }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
          animate={{ x: `${p.x}vw`, y: `${p.y}dvh`, opacity: [1, 1, 0], rotate: p.rotate }}
          transition={{ duration: 1.5, delay: p.delay, ease: [0.12, 0.7, 0.2, 1] }}
        />
      ))}
    </div>
  );
}

function burstPieces(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    x: (Math.random() - 0.5) * 92,
    y: -(38 + Math.random() * 52),
    rotate: (Math.random() - 0.5) * 900,
    size: 6 + Math.random() * 8,
    color: BURST_COLORS[i % BURST_COLORS.length],
    delay: Math.random() * 0.12,
    round: i % 3 === 0,
  }));
}
