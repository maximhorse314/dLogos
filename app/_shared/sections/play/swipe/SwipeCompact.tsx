"use client";

import React from "react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { ActionBar } from "./ActionBar";
import { ShuffleCard } from "./ShuffleCard";
import { CompactBody, SwipeCard } from "./SwipeCard";
import { VotedPill } from "./VotedPill";
import { fmt, hasVoted } from "@/lib/swipe/swipeLogic";
import s from "./swipe.module.css";
import type { SwipeRoom } from "@/lib/swipe/types";
import type { SwipeController } from "./useSwipeController";

interface SwipeCompactProps {
  ctl: SwipeController;
  /** Where the full-screen deck lives, for the expand button. Absent on /swipe itself, which has its own toggle. */
  expandHref?: string;
  /** The card a page's deck just turned away from (useIdleRotation), drawn over the next one while it fades out. */
  leaving?: SwipeRoom | null;
}

/**
 * The compact deck, about a quarter of the full one: the card lies on its side (portrait left, facts right), the
 * five controls are smaller, and the receipt after a vote sits right on top of them. It is what other pages embed
 * (`SwipeMini`), and /swipe shows it by default.
 */
export function SwipeCompact({ ctl, expandHref, leaving = null }: SwipeCompactProps) {
  const { deck, shuffle } = ctl;
  const { current, upNext, done } = deck;
  return (
    <div className={s.mini} data-swipe-compact>
      <div className={s.miniStack}>
        {!deck.ready ? (
          <div className={s.miniGhost} aria-hidden>
            <div className={s.ghostPhoto} />
          </div>
        ) : done || !current ? (
          <div className={s.miniEnd} data-swipe-end>
            <div>
              <div className={s.miniEndTitle}>That&apos;s the deck.</div>
              <div className={s.miniEndSub}>
                {deck.votedRooms.length > 0
                  ? `You voted on ${fmt(deck.votedRooms.length)} of ${fmt(deck.idx)}. A share is how the host hears about it.`
                  : "Nothing caught you this time."}
              </div>
            </div>
            <div className={s.miniEndActions}>
              <Button variant="primary" size="sm" onClick={deck.restart} data-swipe-restart>
                Go round again
              </Button>
              {deck.votedRooms[0] && (
                <Button variant="secondary" size="sm" onClick={() => ctl.openShare(deck.votedRooms[0], "end")}>
                  Share
                </Button>
              )}
            </div>
          </div>
        ) : (
          ctl.cards
            .filter((r) => r.id === current.id || r.id === upNext?.id)
            .map((r) => {
              const top = r.id === current.id;
              if (top && shuffle.frame) {
                return (
                  <div key="shuffle" className={s.slot}>
                    <ShuffleCard frame={shuffle.frame} frameMs={shuffle.frameMs} landed={shuffle.landed} variant="compact" />
                  </div>
                );
              }
              // An idle turn is a cross-fade: the new top card is already in place under the fading one.
              const turning = leaving && !done ? (top ? s.slotArriving : s.slotArrivingBehind) : "";
              return (
                <div key={r.id} className={`${s.slot} ${top ? "" : s.miniBehind} ${turning}`}>
                  <SwipeCard
                    ref={top ? ctl.topCard : undefined}
                    room={r}
                    vote={deck.votes[r.id]}
                    top={top}
                    dragX={top ? ctl.dragX : undefined}
                    reducedMotion={ctl.reducedMotion}
                    hint={top && ctl.hint && deck.idx === 0}
                    enterFrom={top && ctl.returning?.id === r.id ? ctl.returning.dir : null}
                    variant="compact"
                    onDecide={ctl.onDecide}
                    onOpen={ctl.openDetail}
                  />
                </div>
              );
            })
        )}
        {leaving && !done && (
          // A picture, not a card: no drag, no keys, no ref, so nothing can act on it while it leaves.
          <div key={`leaving-${leaving.id}`} className={`${s.slot} ${s.slotLeaving}`} aria-hidden data-swipe-leaving>
            <div className={s.miniCard}>
              <CompactBody room={leaving} vote={deck.votes[leaving.id]} />
            </div>
          </div>
        )}
        {expandHref && deck.ready && !done && (
          <SiteLink href={expandHref} className={s.miniExpand} aria-label="Open the full deck" title="Full screen" data-swipe-expand>
            <Maximize2 className="h-3.5 w-3.5" aria-hidden />
          </SiteLink>
        )}
      </div>

      {deck.ready && !done && current && (
        <ActionBar
          compact
          dragX={ctl.dragX}
          canRewind={deck.canRewind}
          voted={hasVoted(deck.votes[current.id])}
          disabled={ctl.anyOpen}
          canShuffle={deck.remaining.length > 1}
          spinning={shuffle.spinning}
          onRewind={ctl.rewind}
          onSkip={ctl.skip}
          onShuffle={ctl.startShuffle}
          onVote={ctl.vote}
          onShare={() => ctl.openShare(current, "card")}
        />
      )}

      <VotedPill
        room={ctl.pill.room}
        vote={ctl.pill.vote}
        deadline={ctl.pill.deadline}
        onWhy={ctl.pill.onWhy}
        onShare={() => ctl.pill.room && ctl.openShare(ctl.pill.room, "pill")}
        onRetry={ctl.pill.onRetry}
        className={s.pillMini}
      />
    </div>
  );
}
