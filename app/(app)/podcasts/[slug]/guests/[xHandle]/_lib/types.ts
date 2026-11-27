import type { MoneyFlagGates, NominationIds, SectionVisibility } from "@/services/nominations";
import type { ResolvedNominee } from "@/utils/nomineeIdentity";

/**
 * Route-local types for the nomination page's App Router data layer.
 *
 * Deliberately loose on RPC row shapes (`any`), matching the Pages route's own
 * style for the same bundle RPCs — the value here is the function boundary
 * (primitives in, a named shape out), not re-typing every JSONB column.
 */

export type NominationRouteParams = {
  podcastSlug: string;
  nomineeSlug: string;
};

/** The verified identity fields a loader needs — never the whole cookie
 *  payload, so a loader's signature stays primitives-only for `cache()`. */
export type ViewerIdentityPrimitives = {
  profileId: string | null;
  email: string | null;
};

export type { NominationGate } from "@/services/nominations";

export interface NominationCore {
  podcast: any;
  nomination: any;
  nominee: any;
  resolvedNominee: ResolvedNominee;
  nomineeCacheKey: string;
  pageConfig: any | null;
  metadataRow: any | null;
  signatureCount: number;
  sharesCount: number;
  pageViewsCount: number;
  shareTemplates: any[];
  sponsors: any[];
  hostProfiles: any[];
  pledgeEnabled: boolean;
  pledgeStats: any | null;
  /** The pair's ids, resolved once per request by this read; null for a nominee without a profile id. Every bundle and action takes these. */
  ids: NominationIds | null;
  /** The bundles' section switches (`page_config.sections` over the defaults), resolved by the core read. */
  visibility: SectionVisibility;
  /** The supporter rows' money switches (`boost_enabled`, the nomination's pledging). */
  moneyFlagGates: MoneyFlagGates;
}

export interface NominationSections {
  topics: any[];
  questions: any[];
  totalTopics: number;
  totalQuestions: number;
  signatures: any[];
  featuredSignatures: any[];
  totalSignatures: number;
  totalFeaturedSignatures: number;
  videos: any[];
}

export interface NominationDiscovery {
  otherNominees: any[];
  crossPodcastVotes: any[];
}

export interface NominationViewer {
  signature: any | null;
  signerStats: any | null;
  inviteCode: string | null;
  profile: any | null;
  /** Their paid boosts on the pair, in cents (0 while the show takes none). */
  boostCents: number;
  /** They starred the pair. */
  favorited: boolean;
}

export interface NominationPledging {
  board: any[];
}

export interface NominationBoosting {
  boost_enabled: boolean;
  boost_count: number;
  total_amount_cents: number;
  boosts: any[];
  my_amount_cents: number;
  my_boost_count: number;
  my_last_paid_at: string | null;
}

export type SignatureFilter = "all" | "featured" | "comments";

export interface SignaturesPage {
  signatures: any[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}
