"use client";

import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/atoms/button/Button";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { PersonMark, ShowMark } from "@/components/explore-delphi/Marks";
import { fmt, milestoneLine } from "./swipeLogic";
import s from "./swipe.module.css";
import type { SwipeRoom } from "./types";

interface MilestoneMomentProps {
  moment: { room: SwipeRoom; count: number } | null;
  onShare: () => void;
  onClose: () => void;
}

/**
 * The one celebration in the deck, and only when it is true: this fan's vote
 * is the one that put the nomination on a rung of the milestone ladder (the
 * same `VOTE_LADDER` the milestone share card draws). Sharing it opens the
 * deck with that milestone card in it.
 */
export function MilestoneMoment({ moment, onShare, onClose }: MilestoneMomentProps) {
  useEffect(() => {
    if (!moment) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moment, onClose]);

  return (
    <AnimatePresence>
      {moment && (
        <motion.div
          className={s.moment}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="swipe-moment-title"
          onClick={onClose}
          data-swipe-moment={moment.count}
        >
          <motion.div
            className={s.momentCard}
            initial={{ opacity: 0, y: 24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 320, damping: 24 }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className={s.rays} aria-hidden />
            <div className={s.momentMarks}>
              <span className={s.mark56}>
                <PersonMark name={moment.room.guest} image={moment.room.guestImage} />
              </span>
              <BlinkerArrow size="sm" />
              <span className={s.mark56}>
                <ShowMark name={moment.room.show} image={moment.room.showImage} />
              </span>
            </div>
            <motion.div
              className={s.momentNum}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.12 }}
            >
              {fmt(moment.count)}
            </motion.div>
            <div className={s.momentUnit}>votes</div>
            <h2 id="swipe-moment-title" className={s.momentTitle}>
              You took it to {fmt(moment.count)}.
            </h2>
            <p className={s.momentSub}>{milestoneLine(moment.room, moment.count)}</p>
            <div className={s.momentActions}>
              <Button variant="primary" size="lg" onClick={onShare} data-swipe-moment-share>
                Share the milestone
              </Button>
              <Button variant="ghost" size="lg" onClick={onClose} data-swipe-moment-close>
                Keep swiping
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
