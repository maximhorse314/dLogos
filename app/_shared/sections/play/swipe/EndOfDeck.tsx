"use client";

import React from "react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Button } from "@/components/ui/atoms/button/Button";
import { PersonMark, ShowMark } from "./Marks";
import { fmt } from "@/lib/swipe/swipeLogic";
import s from "./swipe.module.css";
import type { SwipeRoom, SwipeVote } from "@/lib/swipe/types";

/** A host's own way out of the finished deck, in place of "Explore dLogos" (onboarding: "Done"). */
export interface DeckExit {
  label: string;
  onClick: () => void;
}

interface EndOfDeckProps {
  voted: SwipeRoom[];
  votes: Record<string, SwipeVote>;
  seen: number;
  filtered: boolean;
  onRestart: () => void;
  onClearFilter: () => void;
  onShare: (room: SwipeRoom) => void;
  exit?: DeckExit;
}

/**
 * The last card is gone. What the fan did, the rooms they voted into (each one
 * opens its share sheet), and the ways on: round again, widen the filter, or
 * the rest of dLogos.
 */
export function EndOfDeck({ voted, votes, seen, filtered, onRestart, onClearFilter, onShare, exit }: EndOfDeckProps) {
  return (
    <div className={s.end} data-swipe-end>
      <div>
        <h2 className={s.endTitle}>{voted.length > 0 ? "That's the deck." : "You've seen them all."}</h2>
        <p className={s.endSub}>
          {voted.length > 0
            ? "Every vote you cast is on the nomination now. A share is how the host hears about it."
            : filtered
              ? "Nothing here caught you. Try everything, or go round again."
              : "Nothing caught you this time. Go round again, or look around dLogos."}
        </p>
      </div>
      <div className={s.endStats}>
        <div className={s.endStat}>
          <div className={s.endStatNum}>{fmt(voted.length)}</div>
          <div className={s.endStatLabel}>{voted.length === 1 ? "vote cast" : "votes cast"}</div>
        </div>
        <div className={s.endStat}>
          <div className={s.endStatNum}>{fmt(seen)}</div>
          <div className={s.endStatLabel}>{seen === 1 ? "nomination seen" : "nominations seen"}</div>
        </div>
      </div>
      {voted.length > 0 && (
        <div className={s.list}>
          {voted.map((r) => (
            <button key={r.id} type="button" className={s.row} onClick={() => onShare(r)} data-swipe-end-room={r.id}>
              <span className={s.rowMarks}>
                <span className={s.mark36}>
                  <PersonMark name={r.guest} image={r.guestImage} />
                </span>
                <span className={s.mark36}>
                  <ShowMark name={r.show} image={r.showImage} />
                </span>
              </span>
              <span className={s.rowText}>
                <span className={s.rowName}>{r.guest}</span>
                <span className={s.rowSub}>on {r.show}</span>
              </span>
              {votes[r.id]?.voterNumber ? <span className={s.rowMeta}>#{fmt(votes[r.id]!.voterNumber!)}</span> : null}
            </button>
          ))}
        </div>
      )}
      <div className={s.endActions}>
        <Button variant="primary" size="lg" onClick={onRestart} data-swipe-restart>
          Go round again
        </Button>
        {filtered ? (
          <Button variant="secondary" size="lg" onClick={onClearFilter} data-swipe-clear-filter>
            Show everything
          </Button>
        ) : exit ? (
          <Button variant="secondary" size="lg" onClick={exit.onClick} data-swipe-exit-deck>
            {exit.label}
          </Button>
        ) : (
          <Button variant="secondary" size="lg" asChild>
            <SiteLink href="/explore">Explore dLogos</SiteLink>
          </Button>
        )}
      </div>
    </div>
  );
}
