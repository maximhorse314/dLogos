import { GetServerSideProps } from "next";
import { useCallback, useEffect } from "react";
import { toast as sonnerToast } from "sonner";
import { QueryClient, dehydrate, useQueryClient, type DehydratedState } from "@tanstack/react-query";
import { V3PodcastPage } from "@/components/podcast/v3/V3PodcastPage";
import type { SeedPageSuccessData } from "@/components/admin/SeedPageModal/SeedPageModal";
import {
  loadPodcastDetailWithTopNominees,
  type TopNominee,
  type PodcastHeroStats,
} from "@/lib/load-podcast-detail";
import { podcastPageKeys, topicsKeys } from "@/lib/queryKeys";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getPodcastShareImageUrl } from "@/lib/share-templates/storage";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import { resolveSeoDefaultVariant } from "@/legacy/pages-router/share-images/lib/share-templates/resolveDefaultVariant";
import { sanitizeForSerialization } from "@/utils/utils";
import type { Podcast, PodcastNomination, Topic } from "@/interfaces/podcast";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { usePodcast } from "@/hooks/usePodcast";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildPodcastSeriesWithNomineesJsonLd } from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";
import { DEFAULT_V3_SECTIONS, PODCAST_ACTIVITY_LIMIT } from "@/lib/podcast/defaults";
import { submitSeedingEnsure, runInBackground } from "@/services/opsRunner";

/**
 * Mirrors get_podcast_page_bundle's own `v_show_topics` COALESCE (see
 * supabase/migrations/20260905035905_get_podcast_page_bundle.sql): an explicit
 * page_config.sections["topics_questions"].visible wins, otherwise fall back to
 * DEFAULT_V3_SECTIONS (visible: false for this section). Single source of the
 * "is this section on" question — same registry V3PodcastPage reads sections from.
 */
function isTopicsQuestionsSectionVisible(podcast: Podcast): boolean {
  const sections = podcast.page_config?.sections;
  const entry = Array.isArray(sections) ? sections.find((s) => s?.id === "topics_questions") : undefined;
  if (entry && typeof entry.visible === "boolean") return entry.visible;
  return DEFAULT_V3_SECTIONS.find((s) => s.id === "topics_questions")?.visible ?? false;
}

interface PodcastDetailPageProps {
  initialPodcast: Podcast;
  initialUrl: string;
  shareImageUrl?: string;
  /**
   * PAGE-LEVEL ONLY, and only for the JSON-LD graph below — deliberately NOT
   * forwarded to V3PodcastPage. Everything the page tree needs from these rows
   * it reads from the hydrated nominations cache instead, so they are
   * serialized into the HTML exactly once.
   */
  initialTopNominees: TopNominee[];
  initialTotalVoteCount: number;
  initialHeroStats: PodcastHeroStats;
  dehydratedState: DehydratedState;
}

export default function PodcastDetailPage({
  initialPodcast,
  initialUrl,
  shareImageUrl,
  initialTopNominees,
  initialTotalVoteCount,
  initialHeroStats,
}: PodcastDetailPageProps) {
  const queryClient = useQueryClient();
  const { podcast, updatePodcast, refreshFromServer } = usePodcast(initialPodcast.slug, initialPodcast);
  const { isAdmin } = useIsAdmin();

  // Admins must always see the live page_config when editing layout. The SSR
  // response and the `?slug=` GET are both edge-cached (Cache-Control s-maxage),
  // and usePodcast skips the on-mount refetch when SSR seeds it — so a refresh
  // after an edit would otherwise render a stale config in both the page and the
  // Customize Layout modal. Force one CDN-bypassing refresh once the viewer is
  // known to be an admin; anonymous viewers keep the cached fast path.
  useEffect(() => {
    if (isAdmin) refreshFromServer();
  }, [isAdmin, refreshFromServer]);

  // P5-R9: the `?pledge=success|cancelled` handler is DELETED here too, for the reasons in
  // pages/podcasts/[slug]/guests/[xHandle]/index.tsx. Nothing produces the params, the
  // SetupIntent flow does not redirect, the sessionStorage key it wrote had no readers, and
  // `pledgeReturnCompleted` -- the state it set -- was never read either.

  const handleSeedSuccess = useCallback((data: SeedPageSuccessData) => {
    const partial: Partial<Podcast> = { page_config: data.config };
    if (data.categories?.length) partial.categories = data.categories;
    if (data.description) {
      partial.description = data.description;
      // V3 hero shows hero_description ?? description, so set both
      partial.hero_description = data.description;
    }
    if (data.social_links?.length) partial.social_links = data.social_links;
    updatePodcast(partial);
    // Cache-busting refresh, not a plain SWR revalidate: the `?slug=` GET is
    // edge-cached (Cache-Control s-maxage=120), so mutatePodcast()'s bare
    // revalidate can replay a stale CDN response over the optimistic update
    // above and make the just-saved edit appear to revert (see refreshFromServer's
    // own docstring for the same class of bug on the page_config admin path).
    refreshFromServer();
    // Invalidate the SSR-hydrated media cache (embedded-media clips + links,
    // merged) — SeedPageSuccessData carries only config/categories/description/
    // social_links, nothing nomination- or topic-shaped, so those two keys
    // don't need invalidating here.
    queryClient.invalidateQueries({ queryKey: podcastPageKeys.media(initialPodcast.id) });
  }, [updatePodcast, refreshFromServer, queryClient, initialPodcast.id]);

  const handlePageConfigChange = useCallback((config: NonNullable<Podcast["page_config"]> | null) => {
    updatePodcast({ page_config: config ?? undefined });
  }, [updatePodcast]);

  return (
    <>
      {podcast && (
        <JsonLdScript
          graph={buildPodcastSeriesWithNomineesJsonLd({
            siteUrl: SITE_URL,
            podcast: {
              slug: podcast.slug,
              name: podcast.name,
              description: podcast.description,
              image_url: podcast.image_url,
              updated_at: podcast.updated_at,
            },
            topNominees: initialTopNominees,
          })}
        />
      )}
      <V3PodcastPage
        podcast={podcast}
        initialUrl={initialUrl}
        shareImageUrl={shareImageUrl}
        initialTotalVoteCount={initialTotalVoteCount}
        initialHeroStats={initialHeroStats}
        onSeedSuccess={handleSeedSuccess}
        onPageConfigChange={handlePageConfigChange}
        onPodcastUpdate={updatePodcast}
        onMutatePodcast={refreshFromServer}
      />
    </>
  );
}

export const getServerSideProps: GetServerSideProps<PodcastDetailPageProps> = async ({ params, res }) => {
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');

  const { slug } = params || {};
  const slugValue = Array.isArray(slug) ? slug[0] : slug;

  try {
    if (!slugValue) {
      return { notFound: true };
    }

    // Tag the SSR response so the CDN cache can be purged on-demand (e.g. when the
    // Slack threads-digest uploads votes for this podcast). Invalidate via
    // POST /v1/edge-cache/invalidate-by-tags with this tag.
    res.setHeader('Vercel-Cache-Tag', `podcast-${slugValue}`);

    const {
      podcast,
      topNominees,
      totalNominees,
      totalVoteCount,
      topics,
      heroTopics,
      showHeroTopics,
      totalTopics,
      limits,
      heroStats,
      media,
      totalMedia,
      topFans,
      activityFeed,
      episodes,
      totalEpisodes,
    } = await loadPodcastDetailWithTopNominees(slugValue);

    if (!podcast || !podcast.name) {
      return { notFound: true };
    }

    // Latest Episodes' first page comes straight from the bundle RPC's
    // "episodes" key — a plain table-first read, no cold-start RSS sync/DB
    // write on this request path (that used to live in the now-removed
    // getEpisodesFirstPage; see docs/tech-debt.md for the deferred
    // ops-runner-triggered sync for never-synced podcasts). Its page size —
    // like every other one below — comes from `limits`, the sizes the RPC
    // itself applied, so there is no second copy of the number here to drift.

    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXT_PUBLIC_BASE_URL ||
      "https://dlogos.xyz";
    const canonicalUrl = `${baseUrl}/podcasts/${podcast.slug}`;

    // The admin hub's SEO Preview may have set this page's own default
    // (`page_config.share_overrides.seoDefaultVariant`) to one of its custom
    // upload slots — page_config is already on `podcast`, so this is a sync
    // read plus one conditional lookup, never a query when nothing is set.
    const podcastOverrides = overridesFromPageConfig(podcast.page_config);
    const podcastDefault = await resolveSeoDefaultVariant(
      createBackendServiceRoleClient(),
      "podcast",
      { podcastId: podcast.id },
      podcastOverrides?.seoDefaultVariant,
      "pd",
    );

    // The podcast share image (pd.jpg) is drawn on the server on first visit
    // (services/shareImages), so it may not exist in storage yet.
    // No reachability HEAD-check here (removed — an extra round trip on every
    // SSR request for a check that only matters on the rare cold-cache
    // request): just take the first non-empty candidate in priority order.
    const shareImageUrl =
      podcastDefault.customImageUrl ||
      getPodcastShareImageUrl(podcast.slug, podcastDefault.toneCode) ||
      podcast.image_url ||
      `${baseUrl}/logo_meta.jpg`;

    // Seed TanStack Query so the section components read these straight from
    // the hydrated cache instead of a client-fetched empty state.
    //
    // NOTE ON FRESHNESS: this client's own defaultOptions do NOT travel with
    // the payload — `dehydrate()` serializes query state (data + dataUpdatedAt),
    // not options. What decides whether the browser refetches is each hook's
    // OWN staleTime measured against the SSR dataUpdatedAt (5 minutes for the
    // podcast-page hooks). Nothing is configured here that could change that,
    // so this is a plain QueryClient used purely as a serialization buffer.
    const queryClient = new QueryClient();
    const pageOf = <T,>(rows: T[], limit: number, totalCount: number) => ({
      data: rows,
      pagination: { page: 1, limit, total_count: totalCount, total_pages: Math.max(1, Math.ceil(totalCount / limit)) },
    });
    // useInfiniteQuery's cache shape is InfiniteData<TPage> = {pages, pageParams},
    // NOT the plain {data, pagination} object pageOf() returns — a query seeded
    // with the plain shape is unrecognized by useInfiniteQuery and refetches from
    // scratch, defeating SEO hydration. Nominations, media, and topics are all
    // read via useInfiniteQuery (usePodcastNominationsInfinite /
    // useEmbeddedMediaInfinite / useTopicsInfinite), so all three are wrapped as
    // page 1 of an InfiniteData.
    const infinitePageOf = <T,>(rows: T[], limit: number, totalCount: number) => ({
      pages: [pageOf(rows, limit, totalCount)],
      pageParams: [1],
    });
    // useTopicsInfinite's TopicsPage shape is {topics, pagination} — a different
    // field name than pageOf()'s {data, pagination} — so topics get their own
    // page-shaping helper.
    const topicsPageOf = (rows: Topic[], limit: number, totalCount: number) => ({
      pages: [{
        topics: rows,
        pagination: { page: 1, limit, total_count: totalCount, total_pages: Math.max(1, Math.ceil(totalCount / limit)) },
      }],
      pageParams: [1],
    });
    // usePodcastNominationsInfinite feeds mapNominationsToV3Nominees, which reads
    // `nominee.first_name`/`last_name` (not TopNominee's precomputed display_name)
    // — so wrap each SSR nominee in a PodcastNomination-shaped row carrying a
    // `nominee` object, putting display_name in `first_name` so the name renders
    // correctly on first paint. `votes` carries this nominee's most recent
    // signatures (from the bundle RPC, hydrated onto TopNominee.votes) so
    // "Featured Fans" (mapNominationsToV3Contributors reads
    // nomination.votes[].voter) has real signer identities from first paint,
    // not just once the client's own fetch of page 1 lands.
    const ssrNominations: PodcastNomination[] = topNominees.map((n) => ({
      podcast_id: podcast.id,
      x_handle: n.x_handle ?? "",
      slug: n.slug,
      nominee_profile_id: n.profile_id,
      status: "accepted",
      votes_count: n.votes_count,
      image_url: n.image_url ?? undefined,
      nominee: {
        first_name: n.display_name,
        x_handle: n.x_handle ?? undefined,
        slug: n.slug,
        image_url: n.image_url ?? undefined,
        bio: n.bio ?? undefined,
      },
      votes: (n.votes ?? []).map((v) => ({
        id: v.id,
        podcast_id: podcast.id,
        x_handle: n.x_handle ?? "",
        voter_id: v.voter_id ?? "",
        created_at: v.created_at,
        updated_at: v.created_at,
        source: v.source,
        content_url: v.content_url ?? undefined,
        voter: v.voter,
      })),
    }));
    queryClient.setQueryData(
      podcastPageKeys.nominations(podcast.id),
      sanitizeForSerialization(infinitePageOf(ssrNominations, limits.nominations, totalNominees)),
    );
    // Topics: seeded at the exact key useTopicsInfinite builds (topicsKeys.list)
    // for the podcast-wide "Shape What Gets Discussed" section's "All" tab — no
    // `type` filter (merged, both types together), no speakerXHandle/
    // speakerProfileId (podcast-wide, not guest-scoped), no accessToken (SSR is
    // always anonymous), sort "most_upvoted" to match ShapeDiscussionSection's
    // defaultSort for this page (see V3PodcastPage's <ShapeDiscussionSection
    // defaultSort="most_upvoted" .../>). ONE seed, one key — the per-type
    // "Topics"/"Questions" tabs are their own lazy queries that fetch on their
    // own once opened, not seeded here.
    //
    // THREE things here are load-bearing and all three have been wrong before:
    //  - total_count is the podcast-wide count across BOTH types (`totalTopics`),
    //    not the length of the slice. It divides by `limit` into total_pages,
    //    which is the only thing getNextPageParam consults; a slice length
    //    pinned it at 1 page and "Show more" could never reach page 2.
    //  - `limit` is the size the RPC actually paged by, which the loader passes
    //    it as TOPICS_PAGE_SIZE — the same constant ShapeDiscussionSection gives
    //    its merged useTopicsInfinite call. Page 2 is requested as
    //    `?page=2&limit=<that>`, so a seed claiming a different limit would make
    //    the client resume at the wrong offset.
    //  - the `sort` in the key must be the order the rows are actually IN, and
    //    the order GET /api/v2/topics returns for that sort. Both now say
    //    "most_upvoted" = votes DESC, then most recent, then non-AI-suggested
    //    preferred (see 20260905035905_get_podcast_page_bundle.sql).
    queryClient.setQueryData(
      topicsKeys.list(podcast.id, { sort: "most_upvoted", accessToken: null }),
      sanitizeForSerialization(topicsPageOf(topics, limits.topics, totalTopics)),
    );
    // Hero top-topic cards: a plain Topic[] at the anonymous hero key — seeded
    // ONLY when page_config.hero.show_topics_questions is on, which is what
    // decides whether the hero renders them at all (DEFAULT_V3_HERO: off). The
    // bundle omits `hero_topics` entirely in the off case and V3PodcastPage
    // gates the matching useQuery on the same flag, so nothing is serialized
    // and nothing is fetched for a podcast that doesn't show the cards.
    if (showHeroTopics) {
      queryClient.setQueryData(
        topicsKeys.hero(podcast.id, null),
        sanitizeForSerialization(heroTopics),
      );
    }
    queryClient.setQueryData(
      podcastPageKeys.media(podcast.id),
      sanitizeForSerialization(infinitePageOf(media, limits.media, totalMedia)),
    );
    queryClient.setQueryData(
      podcastPageKeys.topFans(podcast.id),
      sanitizeForSerialization(topFans),
    );
    // Must match usePodcastActivity's own key exactly — same limit, no guest
    // scoping (this is the podcast-wide feed).
    queryClient.setQueryData(
      podcastPageKeys.activityFeed(podcast.id, { limit: PODCAST_ACTIVITY_LIMIT }),
      sanitizeForSerialization(activityFeed),
    );
    queryClient.setQueryData(
      podcastPageKeys.episodes(podcast.id),
      sanitizeForSerialization(infinitePageOf(episodes, limits.episodes, totalEpisodes)),
    );

    // Fire-and-forget: a podcast with zero topics (and a visible topics_questions
    // section) gets one seeded before the NEXT crawl/visit, so SEO doesn't wait on
    // a client-side effect that only fires after a real browser hydrates the page
    // (see hooks/useAutoSeedMissingInfo, which already covers this from the
    // client but runs too late for a crawler). submitSeedingEnsure ->
    // POST /seeding/ensure is the correct chokepoint here, not the admin seed API
    // route: this is an anonymous page view with no admin session, and
    // runScopedSeeding (which /seeding/ensure wraps) enforces BOTH app_configs
    // guardrails (admin_management_disabled, ops_runner_seeding_debug) itself,
    // server-side, regardless of caller — see runScopedSeeding's docstring in
    // ops-runner/src/campaigns/seeding/runCampaignSeeding.ts. runInBackground
    // keeps this off the response path and swallows+logs any failure.
    if (totalTopics === 0 && isTopicsQuestionsSectionVisible(podcast)) {
      runInBackground(
        submitSeedingEnsure({
          scopes: ["podcast"],
          podcast_id: podcast.id,
          sections: ["podcast_topics_questions"],
        }),
      );
    }

    return {
      props: {
        initialPodcast: sanitizeForSerialization(podcast),
        initialUrl: canonicalUrl,
        shareImageUrl,
        // Sanitized like every other prop: a vote whose signer did not join
        // carries `voter: undefined`, which Next refuses to serialize (500).
        initialTopNominees: sanitizeForSerialization(topNominees),
        initialTotalVoteCount: totalVoteCount,
        initialHeroStats: heroStats ?? { guestNominations: 0, totalVotes: 0, questionsCovered: 0 },
        dehydratedState: dehydrate(queryClient),
      },
    };
  } catch (error) {
    console.error("Error in getServerSideProps:", error);
    return { notFound: true };
  }
};
