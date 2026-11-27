"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleAlert, LoaderCircle } from "lucide-react";
import { fmt } from "@/lib/swipe/swipeLogic";
import s from "./swipe.module.css";
import type { SwipeRoom, SwipeVote } from "@/lib/swipe/types";

interface VotedPillProps {
  room: SwipeRoom | null;
  vote: SwipeVote | undefined;
  /** When the waiting vote goes out, or null while it is held (say why, share, sign-in). */
  deadline: number | null;
  onWhy: () => void;
  onShare: () => void;
  onRetry: () => void;
  /** Where it sits: just above the controls, where a thumb already is. */
  className?: string;
}

/**
 * The receipt for the last vote, just above the controls, where the thumb that
 * voted already is. While it waits, the fan can add why (it goes
 * in the same request) or share; the line along its foot runs down to the
 * moment it is sent. Once sent it says so, briefly, and stays until the next
 * vote or a short timeout the parent owns.
 */
export function VotedPill({ room, vote, deadline, onWhy, onShare, onRetry, className = "" }: VotedPillProps) {
  const show = Boolean(room && vote && vote.status !== "needs-auth" && vote.status !== "prior");
  const status = vote?.status;
  const waiting = status === "pending";
  const number = vote?.voterNumber ?? null;

  const title =
    status === "failed"
      ? "Your vote didn't save"
      : status === "already"
        ? "Already counted"
        : number
          ? `Voter #${fmt(number)}`
          : "Voted";

  return (
    <AnimatePresence>
      {show && room && (
        <motion.div
          key={room.id}
          className={`${s.pill} ${className}`}
          // It rises from the controls it sits on.
          initial={{ opacity: 0, y: 16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, transition: { duration: 0.16 } }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
          role="status"
          aria-live="polite"
          data-swipe-pill={status}
        >
          <span className={`${s.pillMark} ${status === "saving" ? s.pillMarkWait : ""} ${status === "failed" ? s.pillMarkBad : ""}`} aria-hidden>
            {status === "saving" ? (
              <LoaderCircle className="h-[18px] w-[18px] animate-spin" />
            ) : status === "failed" ? (
              <CircleAlert className="h-[18px] w-[18px]" />
            ) : (
              <Check className="h-[18px] w-[18px]" strokeWidth={2.6} />
            )}
          </span>
          <span className={s.pillText}>
            <span className={s.pillTitle}>{title}</span>
            <span className={s.pillSub}>
              {room.guest} on {room.show}
            </span>
          </span>
          <span className={s.pillActions}>
            {status === "failed" ? (
              <button type="button" className={`${s.pillBtn} ${s.pillBtnSolid}`} onClick={onRetry} data-swipe-retry>
                Try again
              </button>
            ) : (
              <>
                {waiting && (
                  <button type="button" className={s.pillBtn} onClick={onWhy} data-swipe-add-why>
                    Add why
                  </button>
                )}
                <button type="button" className={`${s.pillBtn} ${s.pillBtnSolid}`} onClick={onShare} data-swipe-pill-share>
                  Share
                </button>
              </>
            )}
          </span>
          {waiting && deadline && (
            // Visual only. The send itself is a timer in useSwipeVoting, never this animation's end (g50).
            <PillClock key={deadline} deadline={deadline} />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The line along the pill's foot, running for the time left when it mounts (keyed by the deadline). */
function PillClock({ deadline }: { deadline: number }) {
  const [remaining] = useState(() => Math.max(0, deadline - Date.now()));
  return <span className={s.pillClock} style={{ animationDuration: `${remaining}ms` }} aria-hidden />;
}
