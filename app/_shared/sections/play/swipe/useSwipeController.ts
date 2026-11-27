import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMotionValue, useReducedMotion } from "framer-motion";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import { voteTarget } from "@/lib/spin/spinVote";
import type { ShareRequest } from "./ShareSheet";
import type { SwipeCardHandle } from "./SwipeCard";
import { hasVoted, shownCount, toLanding } from "@/lib/swipe/swipeLogic";
import { usePriorVotes } from "./usePriorVotes";
import { useSwipeDeck } from "./useSwipeDeck";
import { useSwipeShuffle } from "./useSwipeShuffle";
import { useSwipeVoting } from "./useSwipeVoting";
import { WARM_PER_ROUND, useWarmPhotos } from "./useWarmPhotos";
import { warmImage } from "@/app/_shared/islands/warmImages";
import type { SwipeDir, SwipeFilter, SwipeRoom, SwipeSurface } from "@/lib/swipe/types";

const TOAST_MS = 2600;
/** How long a sent vote's receipt stays up. */
const RECEIPT_MS = 2600;
/** The first card nudges itself once per device, so the gesture explains itself. */
const HINT_KEY = "swipe:hinted";

/** Where Swipe is showing: its own page in either size, or embedded in another page. */
export type SwipeVariant = "full" | "compact" | "embed";

/**
 * Everything Swipe does, without a layout: the deck, sending votes, the
 * shuffle, which sheet is open, the receipt, the keyboard. The full-screen
 * page, the compact one and the embed all render from one of these, so the
 * three can never behave differently. See docs/routes/swipe.md. `warm` holds back every picture
 * fetched ahead of need (the shuffle's faces, the cards ahead) until it is true: an embed passes
 * whether it has held the screen a moment and the browser is idle.
 */
export function useSwipeController(rooms: SwipeRoom[], variant: SwipeVariant, surface: SwipeSurface = "swipe", warmNow = true) {
  const deck = useSwipeDeck(rooms);
  const reducedMotion = Boolean(useReducedMotion());
  /** The top card's offset, shared with the controls so they lean in as the card goes. */
  const dragX = useMotionValue(0);
  const topCard = useRef<SwipeCardHandle | null>(null);

  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text });
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  useEffect(() => () => void (toastTimer.current && clearTimeout(toastTimer.current)), []);

  const [moment, setMoment] = useState<{ room: SwipeRoom; count: number } | null>(null);
  const voting = useSwipeVoting({
    deck,
    say,
    onMilestone: useCallback((room: SwipeRoom, count: number) => setMoment({ room, count }), []),
    // /swipe's votes say "swipe"; a page's own deck says which page, so the modules can be compared.
    surface: surface === "swipe" ? "swipe" : `${surface}_swipe`,
  });

  const [pillId, setPillId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [whyId, setWhyId] = useState<string | null>(null);
  const [share, setShare] = useState<ShareRequest | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  /** The card the undo button just brought back, and the side it comes in from. */
  const [returning, setReturning] = useState<{ id: string; dir: SwipeDir } | null>(null);

  const [hint, setHint] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(HINT_KEY)) return;
      window.localStorage.setItem(HINT_KEY, "1");
    } catch {
      return;
    }
    const show = setTimeout(() => setHint(true), 0);
    const hide = setTimeout(() => setHint(false), 3200);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, []);

  // A sent vote's receipt steps aside after a moment; a waiting or failed one stays.
  const pillStatus = pillId ? deck.votes[pillId]?.status : undefined;
  useEffect(() => {
    if (!pillId || (pillStatus !== "saved" && pillStatus !== "already")) return undefined;
    const t = setTimeout(() => setPillId((id) => (id === pillId ? null : id)), RECEIPT_MS);
    return () => clearTimeout(t);
  }, [pillId, pillStatus]);

  const { current, upNext, ahead } = deck;

  const shuffle = useSwipeShuffle(useCallback((room: SwipeRoom) => deck.shuffleTo(room.id), [deck]));
  /** Bumped after every shuffle, so the next batch of faces warms while the fan looks at this one. */
  const [shuffleRound, setShuffleRound] = useState(0);
  const warm = useWarmPhotos(deck.remaining, deck.ready, shuffleRound, warmNow);

  /** A card left the deck. */
  const onDecide = useCallback(
    (dir: SwipeDir) => {
      const position = deck.idx;
      const result = deck.decide(dir);
      if (!result) return;
      if (dir === "left") {
        captureEvent(ANALYTICS_EVENTS.swipe.skip, { nomination_id: result.room.id, position, votes: result.room.votes, variant, surface });
        return;
      }
      if (result.newVote) {
        voting.stage(result.room);
        setPillId(result.room.id);
      }
    },
    [deck, surface, variant, voting]
  );

  const vote = useCallback(() => topCard.current?.fly("right"), []);
  const skip = useCallback(() => topCard.current?.fly("left"), []);

  const rewind = useCallback(() => {
    const last = deck.rewind();
    if (!last) return;
    setReturning(last);
    const status = deck.votes[last.id]?.status;
    if (last.dir === "right") {
      voting.cancel(last.id);
      if (status === "pending" || status === "needs-auth") setPillId((id) => (id === last.id ? null : id));
    }
    captureEvent(ANALYTICS_EVENTS.swipe.rewind, { nomination_id: last.id, direction: last.dir, vote_status: status ?? null, variant, surface });
  }, [deck, surface, variant, voting]);

  /** Share a room. A vote still waiting goes out first: a post about it should not outrun it. */
  const openShare = useCallback(
    (room: SwipeRoom, from: "card" | "pill" | "milestone" | "end") => {
      const v = deck.votes[room.id];
      if (v?.status === "pending") void voting.flush();
      const voted = hasVoted(v) ? { count: shownCount(room, v), comment: v?.comment ?? "" } : null;
      setShare({ room, voted });
      captureEvent(ANALYTICS_EVENTS.swipe.shareOpen, { nomination_id: room.id, from, voted: Boolean(voted), variant, surface });
    },
    [deck.votes, surface, variant, voting]
  );

  const openDetail = useCallback(() => {
    if (!current) return;
    setDetailId(current.id);
    captureEvent(ANALYTICS_EVENTS.swipe.roomOpen, { nomination_id: current.id, votes: current.votes, variant, surface });
  }, [current, surface, variant]);

  const pickFilter = useCallback(
    (next: SwipeFilter) => {
      deck.setFilter(next);
      setFilterOpen(false);
      captureEvent(ANALYTICS_EVENTS.swipe.filter, { sort: next.sort, domain: next.domain, variant, surface });
    },
    [deck, surface, variant]
  );

  const anyOpen = Boolean(detailId || whyId || share || filterOpen || moment || voting.authOpen);
  // A prior vote never takes the card from under a sheet, a drag or a spin.
  usePriorVotes(deck, () => anyOpen || shuffle.spinning || dragX.get() !== 0);

  /** Spin to another nomination, like Spin: the top card flickers through what is ahead and lands on one. */
  const startShuffle = useCallback(() => {
    if (!current || anyOpen || shuffle.spinning) return;
    // Faces already decoded, so every frame of the spin (and the landing) is a face, never a blank; the whole deck
    // ahead is the fallback until enough have warmed.
    const warmed = deck.remaining.filter((r) => warm.has(r.id) && r.id !== current.id);
    const pool = warmed.length >= WARM_PER_ROUND ? [current, ...warmed] : deck.remaining;
    const landed = shuffle.start(pool, current.id, reducedMotion);
    if (!landed) return;
    setShuffleRound((n) => n + 1);
    captureEvent(ANALYTICS_EVENTS.swipe.shuffle, { from_id: current.id, landed_id: landed.id, remaining: deck.remaining.length, variant, surface });
  }, [anyOpen, current, deck.remaining, reducedMotion, shuffle, surface, variant, warm]);

  /**
   * The shortcuts. Returns true when the key was Swipe's, so the caller can prevent its default. The page listens
   * on the window; an embed listens on itself only, so it never takes the arrow keys from the page around it.
   */
  const onKey = useCallback(
    (e: KeyboardEvent): boolean => {
      if (anyOpen || !current || shuffle.spinning) return false;
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return false;
      // Space is Spin's key for a pull. On a focused button it would also press that button, so it is left alone there.
      if (e.key === " " && target && (target.tagName === "BUTTON" || target.tagName === "A")) return false;
      if (e.key === " ") startShuffle();
      else if (e.key === "ArrowRight") vote();
      else if (e.key === "ArrowLeft") skip();
      else if (e.key === "ArrowUp") openDetail();
      else if (e.key === "z" || e.key === "Z" || e.key === "Backspace") rewind();
      else if (e.key === "s" || e.key === "S") openShare(current, "card");
      else return false;
      return true;
    },
    [anyOpen, current, openDetail, openShare, rewind, shuffle.spinning, skip, startShuffle, vote]
  );

  // Pictures two cards ahead start loading now, so a card never arrives blank.
  useEffect(() => {
    if (!warmNow) return;
    for (const r of ahead) {
      if (r.guestImage) void warmImage(r.guestImage);
      if (r.showImage) void warmImage(r.showImage);
    }
  }, [ahead, warmNow]);

  const pendingVote = voting.pending;
  const authRoom = pendingVote ? deck.byId.get(pendingVote.id) ?? null : null;
  const cards = useMemo(() => [ahead[0], upNext, current].filter((r): r is SwipeRoom => Boolean(r)), [ahead, current, upNext]);

  return {
    variant,
    surface,
    deck,
    voting,
    shuffle,
    reducedMotion,
    dragX,
    topCard,
    hint,
    returning,
    cards,
    anyOpen,
    toast,
    say,
    onDecide,
    onKey,
    vote,
    skip,
    rewind,
    startShuffle,
    openShare,
    openDetail,
    pickFilter,
    pill: {
      room: pillId ? deck.byId.get(pillId) ?? null : null,
      vote: pillId ? deck.votes[pillId] : undefined,
      deadline: pendingVote && pendingVote.id === pillId ? pendingVote.deadline : null,
      onWhy: () => {
        if (!pillId) return;
        voting.pause();
        setWhyId(pillId);
      },
      onRetry: () => pillId && voting.retry(pillId),
      clearIf: (id: string) => setPillId((p) => (p === id ? null : p)),
    },
    detail: {
      room: detailId ? deck.byId.get(detailId) ?? null : null,
      vote: detailId ? deck.votes[detailId] : undefined,
      onTop: Boolean(detailId && detailId === current?.id),
      close: () => setDetailId(null),
    },
    why: {
      room: whyId ? deck.byId.get(whyId) ?? null : null,
      cancel: () => {
        setWhyId(null);
        voting.resume();
      },
      send: (comment: string) => {
        if (!whyId) return;
        deck.patchVote(whyId, { comment });
        voting.sendWithWhy(whyId, comment);
        setWhyId(null);
      },
    },
    share,
    closeShare: () => setShare(null),
    filterOpen,
    setFilterOpen,
    moment,
    closeMoment: () => setMoment(null),
    auth: {
      open: voting.authOpen,
      target: authRoom ? voteTarget(toLanding(authRoom)) : null,
    },
  };
}

export type SwipeController = ReturnType<typeof useSwipeController>;
