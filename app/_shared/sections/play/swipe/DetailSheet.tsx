"use client";

import React, { useState } from "react";
import { ArrowUpRight, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import HexagonVoterAvatar from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { initialsOf } from "@/app/_shared/lib/browseLogic";
import { useSpinRoom } from "../spin/useSpinVoting";
import { Sheet, SheetBody, SheetFoot } from "./Sheet";
import { fmt, goalStep, hasVoted, shownCount, toLanding } from "@/lib/swipe/swipeLogic";
import s from "./swipe.module.css";
import type { SwipeRoom, SwipeVote } from "@/lib/swipe/types";

interface DetailSheetProps {
  room: SwipeRoom | null;
  vote: SwipeVote | undefined;
  /** The room is the card on top, so Skip and Vote can act on it. */
  onTop: boolean;
  onClose: () => void;
  onSkip: () => void;
  onVote: () => void;
}

/**
 * The room behind a card: the numbers in full, what fans have said (the
 * nomination's real public signatures, the same read Spin's room uses), and
 * the way into the nomination page. Skip and Vote act on the card underneath,
 * so a decision made here is the same as a swipe.
 */
export function DetailSheet({ room, vote, onTop, onClose, onSkip, onVote }: DetailSheetProps) {
  return (
    <Sheet
      open={Boolean(room)}
      onClose={onClose}
      name="room"
      title={room?.guest ?? ""}
      sub={room ? `on ${room.show}` : undefined}
      lead={room ? <Hero room={room} /> : null}
    >
      {room && <Body room={room} vote={vote} onTop={onTop} onSkip={onSkip} onVote={onVote} />}
    </Sheet>
  );
}

function Hero({ room }: { room: SwipeRoom }) {
  const [photoOk, setPhotoOk] = useState(true);
  return (
    <div className={s.detailHero}>
      {room.guestImage && photoOk ? (
        // eslint-disable-next-line @next/next/no-img-element -- the deck preloads this exact URL (useSwipeController), so the card paints the moment it turns
        <img className={`${s.photoImg} ${s.photoImgOn}`} src={room.guestImage} alt="" onError={() => setPhotoOk(false)} />
      ) : (
        <span className={s.photoInitials}>{initialsOf(room.guest)}</span>
      )}
      <span className={s.shade} aria-hidden />
    </div>
  );
}

function Body({ room, vote, onTop, onSkip, onVote }: Omit<DetailSheetProps, "room" | "onClose"> & { room: SwipeRoom }) {
  const crowd = useSpinRoom(toLanding(room));
  const count = shownCount(room, vote);
  const step = goalStep(count);
  const voted = hasVoted(vote);
  const comments = crowd?.comments.slice(0, 6) ?? [];

  return (
    <>
      <SheetBody>
        <div className={s.stats}>
          <div className={s.stat}>
            <div className={s.statNum}>{fmt(count)}</div>
            <div className={s.statLabel}>{count === 1 ? "vote" : "votes"}</div>
          </div>
          <div className={s.stat}>
            <div className={s.statNum}>{room.votes7d > 0 ? `+${fmt(room.votes7d)}` : "0"}</div>
            <div className={s.statLabel}>this week</div>
          </div>
          <div className={s.stat}>
            <div className={s.statNum}>{fmt(step.toGo)}</div>
            <div className={s.statLabel}>to {fmt(step.goal)}</div>
          </div>
        </div>

        <span className={s.label}>Why fans want it</span>
        {!crowd ? (
          <div className={s.empty}>Reading what fans said…</div>
        ) : comments.length === 0 ? (
          <div className={s.empty}>Nobody has said why yet. Vote and you can be the first.</div>
        ) : (
          <div className={s.comments} data-swipe-comments>
            {comments.map((c, i) => (
              <div key={`${c.fan.id}-${i}`} className={s.comment}>
                <HexagonVoterAvatar src={c.fan.imageUrl || null} alt="" initials={initialsOf(c.fan.name)} size="sm" />
                <div className="min-w-0">
                  <span className={s.commentWho}>{c.fan.name}</span>
                  {c.text}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* A new pairing has no nomination page until a vote creates it. */}
        {(!room.fill || hasVoted(vote)) && (
        <div className={s.links}>
          <a className={s.linkRow} href={room.href} data-swipe-open-page>
            Open the nomination page
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </a>
          <a className={s.linkRow} href={`${room.href}?f=shape`} data-swipe-ask>
            Ask a question for the episode
            <MessageCircleQuestion className="h-4 w-4" aria-hidden />
          </a>
        </div>
        )}
      </SheetBody>
      {onTop && (
        <SheetFoot>
          <Button variant="secondary" size="lg" onClick={onSkip} data-swipe-detail-skip>
            Skip
          </Button>
          <Button variant="primary" size="lg" onClick={onVote} data-swipe-detail-vote>
            {voted ? "Next" : "Vote"}
          </Button>
        </SheetFoot>
      )}
    </>
  );
}
