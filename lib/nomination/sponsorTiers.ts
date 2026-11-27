// Sponsor tier model. `tier` lives in each sponsor's `metadata` jsonb so it
// stays extensible. This module is the single source of truth for ranking and
// labelling; visual styling (icons/colors) lives in the components.

export type SponsorTier = "gold" | "silver" | "bronze";

/** Tier display order, top to bottom. */
export const SPONSOR_TIER_ORDER: SponsorTier[] = ["gold", "silver", "bronze"];

interface TierMeta {
  /** Section label for the tiered "Sponsored By" block. */
  label: string;
  /** 0 = most visibility. */
  rank: number;
}

export const SPONSOR_TIERS: Record<SponsorTier, TierMeta> = {
  gold: { label: "Gold sponsors", rank: 0 },
  silver: { label: "Silver sponsors", rank: 1 },
  bronze: { label: "Bronze sponsors", rank: 2 },
};

/**
 * Promotional ("pitch") config per tier — the sponsorship inventory shown in
 * promo mode (?promo=1) so the page can be shared with prospective sponsors.
 * These are sales defaults, independent of who's actually seeded.
 */
export interface TierPromo {
  /** Marketing name, e.g. "Presenting Sponsor". */
  pitchLabel: string;
  /** Number of slots available at this tier. */
  slots: number;
  /**
   * The starting price per nomination, in whole US dollars. `/sponsors` prices
   * its tiers and its estimator from this; `priceLabel` is the same number in
   * short form, and `sponsorTiers.test.ts` pins the two together.
   */
  fromUsd: number;
  /** Short price label, e.g. "from $5K". */
  priceLabel: string;
  /** Sublabel under the "YOUR BRAND" placeholder, e.g. "Founding Presenting Sponsor". */
  placeholderSublabel?: string;
  /** CTA button label, e.g. "Become a sponsor". */
  cta: string;
}

export const SPONSOR_TIER_PROMO: Record<SponsorTier, TierPromo> = {
  gold: {
    pitchLabel: "Presenting Sponsor",
    slots: 3,
    fromUsd: 5000,
    priceLabel: "from $5K",
    placeholderSublabel: "Founding Presenting Sponsor",
    cta: "Become the presenting sponsor",
  },
  silver: {
    pitchLabel: "Silver Sponsor",
    slots: 5,
    fromUsd: 1500,
    priceLabel: "from $1.5K",
    cta: "Become a sponsor",
  },
  bronze: {
    pitchLabel: "Bronze Sponsor",
    slots: 3,
    fromUsd: 500,
    priceLabel: "from $500",
    cta: "Bronze from $500",
  },
};

/** Minimal shape needed for tier ranking. */
export interface TierSortable {
  metadata?: Record<string, unknown> | null;
  sort_order?: number | null;
}

/**
 * Resolve a sponsor's tier from its metadata. Unknown/missing tiers fall back to
 * "bronze" (base visibility). Legacy presenting/premier/supporting values map
 * onto gold/silver/bronze for back-compat with any earlier rows.
 */
export function tierOf(sponsor: TierSortable): SponsorTier {
  const raw = String(sponsor.metadata?.["tier"] ?? "").toLowerCase();
  switch (raw) {
    case "gold":
    case "presenting":
      return "gold";
    case "silver":
    case "premier":
      return "silver";
    case "bronze":
    case "supporting":
      return "bronze";
    default:
      return "bronze";
  }
}

export function rankOf(sponsor: TierSortable): number {
  return SPONSOR_TIERS[tierOf(sponsor)].rank;
}

/**
 * Sort sponsors by tier rank (gold → silver → bronze) then by `sort_order`
 * within a tier. Stable, non-mutating.
 */
export function sortSponsorsByTier<T extends TierSortable>(sponsors: T[]): T[] {
  return [...sponsors].sort((a, b) => {
    const byRank = rankOf(a) - rankOf(b);
    if (byRank !== 0) return byRank;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  });
}

/**
 * Group sponsors into tier buckets in display order, omitting empty tiers.
 * Each bucket's sponsors are ordered by `sort_order`.
 */
export function groupSponsorsByTier<T extends TierSortable>(
  sponsors: T[]
): Array<{ tier: SponsorTier; sponsors: T[] }> {
  return SPONSOR_TIER_ORDER.map((tier) => ({
    tier,
    sponsors: sponsors
      .filter((s) => tierOf(s) === tier)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
  })).filter((g) => g.sponsors.length > 0);
}
