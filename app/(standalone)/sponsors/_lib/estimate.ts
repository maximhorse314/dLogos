import { SPONSOR_TIER_ORDER, SPONSOR_TIER_PROMO, type SponsorTier } from "@/lib/nomination/sponsorTiers";

/**
 * The sponsorship estimate, kept pure so it is tested on its own
 * (`__tests__/estimate.test.ts`).
 *
 * The model has two inputs we can point to and nothing else:
 *
 * - **Reach per vote.** Two dLogos campaigns: the Lily Tang Williams campaign
 *   (800 votes, 250,000 impressions, about 312 per vote) and both campaigns
 *   together (2,045 votes, 1M impressions, about 489 per vote). A
 *   nomination's reach is its votes times that rate, low to high. These are
 *   the figures dLogos reported for those campaigns, not a fresh audit, and
 *   impressions count views, not unique people; the page says so.
 * - **The price**, from the tier registry (`SPONSOR_TIER_PROMO`).
 *
 * Effective CPM is price per thousand impressions. The comparison is a
 * 60-second host-read podcast ad at the average Libsyn AdvertiseCast reports.
 */

export const CAMPAIGN_BASIS = {
  lily: { name: "Lily Tang Williams", when: "April 2025", votes: 800, impressions: 250_000 },
  combined: { names: "Lily Tang Williams and Richard Heart", votes: 2_045, impressions: 1_000_000 },
} as const;

export const IMPRESSIONS_PER_VOTE = {
  low: CAMPAIGN_BASIS.lily.impressions / CAMPAIGN_BASIS.lily.votes,
  high: CAMPAIGN_BASIS.combined.impressions / CAMPAIGN_BASIS.combined.votes,
} as const;

/** Average CPM for a 60-second, host-read podcast ad. */
export const HOST_READ_CPM = {
  low: 24,
  high: 26,
  source: { name: "Libsyn AdvertiseCast", url: "https://advertising.libsyn.com/podcast-advertising-rates" },
} as const;

export interface Range {
  low: number;
  high: number;
}

/** A nomination's expected reach: its votes at the two campaigns' rates. */
export function reachFor(votes: number): Range {
  const v = Math.max(0, votes);
  return { low: Math.round(v * IMPRESSIONS_PER_VOTE.low), high: Math.round(v * IMPRESSIONS_PER_VOTE.high) };
}

/** Price per thousand impressions, or null when there is nothing to divide by. */
export function cpm(priceUsd: number, impressions: number): number | null {
  if (!(impressions > 0)) return null;
  return (priceUsd / impressions) * 1000;
}

/** Effective CPM over a reach range: the high reach gives the low CPM. */
export function cpmRange(priceUsd: number, reach: Range): Range | null {
  const low = cpm(priceUsd, reach.high);
  const high = cpm(priceUsd, reach.low);
  return low === null || high === null ? null : { low, high };
}

/** What the same money buys as 60-second host-read ads. */
export function hostReadReach(priceUsd: number): Range {
  return {
    low: Math.round((priceUsd / HOST_READ_CPM.high) * 1000),
    high: Math.round((priceUsd / HOST_READ_CPM.low) * 1000),
  };
}

export interface TierPrice {
  tier: SponsorTier;
  label: string;
  fromUsd: number;
  slots: number;
}

/** Display names on /sponsors: the nomination page's "Gold" is the presenting tier. */
export const TIER_LABEL: Record<SponsorTier, string> = { gold: "Presenting", silver: "Silver", bronze: "Bronze" };

export const TIER_PRICES: TierPrice[] = SPONSOR_TIER_ORDER.map((tier) => ({
  tier,
  label: TIER_LABEL[tier],
  fromUsd: SPONSOR_TIER_PROMO[tier].fromUsd,
  slots: SPONSOR_TIER_PROMO[tier].slots,
}));

/** Slots on one nomination page, across the tiers. */
export const SLOTS_PER_PAGE = TIER_PRICES.reduce((sum, t) => sum + t.slots, 0);

/** The best tier a budget covers, or null below the lowest price. */
export function bestTierFor(budgetUsd: number): SponsorTier | null {
  return TIER_PRICES.find((t) => t.fromUsd <= budgetUsd)?.tier ?? null;
}

export function priceOf(tier: SponsorTier): number {
  return SPONSOR_TIER_PROMO[tier].fromUsd;
}

export const BUDGET = { min: 500, max: 20_000, step: 250, initial: 5_000 } as const;

/** One line under the budget: what the money covers, named by tier. */
export function budgetHint(budgetUsd: number): string {
  const tier = bestTierFor(budgetUsd);
  if (!tier) return `Below the bronze price of ${formatUsd(priceOf("bronze"))}.`;
  const label = tier === "gold" ? "a presenting slot" : tier === "silver" ? "a silver slot" : "a bronze slot";
  const count = Math.floor(budgetUsd / priceOf(tier));
  if (tier === "gold" && count >= 2) return `Covers presenting on ${count} nominations.`;
  return `Covers ${label}.`;
}

export interface Rankable {
  domains: string[];
  votes: number;
}

/**
 * Nominations ordered for a sponsor: the ones that cover any picked topic
 * first, and among those the most votes first (reach is what the money buys),
 * then the closer fit. With no topics picked it is a plain votes ranking.
 * Stable, non-mutating.
 *
 * Not "closest fit first": most live nominations are small, so a perfect fit
 * with a dozen votes would push a conversation with a thousand votes off the
 * list, and the estimate for it is mostly noise.
 */
export function rankByFit<T extends Rankable>(items: readonly T[], picked: readonly string[]): (T & { fit: number })[] {
  const want = new Set(picked);
  return items
    .map((item, index) => ({ item, index, fit: item.domains.filter((d) => want.has(d)).length }))
    .sort(
      (a, b) =>
        Number(b.fit > 0) - Number(a.fit > 0) || b.item.votes - a.item.votes || b.fit - a.fit || a.index - b.index,
    )
    .map(({ item, fit }) => ({ ...item, fit }));
}

/**
 * The fewest votes a nomination needs to be estimated. Below it the reach is
 * a few thousand impressions and the CPM says more about the page's age than
 * about the sponsorship. Only used when enough pages clear it.
 */
export const MIN_ESTIMATE_VOTES = 25;
const MIN_ESTIMATE_POOL = 6;

/** The pool the estimator ranks: pages with enough votes, or all of them when too few have. */
export function estimatePool<T extends { votes: number }>(items: readonly T[]): T[] {
  const ready = items.filter((n) => n.votes >= MIN_ESTIMATE_VOTES);
  return ready.length >= MIN_ESTIMATE_POOL ? ready : [...items];
}

/** "$5,000". */
export function formatUsd(usd: number): string {
  return `$${Math.round(usd).toLocaleString("en-US")}`;
}

/** "$31", "$4.2": a CPM, with a decimal only where whole dollars would hide the difference. */
export function formatCpm(usd: number): string {
  return usd < 10 ? `$${usd.toFixed(1)}` : `$${Math.round(usd).toLocaleString("en-US")}`;
}

/** "104K", "1.2M", "850". */
export function formatCompact(n: number): string {
  const v = Math.round(n);
  if (v >= 1_000_000) return `${Number((v / 1_000_000).toFixed(1))}M`;
  if (v >= 10_000) return `${Math.round(v / 1000)}K`;
  if (v >= 1_000) return `${Number((v / 1000).toFixed(1))}K`;
  return v.toLocaleString("en-US");
}

/** "104K to 163K", or one figure when both ends round the same. */
export function formatRange(range: Range, format: (n: number) => string = formatCompact): string {
  const low = format(range.low);
  const high = format(range.high);
  return low === high ? low : `${low} to ${high}`;
}
