"use client";

import React from "react";
import { ActionBar } from "./ActionBar";
import { EndOfDeck, type DeckExit } from "./EndOfDeck";
import { ShuffleCard } from "./ShuffleCard";
import { SwipeCard } from "./SwipeCard";
import { VotedPill } from "./VotedPill";
import { hasVoted, isDefaultFilter } from "@/lib/swipe/swipeLogic";
import s from "./swipe.module.css";
import type { SwipeController } from "./useSwipeController";

/**
 * The full-screen deck ("v2" on /swipe, and onboarding's last step): one big card, the five controls under it, and
 * the receipt just above them. It fills the rows of the page's `.app` grid under the top bar the page owns. `exit`
 * replaces the end card's way out to the rest of dLogos (onboarding finishes instead).
 */
export function SwipeFull({ ctl, exit }: { ctl: SwipeController; exit?: DeckExit }) {
  const { deck, shuffle } = ctl;
  const { current, upNext, done } = deck;
  return (
    <>
      <main className={s.deck}>
        {!deck.ready ? (
          <div className={s.stack} aria-hidden>
            <div className={s.ghostCard}>
              <div className={s.ghostPhoto} />
              <div className={s.ghostPanel} />
            </div>
          </div>
        ) : done || !current ? (
          <EndOfDeck
            voted={deck.votedRooms}
            votes={deck.votes}
            seen={deck.idx}
            filtered={!isDefaultFilter(deck.filter)}
            onRestart={deck.restart}
            onClearFilter={() => ctl.pickFilter({ sort: deck.filter.sort, domain: null })}
            onShare={(room) => ctl.openShare(room, "end")}
            exit={exit}
          />
        ) : (
          <div className={s.stack}>
            {ctl.cards.map((r) => {
              const top = r.id === current.id;
              const behind = !top && r.id === upNext?.id;
              if (top && shuffle.frame) {
                return (
                  <div key="shuffle" className={s.slot}>
                    <ShuffleCard frame={shuffle.frame} frameMs={shuffle.frameMs} landed={shuffle.landed} />
                  </div>
                );
              }
              return (
                <div key={r.id} className={`${s.slot} ${top ? "" : behind ? s.slotBehind : s.slotAhead}`}>
                  <SwipeCard
                    ref={top ? ctl.topCard : undefined}
                    room={r}
                    vote={deck.votes[r.id]}
                    top={top}
                    dragX={top ? ctl.dragX : undefined}
                    reducedMotion={ctl.reducedMotion}
                    hint={top && ctl.hint && deck.idx === 0}
                    enterFrom={top && ctl.returning?.id === r.id ? ctl.returning.dir : null}
                    onDecide={ctl.onDecide}
                    onOpen={ctl.openDetail}
                  />
                </div>
              );
            })}
          </div>
        )}
      </main>

      {deck.ready && !done && current ? (
        <>
          <ActionBar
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
          <p className={s.keys} aria-hidden>
            <span>
              <span className={s.kbd}>←</span>Skip
            </span>
            <span>
              <span className={s.kbd}>→</span>Vote
            </span>
            <span>
              <span className={s.kbd}>Space</span>Shuffle
            </span>
            <span>
              <span className={s.kbd}>↑</span>Details
            </span>
            <span>
              <span className={s.kbd}>Z</span>Undo
            </span>
          </p>
        </>
      ) : (
        <div />
      )}

      <VotedPill
        room={ctl.pill.room}
        vote={ctl.pill.vote}
        deadline={ctl.pill.deadline}
        onWhy={ctl.pill.onWhy}
        onShare={() => ctl.pill.room && ctl.openShare(ctl.pill.room, "pill")}
        onRetry={ctl.pill.onRetry}
        className={s.pillFull}
      />
    </>
  );
}
