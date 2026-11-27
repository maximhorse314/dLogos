import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { episodeJobs, episodeTakeaways, episodes, podcastTracking, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonRows, runBundle, type IdRef } from "@/db/bundle";
import { AppError, reportError } from "@/lib/errors";
import { normalizeEpisodeGuid } from "@/constants/episodeGuid";
import { generateEpisodeSlug } from "@/lib/episodes/slug";
import type { RssEpisode } from "@/interfaces/podcast";
import { LANE_PRIORITY, laneEnabled } from "@/schemas/podcast-index";
import { getEpisodeCatalogSyncMode, getPodcastIndexSettings } from "@/services/appConfig";
import { enqueueEpisodeJob } from "./processing";
import { parseFeed, parseRssFeed, type ParsedEpisode } from "./rssParser";
import { listDescriptionColumn, listExcerpt } from "./rows";
import type { VideoWatchShow } from "./videos";

/**
 * A SHOW'S EPISODE CATALOG: the `episodes` rows synced from its RSS feed, how they are listed, and
 * when they are refreshed. One parser (`rssParser`) and one write (`writeFeed`) serve two variants:
 *
 * - the catalog sync (`syncPodcastEpisodes`): read-driven (a podcast or episode page visit refreshes
 *   a stale catalog after the response), the watched-shows sweep (`sync-watched`, cron), the partner
 *   API. It fetches the feed itself and stamps no detection time.
 * - the podcast index's detection (`detectNewEpisodes`): ops-runner's feed checker (a conditional
 *   GET) and WebSub pushes hand it the feed. It stamps `first_seen_at` on what it detects and queues
 *   a realtime transcript for a tracked show's fresh episode.
 */

const FETCH_TIMEOUT_MS = 10_000;
/** A page's live-feed fetch (`liveFeedOrNone`): a feed that hangs costs a never-synced show's first render this, not the sync's 10 s. */
export const PAGE_FEED_TIMEOUT_MS = 2_000;
const AUTO_PROCESS_CAP = 50;
const SYNC_STALE_MS = 6 * 3600_000;
const INSERT_CHUNK = 500;
const UPDATE_CONCURRENCY = 10;
const FEED_HEADERS = { "User-Agent": "dLogos-RSS-Parser/1.0", Accept: "application/rss+xml, application/xml, text/xml, application/atom+xml" };

/** Many new guids on a known show (a host migration that changed every guid) are catalog, not news. */
export const BULK_INSERT_THRESHOLD = 50;
/** Only an episode released in the last 7 days is news for the realtime lane. */
export const REALTIME_WINDOW_MS = 7 * 86_400_000;
/** How far apart a re-guided episode's publish dates may be (host migrations shift times). */
const GUID_CHANGE_WINDOW_MS = 48 * 3_600_000;

export function isSyncStale(lastSyncedAt: string | null): boolean {
  if (!lastSyncedAt) return true;
  return Date.now() - new Date(lastSyncedAt).getTime() > SYNC_STALE_MS;
}

async function fetchFeedText(feedUrl: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<string> {
  const response = await fetch(feedUrl, { headers: FEED_HEADERS, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`Feed fetch failed: ${response.status}`);
  return response.text();
}

// ─── The write: one plan, one apply ─────────────────────────────────────────

/** A stored episode as the plan compares it with the feed. */
export interface StoredEpisode {
  id: string;
  guid: string;
  slug: string;
  title: string;
  description: string | null;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  episode_url: string | null;
  image_url: string | null;
  transcript_url: string | null;
  transcript_mime: string | null;
}

export interface EpisodeInsert {
  guid: string;
  slug: string;
  title: string;
  description: string | null;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  episode_url: string | null;
  image_url: string | null;
  transcript_url: string | null;
  transcript_mime: string | null;
  /** When it was detected; null for a catalog insert (a catalog sync, a first sync, a bulk insert). */
  first_seen_at: string | null;
}

export type EpisodePatch = Partial<Omit<EpisodeInsert, "guid" | "slug" | "first_seen_at">>;

export interface FeedPlan {
  heals: Array<{ id: string; to: string }>;
  inserts: EpisodeInsert[];
  updates: Array<{ id: string; patch: EpisodePatch }>;
  /** The show had no stored episodes: every insert is catalog, not news. */
  firstSync: boolean;
  /** Many inserts on a known show: not news either. */
  bulk: boolean;
}

/** Same instant? Postgres returns "…+00:00" where the parser emits "….000Z". */
function sameInstant(a: string | null | undefined, b: string | null | undefined): boolean {
  const ta = a ? Date.parse(a) : NaN;
  const tb = b ? Date.parse(b) : NaN;
  if (Number.isFinite(ta) && Number.isFinite(tb)) return ta === tb;
  return (a ?? null) === (b ?? null);
}

const normTitle = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * What a feed changes in the stored catalog (pure). Heals a guid stored with its CDATA wrapper (unless
 * its bare twin exists, which needs a human) and a re-guided episode (same title, publish date within
 * 48 h) instead of inserting a duplicate; inserts new guids with a unique slug, stamped `firstSeenAt`
 * unless the sync is a first sync or a bulk insert; patches only the fields that changed, never
 * nulling a field the feed omits. An unchanged episode costs no write.
 */
export function planFeedWrite(stored: StoredEpisode[], parsed: ParsedEpisode[], firstSeenAt: string | null): FeedPlan {
  const heals: FeedPlan["heals"] = [];
  const byGuid = new Map<string, StoredEpisode>();
  const storedGuids = new Set(stored.map((e) => e.guid));
  for (const e of stored) {
    const bare = normalizeEpisodeGuid(e.guid);
    if (bare && bare !== e.guid && !storedGuids.has(bare)) {
      heals.push({ id: e.id, to: bare });
      byGuid.set(bare, e);
    } else {
      byGuid.set(e.guid, e);
    }
  }

  // Rows whose guid the feed no longer carries: a new guid with the same title and publish date is the
  // same episode re-guided, healed rather than listed twice.
  const feedGuids = new Set(parsed.map((p) => p.guid));
  const orphans = Array.from(byGuid.entries())
    .filter(([guid]) => !feedGuids.has(guid))
    .map(([, e]) => e);
  const takeOrphan = (p: ParsedEpisode): StoredEpisode | undefined => {
    if (!p.datePublished) return undefined;
    const t = Date.parse(p.datePublished);
    const i = orphans.findIndex((o) => normTitle(o.title) === normTitle(p.title) && !!o.date_published && Math.abs(Date.parse(o.date_published) - t) <= GUID_CHANGE_WINDOW_MS);
    return i >= 0 ? orphans.splice(i, 1)[0] : undefined;
  };

  const usedSlugs = new Set(stored.map((e) => e.slug));
  const inserts: EpisodeInsert[] = [];
  const updates: FeedPlan["updates"] = [];
  const seen = new Set<string>();

  for (const p of parsed) {
    if (seen.has(p.guid)) continue;
    seen.add(p.guid);
    const match = byGuid.get(p.guid);
    if (!match) {
      const moved = takeOrphan(p);
      if (moved) {
        const prior = heals.findIndex((h) => h.id === moved.id);
        if (prior >= 0) heals.splice(prior, 1);
        heals.push({ id: moved.id, to: p.guid });
        continue;
      }
      const slug = generateEpisodeSlug(p.title, usedSlugs);
      usedSlugs.add(slug);
      inserts.push({
        guid: p.guid,
        slug,
        title: p.title,
        description: p.description ?? null,
        date_published: p.datePublished ?? null,
        duration_seconds: p.durationSeconds ?? null,
        audio_url: p.audioUrl ?? null,
        episode_url: p.episodeUrl ?? null,
        image_url: p.imageUrl ?? null,
        transcript_url: p.transcriptUrl ?? null,
        transcript_mime: p.transcriptMime ?? null,
        first_seen_at: firstSeenAt,
      });
      continue;
    }
    const patch: EpisodePatch = {};
    if (p.title && p.title !== match.title) patch.title = p.title;
    if (p.description !== undefined && p.description !== match.description) patch.description = p.description;
    if (p.datePublished !== undefined && !sameInstant(p.datePublished, match.date_published)) patch.date_published = p.datePublished;
    if (p.durationSeconds !== undefined && p.durationSeconds !== match.duration_seconds) patch.duration_seconds = p.durationSeconds;
    if (p.audioUrl !== undefined && p.audioUrl !== match.audio_url) patch.audio_url = p.audioUrl;
    if (p.episodeUrl !== undefined && p.episodeUrl !== match.episode_url) patch.episode_url = p.episodeUrl;
    if (p.imageUrl !== undefined && p.imageUrl !== match.image_url) patch.image_url = p.imageUrl;
    if (p.transcriptUrl !== undefined && p.transcriptUrl !== match.transcript_url) patch.transcript_url = p.transcriptUrl;
    if (p.transcriptMime !== undefined && p.transcriptMime !== match.transcript_mime) patch.transcript_mime = p.transcriptMime;
    if (Object.keys(patch).length > 0) updates.push({ id: match.id, patch });
  }

  const firstSync = stored.length === 0;
  const bulk = !firstSync && inserts.length > BULK_INSERT_THRESHOLD;
  // Catalog, not news: no detection time, so they never enter the latency gate or the realtime lane.
  if (firstSync || bulk) for (const i of inserts) i.first_seen_at = null;
  return { heals, inserts, updates, firstSync, bulk };
}

/** The inserted episodes that are news: detected (stamped) and released in the last 7 days (or undated). */
export function freshEpisodeIds(plan: FeedPlan, inserted: Array<{ id: string; guid: string }>, now: Date): string[] {
  const byGuid = new Map(plan.inserts.map((i) => [i.guid, i]));
  return inserted
    .filter(({ guid }) => {
      const row = byGuid.get(guid);
      if (!row?.first_seen_at) return false;
      if (!row.date_published) return true;
      const published = Date.parse(row.date_published);
      return !Number.isFinite(published) || now.getTime() - published <= REALTIME_WINDOW_MS;
    })
    .map((r) => r.id);
}

const STORED_COLUMNS = {
  id: episodes.id,
  guid: episodes.guid,
  slug: episodes.slug,
  title: episodes.title,
  description: episodes.description,
  date_published: episodes.datePublished,
  duration_seconds: episodes.durationSeconds,
  audio_url: episodes.audioUrl,
  episode_url: episodes.episodeUrl,
  image_url: episodes.imageUrl,
  transcript_url: episodes.transcriptUrl,
  transcript_mime: episodes.transcriptMime,
};

const toPatch = (p: EpisodePatch) => ({
  title: p.title,
  description: p.description,
  datePublished: p.date_published,
  durationSeconds: p.duration_seconds,
  audioUrl: p.audio_url,
  episodeUrl: p.episode_url,
  imageUrl: p.image_url,
  transcriptUrl: p.transcript_url,
  transcriptMime: p.transcript_mime,
});

interface FeedWrite {
  plan: FeedPlan;
  inserted: Array<{ id: string; guid: string }>;
}

/**
 * THE CATALOG WRITE (both variants): plan the feed against the stored rows, apply it, stamp
 * `last_episodes_synced_at`. Not one transaction: a partial write is safe, the next sync diffs again.
 * A concurrent sync of the same show can insert the same guid (or mint the same slug) first; the
 * insert skips such a row (`on conflict do nothing`) and the other sync owns it.
 */
async function writeFeed(db: Db, { podcastId, episodes: parsed, firstSeenAt }: { podcastId: string; episodes: ParsedEpisode[]; firstSeenAt: string | null }): Promise<FeedWrite> {
  const stored: StoredEpisode[] = await db.select(STORED_COLUMNS).from(episodes).where(eq(episodes.podcastId, podcastId));
  const plan = planFeedWrite(stored, parsed, firstSeenAt);

  for (const heal of plan.heals) await db.update(episodes).set({ guid: heal.to }).where(eq(episodes.id, heal.id));

  const inserted: Array<{ id: string; guid: string }> = [];
  for (let i = 0; i < plan.inserts.length; i += INSERT_CHUNK) {
    const rows = plan.inserts.slice(i, i + INSERT_CHUNK).map((r) => ({
      podcastId,
      guid: r.guid,
      slug: r.slug,
      title: r.title,
      description: r.description,
      datePublished: r.date_published,
      durationSeconds: r.duration_seconds,
      audioUrl: r.audio_url,
      episodeUrl: r.episode_url,
      imageUrl: r.image_url,
      transcriptUrl: r.transcript_url,
      transcriptMime: r.transcript_mime,
      firstSeenAt: r.first_seen_at,
    }));
    inserted.push(...(await db.insert(episodes).values(rows).onConflictDoNothing().returning({ id: episodes.id, guid: episodes.guid })));
  }

  for (let i = 0; i < plan.updates.length; i += UPDATE_CONCURRENCY) {
    await Promise.all(plan.updates.slice(i, i + UPDATE_CONCURRENCY).map((u) => db.update(episodes).set(toPatch(u.patch)).where(eq(episodes.id, u.id))));
  }

  await db.update(podcasts).set({ lastEpisodesSyncedAt: new Date().toISOString() }).where(eq(podcasts.id, podcastId));
  return { plan, inserted };
}

/** Both variants' enqueue of fresh episodes: a failure is reported and never fails the write (the episodes are stored). */
async function queueFreshTranscripts(db: Db, podcastId: string, fresh: string[]): Promise<number> {
  if (fresh.length === 0) return 0;
  try {
    return await queueRealtimeTranscripts(db, { podcastId, episodeIds: fresh });
  } catch (error) {
    reportError(error, { where: "podcast index transcript enqueue", podcastId, count: fresh.length });
    return 0;
  }
}

// ─── Variant 1: the catalog sync ────────────────────────────────────────────

/**
 * Fetches a show's feed and writes it into `episodes` (matched on `(podcast_id, guid)`): a known row
 * keeps its slug, its changed fields refresh. Stamps `last_episodes_synced_at`. A read path's sync is
 * a detection too (the same write as `detectNewEpisodes`): an episode it finds first carries
 * `first_seen_at` and, for a tracked `transcribe` show, gets its realtime transcript job, so a page
 * view landing before the checker's next poll never costs an episode its transcript. With
 * `episode_auto_process`, queues a transcript job for the 50 newest unprocessed episodes.
 * Idempotent. Throws on a dead feed (`Feed fetch failed: <status>`), `feed_unreadable` on a page
 * that is not a feed, or a failed write.
 */
export async function syncPodcastEpisodes(db: Db, podcast: { id: string; feed_url: string; episode_auto_process?: boolean | null }): Promise<{ synced: number }> {
  const now = new Date();
  const feed = parseFeed(await fetchFeedText(podcast.feed_url));
  const { plan, inserted } = await writeFeed(db, { podcastId: podcast.id, episodes: feed.episodes, firstSeenAt: now.toISOString() });
  await queueFreshTranscripts(db, podcast.id, freshEpisodeIds(plan, inserted, now));

  if (podcast.episode_auto_process) {
    const unprocessed = await db
      .select({ id: episodes.id })
      .from(episodes)
      .where(and(eq(episodes.podcastId, podcast.id), eq(episodes.transcriptStatus, "none")))
      .orderBy(desc(episodes.createdAt))
      .limit(AUTO_PROCESS_CAP);
    for (const ep of unprocessed) await enqueueEpisodeJob(db, ep.id, "transcript");
  }

  return { synced: feed.episodes.length };
}

// ─── Variant 2: the podcast index's detection ───────────────────────────────

export interface FeedDetection {
  parsed: number;
  inserted: number;
  updated: number;
  healed: number;
  firstSync: boolean;
  bulk: boolean;
  /** The channel's WebSub hub and self link, for the tracking row. */
  hubUrl: string | null;
  selfUrl: string | null;
  insertedIds: string[];
  /** Realtime transcript jobs queued for fresh episodes. */
  enqueued: number;
}

/**
 * A feed the index fetched (the checker's conditional GET) or was pushed (WebSub), written into the
 * show's catalog as a detection: new episodes carry `first_seen_at = now` (not on a first sync or a
 * bulk insert), and a fresh one (released in the last 7 days) of a tracked `transcribe` show gets a
 * realtime transcript job. `feed_unreadable` when the body is not a feed: nothing is read or written.
 * A failed enqueue is reported and never fails the detection (the episodes are stored).
 */
export async function detectNewEpisodes(db: Db, { podcastId, xml, now }: { podcastId: string; xml: string; now: Date }): Promise<FeedDetection> {
  const feed = parseFeed(xml);
  const { plan, inserted } = await writeFeed(db, { podcastId, episodes: feed.episodes, firstSeenAt: now.toISOString() });
  const enqueued = await queueFreshTranscripts(db, podcastId, freshEpisodeIds(plan, inserted, now));
  return {
    parsed: feed.episodes.length,
    inserted: inserted.length,
    updated: plan.updates.length,
    healed: plan.heals.length,
    firstSync: plan.firstSync,
    bulk: plan.bulk,
    hubUrl: feed.hubUrl,
    selfUrl: feed.selfUrl,
    insertedIds: inserted.map((r) => r.id),
    enqueued,
  };
}

/**
 * Realtime transcript jobs (lane `realtime`, mode `transcript_only`, priority 100) for these episodes
 * of a show tracked with `transcribe` and not paused, while the realtime lane is on; their status
 * becomes `queued`. A live job already there is skipped. Returns how many were queued.
 */
export async function queueRealtimeTranscripts(db: Db, { podcastId, episodeIds }: { podcastId: string; episodeIds: string[] }): Promise<number> {
  if (episodeIds.length === 0) return 0;
  if (!laneEnabled(await getPodcastIndexSettings(db), "realtime")) return 0;
  const [tracking] = await db.select({ transcribe: podcastTracking.transcribe, tier: podcastTracking.tier }).from(podcastTracking).where(eq(podcastTracking.podcastId, podcastId)).limit(1);
  if (!tracking?.transcribe || tracking.tier === "paused") return 0;

  const queued = await db
    .insert(episodeJobs)
    .values(episodeIds.map((episodeId) => ({ episodeId, jobType: "transcript", priority: LANE_PRIORITY.realtime, payload: { lane: "realtime", mode: "transcript_only" } })))
    .onConflictDoNothing()
    .returning({ id: episodeJobs.id });
  await db
    .update(episodes)
    .set({ transcriptStatus: "queued" })
    .where(and(inArray(episodes.id, episodeIds), eq(episodes.transcriptStatus, "none")));
  return queued.length;
}

/**
 * Claims a show's read-path sync in the database: stamps `last_episodes_synced_at` now when the show
 * has a feed and is due (never synced, or synced more than 6 hours ago), in one statement, so one
 * visit across every instance wins and the rest skip. A show that is not due matches no row and
 * writes nothing. The stamp is taken before the sync, so a dead feed is retried after 6 hours, not
 * on every visit. The winner gets the feed it syncs; everyone else `null`.
 */
export async function claimEpisodeCatalogSync(db: Db, podcastId: string): Promise<{ feed_url: string; episode_auto_process: boolean | null } | null> {
  const [claimed] = await db
    .update(podcasts)
    .set({ lastEpisodesSyncedAt: sql`now()` })
    .where(
      and(
        eq(podcasts.id, podcastId),
        isNotNull(podcasts.feedUrl),
        sql`(${podcasts.lastEpisodesSyncedAt} is null or ${podcasts.lastEpisodesSyncedAt} < now() - make_interval(secs => ${SYNC_STALE_MS / 1000}))`,
      ),
    )
    .returning({ feed_url: podcasts.feedUrl, episode_auto_process: podcasts.episodeAutoProcess });
  return claimed?.feed_url ? { feed_url: claimed.feed_url, episode_auto_process: claimed.episode_auto_process } : null;
}

/**
 * A page's catalog refresh, run after the response (a crawler's visit too): claims the sync
 * (`claimEpisodeCatalogSync`) and runs it when this visit won. `null` when the switch is off
 * (`getEpisodeCatalogSyncMode`, read first: a paused visit writes nothing), nothing was due or the
 * show is unknown. A visit that is not due costs one indexed `UPDATE` that matches no row.
 */
export async function refreshEpisodeCatalog(db: Db, { podcastId }: { podcastId: string }): Promise<{ synced: number } | null> {
  if ((await getEpisodeCatalogSyncMode(db)) === "off") return null;
  const claimed = await claimEpisodeCatalogSync(db, podcastId);
  if (!claimed) return null;
  return syncPodcastEpisodes(db, { id: podcastId, ...claimed });
}

/**
 * The episode page's sync on a miss (an unknown slug of a stale show, read on the request path):
 * `syncPodcastEpisodes` behind the same switch as `refreshEpisodeCatalog`. `null` when paused: a
 * paused catalog stays stale, so without the switch every unknown slug would sync the whole feed.
 */
export async function syncEpisodeCatalogOnMiss(
  db: Db,
  podcast: { id: string; feed_url: string; episode_auto_process?: boolean | null },
): Promise<{ synced: number } | null> {
  if ((await getEpisodeCatalogSyncMode(db)) === "off") return null;
  return syncPodcastEpisodes(db, podcast);
}

// ─── The watched-shows sweep ────────────────────────────────────────────────

export interface CatalogBatch {
  synced: number;
  episodes: number;
  failures: { podcast_id: string; name: string | null; error: string }[];
}

/** Syncs each show in turn; one unreachable feed never abandons the rest of the batch. */
export async function syncPodcastCatalogs(
  db: Db,
  { shows }: { shows: Pick<VideoWatchShow, "id" | "name" | "feed_url" | "episode_auto_process">[] },
): Promise<CatalogBatch> {
  const batch: CatalogBatch = { synced: 0, episodes: 0, failures: [] };
  for (const show of shows) {
    try {
      batch.episodes += (await syncPodcastEpisodes(db, show)).synced;
      batch.synced++;
    } catch (error) {
      batch.failures.push({ podcast_id: show.id, name: show.name, error: error instanceof Error ? error.message : "unknown error" });
    }
  }
  return batch;
}

// ─── Listing ────────────────────────────────────────────────────────────────

export interface RssEpisodePage {
  episodes: RssEpisode[];
  pagination: { page: number; limit: number; total_count: number; total_pages: number; has_more: boolean };
}

const LIST_COLUMNS = {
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
    description: listExcerpt(e.description),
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

/** The row has an AI breakdown (takeaways rows): a correlated column of a list's row. */
const hasBreakdown = sql<boolean>`exists (select 1 from ${episodeTakeaways} where ${episodeTakeaways.episodeId} = ${episodes.id})`;

/** A listed row's columns (JSON-safe, so a row reads the same awaited or inside a bundle). */
const listFields = () => jsonFields({ ...LIST_COLUMNS, has_breakdown: hasBreakdown });

/** Live feeds parsed for shows never synced, per instance for 10 minutes. */
const feedCache = new Map<string, { episodes: RssEpisode[]; fetchedAt: number }>();
const FEED_CACHE_TTL_MS = 10 * 60 * 1000;

async function cachedFeed(feedUrl: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<RssEpisode[]> {
  const now = Date.now();
  const hit = feedCache.get(feedUrl);
  if (hit && now - hit.fetchedAt < FEED_CACHE_TTL_MS) return hit.episodes;
  feedCache.forEach((v, k) => {
    if (now - v.fetchedAt > FEED_CACHE_TTL_MS) feedCache.delete(k);
  });
  const parsed = parseRssFeed(await fetchFeedText(feedUrl, timeoutMs));
  feedCache.set(feedUrl, { episodes: parsed, fetchedAt: now });
  return parsed;
}

/**
 * A show's live feed for a page (pass it to `toRssEpisodesPage`), fetched within `PAGE_FEED_TIMEOUT_MS`:
 * a dead feed (an error status, a page that is not RSS, no answer in time) lists no episodes, as a show
 * without a feed does. It is the show's state, not a failed read: the page caches it in its tier and
 * draws no Latest Episodes, where a throw would be held as a failure (the page never saved, the dead
 * feed fetched on every visit). The admin picker keeps the throw and the 10 s (`listRssEpisodes`), to say
 * the feed could not be read.
 */
export async function liveFeedOrNone(feedUrl: string): Promise<RssEpisode[]> {
  try {
    return await cachedFeed(feedUrl, PAGE_FEED_TIMEOUT_MS);
  } catch (error) {
    console.warn("[episodes] live feed unreadable; no episodes listed", { feedUrl, error: error instanceof Error ? error.message : String(error) });
    return [];
  }
}

export interface RssEpisodesPageQuery {
  /** The show: its id, or an expression the statement resolves (`IdRef`, a page's slug lookup). */
  podcastId: IdRef;
  page: number;
  limit: number;
}

/**
 * ONE PAGE OF A SHOW'S SYNCED EPISODES (builder, bundle columns `rss_*`): newest first, undated last,
 * each flagged with its AI breakdown, with the show's episode count and its feed URL (a show never
 * synced is listed from its live feed by the runner). The dated rows come straight off
 * `idx_episodes_podcast_published` (podcast, date DESC NULLS FIRST), the undated ones by id: ordering
 * by NULLS LAST directly would sort the show's whole catalog. Map with `toRssEpisodesPage`.
 */
export function rssEpisodesColumns(db: Db, { podcastId, page, limit }: RssEpisodesPageQuery) {
  const offset = (page - 1) * limit;
  const datedCount = sql`(select count(${episodes.datePublished}) from ${episodes} where ${eq(episodes.podcastId, podcastId)})`;
  const dated = db
    .select(listFields())
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcastId), isNotNull(episodes.datePublished)))
    .orderBy(desc(episodes.datePublished), asc(episodes.id))
    .limit(limit)
    .offset(offset);
  const undated = db
    .select(listFields())
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcastId), isNull(episodes.datePublished)))
    .orderBy(asc(episodes.id))
    .limit(limit);
  const rows = sql`(select * from ((${dated}) union all (${undated} offset greatest(0, ${offset}::int - ${datedCount}))) as listed order by "date_published" is null, "date_published" desc, "id" limit ${limit})`;
  return {
    rss_rows: jsonRows<ListRow & { has_breakdown: boolean }>(rows, sql`s."date_published" is null, s."date_published" desc, s."id"`),
    rss_total: sql<number>`(select count(*) from ${episodes} where ${eq(episodes.podcastId, podcastId)})`,
    rss_show: sql<boolean>`exists (select 1 from ${podcasts} where ${eq(podcasts.id, podcastId)})`,
    rss_feed: sql<string | null>`(select ${podcasts.feedUrl} from ${podcasts} where ${eq(podcasts.id, podcastId)})`,
  };
}

const pagedAs = (page: number, limit: number) => (total: number, rows: RssEpisode[]): RssEpisodePage => {
  const totalPages = Math.ceil(total / limit);
  return { episodes: rows, pagination: { page, limit, total_count: total, total_pages: totalPages, has_more: page < totalPages } };
};

/**
 * `rssEpisodesColumns`' answer as the page; a show with no synced episode is read from its live feed
 * (`feed`), and an unknown show is `podcast_not_found`.
 */
export async function toRssEpisodesPage(raw: Record<string, unknown>, { podcastId, page, limit }: RssEpisodesPageQuery, feed: (url: string) => Promise<RssEpisode[]> = cachedFeed): Promise<RssEpisodePage> {
  if (!raw.rss_show) throw new AppError("podcast_not_found", { details: { podcastId: typeof podcastId === "string" ? podcastId : null } });
  const paged = pagedAs(page, limit);
  const total = Number(raw.rss_total ?? 0);
  if (total > 0) return paged(total, ((raw.rss_rows as (ListRow & { has_breakdown: boolean })[] | null) ?? []).map((r) => toRssEpisode(r, r.has_breakdown)));
  const feedUrl = raw.rss_feed as string | null;
  if (!feedUrl) return paged(0, []);
  const offset = (page - 1) * limit;
  const all = await feed(feedUrl);
  return paged(all.length, all.slice(offset, offset + limit).map((e) => (e.description ? { ...e, description: listExcerpt(e.description) } : e)));
}

/**
 * One page of a show's episodes, newest first (undated last), each flagged with its AI breakdown:
 * the synced `episodes` rows (`rssEpisodesColumns`, one statement), else the live feed for a show never
 * synced. `podcast_not_found` for an unknown show.
 */
export async function listRssEpisodes(db: Db, query: { podcastId: string; page: number; limit: number }): Promise<RssEpisodePage> {
  return toRssEpisodesPage(await runBundle(db, rssEpisodesColumns(db, query)), query);
}

/** `listRssEpisodes` for a page: a never-synced show's dead feed lists no episodes (`liveFeedOrNone`). */
export async function listPageRssEpisodes(db: Db, query: { podcastId: string; page: number; limit: number }): Promise<RssEpisodePage> {
  return toRssEpisodesPage(await runBundle(db, rssEpisodesColumns(db, query)), query, liveFeedOrNone);
}

/** How many of the newest transcript-ready episodes are scanned for a breakdown. */
const PROCESSED_SCAN_LIMIT = 50;

/**
 * THE SHOW'S PROCESSED EPISODES (builder): the newest transcript-ready episodes (the newest
 * `PROCESSED_SCAN_LIMIT` scanned) that have an AI breakdown, at most `limit`. Map with `toProcessedEpisode`.
 */
export function processedEpisodesQuery(db: Db, { podcastId, limit }: { podcastId: IdRef; limit: number }) {
  const scanned = db
    .select({ id: episodes.id, newest: sql`row_number() over (order by ${episodes.datePublished} desc nulls last)`.as("scan_order") })
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcastId), eq(episodes.transcriptStatus, "ready")))
    .orderBy(sql`${episodes.datePublished} desc nulls last`)
    .limit(PROCESSED_SCAN_LIMIT)
    .as("scanned");
  return db
    .select({ ...listFields(), scanOrder: sql<number>`"scanned"."scan_order"`.as("scanOrder") })
    .from(scanned)
    .innerJoin(episodes, eq(episodes.id, scanned.id))
    .where(hasBreakdown)
    .orderBy(sql`"scanned"."scan_order"`)
    .limit(limit);
}

/** `processedEpisodesQuery`'s order inside its JSON array. */
export const PROCESSED_ORDER = sql`s."scanOrder"`;

export const toProcessedEpisode = (r: ListRow) => toRssEpisode(r, true);

/** The show's newest processed episodes (`processedEpisodesQuery`): one statement. */
export async function listProcessedEpisodes(db: Db, { podcastId, limit }: { podcastId: string; limit: number }): Promise<RssEpisode[]> {
  return (await processedEpisodesQuery(db, { podcastId, limit })).map((r) => toProcessedEpisode(r as unknown as ListRow));
}
