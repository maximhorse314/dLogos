import { and, asc, count, countDistinct, desc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { episodes, nominationSignatures as ns, podcastEmbeddedMedia as media, podcasts, profiles, topics } from "@/db/schema";
import { listTopicsWithStats, type TopicWithStatsRow } from "@/services/topics";
import { notHidden } from "@/services/nominations/hidden";
import { listDescriptionColumn, listExcerpt } from "@/services/episodes";
import type { Db } from "@/db/client";
import { jsonFields, type IdRef } from "@/db/bundle";
import type {
  PodcastBundleEpisode,
  PodcastBundleLimitsInput,
  PodcastBundleMedia,
  PodcastBundleNomination,
  PodcastBundleSignature,
  PodcastBundleTopFan,
  PodcastPageBundle,
  PodcastSlugQuery,
  PodcastSubject,
} from "./types";

const SIGNATURES_PER_NOMINEE = 4;
/** A hidden pair (`page_config.hidden`) is in no list, count or board on the page. */
const shown = notHidden(ns.podcastId, ns.nomineeProfileId);
const TOP_FANS = 10;
/** The bundle's topic rows count "period" votes over 30 days (the RPC's `v_trending_cutoff`). */
const TOPIC_PERIOD_DAYS = 30;

/** `(x->>'visible')::boolean` with the RPC's COALESCE default. */
function flag(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined) return fallback;
  return ["t", "true", "y", "yes", "on", "1"].includes(String(value).trim().toLowerCase());
}

function sectionVisible(pageConfig: Record<string, unknown> | null, id: string, fallback: boolean): boolean {
  const sections = pageConfig?.sections;
  const section = Array.isArray(sections) ? (sections as Array<Record<string, unknown> | null>).find((s) => s?.id === id) : undefined;
  return flag(section?.visible, fallback);
}

const limitOf = (value: number | undefined, fallback: number) => Math.max(0, Math.trunc(value ?? fallback));

/**
 * The podcast page's first-page data by slug: the Drizzle port of `get_podcast_page_bundle`, same
 * keys, gating and orderings, its sections as parallel statements instead of one serial plpgsql
 * body. null when no podcast has the slug. Anonymous: topics' `has_voted` is false, and
 * signatures name their signer only when public. Unlike the RPC, a hidden pair is in no count,
 * nominee row or fan board (`shown`).
 */
export async function getPodcastPageBundle(
  db: Db,
  { slug, limits = {} }: PodcastSlugQuery & { limits?: PodcastBundleLimitsInput },
): Promise<PodcastPageBundle | null> {
  const [found] = await db
    .select({ row: sql<Record<string, unknown>>`to_jsonb(${podcasts})`, id: podcasts.id, pageConfig: podcasts.pageConfig })
    .from(podcasts)
    .where(eq(podcasts.slug, slug))
    .limit(1);
  if (!found) return null;

  const podcastId = found.id;
  const pageConfig = (found.pageConfig ?? null) as Record<string, unknown> | null;
  const hero = (pageConfig?.hero ?? null) as Record<string, unknown> | null;
  const show = {
    nominations: sectionVisible(pageConfig, "guest_suggestions", true),
    topics: sectionVisible(pageConfig, "topics_questions", false),
    media: sectionVisible(pageConfig, "community_highlights", false),
    topFans: sectionVisible(pageConfig, "top_fans", false),
    episodes: sectionVisible(pageConfig, "latest_episodes", true),
  };
  const heroFlags = {
    show_stats: flag(hero?.show_stats, true),
    show_stat_nominations: flag(hero?.show_stat_nominations, true),
    show_stat_votes: flag(hero?.show_stat_votes, true),
    show_stat_questions: flag(hero?.show_stat_questions, false),
    show_activity_feed: flag(hero?.show_activity_feed, true),
    show_topics_questions: flag(hero?.show_topics_questions, false),
  };
  // The hero's "Featured Fans" card and the body section read the same leaderboard.
  const computeTopFans = show.topFans || flag(hero?.show_top_fans, false);
  const lim = {
    nominations: limitOf(limits.nominations, 12),
    topics: limitOf(limits.topics, 5),
    media: limitOf(limits.media, 12),
    episodes: limitOf(limits.episodes, 12),
    hero_topics: limitOf(limits.hero_topics, 3),
  };

  const [signatureTotals, fieldRows, topicTotals, topicRows, heroTopicRows, nominations, mediaSlice, topFans, episodeSlice] = await Promise.all([
    db
      .select({ nominees: countDistinct(ns.nomineeProfileId), signatures: count() })
      .from(ns)
      .where(and(eq(ns.podcastId, podcastId), shown)),
    db
      .select({ field: ns.field, nominees: countDistinct(ns.nomineeProfileId) })
      .from(ns)
      .where(and(eq(ns.podcastId, podcastId), isNotNull(ns.field), shown))
      .groupBy(ns.field)
      .orderBy(asc(ns.field)),
    db
      .select({
        all: count(),
        statements: sql<number>`(count(*) filter (where ${topics.type} = 'statement'))::int`,
        questions: sql<number>`(count(*) filter (where ${topics.type} = 'question'))::int`,
      })
      .from(topics)
      .where(eq(topics.podcastId, podcastId)),
    show.topics ? topicSlice(db, podcastId, lim.topics, false) : null,
    heroFlags.show_topics_questions ? topicSlice(db, podcastId, lim.hero_topics, true) : null,
    show.nominations ? nominationSlice(db, podcastId, lim.nominations) : null,
    show.media ? mediaPage(db, podcastId, lim.media) : null,
    computeTopFans ? listPodcastTopFans(db, { podcastId }) : null,
    show.episodes ? episodePage(db, podcastId, lim.episodes) : null,
  ]);

  const totals = signatureTotals[0];
  const topicCounts = topicTotals[0];
  const totalTopics = Number(topicCounts?.all ?? 0);
  const bundle: PodcastPageBundle = {
    podcast: found.row,
    field_counts: [
      { field: null, nomination_count: Number(totals?.nominees ?? 0) },
      ...fieldRows.map((r) => ({ field: r.field, nomination_count: Number(r.nominees) })),
    ],
    nomination_signatures_count: Number(totals?.signatures ?? 0),
    topics_count: totalTopics,
    limits: lim,
    hero_flags: heroFlags,
  };
  if (heroTopicRows) bundle.hero_topics = heroTopicRows;
  if (nominations) {
    bundle.nominations = nominations;
    bundle.total_nominees = Number(totals?.nominees ?? 0);
  }
  if (topicRows) {
    bundle.topics = topicRows;
    bundle.total_topics = totalTopics;
    bundle.total_statements = Number(topicCounts?.statements ?? 0);
    bundle.total_questions = Number(topicCounts?.questions ?? 0);
  }
  if (mediaSlice) {
    bundle.media = mediaSlice.rows;
    bundle.total_media = mediaSlice.total;
  }
  if (topFans) bundle.top_fans = topFans;
  if (episodeSlice) {
    bundle.episodes = episodeSlice.rows;
    bundle.total_episodes = episodeSlice.total;
  }
  return bundle;
}

/** The merged "All" topics page, or the hero's user-sourced cards: `listTopicsWithStats`'
 *  most_upvoted order, which is the bundle's (and, among user rows, its hero ranking). */
async function topicSlice(db: Db, podcastId: string, limit: number, userSourced: boolean): Promise<TopicWithStatsRow[]> {
  return listTopicsWithStats(db, { podcastId, sort: "most_upvoted", trendingDays: TOPIC_PERIOD_DAYS, limit, source: userSourced ? "user" : null });
}

/** The show's nominees by votes, each with its four latest signatures. */
async function nominationSlice(db: Db, podcastId: string, limit: number): Promise<PodcastBundleNomination[]> {
  if (limit === 0) return [];
  const counts = db
    .select({
      nomineeProfileId: ns.nomineeProfileId,
      total: sql<number>`count(*)::int`.as("total_count"),
      first: sql<string | null>`min(${ns.createdAt})`.mapWith(ns.createdAt).as("first_signed_at"),
      latest: sql<string | null>`max(${ns.createdAt})`.mapWith(ns.createdAt).as("latest_signed_at"),
    })
    .from(ns)
    .where(and(eq(ns.podcastId, podcastId), shown))
    .groupBy(ns.nomineeProfileId)
    .as("c");
  const rows = await db
    .select({ id: counts.nomineeProfileId, slug: profiles.slug, xHandle: profiles.xHandle, total: counts.total, first: counts.first, latest: counts.latest })
    .from(counts)
    .innerJoin(profiles, eq(profiles.id, counts.nomineeProfileId))
    .orderBy(desc(counts.total), asc(counts.nomineeProfileId))
    .limit(limit);
  if (rows.length === 0) return [];

  const latest = db
    .select({
      id: ns.id,
      nomineeProfileId: ns.nomineeProfileId,
      signerId: ns.signerId,
      firstName: ns.firstName,
      lastName: ns.lastName,
      isPublic: ns.isPublic,
      createdAt: ns.createdAt,
      source: ns.source,
      contentUrl: ns.contentUrl,
      rn: sql<number>`row_number() over (partition by ${ns.nomineeProfileId} order by ${ns.createdAt} desc, ${ns.id})`.as("rn"),
    })
    .from(ns)
    .where(and(eq(ns.podcastId, podcastId), inArray(ns.nomineeProfileId, rows.map((r) => r.id))))
    .as("s");
  const signatures = await db
    .select({
      id: latest.id,
      nomineeProfileId: latest.nomineeProfileId,
      signerId: latest.signerId,
      firstName: latest.firstName,
      lastName: latest.lastName,
      isPublic: latest.isPublic,
      createdAt: latest.createdAt,
      source: latest.source,
      contentUrl: latest.contentUrl,
      spId: profiles.id,
      spImage: profiles.imageUrl,
      spHandle: profiles.xHandle,
      spFirst: profiles.firstName,
      spLast: profiles.lastName,
    })
    .from(latest)
    .leftJoin(profiles, eq(profiles.id, latest.signerId))
    .where(lte(latest.rn, SIGNATURES_PER_NOMINEE))
    .orderBy(desc(latest.createdAt), asc(latest.id));

  const byNominee = new Map<string, PodcastBundleSignature[]>();
  for (const s of signatures) {
    const visible = s.isPublic === true;
    const list = byNominee.get(s.nomineeProfileId) ?? [];
    list.push({
      id: s.id,
      signer_id: s.signerId,
      first_name: visible ? s.firstName : null,
      last_name: visible ? s.lastName : null,
      is_public: s.isPublic,
      created_at: s.createdAt,
      source: s.source ?? "app",
      content_url: s.contentUrl,
      signer:
        visible && s.spId
          ? { id: s.spId, image_url: s.spImage, x_handle: s.spHandle, first_name: s.spFirst, last_name: s.spLast }
          : null,
    });
    byNominee.set(s.nomineeProfileId, list);
  }
  return rows.map((r) => ({
    nominee_profile_id: r.id,
    slug: r.slug,
    x_handle: r.xHandle,
    total_count: Number(r.total),
    period_count: Number(r.total),
    first_signed_at: r.first,
    latest_signed_at: r.latest,
    signatures: byNominee.get(r.id) ?? [],
  }));
}

/** Approved community highlights shown on the podcast, both asset types, with the submitter. */
async function mediaPage(db: Db, podcastId: string, limit: number): Promise<{ rows: PodcastBundleMedia[]; total: number }> {
  const where = and(
    eq(media.podcastId, podcastId),
    eq(media.status, "approved"),
    eq(media.showOnPodcast, true),
    inArray(media.assetType, ["media", "link"]),
  );
  const [totals, rows] = await Promise.all([
    db.select({ total: count() }).from(media).where(where),
    limit === 0
      ? []
      : db
          .select({
            m: media,
            pId: profiles.id,
            pFirst: profiles.firstName,
            pLast: profiles.lastName,
            pHandle: profiles.xHandle,
            pImage: profiles.imageUrl,
            pSlug: profiles.slug,
          })
          .from(media)
          .leftJoin(profiles, eq(profiles.id, media.creatorId))
          .where(where)
          .orderBy(asc(media.order), desc(media.createdAt))
          .limit(limit),
  ]);
  return {
    total: Number(totals[0]?.total ?? 0),
    rows: rows.map(({ m, ...p }) => ({
      id: m.id,
      podcast_id: m.podcastId,
      x_handle: m.xHandle,
      asset_url: m.assetUrl,
      asset_type: m.assetType,
      description: m.description,
      status: m.status,
      order: m.order,
      show_on_podcast: m.showOnPodcast,
      show_on_speaker: m.showOnSpeaker,
      show_on_nomination: m.showOnNomination,
      creator_id: m.creatorId,
      approver_id: m.approverId,
      approved_at: m.approvedAt,
      created_at: m.createdAt,
      updated_at: m.updatedAt,
      submitter: p.pId
        ? { id: p.pId, first_name: p.pFirst, last_name: p.pLast, x_handle: p.pHandle, image_url: p.pImage, slug: p.pSlug as string }
        : null,
    })),
  };
}

/**
 * "FEATURED FANS" (builder): the ten signers with the most public signatures on the show (anonymous ones
 * excluded), a hidden pair scoring nobody. A board names its fans, so only public signatures place or
 * score anyone: a private backer is never named. The show may be an `IdRef` (a page's slug lookup). Rows
 * map with `toTopFan`, awaited or inside a bundle (`jsonRows(…, TOP_FANS_ORDER)`).
 */
export function podcastTopFansQuery(db: Db, podcastId: IdRef) {
  const fans = db
    .select({ signerId: ns.signerId, points: sql<number>`count(*)::int`.as("points") })
    .from(ns)
    .where(and(eq(ns.podcastId, podcastId), isNotNull(ns.signerId), eq(ns.isPublic, true), shown))
    .groupBy(ns.signerId)
    .orderBy(desc(sql`count(*)`), asc(ns.signerId))
    .limit(TOP_FANS)
    .as("f");
  return db
    .select(jsonFields({ signerId: fans.signerId, points: sql`"f"."points"`, first: profiles.firstName, last: profiles.lastName, handle: profiles.xHandle, image: profiles.imageUrl }))
    .from(fans)
    .innerJoin(profiles, eq(profiles.id, fans.signerId))
    .orderBy(desc(sql`"f"."points"`), asc(fans.signerId));
}

/** `podcastTopFansQuery`'s order inside its JSON array. */
export const TOP_FANS_ORDER = sql`s."points" desc, s."signerId" asc`;

export function toTopFan(r: Record<"signerId" | "points" | "first" | "last" | "handle" | "image", unknown>): PodcastBundleTopFan {
  return {
    signer_id: r.signerId as string,
    points: Number(r.points),
    first_name: (r.first as string | null) ?? null,
    last_name: (r.last as string | null) ?? null,
    x_handle: (r.handle as string | null) ?? null,
    image_url: (r.image as string | null) ?? null,
  };
}

/** "Featured Fans" (`podcastTopFansQuery`): one statement. */
export async function listPodcastTopFans(db: Db, { podcastId }: PodcastSubject): Promise<PodcastBundleTopFan[]> {
  return (await podcastTopFansQuery(db, podcastId)).map(toTopFan);
}

/** The latest episodes from the table (no RSS sync). */
async function episodePage(db: Db, podcastId: string, limit: number): Promise<{ rows: PodcastBundleEpisode[]; total: number }> {
  const [totals, rows] = await Promise.all([
    db.select({ total: count() }).from(episodes).where(eq(episodes.podcastId, podcastId)),
    limit === 0
      ? []
      : db
          .select({
            id: episodes.id,
            guid: episodes.guid,
            title: episodes.title,
            description: listDescriptionColumn,
            date_published: episodes.datePublished,
            duration_seconds: episodes.durationSeconds,
            audio_url: episodes.audioUrl,
            episode_url: episodes.episodeUrl,
            image_url: episodes.imageUrl,
            slug: episodes.slug,
            categories: episodes.categories,
            tags: episodes.tags,
            youtube_url: episodes.youtubeUrl,
          })
          .from(episodes)
          .where(eq(episodes.podcastId, podcastId))
          .orderBy(sql`${episodes.datePublished} desc nulls last`)
          .limit(limit),
  ]);
  return { total: Number(totals[0]?.total ?? 0), rows: rows.map((r) => ({ ...r, description: listExcerpt(r.description) ?? null })) };
}
