"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import s from "../nominate.module.css";
import { VOTED_MS } from "@/lib/nominate/logic";
import type { Show, Speaker } from "@/lib/nominate/data";
import { PairChip } from "../PairChip";

/**
 * `prototypes/nominate/components/VotedOverlay.tsx` with the next/image chip.
 * Hands over on a timer, never an animation callback (g50); the button is
 * focused so the keyboard is never trapped behind the wait.
 */
export function VotedOverlay({ speaker, show, onDone }: { speaker: Speaker; show: Show; onDone: () => void }) {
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
      <PairChip speaker={speaker} show={show} big />
      <button ref={btnRef} type="button" className={s.btnPrimary} onClick={onDone}>
        Continue to share
      </button>
    </div>
  );
}
