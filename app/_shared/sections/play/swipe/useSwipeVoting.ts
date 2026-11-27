import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { isUserSignedIn } from "@/utils/userStorage";
import { voteTarget } from "@/lib/spin/spinVote";
import { castPlayVote } from "../spin/playVote";
import { refreshRoom } from "../spin/room";
import { warmSpinShareCard } from "../spin/useSpinShareCard";
import { announceVoteCast, announceVoteUncast, voteCastOf, type NominationVoteCast } from "@/lib/nomination/voteCastEvent";
import { PENDING_MS, isMilestone, toLanding } from "@/lib/swipe/swipeLogic";
import type { SwipeDeck } from "./useSwipeDeck";
import type { SwipeRoom } from "@/lib/swipe/types";

/** Where a Swipe vote came from, on the vote's analytics event (`engage_quick_vote:created`). */
export const SWIPE_SURFACE = "swipe";

/* ── Surviving an X or Google sign-in ─────────────────────────────── */

const PENDING_KEY = "dlogos_pending_swipe_vote";
/** The nominate flow's and Spin's window: an older record would cast a vote nobody is waiting on. */
const PENDING_RECORD_MS = 10 * 60 * 1000;

function saveRecord(roomId: string): void {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify({ roomId, at: Date.now() }));
  } catch {
    /* private window: the fan swipes it again after the redirect */
  }
}

function peekRecord(): string | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? "null") as { roomId?: unknown; at?: unknown } | null;
    if (!raw || typeof raw.roomId !== "string" || typeof raw.at !== "number") return null;
    return Date.now() - raw.at <= PENDING_RECORD_MS ? raw.roomId : null;
  } catch {
    return null;
  }
}

function clearRecord(): void {
  try {
    window.localStorage.removeItem(PENDING_KEY);
  } catch {
    /* nothing to clear */
  }
}

/** The one vote on screen and not yet sent. `deadline` is null while it is paused (sign-in, say why, share). */
export interface PendingVote {
  id: string;
  deadline: number | null;
}

interface Args {
  deck: SwipeDeck;
  say: (message: string) => void;
  /** Where the votes come from, on their analytics event: "swipe", or the page a deck is embedded in. */
  surface?: string;
  /** This fan's vote was the one that landed a room on a milestone rung. */
  onMilestone: (room: SwipeRoom, voterNumber: number) => void;
}

/** What the page's boards need to show a vote on this room (hooks/useJustVoted.ts), or null when it can't take one. */
function castOf(room: SwipeRoom | undefined): NominationVoteCast | null {
  const target = room ? voteTarget(toLanding(room)) : null;
  return target ? voteCastOf(target) : null;
}

/** A vote the boards were shown that will not be written: undone, already cast before, or its write failed. */
function retract(room: SwipeRoom | undefined): void {
  const cast = castOf(room);
  if (cast) announceVoteUncast(cast);
}

/**
 * Makes a right swipe a real vote, without slowing the deck down.
 *
 * A vote is counted on screen at once and SENT a moment later (`PENDING_MS`),
 * or sooner: the next vote, "Share", leaving the page and hiding the tab all
 * send it straight away. The wait is what lets the fan undo it without a write,
 * and add their why to the same request, which is what the Slack alert reads
 * as the row is inserted (g99).
 *
 * Signed out, the first vote opens the site's sign-in over the deck. Closing
 * it takes the vote back. X and Google leave the page, so the room is written
 * down first and counted on the way back.
 */
export function useSwipeVoting({ deck, say, onMilestone, surface = SWIPE_SURFACE }: Args) {
  const { userSignedIn, isLoaded } = useAuthState();
  const [pending, setPending] = useState<PendingVote | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  /** Bumped each time the fan signs in while the dialog is up, so the vote carries on (below). */
  const [signedInWhileAsked, setSignedInWhileAsked] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Read inside callbacks that must not re-subscribe on every vote. Synced at commit, before any effect or event reads them.
  const pendingRef = useRef<PendingVote | null>(null);
  const deckRef = useRef(deck);
  useLayoutEffect(() => {
    pendingRef.current = pending;
    deckRef.current = deck;
  });

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const send = useCallback(
    async (id: string, commentNow?: string) => {
      const room = deckRef.current.byId.get(id);
      if (!room) return;
      clearTimer();
      if (pendingRef.current?.id === id) setPending(null);
      // Passed in when it was written this same tick: the deck's state has not caught up yet.
      const comment = commentNow ?? deckRef.current.votes[id]?.comment ?? "";
      deckRef.current.patchVote(id, { status: "saving" });
      const outcome = await castPlayVote(toLanding(room), comment, surface);
      if (outcome.ok) {
        clearRecord();
        const voterNumber = outcome.number ?? room.votes + 1;
        deckRef.current.patchVote(id, { status: outcome.alreadySigned ? "already" : "saved", voterNumber });
        refreshRoom(room.podcastId, room.nomineeSlug);
        // Generate on selection: the share deck's opening card, so it exists when the fan shares (fire and forget).
        warmSpinShareCard(toLanding(room), voterNumber);
        if (outcome.alreadySigned) {
          retract(room);
          say("You had already voted for this one. It counts once.");
        }
        else if (isMilestone(voterNumber)) onMilestone(room, voterNumber);
        return;
      }
      deckRef.current.patchVote(id, { status: outcome.reason === "needs-auth" ? "needs-auth" : "failed" });
      retract(room);
      say(outcome.reason === "unresolvable" ? "This nomination can't take votes right now." : "Your vote didn't save. Tap Try again.");
    },
    [onMilestone, say, surface]
  );

  const arm = useCallback(
    (id: string, ms: number = PENDING_MS) => {
      clearTimer();
      setPending({ id, deadline: Date.now() + ms });
      // Counted on screen now, so the page's boards show it now; the write refetches them (hooks/useJustVoted.ts).
      const cast = castOf(deckRef.current.byId.get(id));
      if (cast) announceVoteCast({ ...cast, pending: true });
      // A timer, never an animation's end: a hidden tab pauses those (g50).
      timer.current = setTimeout(() => void send(id), ms);
    },
    [send]
  );

  /** A right swipe. Any vote still waiting goes out first. */
  const stage = useCallback(
    (room: SwipeRoom) => {
      const waiting = pendingRef.current;
      if (waiting && waiting.id !== room.id) void send(waiting.id);
      if (!isUserSignedIn()) {
        clearTimer();
        deckRef.current.patchVote(room.id, { status: "needs-auth" });
        setPending({ id: room.id, deadline: null });
        setAuthOpen(true);
        return;
      }
      arm(room.id);
    },
    [arm, send]
  );

  /** Hold the vote while the fan writes why or shares. */
  const pause = useCallback(() => {
    const p = pendingRef.current;
    if (!p || p.deadline === null) return;
    clearTimer();
    setPending({ id: p.id, deadline: null });
  }, []);

  /** Back to the deck without sending: the full wait again, so an undo is still there. */
  const resume = useCallback(() => {
    const p = pendingRef.current;
    if (p && p.deadline === null && !authOpen) arm(p.id);
  }, [arm, authOpen]);

  /** Taken back before it went out (the rewind button). Nothing is written. */
  const cancel = useCallback((id: string) => {
    if (pendingRef.current?.id !== id) return;
    clearTimer();
    setPending(null);
    clearRecord();
    retract(deckRef.current.byId.get(id));
  }, []);

  /** Send now: "Share", leaving the page, hiding the tab. */
  const flush = useCallback(() => {
    const p = pendingRef.current;
    if (p && deckRef.current.votes[p.id]?.status === "pending") return send(p.id);
    return Promise.resolve();
  }, [send]);

  /** Say why was submitted: the vote goes out with it, in one request. */
  const sendWithWhy = useCallback((id: string, comment: string) => void send(id, comment), [send]);

  const retry = useCallback((id: string) => void send(id), [send]);

  // Signed in while the dialog was up (email, in place): the dialog closes as this renders, and the vote carries on.
  if (authOpen && userSignedIn) {
    setAuthOpen(false);
    setSignedInWhileAsked((n) => n + 1);
  }
  const carryOn = useEffectEvent(() => {
    const p = pendingRef.current;
    if (p) {
      deckRef.current.patchVote(p.id, { status: "pending" });
      arm(p.id);
    }
  });
  useEffect(() => {
    if (signedInWhileAsked) carryOn();
  }, [signedInWhileAsked]);

  const onAuthOpenChange = useCallback(
    (open: boolean): string | null => {
      if (open) return null;
      setAuthOpen(false);
      if (isUserSignedIn()) return null;
      const p = pendingRef.current;
      setPending(null);
      clearRecord();
      say("Sign in to count your vote.");
      return p?.id ?? null;
    },
    [say]
  );

  const onBeforeOAuthRedirect = useCallback(() => {
    const p = pendingRef.current;
    if (p) saveRecord(p.id);
  }, []);
  const onOAuthRedirectFailed = useCallback(() => clearRecord(), []);

  // Back from X or Google, signed in: the vote they cast before leaving is counted.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !deck.ready || !isLoaded || !userSignedIn) return;
    resumed.current = true;
    const id = peekRecord();
    // Another deck's vote (a page's own Swipe is scoped to it) is left for that deck to count.
    if (!id || !deckRef.current.byId.has(id)) return;
    // Taken, not just read: a page with more than one Swipe on it must count the vote once. From here it lives in
    // this deck's state, where a failed send keeps its retry.
    clearRecord();
    const room = deckRef.current.resumeVote(id);
    if (room) arm(room.id);
  }, [arm, deck.ready, isLoaded, userSignedIn]);

  // A hidden tab may never come back: whatever is waiting goes out now.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [flush]);

  useEffect(() => () => clearTimer(), []);

  return { pending, authOpen, stage, pause, resume, cancel, flush, sendWithWhy, retry, onAuthOpenChange, onBeforeOAuthRedirect, onOAuthRedirectFailed };
}
