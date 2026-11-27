"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Zap } from "lucide-react";
import s from "../nominate.module.css";
import { PairChip } from "../PairChip";
import { formatCents } from "@/lib/pledging/shared";
import { BOOST_TAKEOVER_COPY as COPY, BOOST_TAKEOVER_LINES as LINES } from "@/lib/nominate/boostLogic";
import type { Show, Speaker } from "@/lib/nominate/data";

/** How long the moment holds before it hands over to the rally step. */
export const BOOSTED_MS = 3600;
const COUNT_MS = 800;

/*
 * The pledge celebration's blue twin. Same deterministic burst (every piece
 * derives from its index, values as strings for g82), same timer-not-callback
 * handoff (g50), same whole-dollar count-up — in the sky family the boost
 * button, the boost card and the boost share card already wear.
 */
const CONFETTI_COLORS = ["#7dd3fc", "#38bdf8", "#0284c7", "#bae6fd", "#826bff"];
const CONFETTI = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2;
  const dist = 130 + (i % 5) * 34;
  return {
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    dx: `${Math.round(Math.cos(angle) * dist)}px`,
    dy: `${Math.round(Math.sin(angle) * dist * 0.6 + 150)}px`,
    rot: `${120 + (i % 7) * 60}deg`,
    delay: `${(i % 6) * 0.05}s`,
    scale: String(0.7 + (i % 4) * 0.18),
  };
});

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

interface BoostCelebrationProps {
  amountCents: number;
  speaker: Speaker;
  show: Show;
  onDone: () => void;
}

export function BoostCelebration({ amountCents, speaker, show, onDone }: BoostCelebrationProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [shownCents, setShownCents] = useState(() => (prefersReducedMotion() ? amountCents : 0));
  const [bigChip] = useState(() => typeof window === "undefined" || window.innerWidth > 560);

  // The latest onDone, while the timer runs exactly once from mount.
  const done = useEffectEvent(() => onDone());

  useEffect(() => {
    btnRef.current?.focus({ preventScroll: true });
    const t = window.setTimeout(() => done(), BOOSTED_MS);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const start = Date.now();
    const id = window.setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / COUNT_MS);
      if (t >= 1) {
        setShownCents(amountCents);
        window.clearInterval(id);
        return;
      }
      const eased = 1 - Math.pow(1 - t, 3);
      setShownCents(Math.round((amountCents * eased) / 100) * 100);
    }, 40);
    return () => window.clearInterval(id);
  }, [amountCents]);

  return (
    <div className={s.pledged} role="status" aria-live="polite" data-testid="boost-celebration">
      <div className={s.pledgedConfetti} aria-hidden="true">
        {CONFETTI.map((piece, i) => (
          <span
            key={i}
            className={s.pledgedPiece}
            style={{
              background: piece.color,
              "--cx": piece.dx,
              "--cy": piece.dy,
              "--cr": piece.rot,
              "--cd": piece.delay,
              "--cs": piece.scale,
            } as React.CSSProperties}
          />
        ))}
      </div>

      <div className={`${s.pledgedMark} ${s.boostedMark}`} aria-hidden="true">
        <span className={`${s.pledgedRing} ${s.boostedRing}`} />
        <span className={`${s.pledgedRing2} ${s.boostedRing}`} />
        <Zap size={40} strokeWidth={2.1} fill="currentColor" />
      </div>

      <p className={`${s.pledgedAmount} ${s.boostedAmount}`} aria-hidden="true">
        {formatCents(shownCents)}
      </p>

      <h2 className={s.pledgedTitle}>{COPY.celebrationTitle}</h2>

      <p className={s.pledgedLine}>{LINES.celebrationLine(formatCents(amountCents))}</p>

      <PairChip speaker={speaker} show={show} big={bigChip} />

      <button ref={btnRef} type="button" className={s.btnPrimary} onClick={onDone}>
        {COPY.celebrationAction}
      </button>
    </div>
  );
}
