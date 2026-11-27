// FROZEN ORACLE (2026-10-21, develop c5fd003dc): every read the podcast page makes after the gate, as the
// route's loaders returned it then (the board, the pledge line, the fans, the hero topics, the episodes,
// Highlights, Shape, the similar cards, Spin, Swipe, the live counts and activity, the viewer's reads).
// Kept only so the parity test (podcastOracle.pglite.ts) proves later bundles and runners return the same
// bytes. Each export is `(db, podcastId, args)`; a failed read throws (the loaders degraded it). Never
// import it from app code. Queries are copied, not imported; pure mappers and constants are imported.
import { and, asc, count, countDistinct, desc, eq, inArray, isNotNull, isNull, sql, type SQLWrapper } from "drizzle-orm";
import { formatDistanceToNow, isValid } from "date-fns";
import { getTweet, type Tweet } from "react-tweet/api";
import {
  episodeChapters,
  episodeClaims,
  episodeCommentLikes,
  episodeComments,
  episodeRatings,
  episodeSaves,
  episodeTakeaways,
  episodes,
  nominationSignatures as ns,
  podcastFavorites,
  podcastNominationMetadata as meta,
  podcasts,
  profiles,
  topics,
} from "@/db/schema";
import type { Db } from "@/db/client";
import type { Episode } from "@/interfaces/episode";
import type { PodcastEmbeddedMedia, PodcastNomination, PodcastNominationVote, RssEpisode, Topic } from "@/interfaces/podcast";
import { isDemoMode } from "@/mocks/demo/flags";
import { categoryDomainOf, normalizeCategorySlugs } from "@/constants/categories";
import { aggregateTotals, buildNominationBoostTotals, buildNominationPledgeTotals, EMPTY_BOOST_TOTALS, EMPTY_TOTALS } from "@/lib/pledging/nominationTotals";
import { toPodcastActivity } from "@/lib/activity/rows";
import { mapActivityToV3Activity, mapTopicsToV3Topics } from "@/lib/podcast/v3Mappers";
import type { V3Activity, V3Topic } from "@/lib/podcast/v3Types";
import { formatTimeAgo } from "@/lib/episodes/time";
import { renderableImage } from "@/lib/images/renderable";
import { largestAvatar } from "@/lib/swipe/swipeLogic";
import { newPairingRooms } from "@/lib/swipe/newPairings";
import type { SwipeDeckData, SwipeRoomData } from "@/lib/swipe/types";
import { lanesForCategories, type SpinLane } from "@/lib/spin/research/lanes";
import { spinCards, spinShows, spinSpeakers } from "@/lib/spin/data";
import { REAL_LANDINGS, realCard, type SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";
import { bareHandle, personName, toHandle } from "@/services/profiles/identity";
import type { RankedNomination } from "@/services/discovery/types";
import { rankNominations } from "./shellReads";
import { listTopicsWithStats } from "./topics";
import { countTopicTabs } from "./liveReads";
import { listEmbeddedMedia, type EmbeddedListRow } from "./embedded";
import { listPodcastActivity } from "./activity";
import { listViewerNominees } from "./votesViewer";
import { listNominationPledgeTotals } from "./pledgesPublic";
import { listPaidBoostRows } from "./boosts";
import { getFavorite } from "./favoritesCore";

const notHidden = (podcastId: SQLWrapper, nomineeProfileId: SQLWrapper) =>
  sql`not exists (select 1 from ${meta} where ${meta.podcastId} = ${podcastId} and ${meta.nomineeProfileId} = ${nomineeProfileId} and ${meta.pageConfig} @> '{"hidden": true}'::jsonb)`;

/** JSON across the server/client boundary, as the play loaders send it. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// ─── Hidden pairs (`listHiddenPairs`, `isHidden`) ────────────────────────────

interface HiddenPair {
  podcastId: string;
  podcastSlug: string | null;
  nomineeProfileId: string;
  nomineeSlug: string | null;
}

async function listHiddenPairs(db: Db): Promise<HiddenPair[]> {
  const rows = await db
    .select({ podcastId: meta.podcastId, podcastSlug: podcasts.slug, nomineeProfileId: meta.nomineeProfileId, nomineeSlug: profiles.slug })
    .from(meta)
    .leftJoin(podcasts, eq(podcasts.id, meta.podcastId))
    .leftJoin(profiles, eq(profiles.id, meta.nomineeProfileId))
    .where(sql`${meta.pageConfig} @> '{"hidden": true}'::jsonb`);
  return rows.map((r) => ({ podcastId: r.podcastId, podcastSlug: r.podcastSlug ?? null, nomineeProfileId: r.nomineeProfileId, nomineeSlug: r.nomineeSlug ?? null }));
}

function isHidden(hidden: readonly HiddenPair[], show: { id?: string; slug?: string }, guest: string | null | undefined): boolean {
  const g = String(guest ?? "").trim().toLowerCase();
  if (!g) return false;
  return hidden.some(
    (h) =>
      ((show.id && h.podcastId === show.id) || (show.slug && h.podcastSlug === show.slug)) &&
      (h.nomineeProfileId === guest || (h.nomineeSlug !== null && h.nomineeSlug.toLowerCase() === g)),
  );
}

// ─── Money (`fetchNominationPledgeTotals`, `fetchNominationBoostTotals`: never throw) ──

async function pledgeTotals(db: Db, podcastId: string) {
  try {
    return buildNominationPledgeTotals(await listNominationPledgeTotals(db, { podcastIds: [podcastId], nomineeProfileIds: [] }));
  } catch {
    return EMPTY_TOTALS;
  }
}

async function boostTotals(db: Db, podcastId: string) {
  try {
    return buildNominationBoostTotals(await listPaidBoostRows(db, { podcastIds: [podcastId], nomineeProfileIds: [] }));
  } catch {
    return EMPTY_BOOST_TOTALS;
  }
}

// ─── The board (`loaders/nominations.ts` `readNominations`) ──────────────────

const VOTERS_PER_ROW = 4;

/** `listPodcastNominations` (votes order, no window, no signatures): the fields the board maps. */
async function listPodcastNominations(db: Db, podcastId: string, limit: number) {
  const ranked = await rankNominations(db, { podcastId, sort: "votes", recentDays: null, limit: Math.trunc(limit) });
  const keys = ranked.map((r) => ({ podcastId: r.podcast.id, nomineeProfileId: r.nominee.id }));
  const nomineeIds = Array.from(new Set(keys.map((k) => k.nomineeProfileId)));
  const [people, pages, [total]] = await Promise.all([
    nomineeIds.length
      ? db.select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, bio: profiles.bio, categories: profiles.categories }).from(profiles).where(inArray(profiles.id, nomineeIds))
      : Promise.resolve([]),
    keys.length
      ? db
          .select({ podcastId: meta.podcastId, nomineeProfileId: meta.nomineeProfileId, status: meta.nominationStatus, statusUrl: meta.statusUrl, statusNote: meta.statusNote, tags: meta.tags })
          .from(meta)
          .where(sql`(${meta.podcastId}, ${meta.nomineeProfileId}) in (${sql.join(keys.map((k) => sql`(${k.podcastId}::uuid, ${k.nomineeProfileId}::uuid)`), sql`, `)})`)
      : Promise.resolve([]),
    db.select({ n: countDistinct(ns.nomineeProfileId) }).from(ns).where(and(eq(ns.podcastId, podcastId), notHidden(ns.podcastId, ns.nomineeProfileId))),
  ]);
  const person = new Map(people.map((p) => [p.id, p]));
  const page = new Map(pages.map((m) => [`${m.podcastId}:${m.nomineeProfileId}`, m]));
  return {
    rows: ranked.map((r) => {
      const p = person.get(r.nominee.id);
      const m = page.get(`${r.podcast.id}:${r.nominee.id}`);
      return {
        nominee: { ...r.nominee, firstName: p?.firstName ?? null, lastName: p?.lastName ?? null, bio: p?.bio ?? null, categories: (p?.categories ?? []).filter(Boolean) },
        votes: r.votes,
        status: { status: m?.status || "accepted", url: m?.statusUrl || null, note: m?.statusNote || null },
        tags: (m?.tags ?? []).filter(Boolean),
      };
    }),
    total: Number(total?.n ?? 0),
  };
}

interface BoardVoterRow {
  isPublic: boolean | null;
  firstName: string | null;
  lastName: string | null;
  source: string | null;
  contentUrl: string | null;
  signerId: string | null;
  signerHandle: string | null;
  signerImage: string | null;
}

/** `listNewestSignatures`: each pair's newest `perPair` signatures, keyed `podcastId:nomineeProfileId`. */
async function listNewestSignatures(db: Db, pairs: { podcastId: string; nomineeProfileId: string }[], perPair: number): Promise<Record<string, BoardVoterRow[]>> {
  const ranked = db
    .select({
      isPublic: ns.isPublic,
      firstName: ns.firstName,
      lastName: ns.lastName,
      source: ns.source,
      contentUrl: ns.contentUrl,
      podcastId: ns.podcastId,
      nomineeProfileId: ns.nomineeProfileId,
      signerRef: ns.signerId,
      rank: sql<number>`row_number() over (partition by ${ns.podcastId}, ${ns.nomineeProfileId} order by coalesce(${ns.createdAt}, 'epoch'::timestamptz) desc, ${ns.id} desc)`.as("signature_rank"),
    })
    .from(ns)
    .where(sql`(${ns.podcastId}, ${ns.nomineeProfileId}) in (${sql.join(pairs.slice(0, 600).map((p) => sql`(${p.podcastId}::uuid, ${p.nomineeProfileId}::uuid)`), sql`, `)})`)
    .as("ranked");
  const rows = await db
    .select({
      isPublic: ranked.isPublic,
      firstName: ranked.firstName,
      lastName: ranked.lastName,
      source: ranked.source,
      contentUrl: ranked.contentUrl,
      podcastId: ranked.podcastId,
      nomineeProfileId: ranked.nomineeProfileId,
      signerId: profiles.id,
      signerHandle: profiles.xHandle,
      signerImage: profiles.imageUrl,
    })
    .from(ranked)
    .leftJoin(profiles, eq(profiles.id, ranked.signerRef))
    .where(sql`${ranked.rank} <= ${perPair}`)
    .orderBy(asc(ranked.podcastId), asc(ranked.nomineeProfileId), asc(ranked.rank));
  const out: Record<string, BoardVoterRow[]> = {};
  for (const r of rows) if (r.nomineeProfileId) (out[`${r.podcastId}:${r.nomineeProfileId}`] ??= []).push(r);
  return out;
}

/** A face on a board row (`toBoardVoter` over `toListed`'s redaction: a private row has no names and no signer). */
function toBoardVoter(r: BoardVoterRow): PodcastNominationVote {
  const isPublic = r.isPublic === true;
  const first = isPublic ? r.firstName : null;
  const last = isPublic ? r.lastName : null;
  const signer = isPublic && r.signerId ? { id: r.signerId, imageUrl: r.signerImage, xHandle: r.signerHandle } : null;
  const names = first || last ? { first_name: first, last_name: last } : null;
  return {
    voter_id: signer?.id ?? null,
    source: r.source ?? "app",
    content_url: r.contentUrl ?? null,
    voter: signer ? { ...names, image_url: signer.imageUrl, x_handle: signer.xHandle } : names ? { ...names, image_url: null } : null,
  } as unknown as PodcastNominationVote;
}

/** The guest leaderboard's first `count` rows and the show's nominee total. */
export async function readBoard(db: Db, podcastId: string, { count: limit }: { count: number }): Promise<{ rows: PodcastNomination[]; total: number }> {
  const [list, pledges, boosts] = await Promise.all([listPodcastNominations(db, podcastId, limit), pledgeTotals(db, podcastId), boostTotals(db, podcastId)]);
  if (list.rows.length === 0) return { rows: [], total: list.total };
  const newest = await listNewestSignatures(db, list.rows.map((r) => ({ podcastId, nomineeProfileId: r.nominee.id })), VOTERS_PER_ROW);
  const rows = list.rows.map((r): PodcastNomination => {
    const id = r.nominee.id;
    const handle = toHandle(r.nominee.xHandle);
    const pledge = pledges.totalsFor(podcastId, id);
    const boost = boosts.totalsFor(podcastId, id) ?? boosts.totalsForHandle(podcastId, handle);
    return {
      podcast_id: podcastId,
      nominee_profile_id: id,
      slug: r.nominee.slug ?? null,
      x_handle: handle,
      votes_count: r.votes,
      status: r.status.status || "accepted",
      status_url: r.status.url || undefined,
      status_note: r.status.note || undefined,
      nomination_tags: r.tags,
      nominee: {
        id,
        slug: r.nominee.slug,
        x_handle: handle,
        first_name: r.nominee.firstName,
        last_name: r.nominee.lastName,
        image_url: r.nominee.imageUrl,
        bio: r.nominee.bio,
        categories: r.nominee.categories,
      },
      votes: (newest[`${podcastId}:${id}`] ?? []).map(toBoardVoter),
      ...(pledge ? { pledge_total_cents: pledge.totalAmountCents, pledge_backer_count: pledge.backerCount } : {}),
      ...(boost ? { boost_total_cents: boost.totalAmountCents, boost_backer_count: boost.boosterCount } : {}),
    } as PodcastNomination;
  });
  return { rows, total: list.total };
}

// ─── The pledge line (`loaders/pledges.ts` `readPledgeSummary`) ──────────────

/** Every nomination's pledges on the show, the podcast-level group and a hidden pair left out; null when none. */
export async function readPledgeSummary(db: Db, podcastId: string): Promise<{ totalAmountCents: number; nominationCount: number } | null> {
  const [totals, hidden] = await Promise.all([pledgeTotals(db, podcastId), listHiddenPairs(db).then((all) => all.filter((h) => h.podcastId === podcastId))]);
  const aggregate = aggregateTotals(totals.rowsForPodcast(podcastId).filter((row) => row.nomineeProfileId !== null && !isHidden(hidden, { id: podcastId }, row.nomineeProfileId)));
  return aggregate ? { totalAmountCents: aggregate.totalAmountCents, nominationCount: aggregate.nominationCount } : null;
}

// ─── Featured Fans (`listPodcastTopFans`, the first ten) ─────────────────────

export async function readTopFans(db: Db, podcastId: string) {
  const fans = db
    .select({ signerId: ns.signerId, points: sql<number>`count(*)::int`.as("points") })
    .from(ns)
    .where(and(eq(ns.podcastId, podcastId), isNotNull(ns.signerId), eq(ns.isPublic, true), notHidden(ns.podcastId, ns.nomineeProfileId)))
    .groupBy(ns.signerId)
    .orderBy(desc(sql`count(*)`), asc(ns.signerId))
    .limit(10)
    .as("f");
  const rows = await db
    .select({ signerId: fans.signerId, points: fans.points, first: profiles.firstName, last: profiles.lastName, handle: profiles.xHandle, image: profiles.imageUrl })
    .from(fans)
    .innerJoin(profiles, eq(profiles.id, fans.signerId))
    .orderBy(desc(fans.points), asc(fans.signerId));
  return rows
    .map((r) => ({ signer_id: r.signerId as string, points: Number(r.points), first_name: r.first, last_name: r.last, x_handle: r.handle, image_url: r.image }))
    .slice(0, 10);
}

// ─── The hero's topics card (`loaders/hero.ts` `readHeroTopics`) ─────────────

export async function readHeroTopics(db: Db, podcastId: string): Promise<V3Topic[]> {
  const rows = await listTopicsWithStats(db, { podcastId, sort: "most_upvoted", trendingDays: 7, limit: 3, source: "user" });
  return mapTopicsToV3Topics(rows as unknown as Topic[]);
}

// ─── Featured Episode (`listFeaturedEpisodes` and the episode's reads) ───────

const EPISODE_FIELDS = {
  id: episodes.id,
  podcastId: episodes.podcastId,
  guid: episodes.guid,
  slug: episodes.slug,
  title: episodes.title,
  description: episodes.description,
  aiSummary: episodes.aiSummary,
  datePublished: episodes.datePublished,
  durationSeconds: episodes.durationSeconds,
  audioUrl: episodes.audioUrl,
  episodeUrl: episodes.episodeUrl,
  imageUrl: episodes.imageUrl,
  youtubeUrl: episodes.youtubeUrl,
  transcriptStatus: episodes.transcriptStatus,
  campaignGuestProfileId: episodes.campaignGuestProfileId,
  categories: episodes.categories,
  tags: episodes.tags,
  isFeaturedOnPod: episodes.isFeaturedOnPod,
};

type EpisodeRow = Pick<typeof episodes.$inferSelect, keyof typeof EPISODE_FIELDS>;

function toEpisode(e: EpisodeRow): Episode {
  return {
    id: e.id,
    podcast_id: e.podcastId as string,
    guid: e.guid as string,
    slug: e.slug as string,
    title: e.title as string,
    description: e.description,
    ai_summary: e.aiSummary,
    date_published: e.datePublished,
    duration_seconds: e.durationSeconds,
    audio_url: e.audioUrl,
    episode_url: e.episodeUrl,
    image_url: e.imageUrl,
    youtube_url: e.youtubeUrl,
    transcript_status: e.transcriptStatus as Episode["transcript_status"],
    campaign_guest_profile_id: e.campaignGuestProfileId,
    categories: e.categories ?? undefined,
    tags: e.tags ?? undefined,
    is_featured_on_pod: e.isFeaturedOnPod ?? false,
  };
}

const NEWEST_FIRST = sql`${episodes.datePublished} desc nulls last`;

/** The admin's pick (at most one), else the show's newest episode. */
export async function readFeaturedEpisodes(db: Db, podcastId: string): Promise<Episode[]> {
  const featured = await db
    .select(EPISODE_FIELDS)
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcastId), eq(episodes.isFeaturedOnPod, true)))
    .orderBy(NEWEST_FIRST)
    .limit(1);
  if (featured.length > 0) return featured.map(toEpisode);
  const newest = await db.select(EPISODE_FIELDS).from(episodes).where(eq(episodes.podcastId, podcastId)).orderBy(NEWEST_FIRST).limit(1);
  return newest.map(toEpisode);
}

const fullName = (first: string | null | undefined, last: string | null | undefined): string | null => personName(first, last) || null;
const round1 = (n: number) => Math.round(n * 10) / 10;

async function episodeStats(db: Db, episodeId: string) {
  const [saves, notes] = await Promise.all([
    db.select({ kind: episodeSaves.kind, n: count() }).from(episodeSaves).where(eq(episodeSaves.episodeId, episodeId)).groupBy(episodeSaves.kind),
    db.select({ n: count() }).from(episodeComments).where(eq(episodeComments.episodeId, episodeId)),
  ]);
  const saved = (kind: string) => Number(saves.find((s) => s.kind === kind)?.n ?? 0);
  return { favorites: saved("favorite"), watchlist: saved("watchlist"), notes: Number(notes[0]?.n ?? 0) };
}

async function episodeRatingsOf(db: Db, episodeId: string) {
  const [summary, reviews] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int`, average: sql<string | null>`avg(${episodeRatings.stars})` })
      .from(episodeRatings)
      .where(eq(episodeRatings.episodeId, episodeId)),
    db
      .select({
        id: episodeRatings.id,
        stars: episodeRatings.stars,
        review: episodeRatings.review,
        createdAt: episodeRatings.createdAt,
        authorId: profiles.id,
        firstName: profiles.firstName,
        lastName: profiles.lastName,
        username: profiles.username,
        imageUrl: profiles.imageUrl,
      })
      .from(episodeRatings)
      .leftJoin(profiles, eq(profiles.id, episodeRatings.profileId))
      .where(and(eq(episodeRatings.episodeId, episodeId), isNotNull(episodeRatings.review)))
      .orderBy(desc(episodeRatings.createdAt))
      .limit(20),
  ]);
  const n = Number(summary[0]?.n ?? 0);
  return {
    average: n > 0 && summary[0]?.average != null ? round1(Number(summary[0].average)) : null,
    count: n,
    reviews: reviews.map((r) => ({
      id: r.id,
      stars: Number(r.stars),
      review: r.review,
      created_at: r.createdAt,
      author: { id: r.authorId ?? "", name: fullName(r.firstName, r.lastName), username: r.username ?? null, image_url: r.imageUrl ?? null },
    })),
  };
}

async function campaignGuest(db: Db, profileId: string | null) {
  if (!profileId) return null;
  const [row] = await db
    .select({ slug: profiles.slug, firstName: profiles.firstName, lastName: profiles.lastName, imageUrl: profiles.imageUrl })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  return row ? { slug: row.slug ?? null, name: fullName(row.firstName, row.lastName), imageUrl: row.imageUrl ?? null } : null;
}

async function breakdown(db: Db, episodeId: string) {
  const [takeaways, chapters, claims] = await Promise.all([
    db
      .select({ text: episodeTakeaways.text, tags: episodeTakeaways.tags, position: episodeTakeaways.position, start_ms: episodeTakeaways.startMs })
      .from(episodeTakeaways)
      .where(eq(episodeTakeaways.episodeId, episodeId))
      .orderBy(asc(episodeTakeaways.position)),
    db
      .select({ title: episodeChapters.title, start_ms: episodeChapters.startMs, position: episodeChapters.position })
      .from(episodeChapters)
      .where(eq(episodeChapters.episodeId, episodeId))
      .orderBy(asc(episodeChapters.position)),
    db
      .select({
        claim: episodeClaims.claim,
        verdict: episodeClaims.verdict,
        explanation: episodeClaims.explanation,
        source_name: episodeClaims.sourceName,
        source_url: episodeClaims.sourceUrl,
        start_ms: episodeClaims.startMs,
        position: episodeClaims.position,
      })
      .from(episodeClaims)
      .where(eq(episodeClaims.episodeId, episodeId))
      .orderBy(asc(episodeClaims.position)),
  ]);
  return {
    takeaways: takeaways.map((t) => ({ ...t, tags: t.tags ?? [], start_ms: t.start_ms ?? null })),
    chapters,
    claims: claims.map((c) => ({ ...c, source_name: c.source_name ?? "", source_url: c.source_url ?? "", start_ms: c.start_ms ?? null })),
  };
}

/** The 100 newest comments, each with its like count, its author's rating and "3h ago". */
async function comments(db: Db, episodeId: string) {
  const rows = await db
    .select({
      id: episodeComments.id,
      content: episodeComments.content,
      timestampMs: episodeComments.timestampMs,
      parentCommentId: episodeComments.parentCommentId,
      createdAt: episodeComments.createdAt,
      authorId: profiles.id,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
      username: profiles.username,
      slug: profiles.slug,
      imageUrl: profiles.imageUrl,
    })
    .from(episodeComments)
    .leftJoin(profiles, eq(profiles.id, episodeComments.profileId))
    .where(eq(episodeComments.episodeId, episodeId))
    .orderBy(desc(episodeComments.createdAt))
    .limit(100);
  const commentIds = rows.map((r) => r.id);
  const authorIds = Array.from(new Set(rows.map((r) => r.authorId).filter((id): id is string => !!id)));
  const [likes, ratings] = await Promise.all([
    commentIds.length
      ? db
          .select({ commentId: episodeCommentLikes.commentId, n: sql<number>`count(*)::int` })
          .from(episodeCommentLikes)
          .where(inArray(episodeCommentLikes.commentId, commentIds))
          .groupBy(episodeCommentLikes.commentId)
      : [],
    authorIds.length
      ? db
          .select({ profileId: episodeRatings.profileId, stars: episodeRatings.stars })
          .from(episodeRatings)
          .where(and(eq(episodeRatings.episodeId, episodeId), inArray(episodeRatings.profileId, authorIds)))
      : [],
  ]);
  const likeCount = new Map(likes.map((l) => [l.commentId, Number(l.n)]));
  const ratingBy = new Map(ratings.map((r) => [r.profileId, Number(r.stars)]));
  return rows.map((r) => ({
    id: r.id,
    content: r.content,
    timestamp_ms: r.timestampMs ?? null,
    parent_comment_id: r.parentCommentId ?? null,
    created_at: r.createdAt,
    likes_count: likeCount.get(r.id) ?? 0,
    author: {
      id: r.authorId ?? "",
      name: fullName(r.firstName, r.lastName),
      username: r.username ?? null,
      slug: r.slug ?? null,
      image_url: r.imageUrl ?? null,
      rating: r.authorId ? (ratingBy.get(r.authorId) ?? null) : null,
    },
    ago: formatTimeAgo(r.createdAt),
  }));
}

/** A featured episode's five cached reads (`featuredEpisodeData`): stats, ratings, the campaign guest, the breakdown, the thread. */
export async function readFeaturedEpisode(db: Db, _podcastId: string, { episode }: { episode: Pick<Episode, "id" | "campaign_guest_profile_id"> }) {
  const [stats, ratings, guest, parts, thread] = await Promise.all([
    episodeStats(db, episode.id),
    episodeRatingsOf(db, episode.id),
    campaignGuest(db, episode.campaign_guest_profile_id ?? null),
    breakdown(db, episode.id),
    comments(db, episode.id),
  ]);
  return { stats, ratings, campaignGuest: guest, breakdown: parts, comments: thread };
}

// ─── Latest Episodes (`listRssEpisodes` page 1, DB rows only) and the processed guids ──

const LIST_COLUMNS = {
  id: episodes.id,
  guid: episodes.guid,
  title: episodes.title,
  description: episodes.description,
  date_published: episodes.datePublished,
  duration_seconds: episodes.durationSeconds,
  audio_url: episodes.audioUrl,
  episode_url: episodes.episodeUrl,
  image_url: episodes.imageUrl,
  slug: episodes.slug,
  categories: episodes.categories,
  tags: episodes.tags,
  youtube_url: episodes.youtubeUrl,
};

interface ListRow {
  id: string;
  guid: string;
  title: string;
  slug: string;
  description: string | null;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  episode_url: string | null;
  image_url: string | null;
  categories: string[] | null;
  tags: string[] | null;
  youtube_url: string | null;
}

function toRssEpisode(e: ListRow, hasBreakdown: boolean): RssEpisode {
  return {
    guid: e.guid,
    title: e.title,
    description: e.description ?? undefined,
    date_published: e.date_published ?? undefined,
    duration: e.duration_seconds ?? undefined,
    audio_url: e.audio_url ?? undefined,
    episode_url: e.episode_url ?? undefined,
    image_url: e.image_url ?? undefined,
    youtube_url: e.youtube_url ?? null,
    slug: e.slug,
    categories: e.categories ?? [],
    tags: e.tags ?? [],
    id: e.id,
    has_breakdown: hasBreakdown,
  };
}

async function withBreakdown(db: Db, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db.selectDistinct({ id: episodeTakeaways.episodeId }).from(episodeTakeaways).where(inArray(episodeTakeaways.episodeId, ids));
  return new Set(rows.map((r) => r.id));
}

/** The grid's first `limit` episodes (at most 50), newest first, undated last; a show with none synced has none here (its live feed is not frozen). */
export async function readLatestEpisodes(db: Db, podcastId: string, { limit: asked }: { limit: number }): Promise<{ episodes: RssEpisode[]; hasMore: boolean }> {
  const limit = Math.min(asked, 50);
  const [counted] = await db.select({ total: count(), dated: count(episodes.datePublished) }).from(episodes).where(eq(episodes.podcastId, podcastId));
  const total = Number(counted?.total ?? 0);
  if (total === 0) return { episodes: [], hasMore: false };
  const datedCount = Number(counted?.dated ?? 0);
  const dated: ListRow[] =
    datedCount > 0
      ? await db
          .select(LIST_COLUMNS)
          .from(episodes)
          .where(and(eq(episodes.podcastId, podcastId), isNotNull(episodes.datePublished)))
          .orderBy(desc(episodes.datePublished), asc(episodes.id))
          .limit(limit)
      : [];
  const undated: ListRow[] =
    dated.length < limit && limit > datedCount
      ? await db
          .select(LIST_COLUMNS)
          .from(episodes)
          .where(and(eq(episodes.podcastId, podcastId), isNull(episodes.datePublished)))
          .orderBy(asc(episodes.id))
          .limit(limit - dated.length)
      : [];
  const rows = [...dated, ...undated];
  const flagged = await withBreakdown(db, rows.map((r) => r.id));
  return { episodes: rows.map((r) => toRssEpisode(r, flagged.has(r.id))), hasMore: 1 < Math.ceil(total / limit) };
}

/** The guids of the show's newest processed episodes (transcript ready + a breakdown), at most six. */
export async function readProcessedGuids(db: Db, podcastId: string): Promise<string[]> {
  const candidates = await db
    .select({ id: episodes.id, guid: episodes.guid })
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcastId), eq(episodes.transcriptStatus, "ready")))
    .orderBy(NEWEST_FIRST)
    .limit(50);
  const flagged = await withBreakdown(db, candidates.map((e) => e.id));
  return candidates
    .filter((e) => flagged.has(e.id))
    .slice(0, 6)
    .map((e) => e.guid);
}

// ─── Community Highlights' first page (`listVoicesPage`, podcast, 12; `withEmbeds`) ──

type RedditEmbed = { title?: string; author_name?: string };
const EMBED_FETCH: RequestInit = { next: { revalidate: 3600 } } as RequestInit;

function cardRow(r: EmbeddedListRow): PodcastEmbeddedMedia {
  return {
    id: r.id,
    podcast_id: r.podcastId,
    x_handle: null,
    asset_url: r.assetUrl,
    description: r.description,
    status: r.status,
    order: r.order,
    creator_id: r.creatorId,
    approver_id: r.approverId,
    approved_at: r.approvedAt,
    show_on_podcast: r.showOnPodcast,
    show_on_speaker: r.showOnSpeaker,
    show_on_nomination: r.showOnNomination,
    asset_type: r.assetType,
    created_at: r.createdAt ?? "",
    updated_at: r.updatedAt ?? "",
    submitter: r.submitter
      ? { id: r.submitter.id, first_name: r.submitter.firstName, last_name: r.submitter.lastName, x_handle: r.submitter.xHandle, image_url: r.submitter.imageUrl, slug: r.submitter.slug }
      : null,
  } as PodcastEmbeddedMedia;
}

async function fetchTweet(id: string): Promise<Tweet | undefined> {
  if (isDemoMode()) return undefined;
  try {
    return await getTweet(id, EMBED_FETCH);
  } catch {
    return undefined;
  }
}

async function fetchRedditEmbed(url: string): Promise<RedditEmbed> {
  if (isDemoMode()) return {};
  try {
    const res = await fetch(`https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`, { ...EMBED_FETCH, headers: { "User-Agent": "dLogos/1.0" } });
    if (!res.ok) return {};
    const data = await res.json();
    return { title: data?.title, author_name: data?.author_name };
  } catch {
    return {};
  }
}

function timeAgoOf(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return isValid(d) ? formatDistanceToNow(d, { addSuffix: true }) : "";
}

export async function readHighlights(db: Db, podcastId: string) {
  const subject = { surface: "podcast" as const, podcastId, nomineeProfileId: null };
  const shown = 12;
  const [media, links] = await Promise.all([
    listEmbeddedMedia(db, { ...subject, assetTypes: ["media"], limit: shown }),
    listEmbeddedMedia(db, { ...subject, assetTypes: ["link"], limit: shown }),
  ]);
  const rows = media.rows.map(cardRow).map((row) => ({ ...row, time_ago: timeAgoOf(row.created_at) }));
  const redditUrls = Array.from(new Set(rows.map((r) => r.asset_url).filter((u) => /(?:reddit\.com|redd\.it)\//i.test(u))));
  const tweetIds = Array.from(new Set(rows.map((r) => r.asset_url.match(/status\/(\d+)/)?.[1] ?? null).filter((id): id is string => !!id)));
  const [tweets, reddit] = await Promise.all([
    Promise.all(tweetIds.map(async (id) => [id, await fetchTweet(id)] as const)),
    Promise.all(redditUrls.map(async (u) => [u, await fetchRedditEmbed(u)] as const)),
  ]);
  return {
    media: { rows, total: media.total, tweets: Object.fromEntries(tweets), reddit: Object.fromEntries(reddit) },
    links: { rows: links.rows.slice(0, Math.max(0, shown - media.rows.length)).map(cardRow), total: links.total },
  };
}

// ─── Topics & Questions' default state (the Shape section's cached read for a show) ──

/** `listTopicSpeakerNames`: display names by bare lowercase handle. */
async function listTopicSpeakerNames(db: Db, bareHandles: string[]): Promise<Record<string, string>> {
  if (bareHandles.length === 0) return {};
  const rows = await db
    .select({ xHandle: profiles.xHandle, firstName: profiles.firstName, lastName: profiles.lastName })
    .from(profiles)
    .where(inArray(profiles.xHandle, bareHandles.map((h) => `@${h.replace(/^@/, "").toLowerCase()}`)));
  const names: Record<string, string> = {};
  for (const p of rows) {
    if (!p.xHandle) continue;
    names[p.xHandle.replace(/^@/, "").toLowerCase()] = [p.firstName, p.lastName].filter(Boolean).join(" ") || p.xHandle;
  }
  return names;
}

/** The All tab's first 4 rows (3 shown + 1), most upvoted, no viewer; the tab counts (null when they failed); the rows' speakers' names. */
export async function readTopicsDefault(db: Db, podcastId: string) {
  const rows = (await listTopicsWithStats(db, {
    podcastId,
    speakerXHandle: null,
    speakerProfileId: null,
    type: null,
    sort: "most_upvoted",
    trendingDays: 7,
    limit: 4,
    offset: 0,
    userId: null,
  })) as unknown as Topic[];
  const totals = await countTopicTabs(db, { podcastId, speakerProfileId: null, speakerXHandle: null }).then(
    (c) => ({ all: c.all, topics: c.statements, questions: c.questions, featured: c.featured }),
    () => ({ all: null, topics: null, questions: null, featured: null }),
  );
  const handles = Array.from(new Set(rows.flatMap((t) => (t.speaker_x_handle ? [t.speaker_x_handle.replace(/^@/, "").toLowerCase()] : [])))).sort();
  return { rows, totals, names: await listTopicSpeakerNames(db, handles) };
}

// ─── "You Might Also Like" (`listPodcastCardsBySlug`) ────────────────────────

export async function readSimilar(db: Db, _podcastId: string, { slugs }: { slugs: string[] }) {
  const list = slugs.filter(Boolean).slice(0, 10);
  if (list.length === 0) return {};
  const rows = await db
    .select({ slug: podcasts.slug, imageUrl: podcasts.imageUrl, host: podcasts.host, nominees: countDistinct(ns.nomineeProfileId), votes: count(ns.id) })
    .from(podcasts)
    .leftJoin(ns, and(eq(ns.podcastId, podcasts.id), notHidden(ns.podcastId, ns.nomineeProfileId)))
    .where(inArray(podcasts.slug, list))
    .groupBy(podcasts.id);
  return Object.fromEntries(rows.map((r) => [r.slug, { imageUrl: r.imageUrl ?? null, host: r.host ?? null, nominations: Number(r.nominees), votes: Number(r.votes) }]));
}

// ─── Spin (`services/spin` `loadSpinScope`, podcast) ─────────────────────────

const canonicalHandle = (handle: string) => toHandle(handle) ?? "";

interface PoolLookup {
  presentShowIds: Set<string>;
  showsByItunes: Map<number, { id: string; slug: string }>;
  presentSpeakerSlugs: Set<string>;
  speakersByHandle: Map<string, { slug: string }>;
}

async function readPoolLookup(db: Db, pool: { speakers: SpinSpeaker[]; shows: SpinShow[] }): Promise<PoolLookup> {
  const showIds = pool.shows.map((s) => s.dlogosId).filter((id): id is string => Boolean(id));
  const itunesIds = pool.shows.map((s) => s.itunesId).filter((id): id is number => typeof id === "number");
  const slugs = pool.speakers.map((s) => s.dlogosSlug).filter((slug): slug is string => Boolean(slug));
  const handles = pool.speakers.map((s) => s.xHandle).filter((h): h is string => Boolean(h)).map(canonicalHandle);
  const [present, byItunes, bySlug, byHandle] = await Promise.all([
    showIds.length ? db.select({ id: podcasts.id }).from(podcasts).where(inArray(podcasts.id, showIds)) : Promise.resolve([]),
    itunesIds.length ? db.select({ id: podcasts.id, slug: podcasts.slug, itunesId: podcasts.itunesId }).from(podcasts).where(inArray(podcasts.itunesId, itunesIds)) : Promise.resolve([]),
    slugs.length ? db.select({ slug: profiles.slug }).from(profiles).where(inArray(profiles.slug, slugs)) : Promise.resolve([]),
    handles.length ? db.select({ slug: profiles.slug, xHandle: profiles.xHandle }).from(profiles).where(inArray(profiles.xHandle, handles)) : Promise.resolve([]),
  ]);
  const showsByItunes = new Map<number, { id: string; slug: string }>();
  for (const row of byItunes) {
    const key = Number(row.itunesId);
    if (!showsByItunes.has(key)) showsByItunes.set(key, { id: row.id, slug: row.slug });
  }
  const speakersByHandle = new Map<string, { slug: string }>();
  for (const row of byHandle) if (row.xHandle && row.slug) speakersByHandle.set(row.xHandle, { slug: row.slug });
  return {
    presentShowIds: new Set(present.map((r) => r.id)),
    showsByItunes,
    presentSpeakerSlugs: new Set(bySlug.map((r) => r.slug).filter((slug): slug is string => Boolean(slug))),
    speakersByHandle,
  };
}

function repointSides(pool: { speakers: SpinSpeaker[]; shows: SpinShow[] }, lookup: PoolLookup) {
  const shows = new Map<string, SpinShow>();
  for (const show of pool.shows) {
    if (show.dlogosId && lookup.presentShowIds.has(show.dlogosId)) {
      shows.set(show.key, show);
      continue;
    }
    const here = show.itunesId ? lookup.showsByItunes.get(show.itunesId) : undefined;
    if (here) shows.set(show.key, { ...show, dlogosId: here.id, dlogosSlug: here.slug });
  }
  const speakers = new Map<string, SpinSpeaker>();
  for (const speaker of pool.speakers) {
    if (speaker.dlogosSlug && lookup.presentSpeakerSlugs.has(speaker.dlogosSlug)) {
      speakers.set(speaker.key, speaker);
      continue;
    }
    const here = speaker.xHandle ? lookup.speakersByHandle.get(canonicalHandle(speaker.xHandle)) : undefined;
    if (here) speakers.set(speaker.key, { ...speaker, dlogosSlug: here.slug });
  }
  return { speakers, shows };
}

/** The pool's sides in this database, read at most every ten minutes (as the service holds them). */
let sidesCache: { at: number; sides: ReturnType<typeof repointSides> } | null = null;
async function poolSidesHere(db: Db) {
  if (sidesCache && Date.now() - sidesCache.at < 10 * 60 * 1000) return sidesCache.sides;
  const pool = { speakers: spinSpeakers, shows: spinShows };
  const sides = repointSides(pool, await readPoolLookup(db, pool));
  sidesCache = { at: Date.now(), sides };
  return sides;
}

const sourceAvatar = (url: string | null | undefined): string => largestAvatar(url ?? null) ?? "";

function nearest<T extends { key: string; lanes?: SpinLane[] }>(items: T[], lanes: ReadonlySet<SpinLane>, limit: number): string[] {
  return items
    .map((item, i) => ({ key: item.key, overlap: (item.lanes ?? []).filter((l) => lanes.has(l)).length, i }))
    .sort((a, b) => b.overlap - a.overlap || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.key);
}

const nominationsForPodcast = (db: Db, podcastId: string, windowDays: number | null, limit: number) => rankNominations(db, { podcastId, sort: "votes", windowDays, limit });

/** The service's podcast scope (unfiltered: Swipe's top-up reads it too). */
async function scopeForPodcast(db: Db, podcastId: string): Promise<SpinScopeData | null> {
  const [[podcast], top, week, sides] = await Promise.all([
    db
      .select({ id: podcasts.id, slug: podcasts.slug, name: podcasts.name, host: podcasts.host, image_url: podcasts.imageUrl, itunes_id: podcasts.itunesId, categories: podcasts.categories })
      .from(podcasts)
      .where(eq(podcasts.id, podcastId))
      .limit(1),
    nominationsForPodcast(db, podcastId, null, 150),
    nominationsForPodcast(db, podcastId, 7, 80),
    poolSidesHere(db),
  ]);
  if (!podcast?.slug) return null;

  const poolShow = Array.from(sides.shows.values()).find((sh) => sh.dlogosId === podcast.id) ?? null;
  const pinned: SpinShow = {
    key: poolShow?.key ?? `p-${podcast.id}`,
    name: podcast.name,
    host: podcast.host ?? poolShow?.host ?? "",
    imageUrl: podcast.image_url ?? poolShow?.imageUrl ?? "",
    dlogosId: podcast.id,
    dlogosSlug: podcast.slug,
    itunesId: podcast.itunes_id === null ? null : Number(podcast.itunes_id),
    lanes: poolShow?.lanes?.length ? poolShow.lanes : lanesForCategories(podcast.categories ?? []),
    categories: normalizeCategorySlugs(podcast.categories ?? []),
  };

  const poolSpeakers = Array.from(sides.speakers.values());
  const poolBySlug = new Map(poolSpeakers.filter((sp) => sp.dlogosSlug).map((sp) => [sp.dlogosSlug as string, sp]));
  const poolByHandle = new Map(poolSpeakers.filter((sp) => sp.xHandle).map((sp) => [bareHandle(sp.xHandle), sp]));
  const authoredFor = new Map(spinCards.filter((c) => c.showKey === pinned.key).map((c) => [c.speakerKey, c]));
  const weekBy = new Map(week.filter((w) => w.nominee.slug).map((w) => [`${w.podcast.id}:${w.nominee.slug}`, w.votes]));

  const speakers = new Map<string, SpinSpeaker>();
  const cards: SpinCard[] = [];
  const realKeys = new Set<string>();
  top
    .filter((r) => r.nominee.slug)
    .forEach((row, i) => {
      const slug = row.nominee.slug as string;
      const inPool = poolBySlug.get(slug) ?? (row.nominee.xHandle ? poolByHandle.get(row.nominee.xHandle) : undefined);
      const photo = sourceAvatar(row.nominee.imageUrl);
      const speaker: SpinSpeaker = inPool
        ? { ...inPool, dlogosSlug: slug, imageUrl: photo || inPool.imageUrl }
        : { key: `n-${slug}`, name: row.nominee.name, tagline: "", imageUrl: photo, dlogosSlug: slug, xHandle: row.nominee.xHandle || null, lanes: [], categories: [] };
      realKeys.add(speaker.key);
      if (i >= REAL_LANDINGS) return;
      speakers.set(speaker.key, speaker);
      const live = { votes: row.votes, href: `/podcasts/${podcast.slug}/guests/${slug}` };
      const authored = authoredFor.get(speaker.key);
      cards.push(
        authored
          ? { ...authored, existing: live }
          : realCard({ speakerKey: speaker.key, showKey: pinned.key, votes: row.votes, votes7d: weekBy.get(`${podcast.id}:${slug}`) ?? 0, href: live.href, rank: i + 1, lock: "show" }),
      );
    });

  for (const [speakerKey, card] of Array.from(authoredFor.entries())) {
    if (realKeys.has(speakerKey)) continue;
    const speaker = sides.speakers.get(speakerKey);
    if (!speaker) continue;
    speakers.set(speaker.key, speaker);
    cards.push({ ...card, existing: null });
    realKeys.add(speaker.key);
  }

  const candidates = nearest(poolSpeakers.filter((sp) => !realKeys.has(sp.key)), new Set(pinned.lanes ?? []), 24);
  candidates.forEach((key) => {
    const sp = sides.speakers.get(key);
    if (sp) speakers.set(sp.key, sp);
  });

  return { lock: "show", pinnedKey: pinned.key, speakers: Array.from(speakers.values()), shows: [pinned], cards, candidates, asOf: new Date().toISOString() };
}

/** The page's Spin as `play/load.ts` serves it: no card on a hidden pair, plain JSON; null for a show with no page. */
export async function readSpinScope(db: Db, podcastId: string): Promise<SpinScopeData | null> {
  const [scope, hidden] = await Promise.all([scopeForPodcast(db, podcastId), listHiddenPairs(db)]);
  if (!scope) return null;
  const speakerBy = new Map(scope.speakers.map((sp) => [sp.key, sp]));
  const showBy = new Map(scope.shows.map((sh) => [sh.key, sh]));
  const cards =
    hidden.length === 0
      ? scope.cards
      : scope.cards.filter((card) => {
          const speaker = speakerBy.get(card.speakerKey);
          const show = showBy.get(card.showKey);
          return !(speaker && show && isHidden(hidden, { id: show.dlogosId ?? undefined, slug: show.dlogosSlug ?? undefined }, speaker.dlogosSlug));
        });
  return plain({ ...scope, cards });
}

// ─── Swipe (`services/spin` `loadSwipeDeck`, podcast) ────────────────────────

function toRoom(row: RankedNomination, week: ReadonlyMap<string, number>, fresh: boolean): SwipeRoomData | null {
  if (!row.nominee.slug || !row.podcast.slug) return null;
  const id = `${row.podcast.id}:${row.nominee.slug}`;
  return {
    id,
    podcastId: row.podcast.id,
    podcastSlug: row.podcast.slug,
    show: row.podcast.name,
    showImageRaw: row.podcast.imageUrl ?? null,
    guest: row.nominee.name,
    guestImageRaw: largestAvatar(row.nominee.imageUrl),
    nomineeSlug: row.nominee.slug,
    nomineeProfileId: row.nominee.id,
    xHandle: row.nominee.xHandle,
    votes: row.votes,
    votes7d: week.get(id) ?? 0,
    domains: Array.from(new Set(row.podcast.categories.map(categoryDomainOf).filter((d): d is string => d !== null))),
    fresh,
  };
}

/** The page's Swipe deck as `play/load.ts` serves it: no room on a hidden pair, plain JSON. */
export async function readSwipeDeck(db: Db, podcastId: string): Promise<SwipeDeckData> {
  const [top, week, newest, hidden] = await Promise.all([
    rankNominations(db, { podcastId, limit: 90 }),
    rankNominations(db, { podcastId, windowDays: 7, limit: 60 }),
    rankNominations(db, { podcastId, sort: "newest", limit: 40 }),
    listHiddenPairs(db),
  ]);
  const weekById = new Map(week.filter((w) => w.nominee.slug).map((w) => [`${w.podcast.id}:${w.nominee.slug}`, w.votes]));
  const seen = new Set<string>();
  const rooms: SwipeRoomData[] = [];
  const add = (room: SwipeRoomData | null) => {
    if (!room || seen.has(room.id)) return;
    seen.add(room.id);
    rooms.push(room);
  };
  top.forEach((r) => add(toRoom(r, weekById, false)));
  newest.forEach((r) => add(toRoom(r, weekById, true)));

  if (rooms.length < 12) {
    const spin = await scopeForPodcast(db, podcastId);
    const fresh = spin ? newPairingRooms(spin, null).filter((r) => !seen.has(r.id)) : [];
    const extra = fresh.slice(0, Math.max(0, 30 - rooms.length));
    const slugs = extra.filter((r) => !r.nomineeProfileId).map((r) => r.nomineeSlug);
    const ids = slugs.length
      ? new Map((await db.select({ id: profiles.id, slug: profiles.slug }).from(profiles).where(inArray(profiles.slug, slugs))).map((p) => [p.slug as string, p.id]))
      : new Map<string, string>();
    extra.forEach((r) => add({ ...r, nomineeProfileId: r.nomineeProfileId ?? ids.get(r.nomineeSlug) ?? null }));
  }
  const deck = { rooms, asOf: new Date().toISOString() };
  return plain({ ...deck, rooms: deck.rooms.filter((r) => !isHidden(hidden, { id: r.podcastId }, r.nomineeProfileId ?? r.nomineeSlug)) });
}

// ─── Live: the stat cells (`getPodcastCounts`) and the activity ───────────────

export async function readLiveCounts(db: Db, podcastId: string) {
  const [signatures, topicRows] = await Promise.all([
    db
      .select({ nominees: countDistinct(ns.nomineeProfileId), votes: count() })
      .from(ns)
      .where(and(eq(ns.podcastId, podcastId), notHidden(ns.podcastId, ns.nomineeProfileId))),
    db.select({ topics: count() }).from(topics).where(eq(topics.podcastId, podcastId)),
  ]);
  return {
    guestNominations: Number(signatures[0]?.nominees ?? 0),
    totalVotes: Number(signatures[0]?.votes ?? 0),
    questionsCovered: Number(topicRows[0]?.topics ?? 0),
    known: { guestNominations: true, totalVotes: true },
  };
}

/** The show's newest activity (`PODCAST_ACTIVITY_LIMIT` = 20), mapped for the band. */
export async function readActivity(db: Db, podcastId: string): Promise<V3Activity[]> {
  const { rows } = await listPodcastActivity(db, { podcastId, limit: 20 });
  return mapActivityToV3Activity(rows.map(toPodcastActivity));
}

// ─── The viewer's reads ───────────────────────────────────────────────────────

export async function readViewerFavorite(db: Db, podcastId: string, { profileId }: { profileId: string | null }): Promise<boolean> {
  if (!profileId) return false;
  const spec = { table: podcastFavorites, keys: { podcastId: podcastFavorites.podcastId } };
  return Boolean(await getFavorite(db, spec, { profileId, target: { podcastId } }));
}

export async function readViewerNominees(db: Db, podcastId: string, { profileId, email }: { profileId: string | null; email: string | null }): Promise<string[]> {
  if (!profileId && !email) return [];
  return listViewerNominees(db, { viewer: { profileId, email }, podcastId });
}

export async function readViewerEpisodeFavorites(db: Db, _podcastId: string, { profileId, episodeIds }: { profileId: string | null; episodeIds: string[] }): Promise<string[]> {
  const ids = episodeIds.filter(Boolean);
  if (!profileId || ids.length === 0) return [];
  const rows = await db
    .select({ episodeId: episodeSaves.episodeId })
    .from(episodeSaves)
    .where(and(eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, "favorite"), inArray(episodeSaves.episodeId, ids)));
  return rows.map((r) => r.episodeId);
}
