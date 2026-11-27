import type { Db } from "@/db/client";
import { callService } from "@/lib/services/callService";
import { getNominationHighlights, getSiteTotals, rankNominations, rankPodcasts, rankSpeakers, type RankedNomination } from "@/services/discovery";
import {
  buildOrbitPods,
  FEATURED_COUNT,
  mergeByKey,
  nominationKey,
  NOMINEE_LIMIT,
  RAIL_MARKS,
  rankByRecentMomentum,
  relatedMaps,
  RELATED_LIMIT,
  selectTrendingPool,
  SPEAKER_SHOW_SCAN,
  statsFromTotals,
  TRENDING_POOL,
} from "@/lib/load-delphi-landing";
import { boostCardFields, pledgeCardFields } from "@/lib/pledging/nominationTotals";
import { FALLBACK_DELPHI_LANDING_DATA, type DelphiLandingData } from "@/lib/landing/landingDataFallback";
import type { FeaturedNomination, Nominee, RelatedItem, WallShow } from "@/lib/landing/data";
import type { TrendingSpeaker } from "@/lib/landing/trendingLogic";
import { profileUrl } from "@/lib/seo/profileUrl";
import { moneyFor, NO_MONEY, type Money } from "@/app/_shared/lib/browseCards";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { degradedIf, type Degraded } from "@/app/_shared/lib/nullOnFailure";

/**
 * THE LANDING'S DATA FROM `services/discovery` (Drizzle): the same composition as
 * `lib/load-delphi-landing.ts`'s `loadDelphiLandingData`, over the services instead of the RPCs,
 * and only the deploy-tier parts (the activity band is live, the posts daily). The pure helpers
 * are that module's own, so the two paths cannot rank differently.
 */

export type LandingData = Omit<DelphiLandingData, "activityRows" | "activityAsOf" | "blogPosts">;

const run = async <I, O>(service: (db: Db, input: I) => Promise<O>, input: I): Promise<O> => (await callService(service, input)).data;
/** A part that may fail alone: its failure is named in `failed` and it reads as `fallback`. */
const part = <T,>(read: Promise<T>, failed: string[], what: string, fallback: T): Promise<T> =>
  read.catch((error: unknown) => {
    rethrowNextErrors(error);
    failed.push(what);
    return fallback;
  });
const WALL_SHOWS = 15;
const TRENDING_ROWS = 8;
const HOT_ROWS = 12;

function toNominee(n: RankedNomination, money: Money): Nominee | null {
  // The landing keys its maps by handle (the RPCs' shape), so an X-less nominee is left out, as there.
  if (!n.nominee.xHandle) return null;
  const guest = n.nominee.slug || n.nominee.xHandle;
  return {
    handle: n.nominee.xHandle,
    slug: n.nominee.slug,
    name: n.nominee.name,
    shortName: n.nominee.name.trim().split(/\s+/)[0] || n.nominee.name,
    imageUrl: n.nominee.imageUrl ?? "",
    votes: n.votes,
    showId: n.podcast.id,
    nomineeProfileId: n.nominee.id,
    showName: n.podcast.name,
    showSlug: n.podcast.slug,
    showImageUrl: n.podcast.imageUrl ?? "",
    href: `/podcasts/${n.podcast.slug}/guests/${guest}`,
    ...pledgeCardFields(money.pledges.totalsFor(n.podcast.id, n.nominee.id)),
    ...boostCardFields(money.boosts.totalsForHandle(n.podcast.id, n.nominee.xHandle)),
  };
}

const toNominees = (rows: RankedNomination[], money: Money) => rows.map((n) => toNominee(n, money)).filter((n): n is Nominee => n !== null);

/** A failed read (named in `failed`) leaves its parts empty. */
async function featuredDetails(pool: Nominee[], failed: string[]): Promise<FeaturedNomination[]> {
  const top = [...pool].sort((a, b) => b.votes - a.votes || a.handle.localeCompare(b.handle)).slice(0, FEATURED_COUNT);
  return Promise.all(
    top.map(async (nominee) => {
      if (!nominee.showId || !nominee.nomineeProfileId) return { ...nominee, comments: [], topics: [] };
      const highlights = await part(
        run(getNominationHighlights, { podcastId: nominee.showId, nomineeProfileId: nominee.nomineeProfileId, xHandle: nominee.handle }),
        failed,
        "highlights",
        { comments: [], topics: [] },
      );
      return { ...nominee, ...highlights };
    }),
  );
}

/** The trending rails' marks and counts, read per row (a show's top speakers, a person's shows). */
async function railRelations(speakers: TrendingSpeaker[], shows: WallShow[], failed: string[]) {
  const showTopSpeakers: Record<string, RelatedItem[]> = {};
  const speakerTopShows: Record<string, RelatedItem[]> = {};
  const speakerNominations: Record<string, number> = {};
  const rows = async (query: Parameters<typeof rankNominations>[1]) =>
    toNominees(await part(run(rankNominations, query), failed, "rail marks", [] as RankedNomination[]), NO_MONEY);
  await Promise.all([
    ...shows.map(async (show) => {
      if (!show.id) return;
      const found = await rows({ podcastId: show.id, limit: RAIL_MARKS });
      if (found.length) showTopSpeakers[show.slug] = found.map((r) => ({ name: r.name, imageUrl: r.imageUrl, votes: r.votes, href: r.href }));
    }),
    ...speakers.map(async (speaker) => {
      if (!speaker.profileId) return;
      const found = await rows({ nomineeProfileId: speaker.profileId, limit: SPEAKER_SHOW_SCAN });
      if (!found.length) return;
      speakerNominations[speaker.handle] = new Set(found.map((r) => r.showSlug)).size;
      speakerTopShows[speaker.handle] = found
        .slice(0, RAIL_MARKS)
        .map((r) => ({ name: r.showName, imageUrl: r.showImageUrl, votes: r.votes, href: `/podcasts/${r.showSlug}` }));
    }),
  ]);
  return { showTopSpeakers, speakerTopShows, speakerNominations };
}

/** The landing over the services; `Degraded` (held for seconds) when a part fell back (the cards' money, highlights, rail marks). */
export async function landingFromServices(): Promise<LandingData | Degraded<LandingData>> {
  const fallback = FALLBACK_DELPHI_LANDING_DATA;
  const [poolRows, wallRows, totals, hotRows, trendingPodcastRows, trendingSpeakerRows] = await Promise.all([
    run(rankNominations, { limit: RELATED_LIMIT }),
    run(rankPodcasts, { sort: "votes", limit: WALL_SHOWS }),
    run(getSiteTotals, undefined),
    run(rankNominations, { limit: HOT_ROWS, windowDays: 7 }),
    run(rankPodcasts, { sort: "window", windowDays: 7, limit: TRENDING_ROWS }),
    run(rankSpeakers, { sort: "month", limit: TRENDING_ROWS }),
  ]);
  const failed: string[] = [];
  const money = await moneyFor(poolRows).catch((error) => {
    rethrowNextErrors(error);
    console.error("[landing] money failed", error);
    failed.push("money");
    return NO_MONEY;
  });

  const live = toNominees(poolRows, money);
  const nomineePool = mergeByKey(live, fallback.nominees, nominationKey);
  const nominees = nomineePool.slice(0, NOMINEE_LIMIT);
  const liveWall: WallShow[] = wallRows.map((p) => ({ id: p.id, name: p.name, slug: p.slug, imageUrl: p.imageUrl ?? "", nominations: p.nominations, votes: p.votes }));
  const wallShows = mergeByKey(liveWall, fallback.wallShows, (show) => show.slug);
  const hot = hotRows.filter((r) => r.nominee.xHandle).map((r) => ({ handle: r.nominee.xHandle, showSlug: r.podcast.slug, votes: r.votes }));
  const trendingPool = selectTrendingPool(rankByRecentMomentum(nominees, hot, TRENDING_POOL), nominees, TRENDING_POOL);
  const trendingShows: WallShow[] = trendingPodcastRows.map((p) => ({ id: p.id, name: p.name, slug: p.slug, imageUrl: p.imageUrl ?? "", nominations: p.nominations, votes: p.votes }));
  const trendingSpeakerList: TrendingSpeaker[] = trendingSpeakerRows
    .filter((sp) => sp.xHandle)
    .map((sp) => ({ profileId: sp.id, handle: sp.xHandle, name: sp.name, imageUrl: sp.imageUrl ?? "", href: profileUrl(sp.slug || sp.xHandle), totalVotes: sp.votes, topShowName: "" }));

  const [featuredNominations, rails] = await Promise.all([featuredDetails(trendingPool, failed), railRelations(trendingSpeakerList, trendingShows, failed)]);
  const related = relatedMaps(nomineePool, {
    handles: new Set([...nominees.map((n) => n.handle), ...trendingSpeakerList.map((sp) => sp.handle)]),
    slugs: new Set([...wallShows.map((show) => show.slug), ...trendingShows.map((show) => show.slug), ...nominees.map((n) => n.showSlug)]),
  });
  const stats = statsFromTotals(totals);

  return degradedIf<LandingData>(
    {
      nominees,
      featuredNominations: featuredNominations.length ? featuredNominations : fallback.featuredNominations,
      hotNominees: trendingPool,
      wallShows,
      orbitPods: buildOrbitPods(nominees, wallShows, fallback.orbitPods),
      showTopSpeakers: { ...fallback.showTopSpeakers, ...related.showTopSpeakers, ...rails.showTopSpeakers },
      speakerTopShows: { ...fallback.speakerTopShows, ...related.speakerTopShows, ...rails.speakerTopShows },
      speakerNominations: { ...related.speakerNominations, ...rails.speakerNominations },
      communityStats: totals.votes > 0 ? stats.communityStats : fallback.communityStats,
      directoryStats: totals.votes > 0 ? stats.directoryStats : fallback.directoryStats,
      trendingShows: trendingShows.length ? trendingShows : fallback.trendingShows,
      trendingSpeakerList: trendingSpeakerList.length ? trendingSpeakerList : fallback.trendingSpeakerList,
    },
    failed,
  );
}
