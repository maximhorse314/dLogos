import { cache } from "react";
import { cacheLife } from "next/cache";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { MISS_LIFE, nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import type { Db } from "@/db/client";
import { callService } from "@/lib/services/callService";
import {
  getNominationPageContent,
  getNominationPageEntity,
  getNominationPageLive,
  getNominationViewer,
  type NominationCounts,
  type NominationPageLiveQuery,
} from "@/services/nominations";
import { resolvePerson } from "@/services/profiles";
import { NOMINATION_PAGE_LIMITS, resolveDeviceLimit } from "@/lib/nomination/pageLimits";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import { nomineeKey, type ResolvedNominee } from "@/utils/nomineeIdentity";
import { formatTwitterHandle } from "@/utils/utils";
import { sortSponsorsByTier } from "@/lib/nomination/sponsorTiers";
import type { ResolvedPage } from "@/services/shareCards";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { listPairActivity } from "@/services/discovery";
import { toEmbeddedLinks, type EmbeddedLinks } from "@/app/_shared/sections/voices/load";
import { toPodcastActivity } from "@/lib/activity/rows";
import type { PodcastActivity } from "@/lib/activity/types";
import type { PledgeStats } from "@/interfaces/pledge";
import { timedQuery } from "./timing";
import { toCausePledgeTotals, type CausePledgeTotals } from "./pledgeCauses";
import { imageUrlOr } from "@/lib/images/renderable";
import { inWave2 } from "@/app/_shared/lib/waves";
import type {
  NominationBoosting,
  NominationCore,
  NominationDiscovery,
  NominationPledging,
  NominationGate,
  NominationSections,
  NominationViewer,
  SignaturesPage,
} from "./types";

/**
 * SERVER-ONLY DATA LOADERS for the nomination page (docs/routes/nomination.md).
 *
 * Two kinds, by tier (docs/playbooks/caching.md §2):
 *
 * - **Cached** (entity / content): viewer-agnostic reads keyed by the slug pair. Each is React
 *   `cache()` outermost (one promise per request), a `"use cache"` body inside (what lands in
 *   the saved page) whose read is `nullOnFailure`, so a failed read is `null` held seconds, and
 *   the degrade-to-empty fallback outside the cached body. A miss is held seconds too; where a
 *   miss means something (a 404), the body returns it boxed (`{ gate: null }`), so it is never
 *   confused with a failure.
 * - **Live** (counts, the viewer's rows, the boost and pledge boards, the activity feed): plain
 *   `cache()`d reads, called only from Suspense holes that read the request first, so none of
 *   them starts during a saved-page render.
 *
 * Every catch block calls `unstable_rethrow(error)` first, so Next's own prerender abort,
 * dynamic-usage, `notFound()` and `redirect()` errors pass through instead of being logged.
 * Arguments are primitives: `cache()` keys on identity.
 */

/** A page bundle through its Drizzle service (`callService`: an unexpected error is reported there, then thrown). */
async function readBundle<I, O>(label: string, ctx: { slug: string; nomineeSlug: string }, read: (db: Db, input: I) => Promise<O>, input: I): Promise<O> {
  return (await timedQuery(label, callService(read, input), ctx)).data;
}

/** The catch half of a degrading loader: Next's own errors pass, the rest log and return `fallback`. */
function degrade<T>(label: string, fallback: T, ctx: Record<string, unknown>) {
  return (error: unknown): T => {
    rethrowNextErrors(error);
    console.error(`[nomination] ${label} failed`, { ...ctx, error });
    return fallback;
  };
}

// ─── The URL segment ────────────────────────────────────────────────────────

/**
 * The nominee slug the route segment names, or `null` for an unknown handle (a 404).
 *
 * The segment is a `profiles.slug`, except on a legacy handle URL (`/guests/sama`). A slug always
 * contains `-` (the generator appends `-<6hex>`) and an X handle never does, so a hyphenated
 * segment is returned as is with no query. A hyphen-less one costs one cached lookup of the slug
 * column (entity tier; an unknown handle is held seconds). A failed read throws outside the cache
 * (the region's error boundary), never a 404.
 */
export const resolveNomineeSlug = cache(async (podcastSlug: string, segment: string): Promise<string | null> => {
  if (segment.includes("-")) return segment;
  const handle = formatTwitterHandle(segment);
  if (!handle) return null;
  const read = await nomineeSlugByHandle(handle, podcastSlug, segment);
  if (!read) throw new Error("[nomination] handle lookup failed");
  return read.slug;
});

async function nomineeSlugByHandle(handle: string, podcastSlug: string, segment: string): Promise<{ slug: string | null } | null> {
  "use cache";
  const read = await nullOnFailure(
    "handle lookup",
    async () => {
      const { data: person } = await timedQuery("handle", callService(resolvePerson, handle), { slug: podcastSlug, nomineeSlug: segment });
      return { slug: person?.slug ?? null };
    },
    { page: "nomination", handle },
  );
  if (read?.slug) cacheLife("entity");
  else cacheLife(MISS_LIFE); // a miss; a failed read is already held seconds (nullOnFailure)
  return read;
}

// ─── Entity tier ────────────────────────────────────────────────────────────

/**
 * THE ENTITY TIER, ONE statement (`getNominationPageEntity`): the page's identity (podcast + nominee +
 * nomination + page config + sponsors + share templates + hosts) and, beside it in the same statement,
 * the page facts the og:image chain draws from (`resolvePage`'s). Keyed by the route's slugs, so it
 * starts in the request's first wave; the hero completes when it answers.
 *
 * `core` is `null` (held seconds) for an unknown podcast slug, an unknown nominee slug or a nominee with
 * no nomination: a 404, matching the Pages route. A failed read is held seconds inside the cache.
 */
async function entityCached(podcastSlug: string, nomineeSlug: string): Promise<{ core: NominationCore | null; og: ResolvedPage | null } | null> {
  "use cache";
  const read = await nullOnFailure("core", () => readEntity(podcastSlug, nomineeSlug), {
    page: "nomination",
    slug: podcastSlug,
    nomineeSlug,
  });
  if (read?.core) cacheLife("entity");
  else cacheLife(MISS_LIFE); // a miss; a failed read is already held seconds (nullOnFailure)
  return read;
}

/** The entity statement once per request, whoever asks (the core, the og:image page). */
const entityOnce = cache((podcastSlug: string, nomineeSlug: string) => entityCached(podcastSlug, nomineeSlug));

/** The entity statement alone: the page's wave 1 (`firstWave.ts`), which the rest of its reads start after. */
export const loadNominationEntity = entityOnce;

/**
 * The page's identity (entity tier). Its counts (`signatureCount`, `pledgeStats`, shares, views) are as
 * old as the saved page; count lines read the live bundle (`loadNominationLive`) instead. A failed read
 * throws (the region's error boundary), never a 404.
 */
export const loadNominationCore = cache(async (podcastSlug: string, nomineeSlug: string): Promise<NominationCore | null> => {
  const read = await entityOnce(podcastSlug, nomineeSlug);
  if (!read) throw new Error("[nomination] core failed");
  return read.core;
});

/**
 * The page the og:image chain draws from (`loadOgImage`'s `page`), read with the core. `undefined` when
 * the read failed, so the chain reads the page itself rather than take "no page" for the tier.
 */
export const loadNominationOgPage = cache((podcastSlug: string, nomineeSlug: string): Promise<ResolvedPage | null | undefined> =>
  entityOnce(podcastSlug, nomineeSlug).then(
    (read) => (read ? read.og : undefined),
    (error) => {
      rethrowNextErrors(error);
      return undefined;
    },
  ),
);

async function readEntity(podcastSlug: string, nomineeSlug: string): Promise<{ core: NominationCore | null; og: ResolvedPage | null }> {
  const query = { podcastSlug, nomineeSlug, sectionDefaults: SECTION_VISIBILITY_DEFAULTS };
  const { core, og } = await readBundle("core", { slug: podcastSlug, nomineeSlug }, getNominationPageEntity, query);
  return { core: toNominationCore(core), og };
}

function toNominationCore(core: any): NominationCore | null {
  if (!core?.podcast || !core?.nominee || !core?.nomination || !core.nomination.nominee) return null;

  const resolvedNominee: ResolvedNominee = {
    id: core.nominee.id ?? null,
    slug: core.nominee.slug ?? null,
    x_handle: core.nominee.x_handle ?? null,
  };

  return {
    podcast: { ...core.podcast, image_url: imageUrlOr(core.podcast.image_url) },
    nomination: core.nomination,
    nominee: core.nomination.nominee,
    resolvedNominee,
    nomineeCacheKey: nomineeKey(resolvedNominee),
    pageConfig: core.metadata?.page_config ?? null,
    metadataRow: core.metadata ?? null,
    signatureCount: Number(core.signature_count) || 0,
    sharesCount: Number(core.shares_count) || 0,
    pageViewsCount: Number(core.page_views_count) || 0,
    shareTemplates: core.share_templates ?? [],
    sponsors: sortSponsorsByTier(core.sponsors ?? []),
    hostProfiles: core.host_profiles ?? [],
    pledgeEnabled: Boolean(core.pledge_enabled),
    pledgeStats: core.pledge_stats ?? null,
    ids: resolvedNominee.id ? { podcastId: core.podcast.id, nomineeProfileId: resolvedNominee.id } : null,
    visibility: core.sections,
    moneyFlagGates: core.money_flag_gates,
  };
}

/**
 * `pledge_saving_enabled` (entity tier), fail-closed (`getPledgeGating` answers false on any
 * anomaly, and a failed read is false, held seconds). The page shows no pledging while it is off,
 * since every press would be refused.
 */
export const loadPledgeSavingEnabled = cache(async () => (await inWave2(savingEnabledCached)) ?? false);

async function savingEnabledCached(): Promise<boolean | null> {
  "use cache";
  cacheLife("entity");
  return nullOnFailure("pledge saving", async () => (await callService((db) => getPledgeGating(db), undefined)).data.savingEnabled, { page: "nomination" });
}

// ─── Content tier ───────────────────────────────────────────────────────────

const EMPTY_SECTIONS: NominationSections = {
  topics: [],
  questions: [],
  totalTopics: 0,
  totalQuestions: 0,
  signatures: [],
  featuredSignatures: [],
  totalSignatures: 0,
  totalFeaturedSignatures: 0,
  videos: [],
};

/** The content tier's three parts: the sections, the discovery footer and the Deep Dive card's links. */
export interface NominationContent {
  sections: NominationSections;
  discovery: NominationDiscovery;
  deepDive: EmbeddedLinks;
}

const NO_DISCOVERY: NominationDiscovery = { otherNominees: [], crossPodcastVotes: [] };
const NO_CONTENT: NominationContent = { sections: EMPTY_SECTIONS, discovery: NO_DISCOVERY, deepDive: { rows: [], total: 0 } };

/**
 * THE CONTENT TIER, ONE statement (`getNominationPageContent`): the first page of every list the
 * sections render from (topics, questions, supporters and featured supporters with their money flags,
 * videos, with totals), the discovery footer ("more voices on this show", "where else should they
 * appear"; hidden nominations left out) and the Deep Dive card's links. Keyed by the route's two slugs:
 * the statement resolves the pair, its section and money switches itself, so it never waits for `core`'s
 * ids; it starts once `core` has settled (the request's second wave, `inWave2`). One device: the larger (desktop) limit everywhere, so the saved
 * page is the same for every visitor.
 */
async function fetchContent(podcastSlug: string, nomineeSlug: string): Promise<NominationContent> {
  const query = {
    pair: { podcastSlug, nomineeSlug },
    sectionDefaults: SECTION_VISIBILITY_DEFAULTS,
    limits: {
      topics: NOMINATION_PAGE_LIMITS.topics,
      signatures: NOMINATION_PAGE_LIMITS.signatures,
      featured_signatures: NOMINATION_PAGE_LIMITS.featuredSignatures,
      videos: NOMINATION_PAGE_LIMITS.featuredVideos,
    },
    discoveryLimits: { other_nominees: NOMINATION_PAGE_LIMITS.otherNominees, cross_podcast: NOMINATION_PAGE_LIMITS.crossPodcastVotes },
    deepDiveLinks: NOMINATION_PAGE_LIMITS.deepDiveLinks,
  };
  const { sections: data, discovery, deep_dive } = await readBundle("content", { slug: podcastSlug, nomineeSlug }, getNominationPageContent, query);
  return {
    sections: data
      ? {
          topics: data.topics,
          questions: data.questions,
          totalTopics: Number(data.total_topics) || data.topics.length,
          totalQuestions: Number(data.total_questions) || data.questions.length,
          signatures: data.signatures,
          featuredSignatures: data.featured_signatures,
          totalSignatures: Number(data.total_signatures) || data.signatures.length,
          totalFeaturedSignatures: Number(data.total_featured_signatures) || data.featured_signatures.length,
          videos: data.videos.map(normalizeVideo),
        }
      : EMPTY_SECTIONS,
    discovery: discovery ? { otherNominees: discovery.other_nominees, crossPodcastVotes: discovery.cross_podcast_votes } : NO_DISCOVERY,
    deepDive: toEmbeddedLinks(deep_dive),
  };
}

async function contentCached(podcastSlug: string, nomineeSlug: string): Promise<NominationContent | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("content", () => fetchContent(podcastSlug, nomineeSlug), { page: "nomination", slug: podcastSlug, nomineeSlug });
}

/** The content tier (one statement); a failed read is held seconds inside the cache and degrades to empty parts outside it. */
export const loadNominationContent = cache((podcastSlug: string, nomineeSlug: string): Promise<NominationContent> =>
  inWave2(() => contentCached(podcastSlug, nomineeSlug))
    .then((content) => content ?? NO_CONTENT)
    .catch(degrade("content", NO_CONTENT, { podcastSlug, nomineeSlug })),
);

/** The sections bundle, content tier: what the topic chip, Featured Videos, the stats and the head read. */
export const loadNominationSections = cache(async (podcastSlug: string, nomineeSlug: string): Promise<NominationSections> => (await loadNominationContent(podcastSlug, nomineeSlug)).sections);

/** "More voices on this show" + "where else should they appear", content tier. */
export const loadNominationDiscovery = cache(async (podcastSlug: string, nomineeSlug: string): Promise<NominationDiscovery> => (await loadNominationContent(podcastSlug, nomineeSlug)).discovery);

/** The Deep Dive card's links, content tier. */
export const loadNominationDeepDive = cache(async (podcastSlug: string, nomineeSlug: string): Promise<EmbeddedLinks> => (await loadNominationContent(podcastSlug, nomineeSlug)).deepDive);

/**
 * The bundle as the live holes read it (Supporters, the vote card's list, the pledges' empty board):
 * the cached bundle, with its two supporter lists from the live bundle (`loadNominationLive`).
 * Topics, questions and videos stay the content tier's; a failed live read keeps the cached lists.
 */
export const loadNominationSectionsLive = cache(async (podcastSlug: string, nomineeSlug: string): Promise<NominationSections> => {
  const [sections, live] = await Promise.all([loadNominationSections(podcastSlug, nomineeSlug), loadNominationLive(podcastSlug, nomineeSlug)]);
  if (!live) return sections;
  return {
    ...sections,
    signatures: live.all.signatures,
    totalSignatures: live.all.pagination.total,
    featuredSignatures: live.featured.signatures,
    totalFeaturedSignatures: live.featured.pagination.total,
  };
});

// ─── Live tier ──────────────────────────────────────────────────────────────

/** What the live holes render that changes with each vote, boost or pledge (`loadNominationLive`). */
export interface NominationLive {
  counts: NominationCounts;
  /** Null where the page shows no pledging. */
  pledgeStats: PledgeStats | null;
  /** The Supporters lists' first pages (All, Featured). */
  all: SignaturesPage;
  featured: SignaturesPage;
  /** The commented signatures (the Supporters Comments tab, the pledges' empty board). */
  comments: SignaturesPage;
  boosting: NominationBoosting;
  /** Null where the page shows no pledging. */
  pledging: NominationPledging | null;
  /** Null where the page shows no pledging. */
  pledgeTotalsByCause: CausePledgeTotals | null;
  /** Publishable pledges, newest first; empty while the nomination takes none. */
  pledgeActivity: any[];
}

/** A supporter list's first page as the Supporters section reads it. */
export function toSignaturesPage(page: { rows: unknown[]; total: number }, limit: number): SignaturesPage {
  return {
    signatures: page.rows,
    pagination: { page: 1, limit, total: page.total, totalPages: Math.max(1, Math.ceil(page.total / limit)), hasMore: page.total > page.rows.length },
  };
}

/** The first pages the live bundle reads: All, Featured and Comments (each tab's first paint). */
const LIVE_SUPPORTERS = [
  { limit: NOMINATION_PAGE_LIMITS.signatures },
  { filter: { featuredOnly: true }, limit: NOMINATION_PAGE_LIMITS.featuredSignatures },
  { filter: { withComment: true }, limit: NOMINATION_PAGE_LIMITS.signatures },
];

/**
 * THE LIVE TIER, ONE STATEMENT PER REQUEST (`getNominationPageLive`): the signature count, the pledge
 * totals, the supporter lists with their money flags, the boost board, the pledge board, the per-cause
 * totals and the publishable pledge activity. Every live hole's model awaits it (the counts), and the
 * holes read their parts from the same promise. Keyed by the route's slugs: the statement resolves the
 * pair and its money switches as they are now, so it never waits for `core`'s ids (the second wave, `inWave2`). The pledge parts are read
 * whatever the page shows; the holes show them only where the page shows pledging (`pledgeReady`).
 * `null` when the read failed: every part then keeps its fallback (the saved count and lists, empty boards).
 */
export const loadNominationLive = cache(async (podcastSlug: string, nomineeSlug: string): Promise<NominationLive | null> => {
  const query: NominationPageLiveQuery = {
    pair: { podcastSlug, nomineeSlug },
    supporters: LIVE_SUPPORTERS,
    limits: { boosts: NOMINATION_PAGE_LIMITS.boostList, pledgeBoard: NOMINATION_PAGE_LIMITS.pledgeBoard, pledgeActivity: PLEDGE_ACTIVITY_ROWS },
  };
  try {
    const data = await inWave2(() => readBundle("live", { slug: podcastSlug, nomineeSlug }, getNominationPageLive, query));
    if (!data) return null;
    const [all, featured, comments] = data.supporters.map((page, i) => toSignaturesPage(page, LIVE_SUPPORTERS[i].limit));
    return {
      counts: { signatureCount: data.signature_count },
      pledgeStats: data.pledge_stats,
      all,
      featured,
      comments,
      boosting: data.boosting,
      pledging: { board: data.pledging.board },
      pledgeTotalsByCause: toCausePledgeTotals(data.pledge_totals_by_cause),
      pledgeActivity: data.pledge_activity,
    };
  } catch (error) {
    return degrade<NominationLive | null>("live", null, { podcastSlug, nomineeSlug })(error);
  }
});

/** Pledge lines the activity band and the Hub show. */
const PLEDGE_ACTIVITY_ROWS = 10;

/**
 * The signed-in viewer's own state on the pair, in ONE statement (`getNominationViewer`): their
 * signature, signer stats and invite code (the vote card, the Hub, the share links), their profile,
 * their paid boost cents (the nav's bolt, "Boosted $N", while the show takes boosts) and their star.
 * Keyed by the route's slugs and the verified viewer: the statement resolves the pair and the show's
 * boost switch, so it starts beside `core`. VIEWER-SCOPED: read only inside a viewer hole, never
 * cached and never shared between viewers. A failed read is no viewer state (`null`).
 */
export const loadNominationViewer = cache(
  async (podcastSlug: string, nomineeSlug: string, profileId: string | null, email: string | null): Promise<NominationViewer | null> => {
    if (!profileId || !email) return null;
    try {
      const query = { pair: { podcastSlug, nomineeSlug }, profileId, email };
      const data = await readBundle("viewer", { slug: podcastSlug, nomineeSlug }, getNominationViewer, query);
      if (!data) return null;
      return {
        signature: data.signature,
        signerStats: data.signer_stats,
        inviteCode: data.invite_code,
        profile: data.profile,
        boostCents: data.boost_cents,
        favorited: data.favorited,
      };
    } catch (error) {
      return degrade<NominationViewer | null>("viewer", null, { podcastSlug, nomineeSlug })(error);
    }
  },
);

/** The boost board when the live read failed: all zero, so a consumer never tells "off" from "absent". */
export const NO_BOOSTS: NominationBoosting = {
  boost_enabled: false,
  boost_count: 0,
  total_amount_cents: 0,
  boosts: [],
  my_amount_cents: 0,
  my_boost_count: 0,
  my_last_paid_at: null,
};

/** The activity marquee, live, at the larger (desktop) limit (`services/discovery` `listPairActivity`, one nomination by the route's slugs). */
export const loadNominationActivity = cache(async (podcastSlug: string, nomineeSlug: string): Promise<PodcastActivity[]> => {
  try {
    const { data } = await inWave2(() => timedQuery(
      "activity",
      callService(listPairActivity, { pair: { podcastSlug, nomineeSlug }, limit: resolveDeviceLimit(NOMINATION_PAGE_LIMITS.activityFeed, false) }),
      { slug: podcastSlug, nomineeSlug },
    ));
    return data.rows.map(toPodcastActivity);
  } catch (error) {
    return degrade("activity feed", [] as PodcastActivity[], { podcastSlug, nomineeSlug })(error);
  }
});

/**
 * The sections bundle nests a video's voter under `nomination_signatures` with `signer.image_url`;
 * the `/videos` API every Featured Videos consumer is written against uses `signature` +
 * `signer.avatar_url`. Normalized once here so the section reads one shape.
 */
export function normalizeVideo(video: any) {
  const sig = video.signature ?? video.nomination_signatures ?? null;
  if (!sig) return { ...video, signature: null };
  const signer = sig.signer
    ? { id: sig.signer.id ?? null, avatar_url: sig.signer.avatar_url ?? sig.signer.image_url ?? null }
    : null;
  return { ...video, signature: { ...sig, signer } };
}
