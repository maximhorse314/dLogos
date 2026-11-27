"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { lastScreenBefore } from "@/lib/navigation/lastScreen";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { spinKeys } from "@/lib/queryKeys";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import { isUserSignedIn } from "@/utils/userStorage";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from "framer-motion";
import { ChevronLeft, Settings, Share2, Volume2, VolumeX, X } from "lucide-react";
import type { SharePlatform } from "@/hooks/useShare";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { causeBySlug, causesFor } from "./causes";
import { DEFAULT_PLEDGE, formatUsd, nominationHref, pledgeLabel, pledgedCheer } from "./flowCopy";
import { RotatingLine } from "./FlowParts";
import { PledgePanel } from "./PledgePanel";
import { DrumReel, FlickerReel } from "./Reels";
import { Burst, Cheer, Hype, RevealCard, Stamp } from "./SpinParts";
import { usePreload } from "./usePreload";
import { useBeatFeedback } from "./useBeatFeedback";
import * as sound from "./sound";
import { SharePanel } from "./SharePanel";
import { RevealShareSheet } from "./RevealShareSheet";
import { SpinAdminPanel } from "./SpinAdminPanel";
import { SpinSettings } from "./SpinSettings";
import { SummaryPanel } from "./SummaryPanel";
import { EMPTY_FILTER, HOME_SUBS, HOME_TITLES, attractLandings, seededRng, unchartedLanding, ctaLabels, isFilterActive, poolForFilter, resolveLandingId, resolveLandings, withoutPassed, yesLine, type SpinFilter } from "./spinLogic";
import { laneMaps } from "./spinTaxonomy";
import { isSpinLane } from "../research/lanes";
import { EMPTY_TASTE, moreLikeThis, type Taste } from "./relevance";
import { toCards, toSpeaker } from "./data";
import { prewarmShareCard } from "./useSpinShareCard";
import s from "./spin.module.css";
import { useSpinMachine } from "./useSpinMachine";
import { voteTarget } from "./spinVote";
import { useSpinRoom, useSpinVoting } from "./useSpinVoting";
import { VoicePanel, type VoiceDraft } from "./VoicePanel";
import type { SpinCard, SpinLanding, SpinShow, SpinSpeaker, Verdict } from "./types";

interface SpinArenaProps {
  speakers: SpinSpeaker[];
  shows: SpinShow[];
  cards: SpinCard[];
  /**
   * The pool was re-pointed at a test database (poolForDatabase.ts). Admin-generated pairings are then
   * left out: they were researched against production, so the small test set is the whole machine.
   */
  testPool?: boolean;
}


const EMPTY_DRAFT: VoiceDraft = { comment: "", recording: null };
/** How long a pair stays on the home screen, and how far behind the person the show changes. */
const HOME_PAIR_EVERY_MS = 3150;
const HOME_PAIR_LAG_MS = 420;
const FILTER_KEY = "spin:filter";
const TASTE_KEY = "spin:taste";
/** Pairings the fan said no to on this device. They never come back. */
const PASSED_KEY = "spin:passed";
/** Plenty for any real session; keeps the stored list bounded. */
const PASSED_LIMIT = 3000;
/** People and shows picked from dLogos search (outside the pool), kept while they stay picked. */
const OUTSIDE_KEY = "spin:picked-outside";
/** Images the first screens need (the home pairs, then a few dozen reel faces) gate SPIN; the rest load behind. */
const READY_AFTER = 48;

/** The fan's picks, remembered on this device. Anything unreadable is simply no picks. */
function readFilter(): SpinFilter {
  try {
    const raw = JSON.parse(window.localStorage.getItem(FILTER_KEY) ?? "null") as Partial<SpinFilter> | null;
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    // Categories are lanes now; a filter saved before that holds registry domain names, which are dropped.
    return raw ? { categories: list(raw.categories).filter(isSpinLane), speakers: list(raw.speakers), shows: list(raw.shows) } : EMPTY_FILTER;
  } catch {
    return EMPTY_FILTER;
  }
}

/** The pairings this device said no to. Anything unreadable is none. */
function readPassed(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PASSED_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface Outside {
  speakers: SpinSpeaker[];
  shows: SpinShow[];
}
const NO_OUTSIDE: Outside = { speakers: [], shows: [] };

/** Picks from past the pool, as saved. Only entries a vote could land on are kept; anything unreadable is none. */
function readOutside(): Outside {
  try {
    const raw = JSON.parse(window.localStorage.getItem(OUTSIDE_KEY) ?? "null") as Partial<Outside> | null;
    const list = <T,>(v: unknown, ok: (x: T) => boolean): T[] => (Array.isArray(v) ? (v as T[]).filter((x) => x && typeof x === "object" && ok(x)) : []);
    return {
      speakers: list<SpinSpeaker>(raw?.speakers, (x) => typeof x.key === "string" && typeof x.name === "string" && typeof x.dlogosSlug === "string"),
      shows: list<SpinShow>(raw?.shows, (x) => typeof x.key === "string" && typeof x.name === "string" && typeof x.dlogosId === "string" && typeof x.dlogosSlug === "string"),
    };
  } catch {
    return NO_OUTSIDE;
  }
}

/** What this browser learned about the fan last time. Anything unreadable is a fresh start. */
function readTaste(): Taste | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(TASTE_KEY) ?? "null") as Partial<Taste> | null;
    if (!raw || typeof raw.signals !== "number" || typeof raw.lanes !== "object" || typeof raw.cats !== "object") return null;
    return { lanes: raw.lanes ?? {}, cats: raw.cats ?? {}, signals: raw.signals };
  } catch {
    return null;
  }
}

const EMPTY_POOL: { speakers: SpinSpeaker[]; cards: SpinCard[] } = { speakers: [], cards: [] };

async function fetchPool(fresh: boolean): Promise<{ speakers: SpinSpeaker[]; cards: SpinCard[] }> {
  // The route is CDN-cached for a minute; a reload right after a batch was saved asks past that cache.
  const res = await fetch(fresh ? `/api/v2/spin/pool?fresh=${Date.now()}` : "/api/v2/spin/pool", { cache: "no-store" });
  const body = (await res.json()) as { success?: boolean; data?: { speakers?: unknown[]; cards?: unknown[] } };
  if (!body.success || !body.data) throw new Error("spin_pool_unavailable");
  return {
    speakers: (body.data.speakers ?? []).map((x) => toSpeaker(x as SpinSpeaker)),
    cards: toCards(body.data.cards ?? []),
  };
}

/**
 * Pairings admins generated after the committed pool was built, fetched once
 * after mount. Empty until it answers, and empty if it fails: the committed
 * pool alone is a complete machine.
 */
function useGeneratedPool(enabled: boolean) {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: spinKeys.pool(), queryFn: () => fetchPool(false), staleTime: 60_000, enabled });
  const reload = useCallback(() => {
    void queryClient.fetchQuery({ queryKey: spinKeys.pool(), queryFn: () => fetchPool(true), staleTime: 0 });
  }, [queryClient]);
  return { ...(data ?? EMPTY_POOL), reload };
}

/**
 * How much of the bottom of the screen a phone keyboard is covering. The one
 * button lives at the bottom and never changes place; when a keyboard opens
 * over it, the button rides up by exactly this much so it stays reachable.
 */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const update = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      setInset(covered > 80 ? Math.round(covered) : 0);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}


/**
 * The big language sits in whatever is left above the reels, and a long
 * headline on a short, wide window needs more than that. Nothing is ever cut
 * off: when the words outgrow the row they scale down to fit, anchored to the
 * reels below them. offsetHeight ignores transforms, so the measure is stable.
 */
function FitBox({ className, children }: { className: string; children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement | null>(null);
  const inner = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i || typeof ResizeObserver === "undefined") return undefined;
    const fit = () => {
      const pad = parseFloat(getComputedStyle(o).paddingBottom) || 0;
      const room = o.clientHeight - pad;
      const need = i.offsetHeight;
      const next = need > room && room > 0 ? Math.max(0.45, room / need) : 1;
      setScale((prev) => (Math.abs(prev - next) < 0.005 ? prev : next));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={outer} className={className} data-spin-top data-spin-fit={scale.toFixed(2)}>
      <div ref={inner} className="w-full" style={{ transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: "50% 100%" }}>
        {children}
      </div>
    </div>
  );
}

export function SpinArena({ speakers, shows, cards, testPool = false }: SpinArenaProps) {
  // The committed pool, plus whatever admins have generated since (fetched after mount).
  const generated = useGeneratedPool(!testPool);
  const coreLandings = useMemo(() => resolveLandings(speakers, shows, cards), [speakers, shows, cards]);
  const landings = useMemo(() => {
    if (generated.cards.length === 0) return coreLandings;
    const known = new Set(speakers.map((sp) => sp.key));
    const allSpeakers = [...speakers, ...generated.speakers.filter((sp) => !known.has(sp.key))];
    return resolveLandings(allSpeakers, shows, [...cards, ...generated.cards]);
  }, [cards, coreLandings, generated.cards, generated.speakers, shows, speakers]);
  // People and shows the fan picked from dLogos search. Null until read after mount, so the server and first paint agree.
  const [outsideState, setOutside] = useState<Outside | null>(null);
  useEffect(() => setOutside(readOutside()), []);
  useEffect(() => {
    if (!outsideState) return;
    try {
      window.localStorage.setItem(OUTSIDE_KEY, JSON.stringify(outsideState));
    } catch {
      /* private window: the picks last as long as the page does */
    }
  }, [outsideState]);
  const outside = outsideState ?? NO_OUTSIDE;
  const adopt = useCallback((kind: "speaker" | "show", item: SpinSpeaker | SpinShow) => {
    setOutside((prev) => {
      const base = prev ?? NO_OUTSIDE;
      if (kind === "speaker") return base.speakers.some((x) => x.key === item.key) ? base : { ...base, speakers: [...base.speakers, item as SpinSpeaker] };
      return base.shows.some((x) => x.key === item.key) ? base : { ...base, shows: [...base.shows, item as SpinShow] };
    });
  }, []);
  // What a card can land on rides the reels, so every face that flickers past is a possible outcome. So do the
  // fan's own picks from dLogos: settings pair them with the pool as Uncharted.
  const reelSpeakers = useMemo(() => uniqueBy([...landings.map((l) => l.speaker), ...outside.speakers]), [landings, outside.speakers]);
  const reelShows = useMemo(() => uniqueBy([...landings.map((l) => l.show), ...outside.shows]), [landings, outside.shows]);
  // The committed pool's images, the first home pairs first: those gate SPIN. Generated faces load on their own queue,
  // so their arrival never restarts this one.
  const coreUrls = useMemo(() => {
    const first = attractLandings(coreLandings, null, seededRng(20260918)).slice(0, READY_AFTER / 2);
    const lead = first.flatMap((l) => [l.speaker.imageUrl, l.show.imageUrl]);
    const rest = coreLandings.flatMap((l) => [l.speaker.imageUrl, l.show.imageUrl]);
    return Array.from(new Set([...lead, ...rest]));
  }, [coreLandings]);
  const extraUrls = useMemo(() => {
    const core = new Set(coreUrls);
    const all = [...landings.flatMap((l) => [l.speaker.imageUrl, l.show.imageUrl]), ...outside.speakers.map((x) => x.imageUrl), ...outside.shows.map((x) => x.imageUrl)];
    return Array.from(new Set(all)).filter((u) => u && !core.has(u));
  }, [coreUrls, landings, outside.shows, outside.speakers]);

  const reducedMotion = Boolean(useReducedMotion());
  const core = usePreload(coreUrls, READY_AFTER);
  const extra = usePreload(extraUrls);
  const { ready, progress } = core;
  const pool = useMemo(() => ({ speakers: reelSpeakers, shows: reelShows }), [reelSpeakers, reelShows]);

  // Settings: what the fan asked the machine to draw from. Read after mount, so the server and the first paint agree.
  const [filter, setFilterState] = useState<SpinFilter>(EMPTY_FILTER);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The pairing the share sheet is open on (the reveal's, or the home screen's), or null. Any step away closes it. */
  const [shareLanding, setShareLanding] = useState<SpinLanding | null>(null);
  const revealShare = shareLanding !== null;
  useEffect(() => setFilterState(readFilter()), []);
  const setFilter = useCallback((next: SpinFilter) => {
    setFilterState(next);
    // A pick from dLogos lives only as long as it stays picked.
    setOutside((prev) =>
      prev ? { speakers: prev.speakers.filter((x) => next.speakers.includes(x.key)), shows: prev.shows.filter((x) => next.shows.includes(x.key)) } : prev
    );
    try {
      window.localStorage.setItem(FILTER_KEY, JSON.stringify(next));
    } catch {
      /* private window: the picks last as long as the page does */
    }
  }, []);
  const filterPool = useMemo(() => poolForFilter(filter, pool, laneMaps(pool.speakers, pool.shows)), [filter, pool]);
  // One choice left on a side means it is locked into the spinner, the same as pressing Lock on it.
  const pinnedSpeaker = filterPool?.speakers.length === 1 ? filterPool.speakers[0] : null;
  const pinnedShow = filterPool?.shows.length === 1 ? filterPool.shows[0] : null;
  /** Unlocking a side that settings pinned takes the pick back out of settings. */
  const unpin = useCallback(
    (side: "speakers" | "shows") => setFilter(filter[side].length > 0 ? { ...filter, [side]: [] } : { ...filter, categories: [] }),
    [filter, setFilter]
  );

  // A no is for good: remembered on this device and never landed on, shown at home or suggested again.
  const [passed, setPassed] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => setPassed(new Set(readPassed())), []);
  const rememberPass = useCallback((id: string) => {
    setPassed((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);
  useEffect(() => {
    if (passed.size === 0) return;
    try {
      window.localStorage.setItem(PASSED_KEY, JSON.stringify(Array.from(passed).slice(-PASSED_LIMIT)));
    } catch {
      /* private window: a no lasts as long as the page does */
    }
  }, [passed]);

  const { phase, pull, votes, lock, setLock, spin, yes, no, voteFor, submit, skip, back, pledge, markShared, taste, restoreTaste } = useSpinMachine(landings, {
    reducedMotion,
    pool,
    filter: filterPool,
    avoid: passed,
  });
  // The pairing a pull is heading for jumps the queue (the reels run long enough to fetch it), so a face never
  // lands as initials just because it was 200th in line. A request already in flight is shared by the browser.
  const focusUrls = useMemo(() => (pull ? [pull.landing.speaker.imageUrl, pull.landing.show.imageUrl] : []), [pull]);
  const focus = usePreload(focusUrls);
  const loaded = useMemo(() => new Set(Array.from(core.loaded).concat(Array.from(extra.loaded), Array.from(focus.loaded))), [core.loaded, extra.loaded, focus.loaded]);
  const failed = useMemo(
    () => new Set(Array.from(core.failed).concat(Array.from(extra.failed), Array.from(focus.failed)).filter((u) => !focus.loaded.has(u))),
    [core.failed, extra.failed, focus.failed, focus.loaded]
  );
  // Analytics. Every pull passes through `pull`, so one effect sees them all; the handlers only note what set it off.
  const pullTrigger = useRef<"spin" | "pass" | "suggestion" | "vote_now">("spin");
  const capturedPull = useRef(0);
  useEffect(() => {
    if (!pull || capturedPull.current === pull.id) return;
    capturedPull.current = pull.id;
    const l = pull.landing;
    // A direct-vote pull nobody pressed a vote button for (VOTE NOW, or Vote now on a suggestion) is the
    // resume after an X/Google sign-in.
    const trigger = pull.source === "vote" && pullTrigger.current === "spin" ? "resume" : pullTrigger.current;
    captureEvent(ANALYTICS_EVENTS.spin.pull, { trigger, landing_id: l.id, verdict: l.card.verdict, lane: l.card.lane ?? null, origin: l.card.origin ?? null, held: pull.held });
    pullTrigger.current = "spin";
  }, [pull]);
  useEffect(() => {
    captureEvent(ANALYTICS_EVENTS.spin.pageView, { signed_in: isUserSignedIn() });
  }, []);

  // What the machine learned about this fan survives a reload, on this device only.
  useEffect(() => {
    const saved = readTaste();
    if (saved) restoreTaste(saved);
  }, [restoreTaste]);
  useEffect(() => {
    if (taste === EMPTY_TASTE || taste.signals === 0) return;
    try {
      window.localStorage.setItem(TASTE_KEY, JSON.stringify(taste));
    } catch {
      /* private window: the machine learns for this visit only */
    }
  }, [taste]);
  const shake = useAnimationControls();
  const keyboardInset = useKeyboardInset();

  // The home screen shows a PAIR, not two windows browsing on their own, because VOTE NOW backs exactly what is
  // on screen. It changes every few seconds (slowly enough to read both names and decide), person first and the
  // show a beat behind. The order is seeded, so the server's first pair is the browser's first pair.
  // From the committed pool only, so pairs generated since never reshuffle the home screen under the fan.
  const homePairs = useMemo(
    () => attractLandings(withoutPassed(coreLandings, passed), filterPool, seededRng(20260918)),
    [coreLandings, filterPool, passed]
  );
  const [homeIndex, setHomeIndex] = useState({ speaker: 0, show: 0 });
  const atHome = phase === "idle" && !pull;
  useEffect(() => setHomeIndex({ speaker: 0, show: 0 }), [homePairs]);
  useEffect(() => {
    if (!atHome || settingsOpen || revealShare || homePairs.length < 2) return undefined;
    let follow: ReturnType<typeof setTimeout> | undefined;
    const t = setInterval(() => {
      setHomeIndex((i) => ({ ...i, speaker: (i.speaker + 1) % homePairs.length }));
      follow = setTimeout(() => setHomeIndex((i) => ({ ...i, show: i.speaker })), HOME_PAIR_LAG_MS);
    }, HOME_PAIR_EVERY_MS);
    return () => {
      clearInterval(t);
      if (follow) clearTimeout(follow);
    };
  }, [atHome, homePairs, revealShare, settingsOpen]);
  const homeSpeaker = homePairs[homeIndex.speaker % Math.max(1, homePairs.length)]?.speaker ?? null;
  const homeShow = homePairs[homeIndex.show % Math.max(1, homePairs.length)]?.show ?? null;

  /** VOTE NOW: a yes on the pair in the windows, as it stands. Mid-change the two windows can be a beat apart, so the pair is rebuilt from what is actually showing. */
  const onVoteNow = useCallback(() => {
    if (!homeSpeaker || !homeShow) return;
    const id = `${homeSpeaker.key}--${homeShow.key}`;
    const landing = landings.find((l) => l.id === id) ?? unchartedLanding(homeSpeaker, homeShow);
    sound.unlock();
    sound.press();
    pullTrigger.current = "vote_now";
    voteFor(landing);
  }, [homeShow, homeSpeaker, landings, voteFor]);

  /** Share at rest: the pair on screen (the home screen's, or the last pull's), frozen as tapped. */
  const onShareAtRest = useCallback(() => {
    const l = pull?.landing ?? (homeSpeaker && homeShow ? landings.find((x) => x.id === `${homeSpeaker.key}--${homeShow.key}`) ?? unchartedLanding(homeSpeaker, homeShow) : null);
    if (!l) return;
    sound.press();
    setShareLanding(l);
    captureEvent(ANALYTICS_EVENTS.spin.shareOpen, { from: pull ? "after_pull" : "home", landing_id: l.id, verdict: l.card.verdict });
  }, [homeShow, homeSpeaker, landings, pull]);

  /**
   * One Lock, three cases. A side that settings pinned is unpinned there. After a landing it is the machine's own
   * lock, good for the next pulls. Before any pull there is no landing to hold, so it pins whoever is in the window
   * through settings, which is exactly what picking them in "Feeling picky?" does.
   */
  const toggleLock = useCallback(
    (side: "speaker" | "show", shownKey: string | null) => {
      const list = side === "speaker" ? "speakers" : "shows";
      if (side === "speaker" ? pinnedSpeaker : pinnedShow) unpin(list);
      else if (!pull) {
        if (shownKey) setFilter({ ...filter, [list]: [shownKey] });
      } else setLock(lock === side ? null : side);
    },
    [filter, lock, pinnedShow, pinnedSpeaker, pull, setFilter, setLock, unpin]
  );

  // What the fan is saying on the say-why screen. It lives here, not in the
  // panel, because the one button (down here) is what sends it.
  const [draft, setDraft] = useState<VoiceDraft>(EMPTY_DRAFT);
  const pullIdForDraft = pull?.id ?? 0;
  useEffect(() => setDraft(EMPTY_DRAFT), [pullIdForDraft]);
  const hasSomething = draft.comment.trim().length > 0 || draft.recording !== null;

  // The pledge in the making. Like the draft, it lives here because the one button that sends it is down here.
  const flowLanding = pull?.landing ?? null;
  const causes = useMemo(() => (flowLanding ? causesFor(flowLanding) : []), [flowLanding]);
  const [pledgeAmount, setPledgeAmount] = useState<number | null>(DEFAULT_PLEDGE);
  const [causeSlug, setCauseSlug] = useState("");
  useEffect(() => {
    setPledgeAmount(DEFAULT_PLEDGE);
    setCauseSlug("");
  }, [pullIdForDraft]);
  const chosenCause = causes.find((c) => c.slug === causeSlug) ?? causes[0] ?? null;
  const currentVote = votes[votes.length - 1] ?? null;

  // The real room for the pairing being backed: who is in, what they wrote, how many.
  const room = useSpinRoom(currentVote?.landing ?? null);
  // How many were in BEFORE this fan: once their own vote saves, the refetched room counts them too.
  const fansBeforeRef = useRef(0);

  // The share card starts drawing the moment the room is known, so it is waiting when the share screen opens.
  useEffect(() => {
    if (!currentVote || !room || (phase !== "voice" && phase !== "yes")) return;
    prewarmShareCard(currentVote.landing, fansBeforeRef.current + 1).catch(() => {
      /* the share screen draws it again */
    });
  }, [currentVote, phase, room]);

  // After a vote: pairings close to it, leaning on what the fan has shown they like.
  const suggestions = useMemo(
    () =>
      phase === "summary" && currentVote
        ? moreLikeThis(currentVote.landing, landings, taste, 3, new Set(votes.map((v) => v.landing.id).concat(Array.from(passed))))
        : [],
    [currentVote, landings, passed, phase, taste, votes]
  );
  /** Vote now on a suggestion: a yes straight away, like VOTE NOW (confetti, then say-why); Back returns here. */
  const onSuggestion = useCallback(
    (l: SpinLanding) => {
      sound.unlock();
      sound.press();
      pullTrigger.current = "suggestion";
      voteFor(l);
    },
    [voteFor]
  );

  // The share screen owns the message and the share itself; the big button down here just asks it to post.
  const shareRef = useRef<((platform: SharePlatform) => void) | null>(null);
  const bindShare = useCallback((fn: ((platform: SharePlatform) => void) | null) => {
    shareRef.current = fn;
  }, []);

  // A word at the top of the screen for things that have nowhere to go yet.
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  // A yes is a real vote: sign-in when needed, the resume after X/Google, and the write itself.
  // An Uncharted pairing (a lock, VOTE NOW on one, a pick from dLogos) resumes after X or Google too, not just a card.
  const resolveLanding = useCallback((id: string) => resolveLandingId(id, landings, reelSpeakers, reelShows), [landings, reelSpeakers, reelShows]);
  const voting = useSpinVoting({ phase, votes, resolve: resolveLanding, ready, back, voteFor, say: setToast });
  const savedHere = currentVote ? voting.saved[currentVote.landing.id] : undefined;
  const fansBefore = Math.max(0, (room?.count ?? currentVote?.landing.card.existing?.votes ?? 0) - (savedHere === "saved" || savedHere === "already" ? 1 : 0));
  fansBeforeRef.current = fansBefore;
  const router = useRouter();
  const openNomination = useCallback(
    (landing: SpinLanding) => {
      const href = nominationHref(landing);
      if (href) void router.push(href);
    },
    [router]
  );

  const [muted, setMutedState] = useState(false);
  useEffect(() => {
    const m = sound.readMuted();
    setMutedState(m);
    sound.setMuted(m);
  }, []);
  const toggleMute = useCallback(() => {
    setMutedState((m) => {
      sound.setMuted(!m);
      return !m;
    });
  }, []);

  useBeatFeedback({ phase, pull, reducedMotion, shake });

  const onSpin = useCallback(() => {
    sound.unlock();
    sound.press();
    spin();
  }, [spin]);
  const onNo = useCallback(() => {
    if (phase === "reveal" && pull) {
      rememberPass(pull.landing.id);
      const l = pull.landing;
      captureEvent(ANALYTICS_EVENTS.spin.pass, { landing_id: l.id, verdict: l.card.verdict, lane: l.card.lane ?? null, origin: l.card.origin ?? null });
      pullTrigger.current = "pass";
    }
    sound.unlock();
    sound.whoosh();
    no();
  }, [no, phase, pull, rememberPass]);
  const onSubmit = useCallback(() => submit(draft), [draft, submit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || settingsOpen || revealShare) return;
      // The say-why field owns the keyboard while someone is typing in it.
      if ((e.target as HTMLElement | null)?.closest("input, textarea, [contenteditable='true']")) return;
      if ((e.key === " " || e.key === "Enter") && (phase === "idle" || phase === "summary") && ready) {
        e.preventDefault();
        onSpin();
      } else if (phase === "reveal" && e.key === "ArrowLeft") {
        e.preventDefault();
        onNo();
      } else if (phase === "reveal" && e.key === "ArrowRight") {
        e.preventDefault();
        yes();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNo, onSpin, phase, ready, revealShare, settingsOpen, yes]);

  useEffect(() => {
    setShareLanding(null);
  }, [phase]);

  const landing = pull?.landing ?? null;
  const inFlight = phase === "spinning" || phase === "leftLocked" || phase === "locked" || phase === "stamp";
  const labels = landing ? ctaLabels(landing.id) : null;
  /** The round SPIN button only exists when it can be pressed: at rest and on the summary. */
  const spinLive = phase === "idle" || phase === "summary";
  const sharedAlready = (currentVote?.shared.length ?? 0) > 0;
  /** The big button and its skip, for whichever step after a yes is on screen. */
  const step =
    phase === "voice" && labels
      ? { key: "submit", label: labels.submit, disabled: !hasSomething, onPrimary: onSubmit, skipLabel: "Skip" }
      : phase === "pledge" && landing && chosenCause
        ? {
            key: "pledge",
            label: pledgeAmount ? pledgeLabel(landing.id, pledgeAmount) : "Pick an amount",
            disabled: !pledgeAmount,
            onPrimary: () => pledgeAmount && pledge({ amount: pledgeAmount, causeSlug: chosenCause.slug }),
            skipLabel: "Skip for now",
          }
        : phase === "share"
          ? { key: "share", label: "Share on X", disabled: false, onPrimary: () => shareRef.current?.("x"), skipLabel: sharedAlready ? "Done" : "Skip" }
          : null;

  return (
    // `dark` is set here, not read from the app theme: the arena is always dark, and
    // design-system atoms (the arrow) pick their tones off that class.
    <div className={`dark ${s.arena} ${inFlight ? s.hot : ""}`} data-spin-phase={phase} data-spin-landing={landing?.id ?? ""}>
      <div className={s.glowLeft} aria-hidden />
      <div className={s.glowRight} aria-hidden />

      <header className="relative z-20 flex h-14 items-center justify-between px-5">
        <Link href="/" className="text-[15px] font-semibold tracking-tight text-white/80 hover:text-white">
          dLogos <span className="text-white/40">Spin</span>
        </Link>
        {/* The way out: back to the screen the fan came from (the home page when this tab has none). */}
        <button
          type="button"
          onClick={() => void router.push(lastScreenBefore("/spin"))}
          aria-label="Close Spin and go back"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-white/70 transition hover:border-white/40 hover:text-white"
          data-spin-exit
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </header>

      {/* Sound sits in the bottom corner, clear of the button zone. Bottom-right wherever the zone (max 560px) leaves
          a margin for it; on a phone the zone runs edge to edge and its Skip link sits on the right, so it takes the
          left corner, where Back ends well short of it. */}
      <button
        type="button"
        onClick={toggleMute}
        aria-pressed={muted}
        aria-label={muted ? "Turn sound on" : "Turn sound off"}
        className="fixed bottom-[calc(env(safe-area-inset-bottom)+20px)] left-5 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#0b0814]/60 text-white/70 backdrop-blur transition hover:border-white/40 hover:text-white md:left-auto md:right-5"
        data-spin-sound
      >
        {muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
      </button>

      <div
        className="relative z-10 grid h-[calc(100dvh-3.5rem)] grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] transition-[padding] duration-200"
        style={keyboardInset ? { paddingBottom: keyboardInset } : undefined}
      >
        <div className="relative min-h-0">
        <AnimatePresence mode="wait" initial={false}>
          {phase === "voice" && landing && labels ? (
            <VoicePanel key={`voice-${pull?.id}`} landing={landing} draft={draft} onDraft={setDraft} loaded={loaded} compact={keyboardInset > 0} room={room} />
          ) : phase === "pledge" && landing && chosenCause ? (
            <PledgePanel
              key={`pledge-${pull?.id}`}
              landing={landing}
              loaded={loaded}
              causes={causes}
              amount={pledgeAmount}
              onAmount={setPledgeAmount}
              causeSlug={chosenCause.slug}
              onCause={setCauseSlug}
              compact={keyboardInset > 0}
            />
          ) : phase === "share" && currentVote ? (
            <SharePanel
              key={`share-${pull?.id}`}
              vote={currentVote}
              fans={fansBefore + 1}
              loaded={loaded}
              bind={bindShare}
              onShared={markShared}
            />
          ) : phase === "summary" ? (
            <SummaryPanel
              key="summary"
              votes={votes}
              loaded={loaded}
              onOpen={(vote) => openNomination(vote.landing)}
              suggestions={suggestions}
              onSuggestion={onSuggestion}
              saved={voting.saved}
              onRetry={voting.retry}
            />
          ) : (
            <motion.main
              key="machine"
              // At rest VOTE NOW sits on the Lock line and SPIN's pulse ring reaches ~40px above SPIN, so the home screen
              // keeps a real gap under the pair at every height. Mid-pull the pair can sit lower.
              className={`relative z-10 grid h-full justify-items-center ${
                atHome
                  ? "grid-rows-[minmax(0,1fr)_auto_minmax(44px,0.34fr)] sm:grid-rows-[minmax(0,1fr)_auto_minmax(56px,0.55fr)]"
                  : "grid-rows-[minmax(0,1fr)_auto_minmax(0,0.34fr)] sm:grid-rows-[minmax(0,1fr)_auto_minmax(0,0.1fr)] [@media(max-height:720px)]:grid-rows-[minmax(0,1fr)_auto_minmax(0,0.06fr)]"
              }`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
            >
              {/* The big bold language, on top. */}
              <FitBox className="relative flex w-full max-w-[760px] flex-col items-center justify-end overflow-hidden px-5 pb-[clamp(10px,2.4dvh,28px)] text-center">
                <AnimatePresence mode="wait">
                  {!pull && (
                    <motion.div key="attract" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
                      <h1 className="text-[min(clamp(36px,9.4vw,76px),8dvh)] font-semibold leading-[0.98] tracking-[-0.025em]">
                        <RotatingLine lines={HOME_TITLES} className="justify-items-center" every={3200} still={reducedMotion} />
                      </h1>
                      <div className="mt-3 text-[clamp(15px,1.5vw,18px)] text-white/55">
                        {!ready ? (
                          <p>Loading the arena</p>
                        ) : filterPool ? (
                          <p>{`Your picks: ${filterPool.speakers.length} ${filterPool.speakers.length === 1 ? "person" : "people"}, ${filterPool.shows.length} ${filterPool.shows.length === 1 ? "show" : "shows"}.`}</p>
                        ) : (
                          <RotatingLine lines={HOME_SUBS} className="justify-items-center" every={2700} still={reducedMotion} />
                        )}
                      </div>
                    </motion.div>
                  )}
                  {pull && (phase === "spinning" || phase === "leftLocked") && <Hype key={`hype-${pull.id}`} still={reducedMotion} />}
                  {landing && phase === "reveal" && <RevealCard key={`reveal-${pull?.id}`} landing={landing} onShare={() => {
                    setShareLanding(landing);
                    captureEvent(ANALYTICS_EVENTS.spin.shareOpen, { from: "reveal", landing_id: landing.id, verdict: landing.card.verdict });
                  }} />}
                  {landing && labels && phase === "yes" && <Cheer key={`cheer-${pull?.id}`} cheer={labels.cheer} fact={yesLine(fansBefore)} />}
                  {landing && phase === "pledged" && currentVote?.pledge && (
                    <Cheer
                      key={`pledged-${pull?.id}`}
                      cheer={pledgedCheer(landing.id)}
                      fact={`${formatUsd(currentVote.pledge.amount)} to ${causeBySlug(currentVote.pledge.causeSlug)?.name ?? "the cause"} if it happens.`}
                    />
                  )}
                  {landing && phase === "idle" && (
                    <motion.h2
                      key={`next-${pull?.id}`}
                      className="text-[min(clamp(36px,9.4vw,76px),8dvh)] font-semibold leading-[0.98] tracking-[-0.025em]"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.2 }}
                    >
                      Who&rsquo;s next?
                    </motion.h2>
                  )}
                </AnimatePresence>
              </FitBox>

              {/* The two windows, in the middle of the screen, close together. */}
              <motion.div animate={shake} className="relative flex w-full items-start justify-center gap-[clamp(6px,2.4vw,40px)]">
                <FlickerReel
                  speakers={reelSpeakers}
                  pull={pull}
                  phase={phase}
                  loaded={loaded}
                  failed={failed}
                  reducedMotion={reducedMotion}
                  onTick={() => sound.tick("left")}
                  lockOn={lock === "speaker" || Boolean(pinnedSpeaker)}
                  onToggleLock={(key) => toggleLock("speaker", key)}
                  pinnedKey={pinnedSpeaker?.key ?? null}
                  restKey={homeSpeaker?.key ?? null}
                />
                {/* The centre column is built like a reel column (window, name, Lock row), so VOTE NOW lands on the
                    same line as the two Lock buttons, right between them. */}
                <div className="relative z-10 flex flex-col items-center gap-3">
                  <div className="flex h-[var(--win)] items-center">
                    <div className="origin-center scale-[1.15] sm:scale-[1.7]">
                      <BlinkerArrow size="lg" duration={inFlight ? 900 : 4200} />
                    </div>
                  </div>
                  <div className="h-[2.5em] text-[clamp(15px,2vw,24px)]" aria-hidden />
                  <div className="flex h-9 w-0 items-center justify-center">
                    {atHome && ready && homeSpeaker && homeShow && (
                      <motion.button
                        type="button"
                        onClick={onVoteNow}
                        className={s.voteButton}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.15, duration: 0.25 }}
                        aria-label={`Vote now for ${homeSpeaker.name} on ${homeShow.name}`}
                        data-spin-action="vote-now"
                      >
                        VOTE NOW
                      </motion.button>
                    )}
                  </div>
                </div>
                <DrumReel
                  shows={reelShows}
                  pull={pull}
                  phase={phase}
                  loaded={loaded}
                  failed={failed}
                  reducedMotion={reducedMotion}
                  onTick={() => sound.tick("right")}
                  lockOn={lock === "show" || Boolean(pinnedShow)}
                  onToggleLock={(key) => toggleLock("show", key)}
                  pinnedKey={pinnedShow?.key ?? null}
                  restKey={homeShow?.key ?? null}
                />
              </motion.div>

              {/* Breathing room under the pair, so the images sit in the middle of the screen. */}
              <div aria-hidden />
            </motion.main>
          )}
        </AnimatePresence>
        </div>

        {/*
          THE button. One zone, one place, on every screen: SPIN, then the two
          verdicts, then the send button (with Skip and Spin again under it) on the say-why screen. It
          never moves; a phone keyboard opening under it shortens the whole column,
          so the button rides up with the screen it belongs to.
        */}
        <div
          className="relative z-20 mx-auto h-[146px] w-full max-w-[560px]"
          data-spin-button-zone
        >
          {/* All three states share one spot and swap at once. A leaving one stops taking input immediately,
              or it would eat the tap meant for the one arriving on top of it. */}
          <AnimatePresence initial={false}>
            {phase === "reveal" && labels ? (
              <motion.div
                key="verdict"
                className="absolute inset-x-5 top-0 grid grid-cols-[1fr_1.5fr] gap-3 pt-3"
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24, pointerEvents: "none", transition: { duration: 0.12 } }}
                transition={{ type: "spring", stiffness: 520, damping: 30 }}
              >
                <button type="button" onClick={onNo} className={`${s.verdictButton} ${s.noButton}`} data-spin-action="no">
                  {labels.no}
                </button>
                <button type="button" onClick={yes} className={`${s.verdictButton} ${s.yesButton}`} data-spin-action="yes">
                  {labels.yes}
                </button>
              </motion.div>
            ) : step ? (
              // Every step after a yes wears the same zone: one big arcade button, and under it the way back into
              // the machine and the way past this step.
              <motion.div
                key={step.key}
                className="absolute inset-x-5 top-0 pt-3"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6, pointerEvents: "none", transition: { duration: 0.12 } }}
                transition={{ type: "spring", stiffness: 520, damping: 26 }}
              >
                <button type="button" onClick={step.onPrimary} disabled={step.disabled} className={`${s.verdictButton} ${s.yesButton} w-full`} data-spin-action={step.key}>
                  {step.label}
                </button>
                {/* Spin again dead centre; Back and Skip either side of it, the same distance away. */}
                <div className="mt-[18px] grid h-9 grid-cols-[1fr_auto_1fr] items-center gap-5">
                  <button
                    type="button"
                    onClick={back}
                    className="flex h-9 items-center gap-0.5 justify-self-end pr-1 text-[15px] font-medium text-white/45 transition hover:text-white/80"
                    data-spin-action="back"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={onSpin}
                    className="h-9 rounded-full border border-white/20 px-4 text-[14px] font-semibold text-white/80 transition hover:border-white/50 hover:text-white"
                    data-spin-action="spin"
                  >
                    Spin again
                  </button>
                  <button type="button" onClick={skip} className="h-9 justify-self-start pl-1 text-[15px] font-medium text-white/45 transition hover:text-white/80" data-spin-action="skip">
                    {step.skipLabel}
                  </button>
                </div>
              </motion.div>
            ) : spinLive || !ready ? (
              // While the reels run (and through the short celebration beats) there is nothing to press, so the zone
              // is empty rather than holding a dead button. The button POPS back the moment it can be used.
              <motion.div
                key="spin"
                className="absolute inset-x-0 top-0 flex flex-col items-center"
                // Rises in from the bottom the way the verdict buttons do, with a little extra bounce on landing.
                initial={{ opacity: 0, y: 70 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 30, pointerEvents: "none", transition: { duration: 0.12 } }}
                transition={{ type: "spring", stiffness: 520, damping: 22 }}
              >
                <button
                  type="button"
                  onClick={onSpin}
                  disabled={!spinLive || !ready}
                  className={`${s.spinButton} ${spinLive && ready ? s.spinPulse : ""} ${pull ? s.spinAgain : ""}`}
                  data-spin-action="spin"
                >
                  {!ready ? (
                    `${Math.round(progress * 100)}%`
                  ) : pull ? (
                    <>
                      <span className="block">SPIN</span>
                      <span className="block">AGAIN</span>
                    </>
                  ) : (
                    "SPIN"
                  )}
                </button>
                {/* Share mirrors Settings on the other side of SPIN: the pair on screen, ready to post. */}
                {phase === "idle" && (
                  <button
                    type="button"
                    onClick={onShareAtRest}
                    aria-label="Share this pairing"
                    className="absolute right-[calc(50%+98px)] top-[36px] flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white/70 transition hover:-rotate-12 hover:scale-110 hover:border-white/40 hover:text-white"
                    data-spin-share-open
                  >
                    <Share2 className="h-[18px] w-[18px]" aria-hidden />
                  </button>
                )}
                {/* Settings ride beside SPIN, clear of its pulse ring, whenever the machine is at rest. */}
                {phase === "idle" && (
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    aria-label={isFilterActive(filter) ? "Settings, your picks are on" : "Settings"}
                    className="absolute left-[calc(50%+98px)] top-[36px] flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white/70 transition hover:rotate-45 hover:border-white/40 hover:text-white"
                    data-spin-settings-open
                  >
                    <Settings className="h-[18px] w-[18px]" aria-hidden />
                    {isFilterActive(filter) && <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-[#ffcc5f] ring-2 ring-[#0b0814]" aria-hidden />}
                  </button>
                )}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {/* The verdict word, across everything. */}
      <Stamp landing={phase === "stamp" ? landing : null} pullId={pull?.id ?? 0} />

      <AnimatePresence>
        {shareLanding && <RevealShareSheet key={`share-${shareLanding.id}`} landing={shareLanding} loaded={loaded} onClose={() => setShareLanding(null)} />}
      </AnimatePresence>

      {(phase === "voice" || phase === "yes" || phase === "pledged" || phase === "summary") && pull && !reducedMotion && (
        <Burst key={`burst-${phase}-${pull.id}`} />
      )}

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            role="status"
            className="pointer-events-none fixed inset-x-0 top-16 z-[60] flex justify-center px-5"
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ type: "spring", stiffness: 480, damping: 30 }}
            data-spin-toast
          >
            <span className="rounded-full border border-white/15 bg-[#17122a]/95 px-4 py-2.5 text-[14px] font-semibold text-white shadow-[0_18px_50px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl">{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <SpinSettings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        filter={filter}
        onChange={setFilter}
        speakers={reelSpeakers}
        shows={reelShows}
        loaded={loaded}
        reducedMotion={reducedMotion}
        onAdopt={adopt}
        onPick={() => {
          sound.unlock();
          sound.tick("right");
        }}
      />

      <SpinAdminPanel visible={atHome} onGenerated={generated.reload} />

      {/*
       * Sign-in, asked for at the first yes and only when there is no identity. Once they are in it steps aside and
       * they are already on say-why; closing it takes the yes back. X and Google leave the page, so the pairing is
       * written down first and /spin reopens say-why for it on the way back.
       */}
      <AuthenticationDialog
        open={voting.authOpen}
        title="Sign in to count your vote"
        description="Sign in and we'll record it, then you can share why."
        allowEditEmail
        selectedSpeaker={currentVote ? voteTarget(currentVote.landing)?.speaker ?? null : null}
        selectedPodcast={currentVote ? voteTarget(currentVote.landing)?.podcast ?? null : null}
        onBeforeOAuthRedirect={voting.onBeforeOAuthRedirect}
        onOAuthRedirectFailed={voting.onOAuthRedirectFailed}
        onOpenChange={voting.onAuthOpenChange}
        onComplete={() => {
          /* The hook watches for the identity itself and steps the dialog aside. */
        }}
      />
    </div>
  );
}

function uniqueBy<T extends { key: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(item.key) ? false : (seen.add(item.key), true)));
}
