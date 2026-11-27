import { formatCents } from "@/lib/pledging/shared";
import s from "@/app/_shared/styles/nominationMoneyBadges.module.css";
import { ContributorsHover } from "../../islands/ContributorsHover";

/**
 * "$500 Pledged" in gold and "$1,000 Boosted" in blue, side by side — the
 * server copy of `components/pledges/NominationMoneyBadges.tsx`'s badges.
 * Hidden at zero (P6a's display law); the pledged badge also drops when the
 * pledging UI is off for this host. `hover` (a row surface: the speaker
 * profile's board) wraps each badge in its lazy top-contributors card
 * (`ContributorsHover`); cards leave it off, as the Pages cards do.
 */
export function MoneyBadges({
  pledgeTotalCents,
  boostTotalCents,
  pledgingUi,
  className,
  hover,
}: {
  pledgeTotalCents?: number;
  boostTotalCents?: number;
  pledgingUi: boolean;
  className?: string;
  /** The nomination the badges belong to, for the top-contributors hover. */
  hover?: { podcastId: string; nomineeProfileId: string };
}) {
  const showPledge = pledgingUi && Number.isFinite(pledgeTotalCents) && (pledgeTotalCents as number) > 0;
  const boosted = Number.isFinite(boostTotalCents) && (boostTotalCents as number) > 0;
  if (!showPledge && !boosted) return null;
  const withHover = (kind: "pledge" | "boost", badge: React.ReactNode) =>
    hover ? (
      <ContributorsHover kind={kind} podcastId={hover.podcastId} nomineeProfileId={hover.nomineeProfileId}>
        {badge}
      </ContributorsHover>
    ) : (
      badge
    );
  return (
    <span className={className ? `${s.badges} ${className}` : s.badges} data-money-badges="true">
      {showPledge &&
        withHover("pledge", <span className={`${s.badge} ${s.pledge}`}>{`${formatCents(pledgeTotalCents as number)} Pledged`}</span>)}
      {boosted && withHover("boost", <span className={`${s.badge} ${s.boost}`}>{`${formatCents(boostTotalCents as number)} Boosted`}</span>)}
    </span>
  );
}
