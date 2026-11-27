"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from "framer-motion";
import { ArrowUpRight, Share2, Volume2, VolumeX } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { SignInDialog } from "@/app/_shared/auth/SignInDialog";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useSeenOnce } from "@/hooks/useSeenOnce";
import { captureEvent } from "@/utils/analytics";
import { isUserSignedIn } from "@/utils/userStorage";
import { nominationHref } from "@/lib/spin/flowCopy";
import { DrumReel, FlickerReel } from "./Reels";
import { RevealShareSheet } from "./RevealShareSheet";
import { buildScopedPool, makeScopedPicker, restLandings, type SpinScopeData } from "@/lib/spin/scopeLogic";
import { useRouter } from "next/navigation";
import * as sound from "@/lib/spin/sound";
import { Burst, Cheer, Hype, RevealCard, Stamp } from "./SpinParts";
import { EMPTY_FILTER, ctaLabels, formatCount, yesLine } from "@/lib/spin/spinLogic";
import { searchWithFilter } from "@/lib/spin/spinUrl";
import s from "./spin.module.css";
import { useBeatFeedback } from "./useBeatFeedback";
import { usePreload } from "./usePreload";
import { useSettledAndIdle } from "@/app/_shared/islands/warmImages";
import { useSpinMachine } from "./useSpinMachine";
import { useSpinRoom, useSpinVoting } from "./useSpinVoting";
import type { SpinLanding, SpinShow, SpinSpeaker } from "@/lib/spin/types";

/** Where a page's own Spin lives, on its analytics and its votes' surface ("podcast_page_spin"). */
export type SpinMiniSurface = "podcast_page" | "speaker_page";

interface SpinMiniProps {
  /** The side the page is about: it is locked; the other side spins. */
  lock: "show" | "speaker";
  /** The page's own Spin pool, read on the server (`loadSpinScope`). Null when that read failed. */
  scope: SpinScopeData | null;
  /** That side as the page already knows it, painted in its window before the pool arrives. */
  pinned: { name: string; imageUrl: string | null };
  surface: SpinMiniSurface;
  /** The big line at rest ("Who should Joe Rogan talk to next?"). */
  title: string;
  /** The line under it. */
  subtitle: string;
  className?: string;
}

/** A vote is counted on screen at once and sent this long after, unless the fan adds why, shares, or spins on. */
const SEND_AFTER_MS = 5000;
/** At rest the spinning window shows the page's biggest real nominations in turn, slowly enough to read. */
const REST_EVERY_MS = 2600;
/** Faces warmed before SPIN goes live, so the first pull cuts through faces rather than initials. */
const READY_AFTER = 10;
const EMPTY: SpinLanding[] = [];
const noopSubscribe = () => () => undefined;

/**
 * A page's own Spin: the page's show (or person) sits locked in its window and the other window spins. It lands on
 * the page's real nominations first, then Spin's researched pairings, then new ones (scopeLogic.ts), and a yes is a
 * real vote through the site's one vote path. The same reels, reveal card, stamp and confetti as /spin, in a box.
 *
 * A vote is staged like Swipe's: sent five seconds after the yes, or at once on Share or the next spin, so a fan
 * who votes and scrolls on still counts, and one who wants to add why can.
 */
export function SpinMini({ lock, scope, pinned, surface, title, subtitle, className = "" }: SpinMiniProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const router = useRouter();
  const pool = useMemo(() => (scope ? buildScopedPool(scope) : null), [scope]);

  // The side the page is about, as the page knows it: in its window from the first paint.
  const placeholder = useMemo(() => pinnedPlaceholder(lock, pinned), [lock, pinned]);
  const pinnedSpeaker: SpinSpeaker | null = pool?.pinnedSpeaker ?? (lock === "speaker" ? (placeholder as SpinSpeaker) : null);
  const pinnedShow: SpinShow | null = pool?.pinnedShow ?? (lock === "show" ? (placeholder as SpinShow) : null);

  const rest = useMemo(() => (pool ? restLandings(pool) : EMPTY), [pool]);
  const reelSpeakers = useMemo(() => uniqueBy(pool ? pool.landings.map((l) => l.speaker) : pinnedSpeaker ? [pinnedSpeaker] : []), [pinnedSpeaker, pool]);
  const reelShows = useMemo(() => uniqueBy(pool ? pool.landings.map((l) => l.show) : pinnedShow ? [pinnedShow] : []), [pinnedShow, pool]);

  // Warm only the faces that gate the first spin: the locked face, the rest pairs, then the spinning side up to
  // READY_AFTER. Once the section has held the screen a moment and the browser is idle (the `/_next/image` rate limit).
  const urls = useMemo(() => {
    const side = (l: SpinLanding) => (lock === "show" ? l.speaker.imageUrl : l.show.imageUrl);
    const lead = [pinned.imageUrl ?? "", ...rest.map(side)];
    const more = pool ? pool.landings.map(side) : [];
    return Array.from(new Set([...lead, ...more].filter(Boolean))).slice(0, READY_AFTER);
  }, [lock, pinned.imageUrl, pool, rest]);
  const root = useRef<HTMLDivElement | null>(null);
  const preload = usePreload(urls, READY_AFTER, useSettledAndIdle(root));
  const ready = Boolean(pool) && preload.ready;

  // Only faces that have arrived ride the reels, so a cut never shows initials; the landing is warmed on its own.
  const reelKeys = useMemo(() => {
    if (!pool) return undefined;
    const pinnedKey = pool.pinnedSpeaker?.key ?? pool.pinnedShow?.key ?? "";
    const spinning = lock === "show" ? reelSpeakers.filter((x) => preload.loaded.has(x.imageUrl)) : reelShows.filter((x) => preload.loaded.has(x.imageUrl));
    if (spinning.length < 4) return undefined;
    const keys = spinning.map((x) => x.key);
    return lock === "show" ? { speakers: keys, shows: [pinnedKey] } : { speakers: [pinnedKey], shows: keys };
  }, [lock, pool, preload.loaded, reelShows, reelSpeakers]);

  const picker = useMemo(() => (pool ? makeScopedPicker(pool) : undefined), [pool]);
  const { phase, pull, votes, spin, yes, no, voteFor, submit, skip, back } = useSpinMachine(pool?.landings ?? EMPTY, {
    reducedMotion,
    held: lock,
    pick: picker,
    reelKeys,
  });

  // The landing's two faces jump the queue: the reels run long enough to fetch them.
  const focus = usePreload(useMemo(() => (pull ? [pull.landing.speaker.imageUrl, pull.landing.show.imageUrl] : []), [pull]));
  const loaded = useMemo(() => new Set(Array.from(preload.loaded).concat(Array.from(focus.loaded))), [focus.loaded, preload.loaded]);
  const failed = useMemo(() => new Set(Array.from(preload.failed).concat(Array.from(focus.failed)).filter((u) => !focus.loaded.has(u))), [focus.failed, focus.loaded, preload.failed]);

  // At rest the spinning window shows the page's biggest nominations in turn. VOTE NOW backs whichever is showing.
  const [restIndex, setRestIndex] = useState(0);
  const atRest = phase === "idle" && !pull;
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!atRest || !visible || reducedMotion || rest.length < 2) return undefined;
    const t = setInterval(() => setRestIndex((i) => (i + 1) % rest.length), REST_EVERY_MS);
    return () => clearInterval(t);
  }, [atRest, reducedMotion, rest.length, visible]);
  const restPair = rest[restIndex % Math.max(1, rest.length)] ?? null;

  // A word inside the machine, for things the fan should know about their vote.
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const resolve = useCallback((id: string) => pool?.landings.find((l) => l.id === id) ?? null, [pool]);
  const voting = useSpinVoting({ phase, votes, resolve, ready, back, voteFor, say: setToast, surface: `${surface}_spin` });
  const currentVote = votes[votes.length - 1] ?? null;
  const room = useSpinRoom(currentVote?.landing ?? null);
  const savedHere = currentVote ? voting.saved[currentVote.landing.id] : undefined;
  const fansBefore = Math.max(0, (room?.count ?? currentVote?.landing.card.existing?.votes ?? 0) - (savedHere === "saved" || savedHere === "already" ? 1 : 0));

  const [shareLanding, setShareLanding] = useState<SpinLanding | null>(null);
  const [whyOpen, setWhyOpen] = useState(false);
  const [why, setWhy] = useState("");
  // Each pull starts with the why closed and empty.
  const [whyFor, setWhyFor] = useState(pull?.id);
  if (whyFor !== pull?.id) {
    setWhyFor(pull?.id);
    setWhyOpen(false);
    setWhy("");
  }

  // The staged vote goes out on its own after SEND_AFTER_MS, unless the fan is signing in, writing why or sharing.
  const holding = voting.authOpen || whyOpen || shareLanding !== null;
  const counting = phase === "voice" && !holding;
  // Each countdown is its own run of the bar, so it never changes speed mid-run and a new one starts it over.
  const [countdown, setCountdown] = useState({ counting: false, run: 0 });
  if (countdown.counting !== counting) setCountdown({ counting, run: counting ? countdown.run + 1 : countdown.run });
  const sendRun = counting ? countdown.run : null;
  useEffect(() => {
    if (!counting) return undefined;
    const t = setTimeout(() => skip(), SEND_AFTER_MS);
    return () => clearTimeout(t);
  }, [counting, skip]);
  // A hidden tab may never come back: a staged vote goes out now.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && phase === "voice" && isUserSignedIn() && !whyOpen) skip();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [phase, skip, whyOpen]);

  const shake = useAnimationControls();
  useBeatFeedback({ phase, pull, reducedMotion, shake });
  const [muted, setMutedState] = useState(false);
  // The saved choice is read on the first render in the browser, so the server and the first paint agree.
  const inBrowser = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [mutedRead, setMutedRead] = useState(false);
  if (inBrowser && !mutedRead) {
    setMutedRead(true);
    setMutedState(sound.readMuted());
  }
  const toggleMute = useCallback(() => {
    setMutedState((m) => {
      sound.setMuted(!m);
      return !m;
    });
  }, []);

  // Analytics: seen (not mounted), every pull, every pass, every share opened. The vote is the vote path's own event.
  useSeenOnce(root, () => captureEvent(ANALYTICS_EVENTS.spin.pageView, { signed_in: isUserSignedIn(), variant: "embed", surface }));
  const pullTrigger = useRef<"spin" | "pass" | "vote_now">("spin");
  const captured = useRef(0);
  useEffect(() => {
    if (!pull || captured.current === pull.id) return;
    captured.current = pull.id;
    const l = pull.landing;
    const trigger = pull.source === "vote" && pullTrigger.current === "spin" ? "resume" : pullTrigger.current;
    captureEvent(ANALYTICS_EVENTS.spin.pull, {
      trigger,
      landing_id: l.id,
      verdict: l.card.verdict,
      origin: l.card.origin ?? null,
      tier: pool?.tier.get(l.id) ?? null,
      held: pull.held,
      surface,
    });
    pullTrigger.current = "spin";
  }, [pool, pull, surface]);

  const onSpin = useCallback(() => {
    if (!ready) return;
    sound.unlock();
    sound.press();
    setWhyOpen(false);
    spin();
  }, [ready, spin]);
  const onVoteNow = useCallback(() => {
    if (!restPair) return;
    sound.unlock();
    sound.press();
    pullTrigger.current = "vote_now";
    voteFor(restPair);
  }, [restPair, voteFor]);
  const onNo = useCallback(() => {
    if (phase === "reveal" && pull) {
      const l = pull.landing;
      captureEvent(ANALYTICS_EVENTS.spin.pass, { landing_id: l.id, verdict: l.card.verdict, origin: l.card.origin ?? null, surface });
      pullTrigger.current = "pass";
    }
    sound.unlock();
    sound.whoosh();
    no();
  }, [no, phase, pull, surface]);
  const openShare = useCallback(
    (landing: SpinLanding, from: "reveal" | "vote" | "counted") => {
      // A vote still waiting goes out first: a post about it should not outrun it.
      if (phase === "voice") skip();
      setShareLanding(landing);
      captureEvent(ANALYTICS_EVENTS.spin.shareOpen, { from, landing_id: landing.id, verdict: landing.card.verdict, surface });
    },
    [phase, skip, surface]
  );
  const sendWhy = useCallback(() => {
    if (!why.trim()) return;
    setWhyOpen(false);
    submit({ comment: why, recording: null });
  }, [submit, why]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || shareLanding) return;
      if ((e.target as HTMLElement).closest("input, textarea, button, a")) return;
      if ((e.key === " " || e.key === "Enter") && (atRest || phase === "share")) {
        e.preventDefault();
        onSpin();
      } else if (phase === "reveal" && e.key === "ArrowLeft") {
        e.preventDefault();
        onNo();
      } else if (phase === "reveal" && e.key === "ArrowRight") {
        e.preventDefault();
        yes();
      }
    },
    [atRest, onNo, onSpin, phase, shareLanding, yes]
  );

  const landing = pull?.landing ?? null;
  const labels = landing ? ctaLabels(landing.id) : null;
  const inFlight = phase === "spinning" || phase === "leftLocked" || phase === "locked" || phase === "stamp";
  const pinnedKey = pinnedSpeaker?.key ?? pinnedShow?.key ?? null;
  // "Full Spin" keeps the page's side locked: /spin reads it from the link (spinUrl.ts) by its dLogos slug, which
  // /spin points at its own pool when it has them. Until the pool arrives the slug is unknown, so it is plain /spin.
  const pinnedSlug = (lock === "speaker" ? pool?.pinnedSpeaker?.dlogosSlug : pool?.pinnedShow?.dlogosSlug) ?? null;
  const fullSpinHref = pinnedSlug
    ? `/spin${searchWithFilter("", { ...EMPTY_FILTER, [lock === "speaker" ? "speakers" : "shows"]: [pinnedSlug] })}`
    : "/spin";
  const restKey = restPair ? (lock === "show" ? restPair.speaker.key : restPair.show.key) : null;
  const href = currentVote ? nominationHref(currentVote.landing) : null;

  return (
    <div
      ref={root}
      className={`${s.mini} ${inFlight ? s.hot : ""} ${className}`}
      data-spin-mini={surface}
      data-spin-phase={phase}
      data-spin-landing={landing?.id ?? ""}
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label={`${title} Spin: space spins, arrow keys answer.`}
    >
      {/* No `dark` of its own (unlike /spin's arena): the machine and the atoms in it take the page's theme. */}
      <div>
        <div className={s.glowLeft} aria-hidden />
        <div className={s.glowRight} aria-hidden />

        <div className="relative z-10 px-5 pb-6 pt-4 sm:px-8 sm:pb-7">
          <div className="flex h-10 items-center justify-end gap-3 sm:h-8">
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-pressed={muted}
                aria-label={muted ? "Turn sound on" : "Turn sound off"}
                className="flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition sm:h-8 sm:w-8 hover:bg-gray-100 hover:text-gray-900 dark:text-white/55 dark:hover:bg-white/10 dark:hover:text-white"
                data-spin-sound
              >
                {muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
              </button>
              <SiteLink
                href={fullSpinHref}
                className="flex h-10 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-gray-500 transition sm:h-8 hover:bg-gray-100 hover:text-gray-900 dark:text-white/55 dark:hover:bg-white/10 dark:hover:text-white"
                data-spin-open-full
              >
                Full Spin
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              </SiteLink>
            </div>
          </div>

          {/* Stacked on a phone; reels beside the words from md; and on a wide page the actions get a column of
              their own, so the whole machine, SPIN included, fits in one short slab. */}
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)] items-center gap-5 md:grid-cols-[auto_minmax(0,1fr)] md:gap-10 xl:grid-cols-[auto_minmax(0,1fr)_minmax(196px,220px)] xl:gap-8">
            {/* The two windows (the page's own side held: the page says which, so no lock shows), and right under them
                VOTE NOW for the pair on show. On /spin that row holds the Lock buttons. */}
            <div className="flex flex-col items-center">
              <motion.div animate={shake} className="relative flex items-start justify-center gap-[clamp(8px,2vw,24px)]">
                {pool ? (
                  <FlickerReel
                    speakers={reelSpeakers}
                    pull={pull}
                    phase={phase}
                    loaded={loaded}
                    failed={failed}
                    reducedMotion={reducedMotion}
                    onTick={() => sound.tick("left")}
                    lockOn={lock === "speaker"}
                    onToggleLock={() => undefined}
                    pinnedKey={lock === "speaker" ? pinnedKey : null}
                    restKey={lock === "show" ? restKey : pinnedKey}
                    compact
                    lockDisplay="none"
                  />
                ) : lock === "speaker" ? (
                  <FlickerReel
                    speakers={pinnedSpeaker ? [pinnedSpeaker] : []}
                    pull={null}
                    phase="idle"
                    loaded={loaded}
                    failed={failed}
                    reducedMotion={reducedMotion}
                    onTick={() => undefined}
                    lockOn
                    onToggleLock={() => undefined}
                    pinnedKey={pinnedSpeaker?.key ?? null}
                    compact
                    lockDisplay="none"
                  />
                ) : (
                  <ReelPlaceholder tone="gold" />
                )}
                <div className="relative z-10 flex h-[var(--win)] items-center">
                  <div className="origin-center scale-[0.9] sm:scale-[1.15]">
                    <BlinkerArrow size="lg" duration={inFlight ? 900 : 4200} />
                  </div>
                  <RestCount landing={atRest ? restPair : null} />
                </div>
                {pool ? (
                  <DrumReel
                    shows={reelShows}
                    pull={pull}
                    phase={phase}
                    loaded={loaded}
                    failed={failed}
                    reducedMotion={reducedMotion}
                    onTick={() => sound.tick("right")}
                    lockOn={lock === "show"}
                    onToggleLock={() => undefined}
                    pinnedKey={lock === "show" ? pinnedKey : null}
                    restKey={lock === "speaker" ? restKey : pinnedKey}
                    compact
                    lockDisplay="none"
                  />
                ) : lock === "show" ? (
                  <DrumReel
                    shows={pinnedShow ? [pinnedShow] : []}
                    pull={null}
                    phase="idle"
                    loaded={loaded}
                    failed={failed}
                    reducedMotion={reducedMotion}
                    onTick={() => undefined}
                    lockOn
                    onToggleLock={() => undefined}
                    pinnedKey={pinnedShow?.key ?? null}
                    compact
                    lockDisplay="none"
                  />
                ) : (
                  <ReelPlaceholder tone="violet" />
                )}
              </motion.div>
              <div className="mt-1 flex h-14 items-center justify-center" data-spin-vote-row>
                {atRest && ready && restPair && (
                  <motion.button
                    type="button"
                    onClick={onVoteNow}
                    className={s.voteButton}
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22 }}
                    aria-label={`Vote now for ${restPair.speaker.name} on ${restPair.show.name}`}
                    data-spin-action="vote-now"
                  >
                    VOTE NOW
                  </motion.button>
                )}
              </div>
            </div>

            {/* What the machine is saying, and where SPIN and the verdict buttons live (VOTE NOW sits under the windows). */}
            <div className="flex min-w-0 flex-col items-center text-center xl:contents">
              <div className="flex min-h-[164px] w-full min-w-0 flex-col items-center justify-center text-center xl:min-h-[196px]" aria-live="polite">
                <AnimatePresence mode="wait" initial={false}>
                  {atRest || !pull ? (
                    <motion.div key="rest" className="w-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
                      <h2 className="text-[clamp(26px,3vw,40px)] font-semibold leading-[1.02] tracking-[-0.025em] [text-wrap:balance] xl:text-[34px]">{title}</h2>
                      {subtitle && <p className="mx-auto mt-2 max-w-[40ch] text-[15px] leading-snug text-gray-600 dark:text-white/60">{subtitle}</p>}
                    </motion.div>
                  ) : (phase === "spinning" || phase === "leftLocked") && pull ? (
                    <Hype key={`hype-${pull.id}`} still={reducedMotion} compact />
                  ) : phase === "reveal" && landing ? (
                    <RevealCard key={`reveal-${pull.id}`} landing={landing} onShare={() => openShare(landing, "reveal")} compact />
                  ) : (phase === "voice" || phase === "yes") && landing && labels ? (
                    <Cheer key={`cheer-${pull.id}`} cheer={labels.cheer} fact={yesLine(fansBefore)} compact />
                  ) : phase === "share" && landing ? (
                    <Cheer key={`counted-${pull.id}`} cheer="Counted." fact={savedHere === "failed" ? "Your vote didn't save." : yesLine(fansBefore)} compact />
                  ) : (
                    <div key="hold" className="h-10" aria-hidden />
                  )}
                </AnimatePresence>
              </div>

              <div className="mt-2 flex min-h-[108px] w-full max-w-[460px] flex-col items-center justify-start xl:mt-0 xl:min-h-0 xl:justify-center">
                {phase === "reveal" && labels ? (
                  <div className="grid w-full grid-cols-[1fr_1.4fr] gap-3 xl:grid-cols-1 xl:gap-4">
                    {/* Passing spins again, so it says so, in the secondary style: on a page it is the quiet choice, not an
                        alarm (/spin's arena keeps its red "Screw that"). */}
                    <button type="button" onClick={onNo} className={`${s.verdictButton} ${s.againButton} xl:order-2`} data-spin-action="no">
                      Spin again
                    </button>
                    <button type="button" onClick={yes} className={`${s.verdictButton} ${s.yesButton} xl:order-1`} data-spin-action="yes">
                      {labels.yes}
                    </button>
                  </div>
                ) : phase === "voice" && landing && whyOpen ? (
                  <form
                    className="flex w-full items-center gap-2 xl:flex-col xl:items-stretch"
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendWhy();
                    }}
                  >
                    <input
                      autoFocus
                      value={why}
                      onChange={(e) => setWhy(e.target.value)}
                      maxLength={280}
                      placeholder={`Why ${landing.speaker.name.split(" ")[0]} on ${landing.show.name}?`}
                      className="h-11 min-w-0 flex-1 rounded-full border border-gray-300 bg-white px-4 text-[15px] text-gray-900 placeholder:text-gray-500 focus:border-dld-violet focus:outline-none dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:placeholder:text-white/40 dark:focus:border-white/40"
                      data-spin-why
                    />
                    <button type="submit" disabled={!why.trim()} className="h-11 rounded-full bg-gray-900 px-4 text-[14px] font-bold text-white transition disabled:opacity-40 dark:bg-white dark:text-[#0b0814]" data-spin-action="send-why">
                      Send
                    </button>
                    <button type="button" onClick={() => setWhyOpen(false)} className="h-11 px-2 text-[14px] font-medium text-gray-500 hover:text-gray-900 dark:text-white/55 dark:hover:text-white">
                      Cancel
                    </button>
                  </form>
                ) : phase === "voice" && landing ? (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-2 xl:flex-col xl:items-stretch">
                      <ActionChip onClick={() => setWhyOpen(true)} data-spin-action="add-why">
                        Add why
                      </ActionChip>
                      <ActionChip onClick={() => openShare(landing, "vote")} data-spin-action="share-vote">
                        <Share2 className="h-3.5 w-3.5" aria-hidden />
                        Share
                      </ActionChip>
                      <button type="button" onClick={onSpin} className="h-9 rounded-full border border-dld-goldInk/60 px-4 text-[14px] font-semibold text-dld-goldInk transition hover:bg-[#ffcc5f] hover:text-[#1a1206]" data-spin-action="spin-again">
                        Spin again
                      </button>
                    </div>
                    <SendStatus run={sendRun} signingIn={voting.authOpen} />
                  </>
                ) : phase === "share" && landing ? (
                  <div className="flex flex-wrap items-center justify-center gap-3 xl:flex-col">
                    <button type="button" onClick={onSpin} className={`${s.spinButton} ${s.spinAgain} ${s.spinPulse}`} data-spin-action="spin">
                      <span className="block">SPIN</span>
                      <span className="block">AGAIN</span>
                    </button>
                    <div className="flex flex-col items-start gap-2 xl:items-center">
                      <ActionChip onClick={() => openShare(landing, "counted")} data-spin-action="share-counted">
                        <Share2 className="h-3.5 w-3.5" aria-hidden />
                        Share it
                      </ActionChip>
                      {href && (
                        <SiteLink href={href} className="flex h-9 items-center gap-1 px-1 text-[14px] font-medium text-gray-600 transition hover:text-gray-900 dark:text-white/60 dark:hover:text-white" data-spin-open-nomination>
                          See the nomination
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                        </SiteLink>
                      )}
                    </div>
                  </div>
                ) : inFlight || phase === "yes" ? (
                  <div aria-hidden />
                ) : !pool ? (
                  // The pool read failed (held seconds on the server): say so; Try again renders the page's sections again.
                  <div className="flex flex-col items-center gap-2.5 text-center" role="status" data-spin-error>
                    <p className="text-[14px] text-gray-600 dark:text-white/60">Couldn&apos;t load Spin right now.</p>
                    <button
                      type="button"
                      onClick={() => router.refresh()}
                      className="h-10 rounded-full border border-gray-300 px-4 text-[14px] font-semibold text-gray-800 transition hover:border-gray-400 hover:text-gray-900 dark:border-white/20 dark:text-white/85 dark:hover:border-white/50 dark:hover:text-white"
                      data-spin-action="retry"
                    >
                      Try again
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-4 xl:flex-col xl:gap-5">
                    <button
                      type="button"
                      onClick={onSpin}
                      disabled={!ready}
                      className={`${s.spinButton} ${ready ? s.spinPulse : ""}`}
                      aria-label={ready ? "Spin" : "Loading Spin"}
                      data-spin-action="spin"
                    >
                      {ready ? "SPIN" : "···"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <Stamp landing={phase === "stamp" ? landing : null} pullId={pull?.id ?? 0} />
        {(phase === "voice" || phase === "yes") && pull && !reducedMotion && <Burst key={`burst-${phase}-${pull.id}`} from={40} count={36} />}

        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast}
              role="status"
              className="pointer-events-none absolute inset-x-0 top-3 z-40 flex justify-center px-4"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              data-spin-toast
            >
              <span className="rounded-full border border-gray-200 bg-white/95 px-4 py-2 text-[13px] font-semibold text-gray-900 shadow-[0_18px_50px_-12px_rgba(26,20,40,0.35)] dark:border-white/15 dark:bg-[#17122a]/95 dark:text-white dark:shadow-[0_18px_50px_-12px_rgba(0,0,0,0.9)]">{toast}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {shareLanding && (
          <RevealShareSheet
            key={`share-${shareLanding.id}`}
            landing={shareLanding}
            onClose={() => setShareLanding(null)}
            surface={`${surface}_spin`}
            zClass="z-[120]"
            portal
          />
        )}
      </AnimatePresence>

      {/* The App Router's sign-in, mounted only while open. Closing it takes the yes back (the Pages dialog's
          onOpenChange(false)); the voting hook watches for the identity itself and steps it aside. */}
      {voting.authOpen && (
        <SignInDialog
          title="Sign in to count your vote"
          description="Sign in and we'll record it."
          onBeforeOAuthRedirect={voting.onBeforeOAuthRedirect}
          onOAuthRedirectFailed={voting.onOAuthRedirectFailed}
          onClose={() => voting.onAuthOpenChange(false)}
          onSignedIn={() => {
            /* The voting hook watches for the identity itself and steps the dialog aside. */
          }}
        />
      )}
    </div>
  );
}

/**
 * Between the two windows at rest: how many fans already asked for the pair on show. The windows say who, so it is
 * just the number. Absolutely placed under the arrow, so a longer count never pushes the windows apart.
 */
function RestCount({ landing }: { landing: SpinLanding | null }) {
  const votes = landing?.card.existing?.votes;
  return (
    <div className="pointer-events-none absolute left-1/2 top-[calc(50%+24px)] -translate-x-1/2 whitespace-nowrap text-center sm:top-[calc(50%+30px)]" data-spin-rest-count>
      <AnimatePresence mode="wait" initial={false}>
        {landing && typeof votes === "number" && (
          <motion.span key={landing.id} className="block" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
            <span className="block text-[16px] font-semibold leading-none tabular-nums text-dld-goldInk sm:text-[18px]">{formatCount(votes)}</span>
            <span className="mt-1 block text-[11px] font-medium leading-none text-gray-600 dark:text-white/65">{votes === 1 ? "vote" : "votes"}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

/** How a staged vote stands: the bar empties as the send comes closer, or it waits on sign-in. */
function SendStatus({ run, signingIn }: { run: number | null; signingIn: boolean }) {
  return (
    <div className="mt-3 w-full max-w-[260px]" data-spin-send={signingIn ? "auth" : run ? "counting" : "held"}>
      <div className={s.sendBar}>
        {run && <div key={run} className={`${s.sendBarFill} ${s.sendBarRun}`} style={{ "--send-ms": `${SEND_AFTER_MS}ms` } as React.CSSProperties} />}
      </div>
      <p className="mt-1.5 text-[12px] text-gray-500 dark:text-white/45">{signingIn ? "Sign in and it counts." : run ? "Sending your vote" : "Your vote waits for you."}</p>
    </div>
  );
}

function ActionChip({ children, onClick, ...rest }: { children: React.ReactNode; onClick: () => void } & React.HTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-9 items-center justify-center gap-1.5 rounded-full border border-gray-300 px-3.5 text-[14px] font-semibold text-gray-800 transition hover:border-gray-400 hover:text-gray-900 dark:border-white/20 dark:text-white/85 dark:hover:border-white/50 dark:hover:text-white"
      {...rest}
    >
      {children}
    </button>
  );
}

/** The spinning side's window before the pool arrives. */
function ReelPlaceholder({ tone }: { tone: "gold" | "violet" }) {
  return (
    <div className="flex flex-col items-center gap-3" aria-hidden>
      <div className={s.window}>
        <div className={tone === "gold" ? s.ringGold : s.plateViolet}>
          <div className={`${tone === "gold" ? s.ringGoldInner : s.plateVioletInner} flex items-center justify-center`}>
            <span className="animate-pulse text-[calc(var(--win)*0.36)] font-semibold text-gray-400 dark:text-white/25">?</span>
          </div>
        </div>
      </div>
      <div className="h-[2.5em] text-[clamp(13px,1.3vw,16px)]" style={{ width: "calc(var(--win) + 36px)" }} />
    </div>
  );
}

function pinnedPlaceholder(lock: "speaker" | "show", pinned: { name: string; imageUrl: string | null }): SpinSpeaker | SpinShow {
  if (lock === "speaker") return { key: "pinned", name: pinned.name, tagline: "", imageUrl: pinned.imageUrl ?? "", dlogosSlug: null };
  return { key: "pinned", name: pinned.name, host: "", imageUrl: pinned.imageUrl ?? "", dlogosId: null, dlogosSlug: null };
}

function uniqueBy<T extends { key: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(item.key) ? false : (seen.add(item.key), true)));
}
