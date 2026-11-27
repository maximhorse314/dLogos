import { useEffect, useRef, useState } from "react";
import { HandHeart } from "lucide-react";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { PairChip } from "./PairChip";
import { formatCents } from "@/lib/pledging/shared";
import type { Show, Speaker } from "./data";

/** How long the moment holds before it hands over to the rally step. */
export const PLEDGED_MS = 3600;

/** How long the amount takes to climb to its full figure. */
const COUNT_MS = 800;

/*
 * The confetti field is DETERMINISTIC — every piece's drift, fall, spin and
 * delay derive from its index, so the burst is identical on every mount and
 * there is no Math.random() to disagree with anything. Values are strings
 * because a numeric custom property is dropped during hydration (g82).
 */
const CONFETTI_COLORS = ["#e3bd6a", "#ffcc5f", "#947845", "#f5e3b3", "#826bff"];
const CONFETTI = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2;
  const dist = 130 + (i % 5) * 34;
  return {
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    dx: `${Math.round(Math.cos(angle) * dist)}px`,
    // Biased downward so the burst settles into a fall rather than a sphere.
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

interface PledgeCelebrationProps {
  amountCents: number;
  speaker: Speaker;
  show: Show;
  onDone: () => void;
}

/**
 * The beat after a confirmed pledge — the vote overlay's louder sibling.
 *
 * A vote costs a click; a pledge puts real money down, so this moment gets
 * more room than "Vote recorded." got: a gold burst, the amount climbing to
 * its full figure at display scale, and the pair it backs. The fanfare is
 * type, motion and gold — never more words (the register's rule 5).
 *
 * It hands over on a TIMER, never an animation callback (a backgrounded tab
 * pauses rAF and would strand the flow here, g50). The button is focused on
 * mount so the keyboard is never trapped behind the wait. The count-up snaps
 * to whole dollars — fractional cents mid-climb read as a glitch — and lands
 * on the exact amount. Reduced motion renders the final figure immediately;
 * the module's reduced-motion block already zeroes the CSS animations.
 */
export function PledgeCelebration({ amountCents, speaker, show, onDone }: PledgeCelebrationProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [shownCents, setShownCents] = useState(() =>
    prefersReducedMotion() ? amountCents : 0
  );
  // The big pair chip (2×92px marks) does not fit a 390px viewport inside an
  // overflow-hidden stage; measured once at mount — a 3.6s overlay does not
  // need to track resizes. Client-only component, so the read is safe.
  const [bigChip] = useState(
    () => typeof window === "undefined" || window.innerWidth > 560
  );

  // The parent passes a fresh inline onDone every render, and this flow
  // re-renders on query refetches — a timer keyed on [onDone] would restart
  // its 3.6s each time and could hold the moment open indefinitely. The ref
  // keeps the latest callback while the timer runs exactly once from mount.
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    btnRef.current?.focus({ preventScroll: true });
    const t = window.setTimeout(() => onDoneRef.current(), PLEDGED_MS);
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
    <div className={s.pledged} role="status" aria-live="polite">
      {/* The burst sits behind the figure and takes no pointer events. */}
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

      <div className={s.pledgedMark} aria-hidden="true">
        <span className={s.pledgedRing} />
        <span className={s.pledgedRing2} />
        <HandHeart size={40} strokeWidth={2.1} />
      </div>

      {/* Decorative at this scale; the accessible amount lives in the line below. */}
      <p className={s.pledgedAmount} aria-hidden="true">
        {formatCents(shownCents)}
      </p>

      <h2 className={s.pledgedTitle}>Pledge recorded.</h2>

      <p className={s.pledgedLine}>
        {formatCents(amountCents)} of real capital behind this conversation. If the
        episode is published, you made it happen.
      </p>

      <PairChip speaker={speaker} show={show} big={bigChip} />

      <button ref={btnRef} type="button" className={s.btnPrimary} onClick={onDone}>
        Rally the others
      </button>
    </div>
  );
}
