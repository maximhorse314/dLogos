/**
 * The receipts: a counter band over a live-activity feed, mirroring
 * homepage-v7's F5 + F6 pairing but rebuilt in this page's own grammar
 * (paper, hairlines, Author numerals, mono micro-labels) rather than v7's.
 *
 * Two honesty rules are enforced in code rather than in prose, because the
 * numbers here are the page's proof and a stale one is worse than none:
 *   1. Relative times resolve against the server payload's `activityAsOf`, so
 *      SSR and client always agree even while the homepage is CDN-cached.
 *   2. The LIVE pill is DERIVED per tab. v7 wears one over rows weeks old;
 *      here a tab whose newest row is older than 48h simply does not get one,
 *      so Votes carries it today and Questions/Topics visibly do not.
 *
 * All five live counters are backed by get_global_metrics(). The fallback
 * snapshot retains `backed` metadata so an unavailable metric is explicit.
 */
import { useState } from "react";
import Link from "next/link";
import HexagonVoterAvatar from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { img } from "./hooks";
import type { PlatformStat } from "./signalData";
import { useLandingData } from "./landingData";
import {
  ACTIVITY_TABS,
  initialsOfName,
  isTabLive,
  relativeAge,
  rowsForTab,
  verbFor,
  type ActivityTab,
} from "./signalLogic";
import { formatCents } from "@/lib/pledging/shared";

/** Rows shown before the feed stops; the rest are a "see all" away. */
const VISIBLE_ROWS = 8;

function StatCell({ stat }: { stat: PlatformStat }) {
  return (
    <div className={s.statCell}>
      <span className={s.statValue}>{stat.value}</span>
      <span className={s.statLabel}>{stat.label}</span>
    </div>
  );
}

/**
 * The app's own hexagon fan avatar, with the coloured ring suppressed. The
 * component masks the photo into the hex with a CSS mask and paints the ring
 * as a SEPARATE svg overlay, so hiding that one element leaves the hexagon
 * silhouette and nothing else — subtle, no colour, and still the real
 * component rather than a lookalike hexagon.
 *
 * The raw image_url goes in UNTOUCHED. HexagonVoterAvatar owns the whole chain
 * itself — bare-filename resolution, hi-res Twitter upgrade, proxying, and the
 * fallback-bytes check — so pre-resolving or pre-proxying makes it proxy a
 * proxied URL, 404, and silently fall back to initials (g66).
 */
function ActorMark({ name, image }: { name: string; image: string }) {
  return (
    <HexagonVoterAvatar
      src={image || undefined}
      alt={name}
      initials={initialsOfName(name)}
      size="sm"
      className={`${s.actorHex} !w-[30px] !h-[30px] shrink-0`}
    />
  );
}

export function SignalBand() {
  const [tab, setTab] = useState<ActivityTab>("all");
  const {
    activityRows,
    activityAsOf,
    communityStats,
    directoryStats,
  } = useLandingData();

  const scoped = rowsForTab(activityRows, tab);
  const visible = scoped.slice(0, VISIBLE_ROWS);
  const live = isTabLive(activityRows, tab, activityAsOf);

  return (
    <section className={s.section} id="signal">
      <div className={s.container}>
        {/* No heading by design: the numbers and the feed are the statement,
            and a line of copy above them only restates what they already say. */}
        <div className={s.statBand}>
          <div className={s.statGroup}>
            {communityStats.map((stat) => (
              <StatCell key={stat.label} stat={stat} />
            ))}
          </div>
          <div className={s.statRule} aria-hidden="true" />
          <div className={s.statGroup}>
            {directoryStats.map((stat) => (
              <StatCell key={stat.label} stat={stat} />
            ))}
          </div>
        </div>

        <div className={s.feedCard}>
          <div className={s.feedHead}>
            <div className={s.feedTabs} role="tablist" aria-label="Activity type">
              {ACTIVITY_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  className={`${s.feedTab} ${tab === t.key ? s.feedTabActive : ""}`}
                  onClick={() => setTab(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {/* Top-right, on the same line as the tabs, rather than a button
                under the feed: the feed auto-scrolls, so a control below it sat
                past a moving target and read as the end of the section. */}
            <Link className={s.feedMoreLink} href="/explore">
              See all activity
            </Link>
          </div>

          {/* Auto-scrolls on its own. A CSS animation rather than a rAF loop:
              rAF is paused in a hidden tab, so an rAF ticker silently stops
              and never resumes (g50), while an animation just pauses with the
              tab. The rows are rendered TWICE and the track travels exactly
              -50%, which is what makes the wrap seamless; the second copy is
              aria-hidden so a screen reader does not read the feed twice.
              Duration is derived from the row count so the speed is constant
              whatever the active tab holds, and it must be a STRING in a
              React style prop or the client drops the custom property (g82). */}
          <div
            className={s.feedScroller}
            style={{ "--feed-duration": `${visible.length * 3.4}s` } as React.CSSProperties}
          >
            <ul className={s.feedTrack}>
              {[...visible, ...visible].map((row, i) => (
              <li key={`${row.id}-${i}`} className={s.feedRow} aria-hidden={i >= visible.length}>
                <ActorMark name={row.actorName} image={row.actorImage} />
                <span className={s.feedVerb}>{verbFor(row.kind)}</span>
                <Link className={s.feedBody} href={row.href}>
                  <span className={s.feedTarget}>{row.target}</span>
                  {/* A pledge row's amount, on pledge rows only (P6a U5). No
                      surrounding words: the "Pledged" verb chip already supplies
                      the sentence, so this adds a formatted number and no new
                      copy. The TOTAL only (D7) -- the RPC returns no earmark,
                      fee or beneficiary at all. Guarded on a positive amount so
                      a row that somehow arrived without one says nothing rather
                      than "$0". */}
                  {row.kind === "pledge" && (row.pledgeAmountCents ?? 0) > 0 ? (
                    <>
                      {" · "}
                      <span className={s.feedTarget}>
                        {formatCents(row.pledgeAmountCents as number)}
                      </span>
                    </>
                  ) : null}
                  <span className={s.feedShow}> for {row.podcastName}</span>
                </Link>
                <span className={s.feedAge}>{relativeAge(row.createdAt, activityAsOf)}</span>
              </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
