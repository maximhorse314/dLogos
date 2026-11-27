import type { ReactNode } from "react";
import { Check, ChevronUp, Share2 } from "lucide-react";
import { nominationCardStats, withoutPledgeStats } from "@/lib/pledging/cardPrimaryStat";
import type { NominationActivity } from "@/lib/nomination/activityTypes";
import { SITE_URL } from "@/lib/seo";
import c from "./nominationCard.module.css";
import { share } from "../../primitives/delegated";
import { SiteLink } from "../../primitives/SiteLink";
import { BlinkerArrow } from "../../primitives/BlinkerArrow";
import { PersonMark, ShowMark } from "./Marks";
import { CardStats } from "./CardStats";
import { ActivityTicker } from "./ActivityTicker";
import { Bone, TextBone } from "../../primitives/SectionSkeleton";
import t from "./activityTicker.module.css";
import st from "./nominationCardStats.module.css";
import r from "./nominationCardRsc.module.css";

/**
 * THE NOMINATION CARD, server-rendered — the App Router copy of
 * `components/nomination/card/NominationCard.tsx` (same anatomy, same
 * stylesheet), shared by every App Router surface that shows a pairing: the browse
 * indexes' grids and rails, the landing grid, the fan dashboard.
 *
 * What changed from the Pages card (app-router-migration.md §2c):
 * - **Vote** is a link to the App Router nominate flow (`voteHref`, built by
 *   the page with `nominateFlowHref` — quick entry on this pair, on the step the
 *   flow opens, `back=` the page; or `renderVote`, a `FlowVoteLink`), not the
 *   engage modal. A pairing the page cannot identify links to
 *   the nomination page instead, as before.
 * - **Share** is plain markup with `data-share` (`primitives/delegated.ts`);
 *   the page's `ActionHost` runs the `useShare` chokepoint, so the same
 *   `share_v1:*` event fires. The copied state is `data-copied` + CSS.
 * - **Activity** rotates in CSS (`ActivityTicker`); **stats** carry no hover.
 * - **Voted state** is not shown: `useQuickVote` was a per-viewer client read,
 *   and a public list is rendered once for every viewer. The flow itself
 *   handles an already-voted pair (its `voted` entry).
 * Hook-free, so the search island can render the same card for its results.
 */
export interface NominationCardProps {
  guestName: string;
  guestImage: string | null;
  podcastName: string;
  podcastImage: string | null;
  /** The nomination page (canonical path). Made absolute for sharing. */
  href: string;
  podcastId?: string;
  xHandle?: string | null;
  nomineeProfileId?: string | null;
  votes: number;
  pledgeTotalCents?: number;
  boostTotalCents?: number;
  voteWord?: string;
  voteSuffix?: string;
  voteLeadLabel?: string;
  weakVoteLead?: ReactNode;
  hideEmptyStats?: boolean;
  activity?: readonly NominationActivity[];
  activityAsOf?: string;
  /** PostHog `surface`, for the share event. */
  surface: string;
  size?: "grid" | "rail";
  /** The nominate-flow URL for a vote on this pair; null → the primary links to `href`. */
  voteHref?: string | null;
  /**
   * Draws the vote link itself, with the props the card gives it (a server caller's `FlowVoteLink`,
   * which reads the pair's pledge offer in a hole of its own). Wins over `voteHref`.
   */
  renderVote?: (link: VoteLinkProps) => ReactNode;
  /** Replaces the vote control with the surface's own next step. */
  primaryAction?: { label: string; href: string; ariaLabel?: string };
  showVote?: boolean;
  /** Whether the pledging UI is on for this host (`isPledgingUiHost`) — the pledge gate. */
  pledgingUi: boolean;
  footerSlot?: ReactNode;
  /** Replaces the stat rows and the ticker: a live hole (`NominationCardLive` with the request's
   *  numbers, behind `NominationCardLiveSkeleton`) on a page built at deploy. */
  live?: ReactNode;
  dataAttrs?: Record<string, string>;
  /** `data-track-*` for the vote / view links (the landing's `landing.ctaClicked`). */
  voteTracking?: Record<string, string>;
  viewTracking?: Record<string, string>;
}

/** What the card hands `renderVote`: the vote link's class, attributes and content. */
export type VoteLinkProps = { className: string; "aria-label": string; children: ReactNode } & Record<`data-${string}`, string>;

export function NominationCard({
  guestName,
  guestImage,
  podcastName,
  podcastImage,
  href,
  podcastId,
  xHandle,
  nomineeProfileId,
  votes,
  pledgeTotalCents,
  boostTotalCents,
  voteWord,
  voteSuffix,
  voteLeadLabel,
  weakVoteLead,
  hideEmptyStats = false,
  activity,
  activityAsOf,
  surface,
  size = "grid",
  voteHref,
  renderVote,
  primaryAction,
  showVote = true,
  pledgingUi,
  footerSlot,
  live,
  dataAttrs,
  voteTracking,
  viewTracking,
}: NominationCardProps) {
  const text = `${guestName} on ${podcastName}`;
  const viewLabel = `View nomination: ${text}`;

  return (
    <article className={`${c.card} ${size === "rail" ? c.rail : c.grid}`} data-nomination-card={size} {...dataAttrs}>
      <SiteLink href={href} className={c.cardLink} aria-label={`${text} — open the nomination`} />

      <button
        type="button"
        className={`${c.shareBtn} ${r.shareBtn}`}
        data-card-share=""
        title={`Share ${text}`}
        aria-label={`Share ${guestName}'s nomination`}
        {...share(
          "native",
          {
            url: `${SITE_URL}${href}`,
            text: `Vote for ${text}`,
            target: podcastId
              ? { kind: "guest", podcastId, nomineeProfileId: nomineeProfileId ?? undefined, nomineeXHandle: xHandle || undefined, podcastName, nomineeName: guestName, voteCount: votes }
              : { kind: "content", contentType: "nomination", title: text },
            surface,
          },
          "Link copied",
        )}
      >
        <Share2 className={r.iconShare} size={14} aria-hidden="true" />
        <Check className={r.iconCheck} size={14} strokeWidth={2.5} aria-hidden="true" />
      </button>

      <div className={c.marks}>
        <PersonMark name={guestName} image={guestImage} />
        <BlinkerArrow size="sm" />
        <ShowMark name={podcastName} image={podcastImage} />
      </div>

      <h3 className={c.name}>{guestName}</h3>
      <div className={c.showLine}>on {podcastName}</div>

      {live ?? (
        <NominationCardLive
          {...{ votes, pledgeTotalCents, boostTotalCents, voteWord, voteSuffix, voteLeadLabel, weakVoteLead, hideEmptyStats }}
          {...{ activity, activityAsOf, size, pledgingUi }}
        />
      )}

      <div className={c.foot}>
        {footerSlot ? <div className={c.slot}>{footerSlot}</div> : null}

        <div className={c.actions}>
          {primaryAction ? (
            <SiteLink
              href={primaryAction.href}
              className={c.voteBtn}
              data-card-primary="next-step"
              aria-label={primaryAction.ariaLabel ?? `${primaryAction.label}: ${text}`}
            >
              {primaryAction.label}
            </SiteLink>
          ) : !showVote ? null : renderVote ? (
            renderVote({
              className: c.voteBtn,
              "data-card-primary": "vote",
              "aria-label": `Vote: ${text}`,
              ...voteTracking,
              children: (
                <>
                  <ChevronUp size={15} strokeWidth={2.5} aria-hidden="true" />
                  Vote
                </>
              ),
            })
          ) : voteHref ? (
            <SiteLink href={voteHref} className={c.voteBtn} data-card-primary="vote" aria-label={`Vote: ${text}`} {...voteTracking}>
              <ChevronUp size={15} strokeWidth={2.5} aria-hidden="true" />
              Vote
            </SiteLink>
          ) : (
            <SiteLink href={href} className={c.voteBtn} data-card-primary="vote-link" aria-label={`Vote: ${text}`} {...voteTracking}>
              <ChevronUp size={15} strokeWidth={2.5} aria-hidden="true" />
              Vote
            </SiteLink>
          )}

          <SiteLink href={href} className={c.viewLink} aria-label={viewLabel} data-card-view="" {...viewTracking}>
            View nomination →
          </SiteLink>
        </div>
      </div>
    </article>
  );
}

type LiveProps = Pick<
  NominationCardProps,
  | "votes"
  | "pledgeTotalCents"
  | "boostTotalCents"
  | "voteWord"
  | "voteSuffix"
  | "voteLeadLabel"
  | "weakVoteLead"
  | "hideEmptyStats"
  | "activity"
  | "activityAsOf"
  | "size"
  | "pledgingUi"
>;

type StatsProps = Omit<LiveProps, "activity" | "activityAsOf" | "size">;
type TickerProps = Pick<LiveProps, "activity" | "activityAsOf" | "size">;

/** The card's numbers: the lead figure, the meta line and the activity ticker. */
export function NominationCardLive({ activity, activityAsOf, size = "grid", ...stats }: LiveProps) {
  return (
    <>
      <NominationCardStats {...stats} />
      <NominationCardTicker activity={activity} activityAsOf={activityAsOf} size={size} />
    </>
  );
}

/** The card's lead figure and meta line (a page whose ticker streams apart from its counts renders the two parts). */
export function NominationCardStats({ votes, pledgeTotalCents, boostTotalCents, voteWord, voteSuffix, voteLeadLabel, weakVoteLead, hideEmptyStats = false, pledgingUi }: StatsProps) {
  const computed = nominationCardStats({ votes, pledgeTotalCents, boostTotalCents, voteWord, voteSuffix, voteLeadLabel });
  const stats = pledgingUi ? computed : withoutPledgeStats(computed);
  const showStats = !hideEmptyStats || votes > 0 || stats.moneyLeads;
  return showStats ? <CardStats stats={stats} weakVoteLead={weakVoteLead} classes={{ row: c.statRow, numeral: c.statNumeral, label: c.statLabel, meta: c.statMeta }} /> : null;
}

/** The card's activity ticker. */
export function NominationCardTicker({ activity, activityAsOf, size = "grid" }: TickerProps) {
  return (
    <div className={c.activity}>
      <ActivityTicker activity={activity} asOf={activityAsOf} size={size} reserveHeight />
    </div>
  );
}

/** The numbers' box while the live hole streams: a numeral and its label, the meta line, the ticker. */
export function NominationCardLiveSkeleton({ size = "grid" }: { size?: "grid" | "rail" }) {
  return (
    <>
      <NominationCardStatsSkeleton />
      <NominationCardTickerSkeleton size={size} />
    </>
  );
}

/** `NominationCardStats`' box while it streams: a numeral and its label, the meta line. */
export function NominationCardStatsSkeleton() {
  return (
    <>
      <div className={c.statRow} aria-hidden="true">
        <span className={c.statNumeral}>
          <TextBone text="000" />
        </span>
        <Bone className="h-3 w-16 rounded-full" />
      </div>
      <div className={`${st.meta} ${c.statMeta}`} aria-hidden="true">
        <Bone className="mt-0.5 h-3 w-24 rounded-full" />
      </div>
    </>
  );
}

/** `NominationCardTicker`'s box while it streams. */
export function NominationCardTickerSkeleton({ size = "grid" }: { size?: "grid" | "rail" }) {
  return (
    <div className={c.activity} aria-hidden="true">
      <div className={size === "rail" ? `${t.ticker} ${t.tickerRail}` : t.ticker}>
        <Bone className={size === "rail" ? "h-4 w-full rounded" : "h-5 w-full rounded-md"} />
      </div>
    </div>
  );
}
