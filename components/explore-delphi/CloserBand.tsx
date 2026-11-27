import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronUp } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import s from "./explore.module.css";
import { ArcPattern } from "./ArcPattern";
import { PersonMark, ShowMark } from "./Marks";
import { formatCount } from "./exploreLogic";
import { NominationMoneyBadges } from "@/components/pledges/NominationMoneyBadges";
import type { ExploreNomination } from "./types";

const ROTATE_MS = 4500;
const SWIPE_THRESHOLD_PX = 40;

/**
 * The dark close: the one-line question over a rotating speaker » show pair —
 * real nominations answering it by example. The whole stage is a link to the
 * nomination page; the vote pill stands below the pair always (there is no
 * hover on touch, so QA-20 dropped the hover-reveal treatment in favour of one
 * visible affordance everywhere). Rotation pauses while hovered or pressed so
 * the target can't change under the pointer, and a horizontal drag over the
 * stage swipes to the next/previous pair without following the link.
 *
 * THE ANCHOR IS A STABLE NODE; only its CONTENTS are keyed, so rotation still
 * remounts the pair (exactly one is ever painted, two can never composite, and
 * the entrance replays) while the link the fan is pressing survives the tick.
 * The key used to sit on the <Link> itself, which destroyed and recreated the
 * anchor every 4.5s: a press that straddles a tick has its mousedown on one node
 * and its mouseup on another, and the browser dispatches no click at all.
 *
 * ROTATION PAUSES ON PRESS as well as on hover, because hover is not available
 * everywhere. A touch device fires no mouseenter, so nothing used to stop the
 * pair changing under a finger that was already down. Hover and press are
 * tracked separately: a mouse click would otherwise resume rotation on pointerup
 * while the pointer was still sitting on the pair.
 *
 * SWIPE drives the same setIndex the interval uses, so both paths are one
 * source of truth. A drag past SWIPE_THRESHOLD_PX, more horizontal than
 * vertical, advances (left) or goes back (right) and arms suppressClick,
 * since otherwise a swipe would also navigate: the stage is a Link. The flag
 * is armed on pointerup and disarmed at the START of the next pointerdown
 * (not by the click it's meant to swallow): Chromium simply does not fire a
 * click after a drag that far, so a browser that skips the post-drag click
 * would otherwise leave the flag stuck on and swallow the fan's next, honest
 * tap. Measured directly: after a swipe with no click in between, the
 * following plain tap did not navigate until this was fixed. A mostly
 * vertical drag is left alone so the page still scrolls under a thumb;
 * that's also why nothing calls setPointerCapture, which would steal the
 * gesture from native scrolling. Every swipe re-arms the rotation clock
 * (swipeTick in the interval effect's deps) so the next auto-advance isn't
 * seconds early.
 *
 * draggable={false} + onDragStart preventDefault: a plain <a> is natively
 * draggable in Chromium, so a mousedown-then-move over it starts an OS-level
 * link drag instead of dispatching pointerup, so no swipe handler ever sees
 * the release. Measured directly (a `dragstart` listener fired, `pointerup`
 * never did) before this was added.
 *
 * Reduced motion holds the first pair; a swipe still moves it, since that's
 * the fan asking to move, not an animation.
 */
export function CloserBand({ pairs }: { pairs: ExploreNomination[] }) {
  const [index, setIndex] = useState(0);
  const [rotate, setRotate] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [swipeTick, setSwipeTick] = useState(0);
  const paused = hovered || pressed;
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setRotate(true);
    }
  }, []);

  useEffect(() => {
    if (!rotate || paused || pairs.length < 2) return undefined;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % pairs.length), ROTATE_MS);
    return () => window.clearInterval(id);
  }, [rotate, paused, pairs.length, swipeTick]);

  const advance = (direction: 1 | -1) => {
    if (pairs.length < 2) return;
    setIndex((i) => (i + direction + pairs.length) % pairs.length);
    setSwipeTick((t) => t + 1);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLAnchorElement>) => {
    setPressed(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    // Disarm here, not in handleClick: some browsers fire no click at all
    // after a drag this long, so a flag armed by the LAST swipe must not
    // survive into a later, unrelated gesture.
    suppressClick.current = false;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLAnchorElement>) => {
    setPressed(false);
    const start = dragStart.current;
    dragStart.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
      suppressClick.current = true;
      advance(dx < 0 ? 1 : -1);
    }
  };

  const handlePointerCancel = () => {
    setPressed(false);
    dragStart.current = null;
    suppressClick.current = false;
  };

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (suppressClick.current) {
      e.preventDefault();
      suppressClick.current = false;
    }
  };

  const pair = pairs.length > 0 ? pairs[index % pairs.length] : null;

  return (
    <div className={s.container}>
      <section className={s.closer}>
        <ArcPattern className={s.closerArcs} size={520} />
        <div className={s.closerInner}>
          <h2 className={s.closerTitle}>Which episode should happen next?</h2>

          {pair && (
            <Link
              href={pair.href}
              className={s.closerPairLink}
              aria-label={`${pair.guest} on ${pair.podcast} — open the nomination`}
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              onMouseEnter={() => setHovered(true)}
              onMouseLeave={() => setHovered(false)}
              onFocus={() => setHovered(true)}
              onBlur={() => setHovered(false)}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onClick={handleClick}
            >
              {/* Keyed here, not on the anchor: the pair still remounts on every
                  tick, the anchor under the fan's finger does not. */}
              <div key={pair.id} className={s.closerPairBody}>
                <div className={s.closerPair}>
                  <div className={s.closerFig}>
                    <PersonMark name={pair.guest} image={pair.guestImage} />
                    <span className={s.closerFigName}>{pair.guest}</span>
                    <span className={s.closerFigRole}>Speaker</span>
                  </div>
                  <div className={s.closerArrow}>
                    <BlinkerArrow size="md" />
                  </div>
                  <div className={s.closerFig}>
                    <ShowMark name={pair.podcast} image={pair.podcastImage} />
                    <span className={s.closerFigName}>{pair.podcast}</span>
                    <span className={s.closerFigRole}>Show</span>
                  </div>
                </div>
                <p className={s.closerWant}>
                  <strong>{formatCount(pair.votes)}</strong> want this
                </p>
                {/* The money behind the want, absent at zero like every card (P6a). */}
                <NominationMoneyBadges
                  podcastId={pair.podcastId}
                  xHandle={pair.xHandle || null}
                  pledgeTotalCents={pair.pledgeTotalCents}
                  boostTotalCents={pair.boostTotalCents}
                  className={s.closerBadges}
                />
              </div>
              {/*
               * Outside the keyed body: its copy never changes, so remounting it
               * per tick would only restart its transition. Standing below the
               * pair on every device (QA-20), since there is no hover reveal to
               * lean on for touch, so it's always shown rather than sometimes hidden.
               * aria-hidden and pointer-events: none because the Link around it
               * is the real control; this is a label, not a second target.
               */}
              <span className={s.closerVoteCta} aria-hidden="true">
                <ChevronUp size={16} strokeWidth={2.5} />
                Vote for this conversation
              </span>
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
