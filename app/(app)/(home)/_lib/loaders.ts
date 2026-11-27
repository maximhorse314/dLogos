import { cache } from "react";
import { cacheLife } from "next/cache";
import { callService } from "@/lib/services/callService";
import { renderableImage } from "@/lib/images/renderable";
import { listLatestPosts, listSiteActivity, type ActivityRow as FeedRow } from "@/services/discovery";
import { ACTIVITY_LIMIT, composeActivityRows, pledgeActivityRows, readingTime } from "@/lib/load-delphi-landing";
import { listPublicPledgeActivity, type PublicPledgeActivityRow } from "@/services/pledges";
import { FALLBACK_DELPHI_LANDING_DATA } from "@/lib/landing/landingDataFallback";
import { PODCAST_IDS, type BlogPost, type Nominee } from "@/lib/landing/data";
import type { ActivityRow } from "@/lib/landing/signalData";
import type { NominationActivity } from "@/lib/nomination/activityTypes";
import type { PodcastCounts, SpeakerCounts } from "@/services/discovery";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { liveNominationActivity, liveNominationCounts, livePodcastCounts, liveSpeakerCounts } from "@/app/_shared/lib/discovery";
import { degradedIf, nullOnFailure, type Degraded } from "@/app/_shared/lib/nullOnFailure";
import { hiddenHref, loadHiddenNominations } from "@/app/_shared/lib/hiddenNominations";
import { readPledgeOffersNow, type OfferPair } from "@/app/_shared/lib/pledgeOffers";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { landingFromServices, type LandingData } from "./landingData";

/**
 * THE LANDING'S READS, by tier (docs/routes/home.md). Nothing is read per request: the page is
 * built at deploy and rebuilt in the background when its shortest lifetime (content, 5 minutes)
 * ends, so every visitor gets it whole from the CDN.
 *
 * - `loadLanding` (deploy): every list the sections render (`landingData.ts` over
 *   `services/discovery`), with the counts it was built with.
 * - `loadLandingNumbers` (content): the cards' and trending rows' counts and the cards' tickers, and
 *   the cards' pledge offers (their Vote links the step the nominate flow opens).
 * - `loadSignalActivity` (content): the signal band's feed.
 * - `loadPosts` (daily): the three newest posts, so a new post shows within a day, as on /blog.
 *
 * The hero (the nominate picker) reads through the flow's own loaders.
 */

const read = createDeployRead("landing");
const LOG = { page: "landing" };
const { activityRows: _rows, activityAsOf: _asOf, blogPosts: _posts, ...EMPTY_LANDING } = FALLBACK_DELPHI_LANDING_DATA;

async function landingCached(): Promise<LandingData | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("landing", () => landingFromServices(), LOG);
}

export const loadLanding = cache(() => read("landing", () => landingCached(), EMPTY_LANDING));

/** A nomination's numbers: its all-time votes and its card's ticker. */
export type NominationNumbers = { votes: number; activity: NominationActivity[] };

/** The landing's counts, keyed by `numbersKey` and by id; a missing key keeps the count its list was built with. */
export type LandingNumbers = {
  /** When they were read: the tickers' "ago" is measured from it. */
  asOf: string | undefined;
  nominations: Record<string, NominationNumbers>;
  podcasts: Record<string, PodcastCounts>;
  speakers: Record<string, SpeakerCounts>;
  /** Each card's pledge offer by `offerKey` (the cards' Vote links the step the flow opens); a missing key links the door. */
  offers: Record<string, boolean>;
};

const NO_NUMBERS: LandingNumbers = { asOf: undefined, nominations: {}, podcasts: {}, speakers: {}, offers: {} };

/** A nominee's pair for its pledge offer (the flow keys a pair by slugs), or null when it has no slug. */
export function offerPairOf(n: Pick<Nominee, "showSlug" | "slug">): OfferPair | null {
  return n.slug ? { podcastSlug: n.showSlug, nomineeSlug: n.slug } : null;
}

type Pair = { podcastId: string; nomineeProfileId: string };

/** A nominee's pair for the counts, or null for a fallback row without ids. */
function pairOf(n: Pick<Nominee, "showId" | "showSlug" | "nomineeProfileId">): Pair | null {
  const podcastId = n.showId ?? PODCAST_IDS[n.showSlug];
  return podcastId && n.nomineeProfileId ? { podcastId, nomineeProfileId: n.nomineeProfileId } : null;
}

/** A nominee's key in `LandingNumbers.nominations` (the services' `${podcastId}:${nomineeProfileId}`). */
export function numbersKey(n: Pick<Nominee, "showId" | "showSlug" | "nomineeProfileId">): string | null {
  const pair = pairOf(n);
  return pair && `${pair.podcastId}:${pair.nomineeProfileId}`;
}

/** Every count the landing's cards and trending rows state, one read per kind. */
async function readNumbers(): Promise<LandingNumbers | Degraded<LandingNumbers>> {
  const landing = await landingCached();
  // No lists, so no keys: held for seconds like the landing itself.
  if (!landing) return degradedIf(NO_NUMBERS, ["landing"]);
  const pairs = new Map<string, Pair>();
  const offerPairs: OfferPair[] = [];
  for (const n of [...landing.featuredNominations, ...landing.hotNominees]) {
    const pair = pairOf(n);
    if (pair) pairs.set(`${pair.podcastId}:${pair.nomineeProfileId}`, pair);
    const offerPair = offerPairOf(n);
    if (offerPair) offerPairs.push(offerPair);
  }
  const keys = Array.from(pairs.values());
  const showIds = landing.trendingShows.flatMap((show) => (show.id ? [show.id] : []));
  const speakerIds = landing.trendingSpeakerList.flatMap((sp) => (sp.profileId ? [sp.profileId] : []));
  const asOf = new Date().toISOString();
  const [counts, activity, podcasts, speakers, offers] = await Promise.all([
    keys.length ? liveNominationCounts(keys) : null,
    keys.length ? liveNominationActivity(keys) : null,
    showIds.length ? livePodcastCounts(showIds) : null,
    speakerIds.length ? liveSpeakerCounts(speakerIds) : null,
    // A failed offers read leaves the counts standing; the answer is held for seconds (degraded).
    readPledgeOffersNow(offerPairs).catch((error: unknown) => {
      rethrowNextErrors(error);
      console.error("[landing] pledge offers failed", error);
      return null;
    }),
  ]);
  return degradedIf(
    {
      asOf,
      nominations: Object.fromEntries(Array.from(pairs.keys()).map((key) => [key, { votes: counts?.get(key)?.votes ?? 0, activity: activity?.get(key) ?? [] }])),
      podcasts: Object.fromEntries(podcasts ?? []),
      speakers: Object.fromEntries(speakers ?? []),
      offers: Object.fromEntries(offers ?? []),
    },
    offers ? [] : ["offers"],
  );
}

async function numbersCached(): Promise<LandingNumbers | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("numbers", readNumbers, LOG);
}

/** The landing's counts and tickers (content tier); none when the read failed: the cards then state the counts they were built with. */
export const loadLandingNumbers = cache(() => read("numbers", () => numbersCached(), NO_NUMBERS));

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

async function postsCached(): Promise<BlogPost[] | null> {
  "use cache";
  cacheLife("daily");
  return nullOnFailure("posts", readPosts, LOG);
}

async function readPosts(): Promise<BlogPost[]> {
  const { data: rows } = await callService(listLatestPosts, { limit: 3 });
  return rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    dek: row.description,
    category: row.category ?? "Ideas",
    readLabel: readingTime(row.contentMd),
    dateLabel: row.publishedAt ? DATE.format(new Date(row.publishedAt)) : "",
    coverImageUrl: row.coverImageUrl ?? "",
    href: `/blog/${row.slug}`,
  }));
}

export const loadPosts = cache(async () => {
  const posts = await read("posts", () => postsCached(), [] as BlogPost[]);
  return posts.length ? posts : FALLBACK_DELPHI_LANDING_DATA.blogPosts;
});

const PLEDGE_ROWS = 20;

/** A feed row as the signal band draws it: an unnamed actor is "A supporter", a nameless nominee their handle. */
function toSignalRow(row: FeedRow): ActivityRow {
  const handle = row.nominee?.xHandle ?? "";
  const guest = row.nominee?.slug || handle;
  return {
    id: row.id,
    kind: row.kind === "question" ? "question" : row.kind === "topic" ? "topic" : "vote",
    actorName: row.actor.name ?? "A supporter",
    actorImage: renderableImage(row.actor.imageUrl, "person") ?? "",
    target: row.nominee?.name ?? (handle ? `@${handle}` : "a speaker"),
    podcastName: row.podcast?.name ?? "a podcast",
    href: row.podcast && guest ? `/podcasts/${row.podcast.slug}/guests/${guest}` : "/explore",
    createdAt: row.createdAt,
  };
}

type SignalActivity = { rows: ActivityRow[]; asOf: string };

/**
 * The signal band's feed: the newest votes and topics, and the publishable pledges
 * (`services/pledges`). Nothing on a hidden nomination (its link is a 404): the feed leaves those
 * votes and topics out (`notHidden`); the pledge read does not, so its rows are filtered here.
 */
async function readSignalActivity(): Promise<SignalActivity> {
  const asOf = new Date().toISOString();
  const [feed, pledges, hidden] = await Promise.all([
    callService(listSiteActivity, { limit: ACTIVITY_LIMIT }),
    // A failed pledge read is none (callService reports it): the band's pledge lines are an addition.
    callService(listPublicPledgeActivity, { limit: PLEDGE_ROWS }).then(
      (r) => r.data,
      (): PublicPledgeActivityRow[] => [],
    ),
    loadHiddenNominations(),
  ]);
  const rows = feed.data.rows.map(toSignalRow);
  const pledgeRows = pledgeActivityRows(pledges).filter((row) => !hiddenHref(hidden, row.href));
  return { rows: composeActivityRows([...rows, ...pledgeRows]), asOf };
}

async function signalActivityCached(): Promise<SignalActivity | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("activity", readSignalActivity, LOG);
}

const FALLBACK_ACTIVITY: SignalActivity = { rows: FALLBACK_DELPHI_LANDING_DATA.activityRows, asOf: FALLBACK_DELPHI_LANDING_DATA.activityAsOf };

/** The signal band's feed (content tier); the fallback rows when it failed. */
export const loadSignalActivity = cache(() => read("activity", () => signalActivityCached(), FALLBACK_ACTIVITY));
