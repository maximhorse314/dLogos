import type { ReactNode } from "react";
import s from "./landing.module.css";
import type { ActivityRow } from "@/lib/landing/signalData";
import { ACTIVITY_TABS, relativeAge, rowsForTab, verbFor, type ActivityTab } from "@/lib/landing/signalLogic";
import { formatCents } from "@/lib/pledging/shared";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/** Rows shown before the feed stops; the rest are a "see all" away. */
const VISIBLE_ROWS = 8;

/** What the feed needs, read per request on the server. */
export interface SignalFeedData {
  rows: ActivityRow[];
  asOf: string;
  /** Each row's actor, server-rendered. */
  avatars: Record<string, ReactNode>;
}

/**
 * The signal band's activity feed for one tab: the tab bar, then the rows as an auto-scrolling
 * list. Pure: the server renders the "All" tab into the HTML, and the `SignalFeed` island renders
 * the same view once its code loads, re-filtering the rows per tab. Ages resolve against the
 * payload's `asOf`, never the wall clock. The marquee is a CSS animation over the rows rendered
 * twice (the second copy aria-hidden).
 */
export function SignalFeedView({ rows, asOf, avatars, tab, onTab }: SignalFeedData & { tab: ActivityTab; onTab?: (tab: ActivityTab) => void }) {
  const visible = rowsForTab(rows, tab).slice(0, VISIBLE_ROWS);

  return (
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
              onClick={onTab && (() => onTab(t.key))}
            >
              {t.label}
            </button>
          ))}
        </div>
        <SiteLink className={s.feedMoreLink} href="/explore">
          See all activity
        </SiteLink>
      </div>

      <div className={s.feedScroller} style={{ "--feed-duration": `${visible.length * 3.4}s` } as React.CSSProperties}>
        <ul className={s.feedTrack}>
          {[...visible, ...visible].map((row, i) => (
            <li key={`${row.id}-${i}`} className={s.feedRow} aria-hidden={i >= visible.length}>
              {avatars[row.id]}
              <span className={s.feedVerb}>{verbFor(row.kind)}</span>
              <SiteLink className={s.feedBody} href={row.href}>
                <span className={s.feedTarget}>{row.target}</span>
                {row.kind === "pledge" && (row.pledgeAmountCents ?? 0) > 0 ? (
                  <>
                    {" · "}
                    <span className={s.feedTarget}>{formatCents(row.pledgeAmountCents as number)}</span>
                  </>
                ) : null}
                <span className={s.feedShow}> for {row.podcastName}</span>
              </SiteLink>
              <span className={s.feedAge}>{relativeAge(row.createdAt, asOf)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
