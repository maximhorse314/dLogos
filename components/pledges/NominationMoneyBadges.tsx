"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCents } from "@/lib/pledging/shared";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import { buildSupporterRows } from "@/lib/nomination/supporterRows";
import { pledgeKeys } from "@/lib/queryKeys";
import s from "@/app/_shared/styles/nominationMoneyBadges.module.css";

/**
 * THE MONEY BADGES — the one treatment every nomination card is converging on.
 *
 * "$500 Pledged" in gold and "$1,000 Boosted" in blue, side by side, and a hover
 * that names the top three contributors of each kind. It replaced the retired
 * PledgeTotalChip's sentence form ("Pledged $X from N backers").
 *
 * IT BELONGS TO THE ROW SURFACES NOW — the podcast page's nomination board and
 * the speaker profile's wanted-on rows, where a row has one line to say
 * everything in. Nomination CARDS retired it: a card states the same two
 * figures as its own two rows (`lib/pledging/cardPrimaryStat` +
 * `NominationCardStats`), and carrying the pill as well made a money card three
 * grammars tall next to the vote-only card beside it. The hover machinery below
 * is shared with those rows — see `NominationPledgeHover` / `NominationBoostHover`.
 *
 * THE LAWS IT KEEPS from the chip it replaces:
 *   * HIDDEN AT ZERO (P6a's display law). No badge without real money — never a
 *     `$0`, and a nomination with neither kind renders nothing at all.
 *   * GOLD IS PLEDGE, BLUE IS BOOST — the same colour language as the backing
 *     row's buttons and the supporters rail's rings, learned once.
 *   * NAMES AND TOTALS USE DIFFERENT PREDICATES. The badge itself is a TOTAL
 *     (counts private money); the hover NAMES people, so the pledge side reads
 *     the leaderboard route (`pledge_on_leaderboard` — private and failed rows
 *     have no entry) and the boost side aggregates the public boost history.
 *     A private backer's money is inside the badge figure and absent from the
 *     hover, and that disagreement is correct.
 *
 * THE HOVER FETCHES LAZILY. A discovery grid renders hundreds of these; the
 * top-three read fires on first open only (TanStack, keyed per nomination) and
 * is shared across the card's re-renders. Amounts come from the same rows that
 * name the people, so a name is never beside a figure from another predicate.
 */

export interface NominationMoneyBadgesProps {
  podcastId: string;
  /** Canonical nominee identity; preferred by both hover endpoints. */
  nomineeProfileId?: string | null;
  /** Legacy identity, accepted by both endpoints; enough on cards that carry no id. */
  xHandle?: string | null;
  pledgeTotalCents?: number;
  boostTotalCents?: number;
  /** The host's layout hook. The badges own their type and colour, not their box. */
  className?: string;
}

interface TopContributor {
  name: string;
  amountCents: number;
}

function nomineeQuery(nomineeProfileId?: string | null, xHandle?: string | null): string | null {
  if (nomineeProfileId) return `nominee_profile_id=${encodeURIComponent(nomineeProfileId)}`;
  if (xHandle) return `x_handle=${encodeURIComponent(xHandle)}`;
  return null;
}

async function fetchTopPledgers(podcastId: string, query: string): Promise<TopContributor[]> {
  const response = await fetch(`/api/v2/podcasts/${podcastId}/pledge-leaderboard?${query}&limit=3`);
  const payload = await response.json();
  if (!response.ok || !payload?.success) return [];
  const entries = payload.data?.leaderboard?.entries ?? payload.data?.entries ?? [];
  return entries.slice(0, 3).map((entry: { display_name?: string; total_amount_cents?: number }) => ({
    name: entry.display_name || "A backer",
    amountCents: Number(entry.total_amount_cents) || 0,
  }));
}

async function fetchTopBoosters(podcastId: string, query: string): Promise<TopContributor[]> {
  const response = await fetch(`/api/v2/podcasts/${podcastId}/boost-history?${query}&limit=50`);
  const payload = await response.json();
  if (!response.ok || !payload?.success) return [];
  const boosts = (payload.data?.boosts ?? []).map(
    (b: { id: string; profile_id: string | null; display_name: string; avatar_url: string | null; amount_cents: number; paid_at: string | null }) => ({
      id: b.id,
      profileId: b.profile_id,
      displayName: b.display_name || "Supporter",
      avatarUrl: b.avatar_url,
      amountCents: b.amount_cents,
      at: b.paid_at,
    })
  );
  // The same aggregation the Supporters rail's "Top Boosters" order uses: summed
  // per profile, identity-less rows kept separate. One definition of a top
  // booster, not a second one for tooltips.
  return buildSupporterRows({ boosts }, "boosters", 3).map((row) => ({
    name: row.displayName,
    amountCents: row.boostCents,
  }));
}

function ContributorsHover({
  kind,
  podcastId,
  nomineeKey,
  query,
  triggerClassName,
  children,
}: {
  kind: "pledge" | "boost";
  podcastId: string;
  nomineeKey: string;
  query: string | null;
  /** Overridable so a promoted headline figure is not squeezed into a pill. */
  triggerClassName?: string;
  children: ReactNode;
}) {
  /*
   * A LATCH, NOT A CONTROLLED TOOLTIP. The first version passed `open` +
   * `onOpenChange` into Radix to gate the lazy fetch, and the tooltip never
   * opened again after mount — controlling the root replaces its own
   * hover/focus state machine, so the delayed open it schedules is discarded.
   * Radix keeps its native behaviour; we only LISTEN for the first open to arm
   * the query, and the latch never un-arms (a fetched list may as well stay).
   */
  const [hasOpened, setHasOpened] = useState(false);

  const top = useQuery({
    queryKey: pledgeKeys.badgeTopContributors(kind, podcastId, nomineeKey),
    queryFn: () =>
      kind === "pledge"
        ? fetchTopPledgers(podcastId, query as string)
        : fetchTopBoosters(podcastId, query as string),
    // Fired on first hover only — a grid of hundreds must not fan out on mount.
    enabled: hasOpened && query !== null,
    staleTime: 60_000,
  });

  // A card without either identity cannot ask who contributed; the figure still
  // stands, it just carries no hover.
  if (query === null) return <>{children}</>;

  return (
    <Tooltip onOpenChange={(next) => next && setHasOpened(true)} delayDuration={150}>
      <TooltipTrigger asChild>
        <span tabIndex={0} className={triggerClassName ?? s.trigger}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className={s.tip}>
        <p className={s.tipTitle}>{kind === "pledge" ? "Top backers" : "Top boosters"}</p>
        {top.isLoading ? (
          <p className={s.tipQuiet}>Loading…</p>
        ) : (top.data?.length ?? 0) === 0 ? (
          /* Real state, not an error: every contributor of this kind chose privacy
             (badge counts them; the naming predicate excludes them). */
          <p className={s.tipQuiet}>Contributors are not shown by choice.</p>
        ) : (
          <ul className={s.tipList}>
            {(top.data ?? []).map((contributor, index) => (
              <li key={`${contributor.name}-${index}`} className={s.tipRow}>
                <span className={s.tipName}>{contributor.name}</span>
                <span className={s.tipAmount}>{formatCents(contributor.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

export function NominationMoneyBadges({
  podcastId,
  nomineeProfileId,
  xHandle,
  pledgeTotalCents,
  boostTotalCents,
  className,
}: NominationMoneyBadgesProps) {
  /*
   * The gate sits INSIDE the badge component, so every row surface that renders money
   * (the podcast board, the speaker profile's wanted-on rows, the explore closer) drops
   * its pledged badge together. Boost is untouched — it is live and unflagged — so a
   * nomination carrying only pledges renders nothing here while one carrying a boost
   * still states it.
   */
  const pledgingUi = usePledgingUiEnabled();
  const showPledge =
    pledgingUi && Number.isFinite(pledgeTotalCents) && (pledgeTotalCents as number) > 0;
  const boosted = Number.isFinite(boostTotalCents) && (boostTotalCents as number) > 0;
  if (!showPledge && !boosted) return null;

  const query = nomineeQuery(nomineeProfileId, xHandle);
  const nomineeKey = nomineeProfileId ?? xHandle ?? "general";

  return (
    <TooltipProvider delayDuration={150}>
      <span className={className ? `${s.badges} ${className}` : s.badges} data-money-badges="true">
        {showPledge && (
          <ContributorsHover
            kind="pledge"
            podcastId={podcastId}
            nomineeKey={nomineeKey}
            query={query}
          >
            <span className={`${s.badge} ${s.pledge}`}>
              {`${formatCents(pledgeTotalCents as number)} Pledged`}
            </span>
          </ContributorsHover>
        )}
        {boosted && (
          <ContributorsHover
            kind="boost"
            podcastId={podcastId}
            nomineeKey={nomineeKey}
            query={query}
          >
            <span className={`${s.badge} ${s.boost}`}>
              {`${formatCents(boostTotalCents as number)} Boosted`}
            </span>
          </ContributorsHover>
        )}
      </span>
    </TooltipProvider>
  );
}

/**
 * A badge's top-contributors hover, without the badge.
 *
 * The pill is retired from every nomination CARD (its two figures are the
 * card's own two rows now — see `lib/pledging/cardPrimaryStat`), but the pill
 * was also the only place a card could name WHO put the money in. These wrap
 * the card's own figures in exactly the same lazy top-three read, so the hover
 * follows the number instead of dying with the pill. Same predicate, same query
 * key, so a figure here and a badge on a leaderboard elsewhere on the page
 * share one fetch. A card with no nominee identity renders its figure with no
 * hover, exactly as the badge did.
 */
function IdentityContributorsHover({
  kind,
  podcastId,
  nomineeProfileId,
  xHandle,
  triggerClassName,
  children,
}: {
  kind: "pledge" | "boost";
  podcastId: string;
  nomineeProfileId?: string | null;
  xHandle?: string | null;
  triggerClassName?: string;
  children: ReactNode;
}) {
  const pledgingUi = usePledgingUiEnabled();
  const query = nomineeQuery(nomineeProfileId, xHandle);
  // A pledged figure that survives a caller's own gate still must not open a
  // top-BACKERS card on production. The figure renders bare; the hover does not.
  if (kind === "pledge" && !pledgingUi) return <>{children}</>;
  if (!podcastId || query === null) return <>{children}</>;

  return (
    <TooltipProvider delayDuration={150}>
      <ContributorsHover
        kind={kind}
        podcastId={podcastId}
        nomineeKey={nomineeProfileId ?? xHandle ?? "general"}
        query={query}
        triggerClassName={triggerClassName}
      >
        {children}
      </ContributorsHover>
    </TooltipProvider>
  );
}

export type NominationContributorsHoverProps = {
  podcastId: string;
  nomineeProfileId?: string | null;
  xHandle?: string | null;
  triggerClassName?: string;
  children: ReactNode;
};

/** Top backers, around a pledged figure. */
export function NominationPledgeHover(props: NominationContributorsHoverProps) {
  return <IdentityContributorsHover kind="pledge" {...props} />;
}

/** Top boosters, around a boosted figure. */
export function NominationBoostHover(props: NominationContributorsHoverProps) {
  return <IdentityContributorsHover kind="boost" {...props} />;
}
