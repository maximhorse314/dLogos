import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PLEDGE_STEP_ENABLED } from "@/lib/spin/flowCopy";
import { EMPTY_TASTE, learn, tasteWeigher, type Taste, type TasteSignal } from "@/lib/spin/relevance";
import { TIMING, pickFiltered, pickLocked, pickNext, reelSequence, timelineFor, type PullTimeline, type Rng, type SpinPool } from "@/lib/spin/spinLogic";
import type { SpinDecision, SpinLanding, SpinLock, SpinPhase, SpinPledge, SpinRecording, SpinVote } from "@/lib/spin/types";

/** How many faces the left reel cuts through, and how many plates ride the right drum. */
export const LEFT_FRAMES = 22;
export const RIGHT_FRAMES = 26;

interface UseSpinMachineOptions {
  rng?: Rng;
  /** Everyone a locked pull may pair the pinned side with. Without it a lock only uses authored cards. */
  pool?: SpinPool;
  /** The fan's own pool from settings. Null means everyone. Read at the press, so a change applies to the next pull. */
  filter?: SpinPool | null;
  /** Collapse the theatre for people who asked for less motion. */
  reducedMotion?: boolean;
  /** Taste to start from (tests). The arena restores a saved one with `restoreTaste` after mount. */
  initialTaste?: Taste;
  /** Pairings passed on before (the arena's device memory). Never landed on again. Read at the press. */
  avoid?: ReadonlySet<string>;
  /**
   * A page's own Spin: the side the page is about never spins (`held`), and `pick` chooses every landing (real
   * nominations first, see scopeLogic.ts). Read at the press. Without them the machine is /spin's.
   */
  held?: Exclude<SpinLock, null>;
  pick?: (history: string[], rng: Rng, avoid: ReadonlySet<string>) => SpinLanding | null;
  /** Who rides the reels, when not every landing's face is loaded yet (a page's Spin warms only a few). */
  reelKeys?: { speakers: string[]; shows: string[] };
}

export interface SpinPull {
  /** Increments every pull. Reels key their animation on it. */
  id: number;
  /** When the press happened (ms epoch). A reel that mounts late syncs to this, not to its own mount. */
  startedAt: number;
  landing: SpinLanding;
  /** Speaker keys the left reel cuts through, ending on the landing. */
  leftSeq: string[];
  /** Show keys riding the right drum, ending on the landing. */
  rightSeq: string[];
  /** The side that did not spin this pull, because the fan had it locked. */
  held: SpinLock;
  /** This pull's beats. Shorter when a side is held. */
  timeline: PullTimeline;
  /** Where the pair came from: a real pull, or VOTE NOW on the pair the home screen was showing. */
  source: "spin" | "vote";
}

/** The steps after a yes, in order. Skipping one lands on the next. The pledge step sits out while it is switched off. */
const NEXT_STEP: Partial<Record<SpinPhase, SpinPhase>> = PLEDGE_STEP_ENABLED
  ? { voice: "pledge", pledge: "share", share: "summary" }
  : { voice: "share", share: "summary" };
/** Back goes one step up the same line. Back from the why is special (see `back`). */
const PREV_STEP: Partial<Record<SpinPhase, SpinPhase>> = PLEDGE_STEP_ENABLED
  ? { pledge: "voice", share: "pledge" }
  : { share: "voice" };
/** SPIN is live at rest, and is the escape from every step after a yes. */
const SPIN_FROM: SpinPhase[] = ["idle", "voice", "pledge", "share", "summary"];

const REDUCED: PullTimeline = { leftLock: 120, rightLock: 240, stamp: 380, reveal: 900 };

/**
 * The machine. THE OUTCOME IS DECIDED AT THE PRESS, not when the reels stop:
 * `spin()` picks the landing first and the reels are theatre around it. With
 * a generated pool that is what hides the fetch, and with the authored pool
 * it is simply what keeps the two reels and the card telling one story.
 *
 * Every phase change runs on a timer, never on an animation's completion,
 * because a hidden tab pauses animation frames and would strand a pull.
 */
export function useSpinMachine(landings: SpinLanding[], options: UseSpinMachineOptions = {}) {
  const rng = options.rng ?? Math.random;
  const { reducedMotion, pool, filter = null, held: forcedHeld, pick, reelKeys, avoid } = options;
  // What the fan said no to: from earlier visits (the arena passes those in) and from this one.
  const avoidRef = useRef<ReadonlySet<string> | undefined>(avoid);
  const passedHere = useRef<Set<string>>(new Set());

  const [phase, setPhase] = useState<SpinPhase>("idle");
  const [pull, setPull] = useState<SpinPull | null>(null);
  const [decisions, setDecisions] = useState<SpinDecision[]>([]);
  // Every yes of the session, with what was done about it. The last one is the vote the flow is working on.
  const [votes, setVotes] = useState<SpinVote[]>([]);
  const votesRef = useRef<SpinVote[]>(votes);
  const patchVote = useCallback((patch: (vote: SpinVote) => SpinVote) => {
    setVotes((list) => list.map((v, i) => (i === list.length - 1 ? patch(v) : v)));
  }, []);
  const [lock, setLockState] = useState<SpinLock>(null);
  const lockRef = useRef<SpinLock>(null);
  const pullRef = useRef<SpinPull | null>(null);

  // What the fan likes, learned from what they do. Each spin leans on it (see relevance.ts).
  const [taste, setTasteState] = useState<Taste>(options.initialTaste ?? EMPTY_TASTE);
  const tasteRef = useRef<Taste>(taste);
  const setTaste = useCallback((next: Taste) => {
    tasteRef.current = next;
    setTasteState(next);
  }, []);
  const teach = useCallback(
    (landing: SpinLanding, signal: TasteSignal, side: "speaker" | "show" | null = null) => setTaste(learn(tasteRef.current, landing, signal, side)),
    [setTaste]
  );
  // A yes can be taken back from the why screen; so can what it taught.
  const tasteBeforeYes = useRef<Taste | null>(null);
  // Where a direct vote (VOTE NOW, or Vote now on a suggestion) was cast from, so Back returns there.
  const votedFrom = useRef<"idle" | "summary">("idle");

  const history = useRef<string[]>([]);
  const pullCount = useRef(0);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const phaseRef = useRef(phase);
  // The handlers below read the latest of these. They catch up as each render commits, ahead of any effect that
  // could call a handler.
  useLayoutEffect(() => {
    avoidRef.current = avoid;
    votesRef.current = votes;
    pullRef.current = pull;
    phaseRef.current = phase;
  });

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const start = useCallback(() => {
    const current = pullRef.current?.landing ?? null;
    // A lock needs something to hold on to; before the first landing it means nothing.
    const locked: SpinLock = current ? lockRef.current : null;
    // Settings that leave one choice on a side pin it exactly like a lock does: it sits still and the other reel spins.
    const pinned: SpinLock = filter?.speakers.length === 1 ? "speaker" : filter?.shows.length === 1 ? "show" : null;
    const held: SpinLock = forcedHeld ?? locked ?? pinned;
    // Taste leans the pick. The weigher is undefined before the fan has done anything, and on the explore slice.
    const weigh = tasteWeigher(tasteRef.current, rng);
    const avoiding = new Set(Array.from(avoidRef.current ?? []).concat(Array.from(passedHere.current)));
    // A lock holds its own side whatever the settings say; the side that spins draws from the fan's pool.
    const landing = pick
      ? pick(history.current, rng, avoiding)
      : locked && current
        ? pickLocked(landings, filter ?? pool ?? { speakers: [], shows: [] }, current, locked, history.current, rng, weigh, avoiding)
        : filter
          ? pickFiltered(landings, filter, history.current, rng, weigh, avoiding)
          : pickNext(landings, history.current, rng, weigh, avoiding);
    if (!landing) return;
    const timeline = reducedMotion ? REDUCED : timelineFor(held);
    clearTimers();
    history.current = [...history.current, landing.id];
    pullCount.current += 1;

    // The reels only ever show what can land: the fan's pool when there is one, everyone otherwise.
    const reelKeysFor = (mine: string[] | undefined, everyone: string[]) => (mine && mine.length > 0 ? mine : everyone);
    const speakerKeys = reelKeysFor(reelKeys?.speakers ?? filter?.speakers.map((x) => x.key), Array.from(new Set(landings.map((l) => l.speaker.key))));
    const showKeys = reelKeysFor(reelKeys?.shows ?? filter?.shows.map((x) => x.key), Array.from(new Set(landings.map((l) => l.show.key))));
    setPull({
      id: pullCount.current,
      startedAt: Date.now(),
      landing,
      leftSeq: reelSequence(speakerKeys, landing.speaker.key, LEFT_FRAMES, rng),
      rightSeq: reelSequence(showKeys, landing.show.key, RIGHT_FRAMES, rng),
      held,
      timeline,
      source: "spin",
    });
    // A held person is already "landed" the moment the pull starts.
    setPhase(held === "speaker" ? "leftLocked" : "spinning");
    timers.current = [
      ...(held === "speaker" ? [] : [setTimeout(() => setPhase("leftLocked"), timeline.leftLock)]),
      // A held show has no second landing to wait for; the pair completes a beat after the person lands.
      setTimeout(() => setPhase("locked"), held === "show" ? timeline.rightLock + 140 : timeline.rightLock),
      setTimeout(() => setPhase("stamp"), timeline.stamp),
      setTimeout(() => setPhase("reveal"), timeline.reveal),
    ];
  }, [clearTimers, filter, forcedHeld, landings, pick, pool, reducedMotion, reelKeys, rng]);

  /** Pin one side (or neither). Pinning one side lets go of the other: with both held there is nothing to spin. */
  const setLock = useCallback(
    (next: SpinLock) => {
      lockRef.current = next;
      setLockState(next);
      // Holding a side says something about what the fan likes, about that side only.
      if (next && pullRef.current) teach(pullRef.current.landing, "lock", next);
    },
    [teach]
  );

  /**
   * A side was locked outside the machine (/spin keeps its lock in the fan's picks, so the URL carries it). The
   * machine only learns from it, the same as from `setLock`.
   */
  const learnLock = useCallback(
    (side: Exclude<SpinLock, null>) => {
      if (pullRef.current) teach(pullRef.current.landing, "lock", side);
    },
    [teach]
  );

  /**
   * The big button. Live when nothing is in flight, and on the say-why screen,
   * where pressing it means "counted, next": the yes is already recorded.
   */
  const spin = useCallback(() => {
    if (!SPIN_FROM.includes(phaseRef.current)) return;
    start();
  }, [start]);

  /** Refuse the pair. The refusal IS the next pull: one tap, verdict plus spin. */
  const no = useCallback(() => {
    if (phaseRef.current !== "reveal" || !pull) return;
    setDecisions((d) => [...d, { landingId: pull.landing.id, action: "no", comment: "", recorded: false }]);
    teach(pull.landing, "no");
    passedHere.current.add(pull.landing.id);
    start();
  }, [pull, start, teach]);

  /** Back the pair. The vote is recorded here; the say-why screen only ever adds to it. */
  const yes = useCallback(() => {
    if (phaseRef.current !== "reveal" || !pull) return;
    setDecisions((d) => [...d, { landingId: pull.landing.id, action: "yes", comment: "", recorded: false }]);
    setVotes((list) => [...list, { landing: pull.landing, comment: "", recorded: false, recording: null, pledge: null, shared: [] }]);
    tasteBeforeYes.current = tasteRef.current;
    teach(pull.landing, "yes");
    clearTimers();
    setPhase("voice");
  }, [clearTimers, pull, teach]);

  /**
   * VOTE NOW: back the pair that is sitting in the windows, without a pull. It is a yes like any other, so it
   * lands on the say-why screen. The pair becomes the current pull (already landed, nothing to animate) so the
   * rest of the flow, and a lock afterwards, have something to hold on to.
   */
  const voteFor = useCallback(
    (landing: SpinLanding) => {
      const from = phaseRef.current;
      if (from !== "idle" && from !== "summary") return;
      votedFrom.current = from;
      clearTimers();
      history.current = [...history.current, landing.id];
      pullCount.current += 1;
      setPull({
        id: pullCount.current,
        startedAt: Date.now(),
        landing,
        leftSeq: [landing.speaker.key],
        rightSeq: [landing.show.key],
        held: null,
        timeline: REDUCED,
        source: "vote",
      });
      setDecisions((d) => [...d, { landingId: landing.id, action: "yes", comment: "", recorded: false }]);
      setVotes((list) => [...list, { landing, comment: "", recorded: false, recording: null, pledge: null, shared: [] }]);
      tasteBeforeYes.current = tasteRef.current;
      teach(landing, "yes");
      setPhase("voice");
    },
    [clearTimers, teach]
  );

  /** Put the why on the vote. A beat of celebration, then the button comes back. */
  const submit = useCallback(
    (voice: { comment: string; recording: SpinRecording | null }) => {
      if (phaseRef.current !== "voice" || !pull) return;
      const comment = voice.comment.trim();
      const recorded = voice.recording !== null;
      if (!comment && !recorded) return;
      setDecisions((d) => d.map((entry, i) => (i === d.length - 1 ? { ...entry, comment, recorded } : entry)));
      patchVote((v) => ({ ...v, comment, recorded, recording: voice.recording }));
      teach(pull.landing, "why");
      clearTimers();
      setPhase("yes");
      // The cheer, then straight on to the next step (the pledge when it is on, otherwise sharing).
      const after = NEXT_STEP.voice ?? "share";
      timers.current = [setTimeout(() => setPhase(after), TIMING.yesHold)];
    },
    [clearTimers, patchVote, pull, teach]
  );

  /** One tap: the pledge is recorded (simulated), celebrated, and the flow moves on to sharing. */
  const pledge = useCallback(
    (next: SpinPledge) => {
      if (phaseRef.current !== "pledge" || !(next.amount > 0)) return;
      patchVote((v) => ({ ...v, pledge: { amount: Math.round(next.amount), causeSlug: next.causeSlug } }));
      clearTimers();
      setPhase("pledged");
      timers.current = [setTimeout(() => setPhase("share"), TIMING.pledgedHold)];
    },
    [clearTimers, patchVote]
  );

  /** A share happened. The fan stays on the screen: one card usually goes to more than one place. */
  const markShared = useCallback(
    (platform: string) => {
      if (phaseRef.current !== "share") return;
      // The first share of a vote is the signal; sharing it to a second place teaches nothing new.
      if (pullRef.current && votesRef.current[votesRef.current.length - 1]?.shared.length === 0) teach(pullRef.current.landing, "share");
      patchVote((v) => (v.shared.includes(platform) ? v : { ...v, shared: [...v.shared, platform] }));
    },
    [patchVote, teach]
  );

  /** Skip THIS step, not the flow: on to the next one, no fanfare. The yes already counted. */
  const skip = useCallback(() => {
    const next = NEXT_STEP[phaseRef.current];
    if (!next) return;
    clearTimers();
    setPhase(next);
  }, [clearTimers]);

  /**
   * Back to the step before this one, with whatever was written or picked there still in place.
   * Back from the why takes the yes back: the fan lands on the card they just voted on (or, after
   * VOTE NOW, on the home screen) with the choice open again, so voting again never counts twice.
   */
  const back = useCallback(() => {
    const now = phaseRef.current;
    if (now === "voice") {
      clearTimers();
      setVotes((list) => list.slice(0, -1));
      setDecisions((d) => d.slice(0, -1));
      if (tasteBeforeYes.current) setTaste(tasteBeforeYes.current);
      tasteBeforeYes.current = null;
      if (pullRef.current?.source === "vote") {
        // Back to where the vote was cast. On the summary the pull stays: the list covers the reels,
        // and handing Reels an old pull would replay its spin.
        if (votedFrom.current === "summary") setPhase("summary");
        else {
          setPull(null);
          setPhase("idle");
        }
      } else setPhase("reveal");
      return;
    }
    const prev = PREV_STEP[now];
    if (!prev) return;
    clearTimers();
    setPhase(prev);
  }, [clearTimers, setTaste]);

  return { phase, pull, decisions, votes, lock, setLock, learnLock, spin, yes, no, voteFor, submit, skip, back, pledge, markShared, taste, restoreTaste: setTaste };
}
