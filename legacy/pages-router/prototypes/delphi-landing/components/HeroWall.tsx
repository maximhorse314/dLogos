import Image from "next/image";
import React, { useEffect, useMemo, useRef, useState } from "react";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import type { Nominee } from "./data";
import { artThumb, img } from "./hooks";
import {
  cardNoun,
  diverseByShow,
  heroSlotFading,
  heroSlotIndex,
  heroSlotPrevIndex,
  initialsOf,
  uniqueWallNominees,
} from "./logic";
import { CyclingWord, HERO_WORDS } from "./CyclingWord";
import { FlowWall } from "./FlowWall";
import { useLandingData } from "./landingData";
import { LandingTrackedLink } from "./analytics";
import { useStartNominationCta } from "./useStartNominationCta";

/**
 * Above-the-fold, rebuilt per Ankit 2026-08-03: the cycling headline and both
 * CTAs sit dead centre, with SUBTLE nomination cards floating around them —
 * the delphi-landing-2 composition (its component was deleted in 9dba95564,
 * but its whole .heroV2/.mindCard CSS system survived in this module, so this
 * file is the only thing that had to come back).
 *
 * This replaces the full portrait wall AND its hover peek panel. The wall's
 * two card kinds read as unrelated things shuffled together, and the peek's
 * show badge collided with the panel it revealed. Here every card is one
 * nomination in the app sidebar's anatomy — face, show artwork badged on it,
 * name, "on <Show>" — and hover is just the card sharpening and lifting.
 *
 * Honesty rule for the vote line: counts under 25 read as anti-proof under a
 * headline about making episodes happen, so a card only states its count when
 * it clears that bar. The rest carry identity alone. Cards are sorted by
 * votes so the legible foreground positions hold the strongest numbers and
 * the weak ones land in the blurred distance.
 */
const VOTE_LINE_MIN = 25;

/** What the mobile rail needs to fill its two rows (see heroPool). */
const HERO_FIELD_MIN = 8;

/**
 * Show-diverse ordering over the WHOLE eligible pool: the strongest
 * nomination of each show surfaces before any show repeats, so the field is
 * not five JRE cards wearing the same artwork. The first 16 fill the slots
 * at load; the remainder queue for the slow rotation below.
 */
/**
 * The whole field turns over in seconds rather than minutes: one slot swaps
 * every 840ms, so all 16 have changed inside ~13.4s and the page reads as live
 * from the moment it lands in view.
 *
 * The cadence sits just past the card's own cross-fade, so exactly one slot is
 * in flight at a time and a swap has settled before the next one starts. It
 * ran at half this interval until 2026-08-18, which kept two cards mid-fade at
 * once and read as churn behind the headline rather than as arrivals.
 */
const FIELD_SLOTS = 16;
const SWAP_EVERY_MS = 840;
/**
 * How long the outgoing card must stay mounted to finish leaving. It is the
 * .mindCard opacity transition in landing.module.css (0.8s) — the two have to
 * agree, or a card unmounts mid-fade and pops off the field.
 */
const SWAP_FADE_MS = 800;
/** Fade duration in ticks; what heroSlotFading uses to keep a card on stage. */
const FADE_TICKS = Math.ceil(SWAP_FADE_MS / SWAP_EVERY_MS);
/** First swap fires almost at once, so the field never sits still on arrival. */
const FIRST_SWAP_MS = 250;

/** Warm the browser cache for the pair the slot is about to show. */
function preloadNomination(n: Nominee, showFirst: boolean) {
  for (const src of showFirst
    ? [artThumb(n.showImageUrl, 128), n.imageUrl ? img(n.imageUrl) : ""]
    : [n.imageUrl ? img(n.imageUrl) : "", artThumb(n.showImageUrl, 64)]) {
    if (src !== "") new window.Image().src = src;
  }
}

/**
 * The headline's noun is fixed at "episodes" — the word the product is asking
 * for. It used to roll between conversations/episodes/dialogues once per
 * session; that variation now lives on the cards below instead (see cardNoun),
 * where it reads as range rather than as the pitch being worded differently on
 * every visit.
 */
const HERO_NOUN = "episodes";

function voteLine(n: Nominee): string | null {
  if (n.votes < VOTE_LINE_MIN) return null;
  return `${n.votes.toLocaleString("en-US")} fans want this ${cardNoun(n.handle)}.`;
}

interface NominationCardProps {
  nominee: Nominee;
  /** 1-based position, mapping to the .mindPos* layout slots. */
  position?: number;
  compact?: boolean;
  /**
   * Which half of the pairing leads the card. Most cards lead with the
   * nominee's face and badge the show on it; every third leads with the
   * SHOW's artwork and badges the face — so a sweep of the field reads as a
   * mix of people and rooms rather than one repeated template. Deterministic
   * from the card's index, so SSR and client agree.
   */
  showFirst?: boolean;
  /**
   * Cross-fade role. "out" fades the card to transparent on its own 0.8s
   * opacity transition; "in" mounts it with the entrance animation at zero
   * delay, so it rises in WHILE its predecessor is still fading — the two
   * overlap in the same slot and the slot is never empty. Cards that arrived
   * via rotation keep the "in" class forever: it only zeroes the entrance
   * animation-delay, and removing it later would change the animation's
   * timing properties, which restarts the finished animation as a flash.
   */
  swapPhase?: "in" | "out";
}

function NominationCard({
  nominee: n,
  position,
  compact = false,
  showFirst = false,
  swapPhase,
}: NominationCardProps) {
  const [failed, setFailed] = useState(false);
  const [badgeFailed, setBadgeFailed] = useState(false);
  // Keyed by SLOT, the component outlives any one nominee — reset the error
  // state when the rotation hands it the next one.
  useEffect(() => {
    setFailed(false);
    setBadgeFailed(false);
  }, [n.handle]);
  const positionClass = position === undefined ? "" : s[`mindPos${position}`];
  const votes = voteLine(n);
  const eager = position !== undefined && position <= 6;
  const primarySrc = showFirst ? artThumb(n.showImageUrl, 128) : n.imageUrl ? img(n.imageUrl) : "";
  const badgeSrc = showFirst ? (n.imageUrl ? img(n.imageUrl) : "") : artThumb(n.showImageUrl, 64);

  return (
    <LandingTrackedLink
      href={n.href}
      trackingAction="open_nomination"
      trackingSurface="hero_wall"
      trackingProperties={{
        intent: "view",
        nominee_x_handle: n.handle,
        podcast_slug: n.showSlug,
        vote_count: n.votes,
      }}
      className={`${s.mindCard} ${compact ? s.mindCardCompact : ""} ${positionClass} ${
        swapPhase === "out" ? s.swapOut : swapPhase === "in" ? s.swapIn : ""
      }`}
      aria-label={`${n.name} on ${n.showName}, ${n.votes.toLocaleString("en-US")} ${
        n.votes === 1 ? "vote" : "votes"
      }`}
    >
      <span className={s.mindCardHeader}>
        <span className={s.mindAvatarWrap}>
          {failed || primarySrc === "" ? (
            <span
              className={
                showFirst ? `${s.mindAvatarFallback} ${s.mindArtShape}` : s.mindAvatarFallback
              }
              aria-hidden="true"
            >
              {initialsOf(showFirst ? n.showName : n.name)}
            </span>
          ) : (
            <Image
              className={showFirst ? `${s.mindAvatar} ${s.mindArtShape}` : s.mindAvatar}
              src={primarySrc}
              alt=""
              width={48}
              height={48}
              unoptimized
              loading={eager ? "eager" : "lazy"}
              onError={() => setFailed(true)}
            />
          )}
          {/* The other half of the pairing, badged on — the app's left-sidebar
              anatomy. The card IS a nomination, never just a person or a show. */}
          {badgeSrc !== "" && !badgeFailed && (
            <Image
              className={showFirst ? `${s.mindBadge} ${s.mindBadgeRound}` : s.mindBadge}
              src={badgeSrc}
              alt=""
              aria-hidden="true"
              width={21}
              height={21}
              unoptimized
              loading="lazy"
              onError={() => setBadgeFailed(true)}
            />
          )}
        </span>
        <span className={s.mindIdentity}>
          <span className={s.mindName}>{n.name}</span>
          <span className={s.mindRole}>on {n.showName}</span>
        </span>
      </span>
      {votes !== null && <span className={s.mindPrompt}>{votes}</span>}
    </LandingTrackedLink>
  );
}

function DesktopCardField({ pool }: { pool: Nominee[] }) {
  // The ONE piece of rotation state. Every slot's contents are derived from it
  // (see heroSlotIndex in logic.ts), so there are no in-flight swaps to track,
  // no per-swap commit timers to leak, and no way for a fast swap to clobber
  // the fade of the one before it.
  const [ticks, setTicks] = useState(0);
  const rotates = pool.length > FIELD_SLOTS;

  // Timers, never animationend: a background tab pauses animations and would
  // deadlock the cycle (g50). Reduced motion never starts it — a still field is
  // honest. The kickoff is deliberately short so the field is visibly alive on
  // arrival rather than holding its opening frame for a full interval.
  useEffect(() => {
    if (!rotates) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let interval = 0;
    const kickoff = window.setTimeout(() => {
      setTicks((t) => t + 1);
      interval = window.setInterval(() => setTicks((t) => t + 1), SWAP_EVERY_MS);
    }, FIRST_SWAP_MS);
    return () => {
      window.clearTimeout(kickoff);
      if (interval !== 0) window.clearInterval(interval);
    };
  }, [rotates]);

  // Warm the cache one fade window ahead (~840ms), so a card's fade-in reveals
  // a decoded image instead of popping one in mid-rise.
  useEffect(() => {
    if (!rotates) return;
    for (let ahead = 1; ahead <= FADE_TICKS; ahead += 1) {
      const slot = (ticks + ahead - 1) % FIELD_SLOTS;
      const nominee = pool[heroSlotIndex(slot, ticks + ahead, pool.length, FIELD_SLOTS)];
      if (nominee) preloadNomination(nominee, slot % 3 === 2);
    }
  }, [ticks, pool, rotates]);

  return (
    <div className={s.desktopCardField} aria-label="Open nominations">
      {Array.from({ length: FIELD_SLOTS }, (_, slot) => {
        const showFirst = slot % 3 === 2;
        const index = heroSlotIndex(slot, ticks, pool.length, FIELD_SLOTS);
        const fading = heroSlotFading(slot, ticks, FIELD_SLOTS, FADE_TICKS);
        const previous = heroSlotPrevIndex(slot, ticks, pool.length, FIELD_SLOTS);
        // A slot that has never swapped keeps the staggered load cascade; one
        // that has keeps the zero-delay entrance FOREVER, because that class
        // only zeroes animation-delay and dropping it later would change the
        // animation's timing properties and restart it as a flash.
        const arrived = ticks > slot;
        return (
          <React.Fragment key={slot}>
            {fading && previous !== index && pool[previous] && (
              <NominationCard
                key={`out-${previous}`}
                nominee={pool[previous]}
                position={slot + 1}
                showFirst={showFirst}
                swapPhase="out"
              />
            )}
            {pool[index] && (
              // Keyed by NOMINATION, so when the fade ends the arriving card is
              // the same React node it was mid-fade — no remount, no flash.
              <NominationCard
                key={`in-${index}`}
                nominee={pool[index]}
                position={slot + 1}
                showFirst={showFirst}
                swapPhase={arrived ? "in" : undefined}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function MobileCardRail({ nominees }: { nominees: Nominee[] }) {
  const top = nominees.slice(0, 4);
  const bottom = nominees.slice(4, 8);

  return (
    <div className={s.mobileCardRail} aria-label="Open nominations">
      <div className={`${s.mobileCardTrack} ${s.mobileCardTrackTop}`}>
        {top.map((nominee, index) => (
          <NominationCard key={nominee.handle} nominee={nominee} compact showFirst={index % 3 === 2} />
        ))}
      </div>
      <div className={`${s.mobileCardTrack} ${s.mobileCardTrackBottom}`}>
        {bottom.map((nominee, index) => (
          <NominationCard key={nominee.handle} nominee={nominee} compact showFirst={index % 3 === 1} />
        ))}
      </div>
    </div>
  );
}

export function HeroWall() {
  const { nominees } = useLandingData();
  const { trigger: startNomination, modal: startNominationModal } = useStartNominationCta("hero");
  const heroPool = useMemo(() => {
    const unique = uniqueWallNominees(nominees, nominees.length);
    // A nominee below VOTE_LINE_MIN renders a card with no vote line, and the
    // card keeps its full height either way — so it shows a name over an
    // empty band and reads as a card that failed to load rather than one with
    // little demand. Prefer the nominations that can state their demand, and
    // only top up from the rest if there are not enough to fill the mobile
    // rail. Same shape as gridNominations: hold the rule while the data
    // supports it, degrade to real-but-fewer rather than to broken-looking.
    const canStateDemand = unique.filter((n) => n.votes >= VOTE_LINE_MIN);
    const pool =
      canStateDemand.length >= HERO_FIELD_MIN
        ? canStateDemand
        : [...canStateDemand, ...unique.filter((n) => n.votes < VOTE_LINE_MIN)];
    return diverseByShow(pool, pool.length);
  }, [nominees]);
  // ?hero=wall — background variant per Ankit: Brian's Mirror Wall flow
  // (big paired speaker|show images drifting in columns) instead of the
  // floating mindCards. Client-only read, same pattern as ?accent=gold; SSR
  // always paints the default field.
  const [wallVariant, setWallVariant] = useState(false);
  useEffect(() => {
    setWallVariant(new URLSearchParams(window.location.search).get("hero") === "wall");
  }, []);

  return (
    <section className={s.heroV2}>
      {wallVariant ? <FlowWall /> : <DesktopCardField pool={heroPool} />}
      <div className={s.heroCenterV2}>
        {/* aria-label carries the sentence a screen reader hears, so the word
            swapping underneath never reads as the heading changing. */}
        <h1 className={s.heroTitleV2} aria-label={`Make important ${HERO_NOUN} happen.`}>
          <span className={s.mutedLine}>
            {/* "Make" is passed IN, not left as a sibling text node: the whole
                line has to fade as one unit or it hops sideways each time the
                word's width changes under a centred line. */}
            <CyclingWord prefix="Make " words={HERO_WORDS} />
          </span>
          <br />
          {HERO_NOUN} happen.
        </h1>
        <p className={s.heroSubtitleV2}>
          dLogos is where fans kickstart the conversations they want to hear. Vote, shape, and
          rally others to make the next great episode happen.
        </p>
        <div className={s.heroCtasV2}>
          <button type="button" className={s.btnPrimary} onClick={startNomination}>
            Create an Episode
          </button>
          <LandingTrackedLink
            className={s.btnSecondary}
            href="/explore"
            trackingAction="explore"
            trackingSurface="hero"
          >
            Explore hot nominations
          </LandingTrackedLink>
        </div>
      </div>
      {!wallVariant && <MobileCardRail nominees={heroPool.slice(0, 16)} />}
      {startNominationModal}
    </section>
  );
}
