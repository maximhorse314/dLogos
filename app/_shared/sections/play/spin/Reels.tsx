"use client";

import React, { useEffect, useEffectEvent, useMemo, useState } from "react";
import { Lock, LockOpen, Search } from "lucide-react";
import { getInitials } from "@/utils/utils";
import { flickerSchedule } from "@/lib/spin/spinLogic";
import s from "./spin.module.css";
import type { SpinPull } from "./useSpinMachine";
import type { SpinPhase, SpinShow, SpinSpeaker } from "@/lib/spin/types";
import { imageUrlOr, optimizedImageSrc } from "@/lib/images/renderable";

/** One proxied URL per image, the same string the preloader warmed. */
/**
 * A reel frame's source: resized by the image optimizer (a reel window is at most ~190 px, so 384
 * covers 2x), never the raw upstream file (some show artwork is 3,000 px). The preload queue and
 * the <img> use this same URL, so a frame paints the bytes the queue warmed.
 */
export function reelImage(url: string): string {
  return optimizedImageSrc(imageUrlOr(url, ""), 384);
}

const LEFT_LANDED: SpinPhase[] = ["leftLocked", "locked", "stamp", "reveal", "yes"];
const RIGHT_LANDED: SpinPhase[] = ["locked", "stamp", "reveal", "yes"];

interface ReelBase {
  pull: SpinPull | null;
  phase: SpinPhase;
  /** Image URLs whose bytes are in. Nothing mounts an <img> before its URL is here. */
  loaded: Set<string>;
  /** Image URLs that failed to load; those entries render initials. */
  failed: Set<string>;
  reducedMotion: boolean;
  onTick: () => void;
  /** The fan has this side pinned: the next pull keeps it. */
  lockOn: boolean;
  /** Told which key is in the window right now, so a lock pressed before any pull knows who it is holding. */
  onToggleLock: (shownKey: string | null) => void;
  /**
   * Settings left exactly one choice on this side. It sits in the window,
   * locked, whenever the machine is at rest, before the first pull included.
   */
  pinnedKey?: string | null;
  /**
   * Who is in the window before the first pull. The arena owns this, not the
   * reel, because the two windows show a PAIR a fan can vote for as it stands.
   */
  restKey?: string | null;
  /** A page's own Spin: smaller name, smaller lock. */
  compact?: boolean;
  /**
   * /spin's lock is a button either side. A page's own Spin shows none: the page says which side is held, and its
   * VOTE NOW takes the row the Lock buttons use on /spin.
   */
  lockDisplay?: "button" | "none";
  /** /spin at rest: a tap on the window opens Settings on this side's search. A page's own Spin passes none. */
  onSearch?: () => void;
}

/* ── Left: faces cut hard, then ease out onto the landing ─────────── */

export function FlickerReel({
  speakers,
  pull,
  phase,
  loaded,
  failed,
  reducedMotion,
  onTick,
  lockOn,
  onToggleLock,
  pinnedKey = null,
  restKey = null,
  compact = false,
  lockDisplay = "button",
  onSearch,
}: ReelBase & { speakers: SpinSpeaker[] }) {
  // Mounting mid-spin must never open on the answer: start on a filler frame instead.
  const [activeKey, setActiveKey] = useState<string | null>(
    pull ? (phase === "spinning" ? pull.leftSeq[0] : pull.landing.speaker.key) : (speakers[0]?.key ?? null)
  );
  const [cuts, setCuts] = useState(0);
  // The pull this mount actually saw start. A reel that mounts onto a pair
  // that has already landed (back from the say-why screen) shows it still:
  // no replayed flicker, no second flash.
  const [witnessed, setWitnessed] = useState<number | null>(null);
  const tick = useEffectEvent(() => onTick());
  // Read as the pull starts, not a reason to start it again.
  const isSpinning = useEffectEvent(() => phase === "spinning");

  const pullId = pull?.id ?? 0;
  // Held for this pull: the person did not spin, so they are landed from the first frame.
  const held = pull?.held === "speaker";
  const landed = pull !== null && (held || LEFT_LANDED.includes(phase) || phase === "idle");

  // A pull arrives: one that is not going to flicker shows its landing at once; one that is, this mount saw start.
  const arrival = `${pullId}|${reducedMotion}`;
  const [arrived, setArrived] = useState<string | null>(null);
  if (arrived !== arrival) {
    setArrived(arrival);
    if (pull) {
      if (reducedMotion || held || phase !== "spinning") setActiveKey(pull.landing.speaker.key);
      else setWitnessed(pull.id);
    }
  }

  // A pull: walk the schedule on timers and land exactly on the clock.
  useEffect(() => {
    if (!pull || reducedMotion || pull.held === "speaker" || !isSpinning()) return undefined;
    const target = pull.landing.speaker.key;
    const schedule = flickerSchedule(pull.timeline.leftLock);
    const frames = pull.leftSeq.slice(-schedule.length);
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    // Synced to the press, not to this mount: a reel that arrives a beat late
    // skips the cuts it missed and still lands exactly on the clock.
    const elapsed = Date.now() - pull.startedAt;
    let at = 0;
    schedule.forEach((delay, i) => {
      at += delay;
      const last = i === schedule.length - 1;
      if (at - elapsed <= 0 && !last) return;
      timers.push(
        setTimeout(() => {
          setActiveKey(frames[i] ?? target);
          setCuts((c) => c + 1);
          if (!last) tick();
        }, Math.max(0, at - elapsed))
      );
    });
    return () => timers.forEach(clearTimeout);
    // Keyed on the pull id on purpose: one schedule per pull.
     
  }, [pullId, reducedMotion]);

  // At rest a settings pin owns the window, whatever the last pull left in it.
  const pinnedNow = pinnedKey && (!pull || phase === "idle") ? pinnedKey : null;
  const shownKey = pinnedNow ?? (pull ? activeKey : (restKey ?? activeKey));
  const active = speakers.find((sp) => sp.key === shownKey) ?? speakers[0];
  const spinning = pull !== null && !landed;
  const celebrate = landed && pull !== null && witnessed === pull.id;

  return (
    <div className="flex flex-col items-center gap-3" data-spin-reel="left" data-landed={landed ? "true" : "false"}>
      <div className={`${s.window} ${celebrate ? s.lockPunch : ""}`}>
        <div className={s.ringGold}>
          <div className={s.ringGoldInner}>
            <div className={`${spinning ? s.spinningFaces : ""} ${spinning ? (cuts % 2 ? s.popA : s.popB) : ""}`} style={{ position: "absolute", inset: 0 }}>
              {speakers.map((sp) => {
                const on = sp.key === shownKey;
                return failed.has(sp.imageUrl) || !loaded.has(sp.imageUrl) ? (
                  <div key={sp.key} className={`${s.initials} ${s.initialsGold}`} style={{ opacity: on ? 1 : 0 }}>
                    {getInitials(sp.name)}
                  </div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- a reel frame: the exact URL the spin preloaded (the loaded set), so it paints the frame it lands
                  <img
                    key={sp.key}
                    src={reelImage(sp.imageUrl)}
                    alt={on ? sp.name : ""}
                    draggable={false}
                    className={`${s.face} ${on ? s.faceOn : ""} ${pull ? "" : s.faceSoft}`}
                  />
                );
              })}
            </div>
          </div>
        </div>
        <span className={`${s.flash} ${s.flashGold} ${celebrate ? s.flashGo : ""}`} aria-hidden />
        {onSearch && <WindowSearch tone="gold" label="Search for a guest" onSearch={onSearch} />}
      </div>
      <ReelLabel name={active?.name ?? ""} landed={(landed && pull !== null) || Boolean(pinnedNow)} dim={spinning} tone="gold" compact={compact} />
      <LockButton
        tone="gold"
        what={pull && !pinnedNow ? pull.landing.speaker.name : (active?.name ?? "")}
        on={lockOn}
        disabled={pull !== null && !landed && !pinnedNow}
        onToggle={() => onToggleLock(pull && !pinnedNow ? pull.landing.speaker.key : (active?.key ?? null))}
        display={lockDisplay}
      />
    </div>
  );
}

/* ── Right: a drum of artwork that decelerates onto the landing ───── */

export function DrumReel({
  shows,
  pull,
  phase,
  loaded,
  failed,
  reducedMotion,
  onTick,
  lockOn,
  onToggleLock,
  pinnedKey = null,
  restKey = null,
  compact = false,
  lockDisplay = "button",
  onSearch,
}: ReelBase & { shows: SpinShow[] }) {
  const idleKey = restKey ?? shows[0]?.key ?? null;
  // Same rule as the left reel: only a pull this mount saw start gets the drum and the flash.
  const [witnessed, setWitnessed] = useState<number | null>(null);
  const tick = useEffectEvent(() => onTick());
  // Read as the pull starts, not a reason to start it again.
  const isRunning = useEffectEvent(() => phase === "spinning" || phase === "leftLocked");

  const pullId = pull?.id ?? 0;
  const held = pull?.held === "show";
  const landed = pull !== null && (held || RIGHT_LANDED.includes(phase) || phase === "idle");
  const showBy = useMemo(() => new Map(shows.map((sh) => [sh.key, sh])), [shows]);

  const arrival = `${pullId}|${reducedMotion}`;
  const [arrived, setArrived] = useState<string | null>(null);
  if (arrived !== arrival) {
    setArrived(arrival);
    if (pull && !reducedMotion && !held && (phase === "spinning" || phase === "leftLocked")) setWitnessed(pull.id);
  }

  // Ticks as each plate crosses the window. The drum eases out on
  // easeOutCubic, so plate k crosses at t = 1 - (1 - k/(n-1))^(1/3).
  useEffect(() => {
    if (!pull || reducedMotion || pull.held === "show") return undefined;
    if (!isRunning()) return undefined;
    const lateBy = Math.max(0, Date.now() - pull.startedAt);
    const n = pull.rightSeq.length;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    let last = -Infinity;
    for (let k = 1; k < n - 1; k++) {
      const at = pull.timeline.rightLock * (1 - Math.cbrt(1 - k / (n - 1)));
      if (at - last < 52) continue;
      last = at;
      if (at - lateBy > 0) timers.push(setTimeout(() => tick(), at - lateBy));
    }
    return () => timers.forEach(clearTimeout);
     
  }, [pullId, reducedMotion]);

  const target = pull?.landing.show ?? null;
  // A running pull this mount did not see start shows a filler plate, never the answer.
  // At rest a settings pin owns the window, whatever the last pull left in it.
  const pinnedNow = pinnedKey && (!pull || phase === "idle") ? (showBy.get(pinnedKey) ?? null) : null;
  const still =
    pinnedNow ??
    (!pull ? (showBy.get(idleKey ?? "") ?? shows[0] ?? null) : landed ? target : (showBy.get(pull.rightSeq[0]) ?? null));
  const sawIt = pull !== null && witnessed === pull.id;
  const runStrip = sawIt && !reducedMotion && !pinnedNow;
  const celebrate = landed && sawIt;

  return (
    <div className="flex flex-col items-center gap-3" data-spin-reel="right" data-landed={landed ? "true" : "false"}>
      <div className={`${s.window} ${celebrate ? s.lockPunch : ""}`}>
        <div className={s.plateViolet}>
          <div className={s.plateVioletInner}>
            <div className={s.drumClip}>
              {runStrip && pull ? (
                <DrumStrip key={pull.id} pull={pull} showBy={showBy} loaded={loaded} failed={failed} />
              ) : (
                still && (
                  // Keyed at rest so each new show of the home-screen pair eases in rather than snapping.
                  <div key={pull ? "landed" : still.key} className={`${s.drumCell} ${pull ? "" : s.restIn}`}>
                    <Plate show={still} loaded={loaded} failed={failed} alt={still.name} />
                  </div>
                )
              )}
            </div>
          </div>
        </div>
        <span className={`${s.flash} ${s.flashViolet} ${celebrate ? s.flashGo : ""}`} aria-hidden />
        {onSearch && <WindowSearch tone="violet" label="Search for a show" onSearch={onSearch} />}
      </div>
      <ReelLabel
        name={landed || !pull || pinnedNow ? (still?.name ?? "") : "· · ·"}
        landed={(landed && pull !== null) || Boolean(pinnedNow)}
        dim={pull !== null && !landed}
        tone="violet"
        compact={compact}
      />
      <LockButton
        tone="violet"
        what={pull && !pinnedNow ? pull.landing.show.name : (still?.name ?? "")}
        on={lockOn}
        disabled={pull !== null && !landed && !pinnedNow}
        onToggle={() => onToggleLock(pull && !pinnedNow ? pull.landing.show.key : (still?.key ?? null))}
        display={lockDisplay}
      />
    </div>
  );
}

/** The drum's run for one pull. It mounts as the pull is seen, and notes how late that is. */
function DrumStrip({ pull, showBy, loaded, failed }: { pull: SpinPull; showBy: Map<string, SpinShow>; loaded: Set<string>; failed: Set<string> }) {
  const [lateBy] = useState(() => Math.max(0, Date.now() - pull.startedAt));
  const n = pull.rightSeq.length;
  return (
    <div
      className={`${s.drumStrip} ${s.drumRun}`}
      style={
        {
          "--dur": `${pull.timeline.rightLock}ms`,
          "--to": `calc((var(--win) - 16px) * -${n - 1})`,
          // A drum that mounts late starts that far into its run, so it still lands on the clock.
          animationDelay: `-${lateBy}ms`,
        } as React.CSSProperties
      }
    >
      {pull.rightSeq.map((key, i) => {
        const sh = showBy.get(key);
        if (!sh) return null;
        return (
          <div key={`${key}-${i}`} className={s.drumCell}>
            <Plate show={sh} loaded={loaded} failed={failed} alt={i === n - 1 ? sh.name : ""} />
          </div>
        );
      })}
    </div>
  );
}

/** The whole window is the tap target; the lens on its lower right says so. */
function WindowSearch({ tone, label, onSearch }: { tone: "gold" | "violet"; label: string; onSearch: () => void }) {
  return (
    <button
      type="button"
      onClick={onSearch}
      aria-label={label}
      className={`${s.windowSearch} ${tone === "gold" ? s.windowSearchGold : s.windowSearchViolet}`}
      data-spin-search={tone === "gold" ? "speaker" : "show"}
    >
      <span className={s.windowSearchLens} aria-hidden>
        <Search className="h-4 w-4" />
      </span>
    </button>
  );
}

/**
 * Pin this side. The next pull keeps it and only the other reel spins. It is
 * always there: before the first pull it holds whoever is in the window at
 * the moment it is pressed.
 */
function LockButton({
  tone,
  what,
  on,
  disabled,
  onToggle,
  display = "button",
}: {
  tone: "gold" | "violet";
  what: string;
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
  display?: "button" | "none";
}) {
  const onClass =
    tone === "gold" ? "border-[#ffcc5f] bg-[#ffcc5f] text-[#1a1206]" : "border-[#a78bfa] bg-[#826bff] text-white";
  if (display === "none") return null;
  return (
    <div className="flex h-9 items-center justify-center">
      <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          aria-pressed={on}
          aria-label={on ? `Unlock ${what}` : `Keep ${what} for the next spin`}
          data-spin-lock={tone === "gold" ? "speaker" : "show"}
          className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition disabled:opacity-30 ${
            on ? onClass : "border-gray-300 text-gray-600 hover:border-gray-400 hover:text-gray-900 dark:border-white/20 dark:text-white/60 dark:hover:border-white/50 dark:hover:text-white"
          }`}
        >
          {on ? <Lock className="h-3.5 w-3.5" aria-hidden /> : <LockOpen className="h-3.5 w-3.5" aria-hidden />}
          {on ? "Locked" : "Lock"}
        </button>
    </div>
  );
}

function Plate({ show, loaded, failed, alt }: { show: SpinShow; loaded: Set<string>; failed: Set<string>; alt: string }) {
  if (failed.has(show.imageUrl) || !loaded.has(show.imageUrl)) {
    return (
      <div className={`${s.initials} ${s.initialsViolet}`} style={{ opacity: 1, inset: 0, borderRadius: 0 }}>
        {getInitials(show.name)}
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- a reel frame: the exact URL the spin preloaded (the loaded set), so it paints the frame it lands
  return <img src={reelImage(show.imageUrl)} alt={alt} draggable={false} className={s.drumStill} />;
}

/**
 * The name under a window. Only the name: no tagline, no host. It wraps onto a
 * second line instead of truncating, and the box is two lines tall either way
 * so a long show name never moves the layout.
 */
function ReelLabel({ name, landed, dim, tone, compact = false }: { name: string; landed: boolean; dim: boolean; tone: "gold" | "violet"; compact?: boolean }) {
  const long = name.length > 22;
  return (
    <div
      className={`flex h-[2.5em] items-start justify-center text-center ${compact ? "text-[clamp(13px,1.3vw,16px)]" : "text-[clamp(15px,2vw,24px)]"}`}
      style={{ width: "calc(var(--win) + 36px)" }}
    >
      <div
        className={`font-author w-full font-semibold leading-[1.18] transition-colors duration-150 [text-wrap:balance] ${
          long ? "text-[0.86em]" : ""
        } ${dim ? "text-gray-400 dark:text-white/45" : landed ? "text-gray-900 dark:text-white" : "text-gray-700 dark:text-white/80"}`}
        data-spin-label={tone}
      >
        {name}
      </div>
    </div>
  );
}
