import {
  loadNominationActivity,
  loadNominationCore,
  loadNominationDiscovery,
  loadNominationLive,
  loadNominationOgPage,
  loadNominationSections,
  loadNominationSectionsLive,
  loadNominationViewer,
  NO_BOOSTS,
} from "./loaders";
import { loadRecentVotes } from "./gapLoaders";
import { loadNominationBeneficiary, loadSectionPages } from "./loaders/sectionPages";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import type { NominationCore } from "./types";

/**
 * EVERY READ THE PAGE MAKES, IN ONE PLACE, BY TIER.
 *
 * Each getter calls a `cache()`-wrapped loader with primitives, so calling it again (from
 * another region, a body re-rendered in a Server Action, `generateMetadata`) returns the SAME
 * in-flight promise. Sections read `model.data.<x>()`; nothing hands promises down through props.
 *
 * - `createPageData`: the cached reads (entity / content tier), keyed by the slug pair alone.
 *   This is all the shared page model carries, so a cached region cannot reach a live read.
 * - `createLiveData`: the per-request reads (counts, boards, the activity feed, the viewer's
 *   row), for the live and viewer holes only (`liveModel.ts`).
 */
export interface PageDataKey {
  podcastSlug: string;
  nomineeSlug: string;
}

export function createPageData(k: PageDataKey) {
  return {
    /** The entity statement's core (the hero, the nav, the head, the 404). */
    core: () => loadNominationCore(k.podcastSlug, k.nomineeSlug),
    /** The same statement's og:image page facts (the head, the JSON-LD). */
    ogPage: () => loadNominationOgPage(k.podcastSlug, k.nomineeSlug),
    sections: () => loadNominationSections(k.podcastSlug, k.nomineeSlug),
    discovery: () => loadNominationDiscovery(k.podcastSlug, k.nomineeSlug),
    /** The section pages statement (beneficiary, voices, Shape, catalysts, updates: `loaders/sectionPages.ts`). */
    sectionPages: () => loadSectionPages(k.podcastSlug, k.nomineeSlug),
    beneficiary: () => loadNominationBeneficiary(k.podcastSlug, k.nomineeSlug),
    /** Site-wide ("You Might Also Enjoy"). */
    recentVotes: () => loadRecentVotes(),
  };
}

export type PageData = ReturnType<typeof createPageData>;

const EMPTY_COMMENTS = {
  signatures: [],
  pagination: { page: 1, limit: 0, total: 0, totalPages: 1, hasMore: false },
};

/** The Comments tab when the live read failed: no rows, at the tab's size (as its own read answered). */
const FAILED_COMMENTS = {
  signatures: [],
  pagination: { page: 1, limit: NOMINATION_PAGE_LIMITS.signatures, total: 0, totalPages: 1, hasMore: false },
};

/**
 * The live reads. `profileId` / `email` are the verified viewer's (null when signed out);
 * `pledgeReady` is whether the page shows pledging (the model's, or its promise). Everything but the activity feed
 * and the viewer's row comes from ONE statement (`loadNominationLive`), so every getter below is the
 * same promise; a getter keeps its fallback when that read failed. Every read is keyed by the route's
 * slugs (the statements resolve the pair), so `startLiveReads` can start them before `core` answers.
 */
export function createLiveData(
  k: PageDataKey,
  core: NominationCore,
  viewer: { profileId: string | null; email: string | null },
  pledgeReady: boolean | Promise<boolean>,
) {
  const known = Boolean(core.ids);
  const live = () => (known ? loadNominationLive(k.podcastSlug, k.nomineeSlug) : Promise.resolve(null));
  /** A pledge part, only where the page shows pledging (the bundle reads it either way). `pledgeReady`
   *  may still be in flight (the live entity model's): only a pledge part waits for it. */
  const pledgePart = <T>(part: (l: NonNullable<Awaited<ReturnType<typeof live>>>) => T) =>
    Promise.resolve(pledgeReady).then((ready) => (ready ? live().then((l) => (l ? part(l) : null)) : null));
  return {
    /** The cached sections bundle with its supporter lists read per request (the live holes'). */
    sections: () => (known ? loadNominationSectionsLive(k.podcastSlug, k.nomineeSlug) : loadNominationSections(k.podcastSlug, k.nomineeSlug)),
    activity: () => (known ? loadNominationActivity(k.podcastSlug, k.nomineeSlug) : Promise.resolve([])),
    /** The pledge board; `null` when the read failed or the page shows no pledging. */
    pledging: () => pledgePart((l) => l.pledging),
    boosting: () => live().then((l) => l?.boosting ?? NO_BOOSTS),
    /** The viewer's own state (signature, stats, boost cents, star): ONE statement, by the route's slugs. */
    viewer: () => (known ? loadNominationViewer(k.podcastSlug, k.nomineeSlug, viewer.profileId, viewer.email) : Promise.resolve(null)),
    counts: () => live().then((l) => l?.counts ?? null),
    pledgeStats: () => pledgePart((l) => l.pledgeStats),
    /** What the count lines show, as it is now: the vote count and, where the page shows pledging, the
     *  pledge totals; each the saved page's (`core`) when the live read failed. A live hole awaits this
     *  only where it renders a count, so a hole that shows none never waits for the live statement. */
    tally: (): Promise<LiveTally> =>
      Promise.all([live(), pledgeReady]).then(([l, ready]) => ({
        signatureCount: l?.counts.signatureCount ?? core.signatureCount,
        pledgeStats: (ready ? l?.pledgeStats : null) ?? core.pledgeStats,
      })),
    comments: () => (known ? live().then((l) => l?.comments ?? FAILED_COMMENTS) : Promise.resolve(EMPTY_COMMENTS)),
    pledgeActivity: () => (core.pledgeEnabled ? live().then((l) => l?.pledgeActivity ?? []) : Promise.resolve([])),
    /** What each cause has been pledged (the Pledges ledger); `null` when the read failed or the page shows no pledging. */
    pledgeTotalsByCause: () => pledgePart((l) => l.pledgeTotalsByCause),
  };
}

export type LiveData = ReturnType<typeof createLiveData>;

/** The live counts a count line renders (`LiveData.tally`). */
export interface LiveTally {
  signatureCount: NominationCore["signatureCount"];
  pledgeStats: NominationCore["pledgeStats"];
}
