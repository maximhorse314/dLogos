import type { ReactNode } from "react";
import type { ExploreNomination } from "@/lib/explore/types";
import { FlowVoteLink } from "../../votes/FlowVoteLink";
import { NominationCard } from "../nominationCard/NominationCard";

/**
 * `ExploreNomination` → the shared nomination card (the server copy of
 * `components/explore-delphi/ExploreNominationCard.tsx`). The Vote control is
 * a link into the App Router nominate flow on this pair (quick entry), keyed on
 * the nominee's profile SLUG — the flow refuses X handles, and a pair without a
 * slug falls back to the nomination page, as the Pages card did with no target.
 * The list is built at deploy, so the link reads the pair's pledge offer in its own
 * hole (`FlowVoteLink`, one batched read for the page) and pends until then.
 */
export function ExploreNominationCard({
  nomination: n,
  size = "grid",
  surface,
  voteSuffix,
  activityAsOf,
  returnTo,
  pledgingUi,
  live,
}: {
  nomination: ExploreNomination;
  size?: "grid" | "rail";
  surface: string;
  voteSuffix?: string;
  activityAsOf?: string;
  /** The page's own App Router path — the flow's `back=`. */
  returnTo: string;
  pledgingUi: boolean;
  /** The card's live numbers (`live.tsx`), on a page built at deploy. */
  live?: ReactNode;
}) {
  const votePair = n.podcastId && n.podcastSlug && n.nomineeSlug ? { podcast: n.podcastSlug, guest: n.nomineeSlug } : null;
  return (
    <NominationCard
      size={size}
      surface={surface}
      guestName={n.guest}
      guestImage={n.guestImage}
      podcastName={n.podcast}
      podcastImage={n.podcastImage}
      href={n.href}
      podcastId={n.podcastId}
      xHandle={n.xHandle}
      nomineeProfileId={n.nomineeProfileId}
      votes={n.votes}
      pledgeTotalCents={n.pledgeTotalCents}
      boostTotalCents={n.boostTotalCents}
      voteWord={size === "rail" ? "vote" : undefined}
      voteSuffix={voteSuffix}
      activity={n.activity}
      activityAsOf={activityAsOf}
      voteHref={null}
      renderVote={votePair ? (link) => <FlowVoteLink {...votePair} returnTo={returnTo} {...link} /> : undefined}
      pledgingUi={pledgingUi}
      live={live}
    />
  );
}
