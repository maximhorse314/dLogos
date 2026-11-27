"use client";

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform, type AnimationPlaybackControls, type MotionValue, type PanInfo } from "framer-motion";
import { Check } from "lucide-react";
import HexagonVoterAvatar from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { initialsOf } from "@/components/explore-delphi/exploreLogic";
import { useSpinRoom } from "@/prototypes/spin/components/useSpinVoting";
import { SWIPE_DISTANCE, fmt, goalStep, hasVoted, momentumLabel, releaseDirection, shownCount, toLanding } from "./swipeLogic";
import s from "./swipe.module.css";
import type { SwipeDir, SwipeRoom, SwipeVote } from "./types";

export interface SwipeCardHandle {
  /** Throw the card off one side, then decide. The buttons and the arrow keys use it. */
  fly: (dir: SwipeDir) => void;
}

interface SwipeCardProps {
  room: SwipeRoom;
  vote: SwipeVote | undefined;
  /** The card on top takes the drag; the ones behind only show. */
  top: boolean;
  /** The top card's horizontal offset, shared with the controls so they lean in as the card goes. */
  dragX?: MotionValue<number>;
  reducedMotion: boolean;
  /** Nudge the card once, so a first-time visitor sees it moves. */
  hint?: boolean;
  /** Taken back with the undo button: it flies in from the side it left by. */
  enterFrom?: SwipeDir | null;
  /** The full-screen card, or the compact one the embed uses. Same drag, same rules. */
  variant?: "full" | "compact";
  onDecide: (dir: SwipeDir) => void;
  onOpen: () => void;
}

const FLY_MS = 260;

/**
 * One nomination. Drag it right to vote, left to skip; a stamp says which as
 * it goes, and a release short of the line springs back. A tap opens the room.
 *
 * The decision is committed on a timer, never in the animation's onComplete:
 * a hidden tab pauses the frame loop, and a decision waiting on it would never
 * arrive (g50). Cards are keyed by room, so a new card can never inherit the
 * last one's offset.
 */
export const SwipeCard = forwardRef<SwipeCardHandle, SwipeCardProps>(function SwipeCard(
  { room, vote, top, dragX, reducedMotion, hint = false, enterFrom = null, variant = "full", onDecide, onOpen },
  ref
) {
  const own = useMotionValue(0);
  const x = top && dragX ? dragX : own;
  const rotate = useTransform(x, [-300, 0, 300], [-11, 0, 11]);
  const voteHint = useTransform(x, [20, SWIPE_DISTANCE], [0, 1]);
  const skipHint = useTransform(x, [-SWIPE_DISTANCE, -20], [1, 0]);
  const dragged = useRef(false);
  const flying = useRef(false);
  const controls = useRef<AnimationPlaybackControls | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A card promoted to the top starts square, whatever the shared value last held; one taken back returns from
  // the side it went out by.
  useEffect(() => {
    if (!top) return;
    if (!enterFrom || reducedMotion) {
      x.set(0);
      return;
    }
    const width = typeof window !== "undefined" ? window.innerWidth : 800;
    x.set(enterFrom === "right" ? width : -width);
    controls.current = animate(x, 0, { type: "spring", stiffness: 300, damping: 30 });
    // Only on arrival: a later change of the prop must not throw the card again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top, x]);

  useEffect(
    () => () => {
      controls.current?.stop();
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  // The first card leans right and back once, so the gesture explains itself.
  useEffect(() => {
    if (!top || !hint || reducedMotion) return undefined;
    const t = setTimeout(() => {
      if (flying.current || dragged.current) return;
      controls.current = animate(x, [0, 46, -18, 0], { duration: 1.1, ease: "easeInOut", times: [0, 0.4, 0.75, 1] });
    }, 900);
    return () => clearTimeout(t);
  }, [hint, reducedMotion, top, x]);

  const fly = useCallback(
    (dir: SwipeDir) => {
      if (flying.current) return;
      flying.current = true;
      if (reducedMotion) {
        onDecide(dir);
        return;
      }
      controls.current?.stop();
      const width = typeof window !== "undefined" ? window.innerWidth : 800;
      controls.current = animate(x, dir === "right" ? width : -width, { duration: FLY_MS / 1000, ease: [0.2, 0, 0, 1] });
      timer.current = setTimeout(() => onDecide(dir), FLY_MS);
    },
    [onDecide, reducedMotion, x]
  );
  useImperativeHandle(ref, () => ({ fly }), [fly]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    // A tap right after a drag must not open the room.
    setTimeout(() => {
      dragged.current = false;
    }, 0);
    // Where the card is decides as much as how fast it moves (releaseDirection): out and straight back springs back.
    const dir = releaseDirection(info.offset.x, info.velocity.x);
    if (dir) fly(dir);
    else {
      controls.current?.stop();
      controls.current = animate(x, 0, { type: "spring", stiffness: 420, damping: 30 });
    }
  };

  const count = shownCount(room, vote);

  return (
    <motion.article
      className={variant === "compact" ? s.miniCard : s.card}
      style={top ? { x, rotate } : undefined}
      drag={top ? "x" : false}
      dragMomentum={false}
      dragElastic={0.9}
      onDragStart={() => {
        dragged.current = true;
        controls.current?.stop();
      }}
      onDragEnd={onDragEnd}
      onClick={() => {
        if (top && !dragged.current && !flying.current) onOpen();
      }}
      role={top ? "button" : undefined}
      tabIndex={top ? 0 : -1}
      aria-label={top ? `${room.guest} on ${room.show}, ${fmt(count)} votes. Open for details.` : undefined}
      aria-hidden={top ? undefined : true}
      data-swipe-card={room.id}
      data-swipe-top={top || undefined}
    >
      {(() => {
        const compact = variant === "compact";
        const overlay = top ? (
          <>
            <motion.span className={`${s.tint} ${s.tintVote}`} style={{ opacity: voteHint }} aria-hidden />
            <motion.span className={`${s.tint} ${s.tintSkip}`} style={{ opacity: skipHint }} aria-hidden />
            <motion.span className={`${s.stamp} ${s.stampVote} ${compact ? s.stampMini : ""}`} style={{ opacity: voteHint }} aria-hidden>
              Vote
            </motion.span>
            <motion.span className={`${s.stamp} ${s.stampSkip} ${compact ? s.stampMini : ""}`} style={{ opacity: skipHint }} aria-hidden>
              Skip
            </motion.span>
          </>
        ) : null;
        return compact ? <CompactBody room={room} vote={vote} overlay={overlay} /> : <CardBody room={room} vote={vote} overlay={overlay} />;
      })()}
      {!top && <span className={s.scrim} aria-hidden />}
    </motion.article>
  );
});

/**
 * Everything a card shows: the portrait with the show's plate and the name over it, the gold seam, the count, the
 * meter, who backed it and why. The draggable card and the shuffling one both render this, so a shuffle lands on
 * exactly the card that then takes the drag. `live: false` skips the crowd read (a shuffle frame is up for 50ms).
 */
export function CardBody({ room, vote, overlay = null, live = true }: { room: SwipeRoom; vote: SwipeVote | undefined; overlay?: React.ReactNode; live?: boolean }) {
  const count = shownCount(room, vote);
  const step = goalStep(count);
  const momentum = momentumLabel(room);
  const voted = hasVoted(vote);
  return (
    <>
      <div className={s.photo}>
        {/* Keyed by picture: each face gets its own element, so a fast flicker never shows the one before. */}
        <HeroPhoto key={room.guestImage ?? room.id} src={room.guestImage} name={room.guest} />
        <span className={s.shade} aria-hidden />
        <div className={s.chips}>
          {momentum && (
            <span className={s.glass}>
              <span className={s.live} aria-hidden />
              {momentum}
            </span>
          )}
          {room.fresh && !momentum && <span className={`${s.glass} ${s.glassGold}`}>New nomination</span>}
          {room.fill && !voted && (
            <span className={`${s.glass} ${s.glassGold}`} data-swipe-first>
              Be the first to ask
            </span>
          )}
          {voted && (
            <span className={`${s.glass} ${s.glassVoted} ${s.chipsEnd}`} data-swipe-voted-chip>
              <Check className="h-3.5 w-3.5" aria-hidden />
              {vote?.voterNumber ? `Voter #${fmt(vote.voterNumber)}` : "You voted"}
            </span>
          )}
        </div>
        <div className={s.ident}>
          <span className={s.plate}>
            <span className={s.plateInner}>
              <ShowArt key={room.showImage ?? room.show} src={room.showImage} name={room.show} />
            </span>
          </span>
          <div className={s.identText}>
            <h2 className={s.name}>{room.guest}</h2>
            <p className={s.onShow}>
              on <b>{room.show}</b>
            </p>
          </div>
        </div>
        {overlay}
      </div>
      <span className={s.seam} aria-hidden />
      <div className={s.panel}>
        <div className={s.countRow}>
          <div className={s.count}>
            <span className={s.countNum} data-swipe-count>
              {fmt(count)}
            </span>
            <span className={s.countLabel}>{count === 1 ? "vote" : "votes"}</span>
          </div>
          {live ? <Faces room={room} /> : <FacesGhost />}
        </div>
        <div className={s.meter}>
          <div className={s.meterTrack} aria-hidden>
            <span className={s.meterFill} style={{ width: `${step.progress * 100}%` }} />
          </div>
          <div className={s.meterText}>
            <span>
              Next goal <b>{fmt(step.goal)}</b>
            </span>
            <span>{`${fmt(step.toGo)} ${step.toGo === 1 ? "vote" : "votes"} to go`}</span>
          </div>
        </div>
        {live ? <Why room={room} /> : <div className={s.why} aria-hidden />}
      </div>
    </>
  );
}

/**
 * The compact card, for the embed: the same facts in a quarter of the space. The portrait on the left carries the
 * show's plate on its corner, so the card reads as this person on this show before a word is read; then the gold
 * seam, the name, the show, the count with who backed it, and the nomination page's goal bar. No reason line: the
 * room sheet has the fans' words.
 */
export function CompactBody({ room, vote, overlay = null, live = true }: { room: SwipeRoom; vote: SwipeVote | undefined; overlay?: React.ReactNode; live?: boolean }) {
  const count = shownCount(room, vote);
  const step = goalStep(count);
  const momentum = momentumLabel(room);
  const voted = hasVoted(vote);
  return (
    <>
      <div className={s.miniPhoto}>
        <HeroPhoto key={room.guestImage ?? room.id} src={room.guestImage} name={room.guest} />
        {voted ? (
          <span className={`${s.glass} ${s.glassVoted} ${s.miniChip}`} data-swipe-voted-chip>
            <Check className="h-3 w-3" aria-hidden />
            {vote?.voterNumber ? `#${fmt(vote.voterNumber)}` : "Voted"}
          </span>
        ) : momentum ? (
          <span className={`${s.glass} ${s.miniChip}`}>
            <span className={s.live} aria-hidden />
            {momentum.replace(" this week", "")}
          </span>
        ) : room.fill ? (
          <span className={`${s.glass} ${s.glassGold} ${s.miniChip}`} data-swipe-first>
            Be the first
          </span>
        ) : null}
        <span className={`${s.plate} ${s.miniPlate}`} data-swipe-plate>
          <span className={s.plateInner}>
            <ShowArt key={room.showImage ?? room.show} src={room.showImage} name={room.show} />
          </span>
        </span>
        {overlay}
      </div>
      <span className={s.miniSeam} aria-hidden />
      <div className={s.miniPanel}>
        <h3 className={s.miniName}>{room.guest}</h3>
        <p className={s.miniShowName}>
          on <b>{room.show}</b>
        </p>
        <div className={s.miniCountRow}>
          <span className={s.count}>
            <span className={s.miniCount} data-swipe-count>
              {fmt(count)}
            </span>
            <span className={s.miniCountLabel}>{count === 1 ? "vote" : "votes"}</span>
          </span>
          {live ? <Faces room={room} size="xs" max={3} /> : <FacesGhost small />}
        </div>
        <div className={s.miniMeter} data-swipe-goal={step.goal}>
          <div className={s.meterTrack} aria-hidden>
            <span className={s.meterFill} style={{ width: `${step.progress * 100}%` }} />
          </div>
          <span className={s.miniMeterText}>Next goal: {fmt(step.goal)}</span>
        </div>
      </div>
    </>
  );
}

/**
 * The portrait fills the card. It fades in once decoded, over the person's
 * initials, and a failure leaves the initials. The settled state is checked on
 * attach too: a cached image decodes before React attaches onLoad (j366), and
 * one that failed before hydration never refires onError (g95).
 */
export function HeroPhoto({ src, name }: { src: string | null; name: string }) {
  // "instant": already decoded when it mounted (the card behind, a preloaded landing), so it shows without the fade.
  const [state, setState] = useState<"loading" | "loaded" | "instant" | "failed">(src ? "loading" : "failed");
  const shown = state === "loaded" || state === "instant";
  return (
    <>
      {!shown && (
        <span className={s.photoInitials} aria-hidden>
          {initialsOf(name)}
        </span>
      )}
      {src && state !== "failed" && (
        // eslint-disable-next-line @next/next/no-img-element -- proxied, sized by the card
        <img
          ref={(node) => {
            if (!node || !node.complete || state !== "loading") return;
            setState(node.naturalWidth === 0 ? "failed" : "instant");
          }}
          className={`${s.photoImg} ${shown ? s.photoImgOn : ""} ${state === "instant" ? s.photoImgInstant : ""}`}
          src={src}
          alt=""
          draggable={false}
          onLoad={() => setState((st) => (st === "instant" ? st : "loaded"))}
          onError={() => setState("failed")}
        />
      )}
    </>
  );
}

export function ShowArt({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span>{initialsOf(name)}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- proxied artwork, sized by the plate
    <img
      ref={(node) => {
        if (node && node.complete && node.naturalWidth === 0) setFailed(true);
      }}
      src={src}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

function FacesGhost({ small = false }: { small?: boolean }) {
  const cls = `${s.faceGhost} ${small ? s.faceGhostSm : ""}`;
  return (
    <span className={s.faces} aria-hidden>
      <span className={cls} />
      <span className={cls} />
      <span className={cls} />
    </span>
  );
}

/**
 * Who backed it, from the nomination's public signatures. Every card in the stack reads its own (three at most),
 * so the one behind already has its faces when it comes to the top.
 */
function Faces({ room, size = "sm", max = 4 }: { room: SwipeRoom; size?: "xs" | "sm"; max?: number }) {
  const crowd = useSpinRoom(toLanding(room));
  if (!crowd) return <FacesGhost small={size === "xs"} />;
  if (crowd.faces.length === 0) return null;
  const faces = crowd.faces.slice(0, max);
  return (
    <span className={s.faces} aria-label={`Recent voters: ${faces.map((f) => f.name).join(", ")}`} data-swipe-faces>
      {faces.map((f) => (
        <HexagonVoterAvatar key={f.id} src={f.imageUrl || null} alt="" initials={initialsOf(f.name)} size={size} />
      ))}
    </span>
  );
}

/** A real fan's reason, the newest one written. With none, the card says so, since that is a fact too. */
function Why({ room }: { room: SwipeRoom }) {
  const crowd = useSpinRoom(toLanding(room));
  const comment = crowd?.comments[0];
  return (
    <div className={s.why} data-swipe-why-line>
      {comment ? (
        <p className={s.whyText}>
          <q>{comment.text}</q> <span className={s.whyWho}>{comment.fan.name}</span>
        </p>
      ) : (
        <p className={`${s.whyText} ${s.whyMuted}`}>{crowd ? "Nobody has said why yet. Vote and be the first." : ""}</p>
      )}
    </div>
  );
}
