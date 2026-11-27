import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { PairChip } from "./PairChip";
import type { Show, Speaker } from "./data";
import { VOTED_MS, type Payoff } from "./logic";

export { VOTED_MS };

interface VotedOverlayProps {
  speaker: Speaker;
  show: Show;
  payoff: Payoff;
  onDone: () => void;
}

/**
 * The beat between voting and being asked why.
 *
 * The production modal marks a recorded vote with a toast ("Vote recorded")
 * and moves straight on. A toast is the right weight inside a modal that is
 * already a small card; on a surface where the pairing has just taken the
 * whole viewport it is far too quiet for the one irreversible thing the fan
 * came to do. So the same message gets the same room the pairing had.
 *
 * It hands over on a TIMER, never on an animation callback: a backgrounded
 * tab pauses rAF and the flow would strand here with no way forward (g50).
 * The button is there for anyone who does not want to wait, and it is
 * focused on mount so the keyboard is never trapped behind the wait.
 */
export function VotedOverlay({ speaker, show, payoff, onDone }: VotedOverlayProps) {
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    btnRef.current?.focus({ preventScroll: true });
    const t = window.setTimeout(onDone, VOTED_MS);
    return () => window.clearTimeout(t);
  }, [onDone]);

  return (
    <div className={s.voted} role="status" aria-live="polite">
      <div className={s.votedMark} aria-hidden="true">
        <span className={s.votedRing} />
        <span className={s.votedRing2} />
        <Check size={34} strokeWidth={2.6} />
      </div>

      <h2 className={s.votedTitle}>Vote recorded.</h2>

      {/* The pair at full scale. It is the subject of the moment, and it
          already names both halves, so the line that used to sit under it was
          restating the chip in a sentence. */}
      <PairChip speaker={speaker} show={show} big />

      {/*
       * "Tell us why" was wrong by the time this overlay shows: the vote is
       * cast at the comment commit, so the why is already given (or skipped)
       * and the step this hands over to is the SHARE. Label the door with
       * where it goes. No arrow, per review.
       */}
      <button ref={btnRef} type="button" className={s.btnPrimary} onClick={onDone}>
        Continue to share
      </button>
    </div>
  );
}
