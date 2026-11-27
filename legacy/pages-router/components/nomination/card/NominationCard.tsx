"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronUp, Share2 } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { PersonMark, ShowMark } from "@/components/explore-delphi/Marks";
import { NominationCardStats } from "@/components/pledges/NominationCardStats";
import { nominationCardStats } from "@/lib/pledging/cardPrimaryStat";
import { NominationActivityTicker } from "@/components/nomination/NominationActivityTicker";
import type { NominationActivity } from "@/lib/nomination/activityTypes";
import type { SignatureTarget } from "@/lib/nomination/postNominationSignature";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import { useQuickVote } from "@/hooks/useQuickVote";
import { useShare } from "@/hooks/useShare";
import { SITE_URL } from "@/lib/seo";
import c from "@/app/_shared/sections/nominationCard/nominationCard.module.css";

const FLASH_MS = 800;

/**
 * THE NOMINATION CARD. One component, every surface that shows a pairing:
 * the signed-out landing (grid), /explore (grid, tag shelves, "Rising this
 * month"), /speakers ("Where they're wanted") and the signed-in fan dashboard
 * (board + "Suggested for you").
 *
 * Before this, each of those had its own copy of the same anatomy and they had
 * drifted: /explore's card carried the money figures and a Vote button, the
 * rails carried neither, the dashboard's secondary action was a count LABEL
 * rendered as a link, and only the landing's featured poster showed a
 * nomination's live activity. A reader moving between two pages met two
 * different cards for the same nomination.
 *
 * THE ANATOMY, top to bottom, and it is not configurable:
 *   marks pair (person ring → blinker → show plate)
 *   name
 *   "on <Show>"
 *   hairline + the two stat rows (lib/pledging/cardPrimaryStat decides them)
 *   the live-activity ticker
 *   the actions: one full-width primary, one quiet "View nomination →"
 *   the share bubble, top right, through the useShare chokepoint
 *
 * WHAT SURFACES MAY VARY: the scale (`size`), the figures they hand in, whether
 * the primary is a vote or their own next step (`primaryAction`), one extra slot
 * above the actions (`footerSlot`, the dashboard's step tracker), and the
 * element the view link renders as (`renderViewLink`, so the landing keeps its
 * tracked link). Nothing else — a knob per surface is how the six copies
 * happened.
 *
 * IMAGES ARE RENDER-READY. This component never calls getProxiedImageUrl: the
 * three sources disagree about what a raw URL even is (a profile's is often a
 * bare storage filename that must go through getAvatarImageUrl FIRST, or the
 * proxy hands back podcast placeholder art on a human face — g66/g67), and that
 * asymmetry is resolved once per surface, in its adapter.
 *
 * THE MODAL IS MOUNTED HERE, AND THE CARD LINK IS ITS SIBLING. React portal
 * events bubble through the REACT tree, not the DOM one, so wrapping the card
 * body in a <Link> would navigate the page on every click inside the engage
 * modal this card owns (g135). The overlay link stays an absolutely-positioned
 * sibling and every real control sits above it on z-index 2.
 */
export interface NominationCardProps {
  /* ── identity ─────────────────────────────────────────────────── */
  guestName: string;
  /** Render-ready avatar URL, or null → initials. */
  guestImage: string | null;
  podcastName: string;
  /** Render-ready artwork URL, or null → initials. */
  podcastImage: string | null;
  /** The nomination page. Made absolute for sharing. */
  href: string;
  /** The show's UUID. Empty/absent → the share degrades to a content target. */
  podcastId?: string;
  /** Canonical, no `@`. Empty for an X-less nominee. */
  xHandle?: string | null;
  /** Canonical identity where the surface holds it — used by the money hovers. */
  nomineeProfileId?: string | null;

  /* ── figures ──────────────────────────────────────────────────── */
  votes: number;
  pledgeTotalCents?: number;
  boostTotalCents?: number;
  /** "Vote" on grid cards, "vote" mid-sentence on rails. */
  voteWord?: string;
  /** The window the count names ("this month"). Travels with the figure. */
  voteSuffix?: string;
  /** A surface's own wording for the vote lead ("votes so far"). */
  voteLeadLabel?: string;
  /** Replaces a weak VOTE lead (the dashboard's under-25 rule). Never a money lead. */
  weakVoteLead?: ReactNode;
  /**
   * Drop the stat rows entirely when there is genuinely nothing to state — a
   * board row whose vote count could not be resolved would otherwise print a
   * "0 Votes" nobody claimed. The height law still holds: `.foot` is
   * bottom-aligned, so the card ends level with its neighbours regardless.
   */
  hideEmptyStats?: boolean;

  /* ── activity ─────────────────────────────────────────────────── */
  activity?: readonly NominationActivity[];
  /** The snapshot the activity was read at. Ages are relative to it (g116). */
  activityAsOf?: string;

  /* ── behaviour ────────────────────────────────────────────────── */
  /** PostHog `surface`, for the share event and the card's own analytics. */
  surface: string;
  size?: "grid" | "rail";
  /**
   * What a vote would sign. NULL when the surface cannot identify the pairing
   * (a static landing row with no live show id): the primary then LINKS to the
   * nomination page rather than offering a button that cannot do anything.
   */
  voteTarget?: SignatureTarget | null;
  /** Fired before the vote flow opens, on the link fallback too. */
  onVoteClick?: () => void;
  /** Replaces the vote control with the surface's own next step. */
  primaryAction?: { label: string; href: string; ariaLabel?: string };
  /** False → no primary control at all (a dashboard row with no next step). */
  showVote?: boolean;
  /** Rendered between the ticker and the actions (the dashboard's step tracker). */
  footerSlot?: ReactNode;
  /**
   * Lets a surface wrap the view link (the landing's tracked link).
   *
   * `dataProps` must be spread onto whatever element the surface returns: it
   * carries the card's stable `data-card-view` hook, and a browser check that
   * counts view links has to find them on every surface, not only the ones
   * using the default element.
   */
  renderViewLink?: (args: {
    href: string;
    className: string;
    ariaLabel: string;
    children: ReactNode;
    dataProps: Record<string, string>;
  }) => ReactNode;
  /** `data-*` hooks the host surface's own tests and rails rely on. */
  dataAttrs?: Record<string, string>;
}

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
  voteTarget,
  onVoteClick,
  primaryAction,
  showVote = true,
  footerSlot,
  renderViewLink,
  dataAttrs,
}: NominationCardProps) {
  const [optimisticVotes, setOptimisticVotes] = useState<number | null>(null);
  const [justVoted, setJustVoted] = useState(false);
  const flashTimer = useRef<number>(undefined);

  /*
   * Reading a vote and casting one are different concerns and use different
   * hooks (d12). useQuickVote is READ-ONLY here, so a returning voter sees
   * "Voted" immediately; useEngageQuickVote owns the cast — its trigger()
   * opens the real flow, which is what POSTs through the postNominationSignature
   * chokepoint (analytics, Meta Pixel, favorites refresh, share-image regen).
   */
  const { hasVoted, isLoading, mutate } = useQuickVote({
    podcastId,
    xHandle: xHandle ?? undefined,
  });

  const quickVoteEngage = useEngageQuickVote({
    onVoteSuccess: () => {
      // Only ever set from a vote that actually committed — never derived from
      // `hasVoted`, or a returning already-voted reader gets double-counted.
      setOptimisticVotes(votes + 1);
      setJustVoted(true);
      window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setJustVoted(false), FLASH_MS);
      mutate();
    },
  });

  const shownVotes = optimisticVotes ?? votes;
  const stats = nominationCardStats({
    votes: shownVotes,
    pledgeTotalCents,
    boostTotalCents,
    voteWord,
    voteSuffix,
    voteLeadLabel,
  });

  const text = `${guestName} on ${podcastName}`;
  const { share, canNativeShare, copied } = useShare({
    // ABSOLUTE on purpose: the chokepoint hands `url` straight to the clipboard
    // and to the share intents, where a bare path is useless.
    url: `${SITE_URL}${href}`,
    text: `Vote for ${text}`,
    // A card with no show id cannot name a guest target, so it shares as
    // content rather than mis-attributing the guest event.
    target: podcastId
      ? {
          kind: "guest",
          podcastId,
          nomineeXHandle: xHandle || undefined,
          podcastName,
          nomineeName: guestName,
          voteCount: shownVotes,
        }
      : { kind: "content", contentType: "nomination", title: text },
    surface,
  });

  const handleVote = () => {
    onVoteClick?.();
    if (hasVoted || isLoading || !voteTarget) return;
    quickVoteEngage.trigger(voteTarget);
  };

  const showStats = !hideEmptyStats || shownVotes > 0 || stats.moneyLeads;
  const viewClass = c.viewLink;
  const viewLabel = `View nomination: ${text}`;
  const viewChildren = <>View nomination →</>;
  // Same reason as `data-card-primary`: a stable hook the shipped build keeps.
  // CSS-module class names are hashed and a production build can drop the
  // readable prefix, so a check written against one measures nothing on the
  // build that actually ships.
  const viewProps: Record<string, string> = { "data-card-view": "" };

  return (
    <article
      className={`${c.card} ${size === "rail" ? c.rail : c.grid}`}
      data-nomination-card={size}
      {...dataAttrs}
    >
      <Link href={href} className={c.cardLink} aria-label={`${text} — open the nomination`} />

      <button
        type="button"
        className={c.shareBtn}
        data-card-share=""
        title={copied ? "Link copied" : `Share ${text}`}
        aria-label={copied ? "Link copied" : `Share ${guestName}'s nomination`}
        onClick={() => share(canNativeShare ? "native" : "copy_link")}
      >
        {copied ? (
          <Check size={14} strokeWidth={2.5} aria-hidden="true" />
        ) : (
          <Share2 size={14} aria-hidden="true" />
        )}
      </button>

      <div className={c.marks}>
        <PersonMark name={guestName} image={guestImage} />
        <BlinkerArrow size="sm" />
        <ShowMark name={podcastName} image={podcastImage} />
      </div>

      <h3 className={c.name}>{guestName}</h3>
      <div className={c.showLine}>on {podcastName}</div>

      {showStats && (
        <NominationCardStats
          stats={stats}
          podcastId={podcastId ?? ""}
          nomineeProfileId={nomineeProfileId}
          xHandle={xHandle || null}
          numeralKey={shownVotes}
          numeralClassName={justVoted && !stats.moneyLeads ? c.countTick : undefined}
          weakVoteLead={weakVoteLead}
          classes={{
            row: c.statRow,
            numeral: c.statNumeral,
            label: c.statLabel,
            meta: c.statMeta,
            hover: c.statHover,
          }}
        />
      )}

      {/* The number above is the total; this is the movement behind it. */}
      <div className={c.activity}>
        <NominationActivityTicker
          activity={activity}
          asOf={activityAsOf}
          size={size}
          reserveHeight
        />
      </div>

      <div className={c.foot}>
        {footerSlot ? <div className={c.slot}>{footerSlot}</div> : null}

        <div className={c.actions} aria-live="polite">
          {primaryAction ? (
            <Link
              href={primaryAction.href}
              className={c.voteBtn}
              data-card-primary="next-step"
              aria-label={primaryAction.ariaLabel ?? `${primaryAction.label}: ${text}`}
            >
              {primaryAction.label}
            </Link>
          ) : !showVote ? null : hasVoted ? (
            <span className={c.voteDone} data-card-primary="voted">
              <Check className={c.voteDoneIcon} size={15} strokeWidth={2.5} aria-hidden="true" />
              Voted
            </span>
          ) : voteTarget ? (
            <button
              type="button"
              className={c.voteBtn}
              data-card-primary="vote"
              onClick={handleVote}
              disabled={isLoading}
            >
              <ChevronUp size={15} strokeWidth={2.5} aria-hidden="true" />
              Vote
            </button>
          ) : (
            // No live identity for this pairing: the nomination page is where a
            // vote can still be cast, so the primary goes there rather than
            // being a button that quietly does nothing.
            <Link
              href={href}
              className={c.voteBtn}
              data-card-primary="vote-link"
              aria-label={`Vote: ${text}`}
              onClick={() => onVoteClick?.()}
            >
              <ChevronUp size={15} strokeWidth={2.5} aria-hidden="true" />
              Vote
            </Link>
          )}

          {renderViewLink ? (
            renderViewLink({
              href,
              className: viewClass,
              ariaLabel: viewLabel,
              children: viewChildren,
              dataProps: viewProps,
            })
          ) : (
            <Link href={href} className={viewClass} aria-label={viewLabel} {...viewProps}>
              {viewChildren}
            </Link>
          )}
        </div>
      </div>

      {quickVoteEngage.modal}
    </article>
  );
}

export default NominationCard;
