import { callService } from "@/lib/services/callService";
import { listEpisodesAwaitingVideo, listVideoWatchShows, recordEpisodeVideo, saveYoutubeChannelId, type EpisodeAwaitingVideo } from "@/services/episodes";
import { fetchEpisodeVideoByGuid, type PodchaserDeps } from "./index";
import { fetchVideoDurationSeconds, durationMatches } from "../youtube/duration";
import { resolveChannelId, fetchChannelUploads, type ChannelUpload } from "../youtube/channel";
import { pickUploadForEpisode } from "../youtube/matchUpload";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

/**
 * Resolves YouTube videos for episodes of watched shows.
 *
 * NATIVE FIRST, VENDOR AS FALLBACK. Once a show's YouTube channel is known,
 * resolution is OURS and free: the channel's keyless uploads feed, an air-time
 * window, and a duration match against the episode's own RSS length — the same
 * mechanism the vendor's "algorithm_match" uses, run on our side. Podchaser is
 * consulted only when the native pass cannot prove a unique answer (or a show
 * has no channel mapping), so the vendor is a bootstrap and a backstop, never a
 * dependency: with no API key configured the sweep still runs, native-only.
 *
 * The fallback, when used, is a per-episode GUID lookup (5 points flat, once
 * ever per episode) — never a per-show "newest N" fetch, which bills ~3 points
 * per episode RETURNED and cannot answer for anything outside its window.
 *
 * TWO DATE GATES BOUND THE SPEND BY CONSTRUCTION, not by budget:
 *   - RECENT_WINDOW_DAYS: back catalogs never enter the queue at all. This is a
 *     new-release pipeline; an episode older than the window is out of scope
 *     rather than a cost to grind through.
 *   - MIN_AGE_HOURS gates ONLY the vendor leg: Podchaser's mapping lags a
 *     release by up to ~a day, so a premature lookup spends points on an answer
 *     that cannot exist yet. The NATIVE leg has no such lag — the true video is
 *     usually on the channel minutes after the episode airs — so a young episode
 *     enters the queue immediately, is tried natively for free, and is left
 *     UNSTAMPED on a native no-answer so the next sweep tries again. The vendor
 *     is only consulted once the episode has aged in.
 *
 * THE MAPPING IS CHECKED, NOT TRUSTED. A vendor saying "this video is that
 * episode" is a judgement; comparing the video's length against the episode's own
 * is something we can verify ourselves, and for a clipping pipeline the damaging
 * failure is not a missing video but a WRONG one — an 8-minute highlight standing
 * in for a 92-minute episode would be clipped as if it were the real thing. The
 * check fails OPEN: an unknown length accepts, because dropping real videos over
 * our own inability to measure is worse than the problem.
 *
 * A MISS IS RECORDED, NOT RETRIED FOREVER. youtube_checked_at is stamped on
 * every episode the VENDOR answered for, hit or miss. Without it, an episode
 * that simply has no video (a bonus feed drop, an audio-only special) would be
 * re-queried on every sweep for the rest of time, and every retry spends
 * third-party quota that is metered per field returned. This is why the queue
 * filters on youtube_checked_at rather than on youtube_url being null. But a
 * stamp is not a life sentence: a stamped-unresolved episode still younger than
 * RECHECK_WINDOW_DAYS is offered again once its last check is RECHECK_HOURS
 * old — the vendor's mapping often appears a day or two after the release (a
 * 21-hour-old All-In episode missed on prod while its video plainly existed),
 * and the native retry costs nothing. The bound is by construction: at most
 * one vendor lookup per RECHECK_HOURS per episode, ending when the episode
 * leaves the recheck window.
 *
 * NO JOIN BETWEEN podcasts AND episodes. An earlier version selected the shows
 * to sweep via `podcasts` inner-joined on their pending episodes; it planned
 * fine on a seed-sized preview database and TIMED OUT OUTRIGHT at staging scale
 * (millions of podcasts rows). The sweep now makes two indexed reads instead:
 * the watch set (`podcast_tracking.resolve_video`, a few hundred rows), then one
 * discovery scan over the pending-episodes partial index, newest first. That
 * ordering is also the sweep's priority: shows with the freshest unresolved
 * episodes are served first, and because resolved/checked rows drop out of the
 * pending filter, the discovery window slides deeper into the back catalog on
 * every successive run rather than re-reading the same head.
 */

export interface ResolveDeps {
  /** Absent = run native-only; the vendor fallback is simply skipped. */
  podchaser?: PodchaserDeps;
}

export interface ResolveOptions {
  /** How many recent episodes to ask Podchaser for, per show. */
  lookback?: number;
  /**
   * Re-check episodes last looked at before this instant. Omitted = the default
   * policy: stamped misses younger than RECHECK_WINDOW_DAYS retry once their
   * last check is RECHECK_HOURS old.
   */
  recheckBefore?: string;
  /** Cap on shows handled in one run, so a sweep can be budgeted. */
  maxPodcasts?: number;
}

export interface ResolveReport {
  /** Watched shows found holding pending episodes in this run's discovery window. */
  podcastsConsidered: number;
  /** Distinct shows whose episodes were looked up this run. */
  podcastsQueried: number;
  /** Podchaser lookups actually spent (one per episode, ~5 points each). */
  episodesQueried: number;
  episodesMatched: number;
  /** Of the matches, resolved by our own channel+duration matcher (free). */
  matchedNative: number;
  /** Of the matches, resolved by the vendor fallback. */
  matchedPodchaser: number;
  episodesMissed: number;
  /** Young episodes native could not prove: left unstamped, retried next sweep. */
  episodesDeferred: number;
  /** Podchaser offered a video, but its length did not match the episode. */
  episodesRejected: number;
  pointsRemaining: number | null;
}

const DEFAULT_LOOKBACK = 10;
const DEFAULT_MAX_PODCASTS = 50;
/** Back catalogs never enter the queue: this is a new-release pipeline. */
const RECENT_WINDOW_DAYS = 45;
/** Podchaser's mapping lags a release; the VENDOR leg waits until it can succeed. */
const MIN_AGE_HOURS = 18;
/** A stamped miss is retried while the episode is younger than this. */
const RECHECK_WINDOW_DAYS = 7;
/** ...but no more often than this, which bounds vendor spend per missed episode. */
const RECHECK_HOURS = 24;
/** ids per .in() — a few hundred uuids in one query string is fine, thousands are not. */
const ID_CHUNK = 100;
/**
 * Rows per discovery scan. Not a correctness bound: rows past it are picked up
 * by LATER sweeps as earlier ones stamp their windows, but a full window is
 * logged so a huge backlog never silently reads as "all caught up".
 */
const DISCOVERY_ROW_LIMIT = 5000;

type PendingEpisode = Omit<EpisodeAwaitingVideo, "podcast_id">;

export async function resolveEpisodeVideos(
  deps: ResolveDeps,
  options: ResolveOptions = {},
): Promise<ResolveReport> {
  const lookback = options.lookback ?? DEFAULT_LOOKBACK;
  const maxPodcasts = options.maxPodcasts ?? DEFAULT_MAX_PODCASTS;

  const report: ResolveReport = {
    podcastsConsidered: 0,
    podcastsQueried: 0,
    episodesQueried: 0,
    episodesMatched: 0,
    matchedNative: 0,
    matchedPodchaser: 0,
    episodesMissed: 0,
    episodesDeferred: 0,
    episodesRejected: 0,
    pointsRemaining: null,
  };

  // Step 1: the watch set (`podcast_tracking.resolve_video`, `listVideoWatchShows`).
  // Small by construction, so no limit.
  const { data: watched } = await callService(listVideoWatchShows, undefined);
  const watchedById = new Map(watched.map((p) => [p.id, p]));
  if (watchedById.size === 0) return report;

  // Step 2: discovery — which watched shows actually have pending episodes,
  // newest release first. Grouped here, capped at `lookback` per show, so the
  // per-show queue query the old code ran is gone entirely.
  const pendingByPodcast = new Map<string, PendingEpisode[]>();
  const ids = Array.from(watchedById.keys());
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const now = Date.now();
    let rows: EpisodeAwaitingVideo[];
    try {
      ({ data: rows } = await callService(listEpisodesAwaitingVideo, {
        podcastIds: ids.slice(i, i + ID_CHUNK),
        publishedSince: new Date(now - RECENT_WINDOW_DAYS * 86_400_000).toISOString(),
        // Future-dated feed rows stay out; otherwise even a minutes-old episode
        // qualifies — the native leg needs no vendor lag.
        publishedUntil: new Date(now).toISOString(),
        // Unchecked episodes always qualify. Stamped misses re-enter while young
        // enough, once their last look has gone stale.
        recheckBefore: options.recheckBefore ?? new Date(now - RECHECK_HOURS * 3_600_000).toISOString(),
        recheckFloor: new Date(now - RECHECK_WINDOW_DAYS * 86_400_000).toISOString(),
        limit: DISCOVERY_ROW_LIMIT,
      }));
    } catch (err) {
      log.error("pending-episode discovery failed", { error: errorMessage(err) });
      continue;
    }
    if (rows.length === DISCOVERY_ROW_LIMIT) {
      log.warn("discovery window full — backlog extends past this sweep", {
        limit: DISCOVERY_ROW_LIMIT,
      });
    }
    for (const { podcast_id, ...episode } of rows) {
      const list = pendingByPodcast.get(podcast_id) ?? [];
      if (list.length >= lookback) continue;
      list.push(episode);
      pendingByPodcast.set(podcast_id, list);
    }
  }

  report.podcastsConsidered = pendingByPodcast.size;
  const targets = Array.from(pendingByPodcast.keys()).slice(0, maxPodcasts);

  for (const podcastId of targets) {
    const podcast = watchedById.get(podcastId)!;
    const episodes = pendingByPodcast.get(podcastId)!;
    report.podcastsQueried++;

    // The native side: the show's uploads feed, addressed by channel id. The id
    // is resolved lazily from the stored channel URL and PERSISTED, so each show
    // pays the resolution once and is vendor-independent from then on.
    let channelId = podcast.youtube_channel_id;
    if (!channelId && podcast.youtube_channel_url) {
      channelId = await resolveChannelId({}, podcast.youtube_channel_url);
      if (channelId) {
        try {
          await callService(saveYoutubeChannelId, { podcastId, channelId });
        } catch (err) {
          log.warn("channel id cache write failed", { podcastId, error: errorMessage(err) });
        }
      }
    }
    const uploads: ChannelUpload[] = channelId
      ? await fetchChannelUploads({}, channelId)
      : [];

    for (const episode of episodes) {
      let videoId: string | null = null;
      let source: "rss" | "podchaser" | null = null;
      let rejected = false;
      // The vendor waits out its own mapping lag; a dateless row (impossible
      // via discovery, defensive here) counts as aged in.
      const publishedMs = episode.date_published ? Date.parse(episode.date_published) : NaN;
      const vendorEligible =
        Number.isNaN(publishedMs) || Date.now() - publishedMs >= MIN_AGE_HOURS * 3_600_000;

      // 1. Native: air-time window + duration uniqueness over the uploads feed.
      //    A native hit is duration-VERIFIED by construction — the duration IS
      //    how it was chosen — so no further guard applies.
      if (uploads.length) {
        videoId = await pickUploadForEpisode(episode, uploads, (id) =>
          fetchVideoDurationSeconds({}, id),
        );
        if (videoId) source = "rss";
      }

      // 2. Vendor fallback, only when native could not prove a unique answer
      //    and a key is configured. Its answer is a claim, so the duration
      //    guard applies (fail-open: an unmeasurable video keeps the claim).
      if (!videoId && vendorEligible && deps.podchaser) {
        let lookup;
        try {
          lookup = await fetchEpisodeVideoByGuid(deps.podchaser, {
            guid: episode.guid,
            rssUrl: podcast.feed_url,
          });
        } catch (err) {
          // The episode is deliberately NOT stamped, so a transient error costs
          // a retry next run rather than a permanent miss.
          log.error("podchaser lookup failed", {
            episodeId: episode.id,
            error: errorMessage(err),
          });
          continue;
        }
        report.episodesQueried++;
        if (lookup.pointsRemaining !== null) report.pointsRemaining = lookup.pointsRemaining;

        if (lookup.youtubeId) {
          videoId = lookup.youtubeId;
          source = "podchaser";
          if (episode.duration_seconds) {
            const videoSeconds = await fetchVideoDurationSeconds({}, videoId);
            if (!durationMatches(episode.duration_seconds, videoSeconds)) {
              log.warn("rejected a video whose length does not match the episode", {
                episodeId: episode.id,
                youtubeId: videoId,
                episodeSeconds: episode.duration_seconds,
                videoSeconds,
              });
              videoId = null;
              source = null;
              rejected = true;
            }
          }
        }
      }

      if (!videoId && !vendorEligible) {
        // Too young for the vendor and native could not prove an answer yet.
        // Deliberately UNSTAMPED: the next sweep retries the (free) native pass,
        // and the vendor gets its single shot once the episode ages in.
        report.episodesDeferred++;
        continue;
      }

      try {
        await callService(recordEpisodeVideo, { episodeId: episode.id, video: videoId && source ? { id: videoId, source } : null });
      } catch (err) {
        log.error("episode video write failed", { episodeId: episode.id, error: errorMessage(err) });
        continue;
      }
      if (videoId) {
        report.episodesMatched++;
        if (source === "rss") report.matchedNative++;
        else report.matchedPodchaser++;
      } else if (rejected) report.episodesRejected++;
      else report.episodesMissed++;
    }
  }

  return report;
}
