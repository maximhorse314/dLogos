import { and, asc, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { episodeChapters, episodeClaims, episodeTakeaways, episodes, podcastTracking, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError, logEvent } from "@/lib/errors";
import { isStatementTimeout } from "@/lib/api/postgrestErrors";
import { normalizeEpisodeGuid } from "@/constants/episodeGuid";
import { countRecentPartnerRequests, recordPartnerRequest, type PartnerToken } from "@/services/partnerTokens";
import { findPodcastByFeedUrl } from "@/services/podcastCatalog/feedUrl";
import { syncPodcastEpisodes } from "./catalog";
import { liveChainJobsNeedingFull, queueFullProcessing, readProcessingState } from "./processing";
import { readTranscriptPage, type TranscriptPage } from "./transcript";
import type { EpisodeProcessingStatus, TranscriptStatus } from "./types";

/**
 * THE PARTNER EPISODE API (docs/features/episodes/architecture-partner-api.md): discover what
 * dropped (`listLatestEpisodes`), submit an episode for processing (`queueEpisodeProcessing`) and
 * poll it (`getPartnerEpisode`). The caller authenticates the partner token first
 * (`services/partnerTokens`). Worker job errors never reach a partner: stable statuses only.
 */

/** A statement timeout means "try again" (503), never a false "not found". */
async function orUnavailable<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isStatementTimeout(error)) throw new AppError("temporarily_unavailable", { cause: error });
    throw error;
  }
}

// ─── Poll ───────────────────────────────────────────────────────────────────

export interface PartnerEpisode {
  episode_id: string;
  status: EpisodeProcessingStatus;
  detail: { transcript_status: TranscriptStatus; has_breakdown: boolean; has_claims: boolean; jobs: { job_type: string; status: string }[] };
  episode: {
    id: string;
    guid: string;
    slug: string;
    title: string;
    date_published: string | null;
    duration_seconds: number | null;
    audio_url: string | null;
    podcast: { id: string; slug: string; name: string };
  };
  transcript: TranscriptPage | null;
  speaker_map: unknown;
  takeaways: { text: string; tags: string[] | null; position: number; start_ms: number | null }[];
  chapters: { title: string; start_ms: number; position: number }[];
  claims: { claim: string; verdict: string; explanation: string; source_name: string | null; source_url: string | null; start_ms: number | null; position: number }[];
}

/**
 * The poll: the pipeline status plus whatever content has landed. The transcript is paged (500
 * segments, `transcript.has_more`); takeaways, chapters and claims are small and inline.
 * `episode_not_found` for an unknown id.
 */
export async function getPartnerEpisode(db: Db, { episodeId, transcriptPage }: { episodeId: string; transcriptPage: number }): Promise<PartnerEpisode> {
  const [row] = await db
    .select({
      id: episodes.id,
      guid: episodes.guid,
      slug: episodes.slug,
      title: episodes.title,
      datePublished: episodes.datePublished,
      durationSeconds: episodes.durationSeconds,
      audioUrl: episodes.audioUrl,
      transcriptStatus: episodes.transcriptStatus,
      speakerMap: episodes.speakerMap,
      podcast: { id: podcasts.id, slug: podcasts.slug, name: podcasts.name },
    })
    .from(episodes)
    .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(eq(episodes.id, episodeId))
    .limit(1);
  if (!row) throw new AppError("episode_not_found", { details: { episodeId } });

  const state = await readProcessingState(db, row.id, row.transcriptStatus as TranscriptStatus);
  const ready = row.transcriptStatus === "ready";
  const [transcript, takeaways, chapters, claims] = await Promise.all([
    ready ? readTranscriptPage(db, { episodeId: row.id, page: transcriptPage }) : null,
    state.has_breakdown
      ? db
          .select({ text: episodeTakeaways.text, tags: episodeTakeaways.tags, position: episodeTakeaways.position, start_ms: episodeTakeaways.startMs })
          .from(episodeTakeaways)
          .where(eq(episodeTakeaways.episodeId, row.id))
          .orderBy(asc(episodeTakeaways.position))
      : [],
    state.has_breakdown
      ? db
          .select({ title: episodeChapters.title, start_ms: episodeChapters.startMs, position: episodeChapters.position })
          .from(episodeChapters)
          .where(eq(episodeChapters.episodeId, row.id))
          .orderBy(asc(episodeChapters.position))
      : [],
    state.has_claims
      ? db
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
          .where(eq(episodeClaims.episodeId, row.id))
          .orderBy(asc(episodeClaims.position))
      : [],
  ]);

  return {
    episode_id: row.id,
    status: state.status,
    detail: {
      transcript_status: state.transcript_status,
      has_breakdown: state.has_breakdown,
      has_claims: state.has_claims,
      jobs: state.jobs.map(({ job_type, status }) => ({ job_type, status })),
    },
    episode: {
      id: row.id,
      guid: row.guid,
      slug: row.slug,
      title: row.title,
      date_published: row.datePublished,
      duration_seconds: row.durationSeconds,
      audio_url: row.audioUrl,
      podcast: row.podcast,
    },
    transcript,
    speaker_map: ready ? (row.speakerMap ?? null) : null,
    takeaways,
    chapters,
    claims,
  };
}

// ─── Discover ───────────────────────────────────────────────────────────────

export interface LatestEpisode {
  id: string;
  guid: string;
  title: string;
  slug: string;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  youtube_url: string | null;
  youtube_video_id: string | null;
  podcast: { id: string; name: string; slug: string; youtube_channel_url: string | null };
}

const DEFAULT_WINDOW_DAYS = 7;

/**
 * Recent episodes of the watched shows (`podcast_tracking.resolve_video`), newest first, served from
 * our own tables. Every row has a resolved full-episode video unless `includeUnresolved`. `since`
 * defaults to seven days back.
 */
export async function listLatestEpisodes(
  db: Db,
  { since, limit, includeUnresolved }: { since?: string; limit: number; includeUnresolved: boolean },
): Promise<{ episodes: LatestEpisode[]; since: string }> {
  const sinceIso = since ?? new Date(Date.now() - DEFAULT_WINDOW_DAYS * 86_400_000).toISOString();
  const rows = await db
    .select({
      id: episodes.id,
      guid: episodes.guid,
      title: episodes.title,
      slug: episodes.slug,
      date_published: episodes.datePublished,
      duration_seconds: episodes.durationSeconds,
      audio_url: episodes.audioUrl,
      youtube_url: episodes.youtubeUrl,
      youtube_video_id: episodes.youtubeVideoId,
      podcast: { id: podcasts.id, name: podcasts.name, slug: podcasts.slug, youtube_channel_url: podcasts.youtubeChannelUrl },
    })
    .from(episodes)
    // The inner joins scope it to the watch set: an unwatched show's episode never appears.
    .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .innerJoin(podcastTracking, and(eq(podcastTracking.podcastId, podcasts.id), eq(podcastTracking.resolveVideo, true)))
    .where(and(gte(episodes.datePublished, sinceIso), includeUnresolved ? undefined : isNotNull(episodes.youtubeUrl)))
    .orderBy(sql`${episodes.datePublished} desc nulls last`)
    .limit(limit);
  return { episodes: rows, since: sinceIso };
}

// ─── Submit ─────────────────────────────────────────────────────────────────

export interface ProcessingRequest {
  token: Pick<PartnerToken, "id" | "daily_request_cap">;
  podcast: { id?: string; slug?: string; feed_url?: string };
  episode: { id?: string; guid?: string; slug?: string };
}

/** What a submit did: `ready` (nothing to do), `in_flight` (already queued or running), `queued` (new work, metered). */
export interface ProcessingReceipt {
  episode_id: string;
  status: EpisodeProcessingStatus;
  poll_url: string;
  outcome: "ready" | "in_flight" | "queued";
}

interface EpisodeRef {
  id: string;
  transcriptStatus: string;
}

async function findEpisode(db: Db, podcastId: string, ref: ProcessingRequest["episode"]): Promise<EpisodeRef | null> {
  const select = { id: episodes.id, guid: episodes.guid, transcriptStatus: episodes.transcriptStatus };
  if (ref.id || ref.slug) {
    const [row] = await db
      .select(select)
      .from(episodes)
      .where(and(eq(episodes.podcastId, podcastId), ref.id ? eq(episodes.id, ref.id) : eq(episodes.slug, ref.slug!)))
      .limit(1);
    return row ?? null;
  }
  if (!ref.guid) return null;
  // Exact match first (guids are stored normalized), then a normalized comparison over the show's
  // catalog, so a caller pasting a CDATA-wrapped guid still resolves.
  const [exact] = await db
    .select(select)
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcastId), eq(episodes.guid, ref.guid)))
    .limit(1);
  if (exact) return exact;
  const wanted = normalizeEpisodeGuid(ref.guid);
  const catalog = await db.select(select).from(episodes).where(eq(episodes.podcastId, podcastId)).orderBy(desc(episodes.createdAt)).limit(1000);
  return catalog.find((r) => normalizeEpisodeGuid(r.guid) === wanted) ?? null;
}

async function findPodcast(db: Db, ref: ProcessingRequest["podcast"]): Promise<{ id: string; feed_url: string | null }> {
  // Our own keys win over a feed URL (a feed can in principle be shared by two catalog rows).
  if (ref.id || ref.slug) {
    const [row] = await db
      .select({ id: podcasts.id, feed_url: podcasts.feedUrl })
      .from(podcasts)
      .where(ref.id ? eq(podcasts.id, ref.id) : eq(podcasts.slug, ref.slug!))
      .limit(1);
    if (row) return row;
  } else {
    const lookup = await findPodcastByFeedUrl(db, ref.feed_url ?? "");
    if (lookup.kind === "invalid") throw new AppError("invalid_feed_url");
    if (lookup.kind === "found") return lookup.podcast;
  }
  throw new AppError("podcast_not_found", { details: { ref } });
}

/**
 * A partner's submit: resolve the show and the episode (syncing the show's feed once when the
 * episode is not in the catalog yet), then queue the transcript and breakdown on the on-demand lane
 * (`queueFullProcessing`: only the missing leg; a live sweep chain is upgraded). Fresh work is
 * metered against the token's rolling 24 h cap (`daily_cap_exceeded`); a processed or in-flight
 * episode never burns it, but a live chain that would end without a breakdown is fresh work.
 * `podcast_not_found`, `invalid_feed_url`, `episode_not_found`, `temporarily_unavailable` (a
 * statement timeout).
 */
export async function queueEpisodeProcessing(db: Db, { token, podcast: podcastRef, episode: episodeRef }: ProcessingRequest): Promise<ProcessingReceipt> {
  return orUnavailable(async () => {
    const podcast = await findPodcast(db, podcastRef);
    let episode = await findEpisode(db, podcast.id, episodeRef);
    if (!episode && podcast.feed_url) {
      // A dead feed degrades to "not found": from the caller's side both mean "we cannot see it".
      try {
        await syncPodcastEpisodes(db, { id: podcast.id, feed_url: podcast.feed_url });
      } catch (error) {
        logEvent("warn", "[partner process] feed sync failed", { podcastId: podcast.id, error: String(error) });
      }
      episode = await findEpisode(db, podcast.id, episodeRef);
    }
    if (!episode) throw new AppError("episode_not_found", { details: { podcastId: podcast.id } });

    const receipt = (status: EpisodeProcessingStatus, outcome: ProcessingReceipt["outcome"]): ProcessingReceipt => ({
      episode_id: episode!.id,
      status,
      poll_url: `/api/v2/partner/episodes/${episode!.id}`,
      outcome,
    });
    const state = await readProcessingState(db, episode.id, episode.transcriptStatus as TranscriptStatus);
    if (state.status === "ready") return receipt("ready", "ready");
    const inFlight = state.status === "queued" || state.status === "processing";
    if (inFlight && (await liveChainJobsNeedingFull(db, { episodeId: episode.id })).length === 0) return receipt(state.status, "in_flight");

    if ((await countRecentPartnerRequests(db, token.id)) >= token.daily_request_cap) {
      throw new AppError("daily_cap_exceeded", { details: { cap: token.daily_request_cap } });
    }
    const outcome = await queueFullProcessing(db, { episodeId: episode.id, transcriptReady: episode.transcriptStatus === "ready" });
    // Raced another submit into the live-job index: already queued, not metered.
    if (outcome === "already_live") return receipt("queued", "in_flight");
    // The job is enqueued: a lost ledger row is logged, never the request's failure.
    await recordPartnerRequest(db, { tokenId: token.id, episodeId: episode.id }).catch((error: unknown) =>
      logEvent("error", "[partner process] request ledger insert failed", { tokenId: token.id, error: String(error) }),
    );
    return receipt("queued", "queued");
  });
}
