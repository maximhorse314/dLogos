"use client";

import React from "react";
import { motion, useTransform, type MotionValue } from "framer-motion";
import { ArrowBigUp, Check, RotateCcw, Share2, Shuffle, X } from "lucide-react";
import s from "./swipe.module.css";

interface ActionBarProps {
  dragX: MotionValue<number>;
  canRewind: boolean;
  /** The top card is already voted: the vote button reads as done and just moves on. */
  voted: boolean;
  disabled: boolean;
  /** Something else is still ahead to land on. */
  canShuffle: boolean;
  spinning: boolean;
  onRewind: () => void;
  onSkip: () => void;
  onShuffle: () => void;
  onVote: () => void;
  onShare: () => void;
  /** The embed's smaller controls: the same five, sized for a quarter of the space. */
  compact?: boolean;
}

/**
 * Five round controls, in the rhythm people know from every swipe app (small,
 * big, small, big, small): take the last one back, skip, shuffle, vote, share.
 * The big two lean in as the card is dragged toward them, so the button and the
 * gesture read as the same thing.
 */
export function ActionBar({ dragX, canRewind, voted, disabled, canShuffle, spinning, onRewind, onSkip, onShuffle, onVote, onShare, compact = false }: ActionBarProps) {
  const voteScale = useTransform(dragX, [0, 120], [1, 1.14], { clamp: true });
  const skipScale = useTransform(dragX, [-120, 0], [1.14, 1], { clamp: true });
  return (
    <div className={`${s.bar} ${compact ? s.barMini : ""}`} data-swipe-bar>
      <button type="button" className={`${s.round} ${s.roundSm} ${s.roundGold}`} onClick={onRewind} disabled={!canRewind || spinning} aria-label="Take the last one back" title="Undo (Z)" data-swipe-rewind>
        <RotateCcw className="h-5 w-5" aria-hidden />
      </button>
      <motion.button
        type="button"
        className={`${s.round} ${s.roundLg} ${s.roundSkip}`}
        style={{ scale: skipScale }}
        whileTap={{ scale: 0.92 }}
        onClick={onSkip}
        disabled={disabled || spinning}
        aria-label="Skip"
        title="Skip (←)"
        data-swipe-skip
      >
        <X className="h-8 w-8" strokeWidth={2.4} aria-hidden />
      </motion.button>
      <motion.button
        type="button"
        className={`${s.round} ${s.roundSm} ${s.roundShuffle}`}
        whileTap={{ scale: 0.9 }}
        onClick={onShuffle}
        disabled={disabled || spinning || !canShuffle}
        aria-label="Shuffle to another nomination"
        title="Shuffle (Space)"
        data-spinning={spinning || undefined}
        data-swipe-shuffle
      >
        <Shuffle className="h-5 w-5" aria-hidden />
      </motion.button>
      <motion.button
        type="button"
        className={`${s.round} ${s.roundLg} ${s.roundVote} ${voted ? s.roundVoted : ""}`}
        style={{ scale: voteScale }}
        whileTap={{ scale: 0.92 }}
        onClick={onVote}
        disabled={disabled || spinning}
        aria-label={voted ? "Already voted. Next" : "Vote"}
        title="Vote (→)"
        data-swipe-vote
      >
        {voted ? <Check className="h-8 w-8" strokeWidth={2.6} aria-hidden /> : <ArrowBigUp className="h-9 w-9" strokeWidth={2} aria-hidden />}
      </motion.button>
      <button type="button" className={`${s.round} ${s.roundSm} ${s.roundShare}`} onClick={onShare} disabled={disabled || spinning} aria-label="Share this nomination" title="Share (S)" data-swipe-share>
        <Share2 className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}
