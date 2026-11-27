import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { SwipeController } from "./useSwipeController";
import type { SwipeRoom } from "@/lib/swipe/types";

/** How long each card holds before the next comes up, while nobody has touched the deck. */
export const ROTATE_EVERY_MS = 3000;
/** How long the card that turned away takes to fade out: the `.slotLeaving` animation in swipe.module.css. */
const LEAVE_MS = 600;
/** A press this soon after a turn was aimed at the card before it (still fading out), so the turn is taken back first. */
const GRACE_MS = 700;
/** The keys that act on the top card (`onKey` in useSwipeController). Space shuffles away from it, so it is not here. */
const CARD_KEYS = new Set(["ArrowRight", "ArrowLeft", "ArrowUp", "s", "S"]);

const noopSubscribe = () => () => {};
// Read on the client only; the server (and hydration) render as if there were an observer to wait for.
const lacksObserver = () => typeof IntersectionObserver === "undefined";
const onServer = () => false;

/**
 * A page's Swipe turns on its own until the fan touches it, the way a page's Spin cycles its rest pairs: every
 * ROTATE_EVERY_MS the top card steps to the back of the deck and the one behind it comes up. A turn is not a skip,
 * so it records nothing: no skip event, no undo step, no "skipped on this device".
 *
 * It stops for good at the fan's first tap, click or key in the deck. It holds while the pointer or focus is on it,
 * while a finger is down (a page scroll that starts on the card lets it carry on), while the deck is off screen or the
 * tab hidden, while a sheet is open, a shuffle spins or the first card's nudge plays, and under reduced motion.
 *
 * A press on the controls (or a card key) that lands just after a turn takes the turn back first, so a vote never goes
 * to a card that appeared under the fan's finger. A press on the card itself in that window only brings the card back:
 * nothing is dragged or opened until the next press.
 */
export function useIdleRotation(ctl: SwipeController, root: RefObject<HTMLElement | null>): { leaving: SwipeRoom | null } {
  const { deck } = ctl;
  const [touched, setTouched] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [intersecting, setIntersecting] = useState(false);
  // Without IntersectionObserver there is nothing to wait for: always counted as on screen.
  const noObserver = useSyncExternalStore(noopSubscribe, lacksObserver, onServer);
  const visible = intersecting || noObserver;
  const [leaving, setLeaving] = useState<SwipeRoom | null>(null);
  const lastTurn = useRef<{ id: string; at: number } | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The deck as of the last render, read at event time so the listeners never re-bind.
  const deckRef = useRef(deck);
  useLayoutEffect(() => {
    deckRef.current = deck;
  });

  /** Brings back the card the last turn sent away, if that turn was within GRACE_MS. True when it did. */
  const takeBack = useCallback((): boolean => {
    const turn = lastTurn.current;
    lastTurn.current = null;
    if (!turn || Date.now() - turn.at > GRACE_MS) return false;
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    // Synchronously, so the click (or the key's own handler, later in this same event) acts on the restored card.
    flushSync(() => {
      setLeaving(null);
      deckRef.current.unrotate(turn.id);
    });
    return true;
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const io =
      typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([e]) => setIntersecting(e.isIntersecting), { threshold: 0 });
    io?.observe(el);

    // Set while a press on the card was spent bringing back the card before it, so its click opens nothing.
    let swallowClick = false;
    const onPointerDown = (e: PointerEvent) => {
      swallowClick = false;
      const target = e.target as Element | null;
      if (target?.closest("[data-swipe-bar]")) takeBack();
      else if (target?.closest("[data-swipe-top]") && takeBack()) {
        // The card under the finger arrived mid-reach. The press never reaches it, so it neither drags nor opens.
        e.stopPropagation();
        swallowClick = true;
      }
      setPressing(true);
      const end = (ev: PointerEvent) => {
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        setPressing(false);
        // A press the browser turned into a page scroll was the page's, not the deck's.
        if (ev.type === "pointerup") setTouched(true);
        // The press's own click fires right after this; anything later is a new action.
        setTimeout(() => {
          swallowClick = false;
        }, 0);
      };
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    };
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (CARD_KEYS.has(e.key)) takeBack();
      setTouched(true);
    };
    const onEnter = () => setHovering(true);
    const onLeave = () => setHovering(false);
    const onFocusIn = () => setFocused(true);
    const onFocusOut = (e: FocusEvent) => {
      if (!el.contains(e.relatedTarget as Node | null)) setFocused(false);
    };
    el.addEventListener("pointerdown", onPointerDown, true);
    el.addEventListener("click", onClick, true);
    el.addEventListener("keydown", onKeyDown, true);
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    return () => {
      io?.disconnect();
      el.removeEventListener("pointerdown", onPointerDown, true);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("keydown", onKeyDown, true);
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
    };
  }, [root, takeBack]);

  const canTurn = deck.ready && !deck.done && deck.remaining.length >= 2;
  const held = ctl.anyOpen || ctl.shuffle.spinning || ctl.hint || ctl.reducedMotion;
  const active = !touched && !hovering && !focused && !pressing && visible && !held && canTurn;
  const { dragX } = ctl;

  // A timer, never an animation's end (g50). The interval restarts whenever the deck is held and let go, so the card
  // on top always gets its full three seconds.
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      // A card being dragged or thrown is the fan's.
      if (Math.abs(dragX.get()) > 0.5) return;
      const turned = deckRef.current.rotate();
      if (!turned) return;
      lastTurn.current = { id: turned.id, at: Date.now() };
      setLeaving(turned);
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
      leaveTimer.current = setTimeout(() => setLeaving(null), LEAVE_MS);
    }, ROTATE_EVERY_MS);
    return () => clearInterval(t);
  }, [active, dragX]);

  useEffect(
    () => () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    },
    []
  );

  return { leaving };
}
