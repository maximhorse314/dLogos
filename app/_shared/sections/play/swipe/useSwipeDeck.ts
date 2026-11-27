import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DEFAULT_FILTER, hasVoted, orderDeck, reshuffle, rotateSeq, unrotateSeq } from "@/lib/swipe/swipeLogic";
import type { SwipeDir, SwipeFilter, SwipeRoom, SwipeVote } from "@/lib/swipe/types";

/** Rooms skipped on this device, so a returning fan starts on something new. */
const SKIPPED_KEY = "swipe:skipped";
const SKIPPED_LIMIT = 400;

function parseSkipped(stored: string): Set<string> {
  try {
    const raw = JSON.parse(stored) as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : []);
  } catch {
    return new Set();
  }
}

/** The stored skips as their raw string: a primitive, so a stable snapshot for useSyncExternalStore. */
function readSkippedRaw(): string {
  try {
    return window.localStorage.getItem(SKIPPED_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

const readSkipped = (): Set<string> => parseSkipped(readSkippedRaw());

// The deck is built once from the skips, so later writes are not something to follow.
const noopSubscribe = () => () => {};
/** The server, and hydration, cannot see this device's skips. */
const noSkipsOnServer = (): string | null => null;

function writeSkipped(ids: Set<string>): void {
  try {
    window.localStorage.setItem(SKIPPED_KEY, JSON.stringify(Array.from(ids).slice(-SKIPPED_LIMIT)));
  } catch {
    /* private window: skips are simply not remembered */
  }
}

/**
 * The deck and what this fan has done with it.
 *
 * The order is built once (and again on a filter or a restart), never while
 * the fan swipes, so a skip or a vote cannot reshuffle the cards under them.
 * It is built after hydration, because it reads this device's skips: a server
 * render of the first card would be replaced a beat later for anyone who had
 * skipped it. The skips are a useSyncExternalStore read whose server snapshot is
 * null, and the first render that can see them builds the order (state set
 * during render, so the deck never shows an empty frame on a client mount).
 */
export function useSwipeDeck(rooms: readonly SwipeRoom[]) {
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const [ready, setReady] = useState(false);
  const [filter, setFilterState] = useState<SwipeFilter>(DEFAULT_FILTER);
  const [seq, setSeq] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [history, setHistory] = useState<Array<{ id: string; dir: SwipeDir }>>([]);
  const [votes, setVotes] = useState<Record<string, SwipeVote>>({});
  /** This device's skips, loaded from storage the first time an event needs them. */
  const skipped = useRef<Set<string> | null>(null);
  const skippedNow = () => (skipped.current ??= readSkipped());
  /** Voted in an earlier visit, as the server reports it. */
  const prior = useRef<Set<string>>(new Set());

  const rebuild = useCallback(
    (next: SwipeFilter) => {
      setSeq(orderDeck(rooms, next, { skipped: skippedNow(), voted: prior.current }));
      setIdx(0);
      setHistory([]);
    },
    [rooms]
  );

  // Once, on the first render that can read this device's skips: later rebuilds come from the
  // filter and restart. Nothing has been voted before that render (prior votes arrive later).
  const storedSkips = useSyncExternalStore(noopSubscribe, readSkippedRaw, noSkipsOnServer);
  if (!ready && storedSkips !== null) {
    setReady(true);
    setSeq(orderDeck(rooms, DEFAULT_FILTER, { skipped: parseSkipped(storedSkips), voted: new Set() }));
  }

  const current = ready ? byId.get(seq[idx] ?? "") ?? null : null;
  const upNext = ready ? byId.get(seq[idx + 1] ?? "") ?? null : null;
  /** Two further on, so their pictures can load before they are needed. */
  const ahead = useMemo(() => seq.slice(idx + 2, idx + 4).map((id) => byId.get(id)).filter((r): r is SwipeRoom => Boolean(r)), [byId, idx, seq]);
  const done = ready && idx >= seq.length;

  const patchVote = useCallback((id: string, patch: Partial<SwipeVote>) => {
    setVotes((all) => {
      const base: SwipeVote = all[id] ?? { status: "pending", voterNumber: null, comment: "" };
      return { ...all, [id]: { ...base, ...patch } };
    });
  }, []);

  /**
   * The top card leaves. Returns what the caller has to act on: a new vote to
   * stage, or nothing (a skip, or a room already voted).
   */
  const decide = useCallback(
    (dir: SwipeDir): { room: SwipeRoom; newVote: boolean } | null => {
      const room = byId.get(seq[idx] ?? "");
      if (!room) return null;
      setHistory((h) => [...h, { id: room.id, dir }]);
      setIdx((i) => i + 1);
      if (dir === "left") {
        const skips = skippedNow();
        skips.add(room.id);
        writeSkipped(skips);
        return { room, newVote: false };
      }
      if (hasVoted(votes[room.id])) return { room, newVote: false };
      setVotes((all) => ({ ...all, [room.id]: { status: "pending", voterNumber: room.votes + 1, comment: all[room.id]?.comment ?? "" } }));
      return { room, newVote: true };
    },
    [byId, idx, seq, votes]
  );

  /** The last card comes back. A vote not yet sent is taken back with it; a sent one stays counted. */
  const rewind = useCallback((): { id: string; dir: SwipeDir } | null => {
    const last = history[history.length - 1];
    if (!last) return null;
    setHistory((h) => h.slice(0, -1));
    const at = seq.indexOf(last.id);
    setIdx(at >= 0 ? at : Math.max(0, idx - 1));
    if (last.dir === "left") {
      const skips = skippedNow();
      skips.delete(last.id);
      writeSkipped(skips);
    } else {
      const status = votes[last.id]?.status;
      if (status === "pending" || status === "needs-auth") {
        setVotes((all) => {
          const next = { ...all };
          delete next[last.id];
          return next;
        });
      }
    }
    return last;
  }, [history, idx, seq, votes]);

  const setFilter = useCallback(
    (next: SwipeFilter) => {
      setFilterState(next);
      rebuild(next);
    },
    [rebuild]
  );

  /** From the top, with this device's skips forgotten. */
  const restart = useCallback(() => {
    skipped.current = new Set();
    writeSkipped(skipped.current);
    rebuild(filter);
  }, [filter, rebuild]);

  /**
   * The server says these were voted in an earlier visit. They leave the part
   * of the deck the fan has not reached, and the card on top too while the fan
   * has not touched it, so a returning fan starts on something new. A card the
   * fan is mid-way through stays and reads as voted: one they have a vote or a
   * swipe on, or `holdCurrent` (the caller's sheet, drag or shuffle is on it).
   */
  const applyPrior = useCallback(
    (ids: string[], holdCurrent = false) => {
      if (ids.length === 0) return;
      ids.forEach((id) => prior.current.add(id));
      setVotes((all) => {
        const next = { ...all };
        for (const id of ids) if (!hasVoted(next[id])) next[id] = { status: "prior", voterNumber: null, comment: "" };
        return next;
      });
      const top = seq[idx];
      const touched = holdCurrent || (top !== undefined && (votes[top] !== undefined || history.some((h) => h.id === top)));
      const from = touched ? idx + 1 : idx;
      setSeq((s) => [...s.slice(0, from), ...s.slice(from).filter((id) => !prior.current.has(id))]);
    },
    [history, idx, seq, votes]
  );

  /**
   * A vote that was waiting on an X or Google sign-in, back after the
   * redirect. The room is taken out of what is ahead, since the fan already
   * decided on it.
   */
  const resumeVote = useCallback(
    (id: string): SwipeRoom | null => {
      const room = byId.get(id);
      if (!room) return null;
      setSeq((s) => [...s.slice(0, idx), ...s.slice(idx).filter((x) => x !== id)]);
      setVotes((all) => ({ ...all, [id]: { status: "pending", voterNumber: room.votes + 1, comment: all[id]?.comment ?? "" } }));
      return room;
    },
    [byId, idx]
  );

  /** What a shuffle can land on: the cards still ahead, the one on top included. */
  const remainingRooms = useMemo(() => seq.slice(idx).map((id) => byId.get(id)).filter((r): r is SwipeRoom => Boolean(r)), [byId, idx, seq]);

  /** A shuffle landed: that room comes up now, and the rest of what is ahead is dealt again. */
  const shuffleTo = useCallback((id: string, rng?: () => number) => {
    setSeq((s) => reshuffle(s, idx, id, rng));
  }, [idx]);

  /**
   * A page's deck turning on its own (useIdleRotation): the top card goes to the back of what is ahead and the one
   * behind comes up. A turn is not a skip, so it records nothing: no undo step, no "skipped on this device". Returns
   * the room that turned away, or null when nothing can turn.
   */
  const rotate = useCallback((): SwipeRoom | null => {
    const room = byId.get(seq[idx] ?? "");
    if (!room || seq.length - idx < 2) return null;
    setSeq((s) => rotateSeq(s, idx, room.id));
    return room;
  }, [byId, idx, seq]);

  /** A turn taken back, when the fan's press landed just after it: that room is on top again. */
  const unrotate = useCallback((id: string) => setSeq((s) => unrotateSeq(s, idx, id)), [idx]);

  const votedRooms = useMemo(
    () => Object.entries(votes).filter(([, v]) => v.status !== "prior" && hasVoted(v)).map(([id]) => byId.get(id)).filter((r): r is SwipeRoom => Boolean(r)),
    [byId, votes]
  );

  return {
    ready,
    rooms,
    byId,
    filter,
    seq,
    idx,
    current,
    upNext,
    ahead,
    done,
    votes,
    canRewind: history.length > 0,
    votedRooms,
    remaining: remainingRooms,
    shuffleTo,
    rotate,
    unrotate,
    decide,
    rewind,
    patchVote,
    setFilter,
    restart,
    applyPrior,
    resumeVote,
  };
}

export type SwipeDeck = ReturnType<typeof useSwipeDeck>;
