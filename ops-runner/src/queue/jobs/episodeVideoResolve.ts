import { defineBackgroundJob } from "../defineBackgroundJob";
import { log } from "../../log";
import { config } from "../../config";
import {
  resolveEpisodeVideos,
  type ResolveReport,
} from "../../services/podchaser/resolveEpisodeVideos";

export const EPISODE_VIDEO_RESOLVE_TYPE = "episode-video-resolve";

export interface EpisodeVideoResolveBody {
  /** Recent episodes to request per show. */
  lookback?: number;
  /** Shows handled in one run — the budget lever, since cost scales with episodes returned. */
  maxPodcasts?: number;
  /**
   * ISO instant; episodes checked before it are looked at again. Omitted = the
   * resolver's default recheck policy (young stamped misses retry daily).
   */
  recheckBefore?: string;
}

interface EpisodeVideoResolvePayload extends EpisodeVideoResolveBody {
  jobId: string;
}

/**
 * Concurrency 1 on purpose. Podchaser meters a monthly point budget and applies
 * a per-minute request limit; two sweeps racing would spend it twice as fast for
 * no benefit, and the work is a background backfill with no latency requirement.
 */
export const episodeVideoResolveJob = defineBackgroundJob<
  EpisodeVideoResolveBody,
  EpisodeVideoResolvePayload
>({
  type: EPISODE_VIDEO_RESOLVE_TYPE,
  concurrency: 1,
  work: async (payload) => {
    // Native resolution needs no vendor at all; the key only enables the
    // fallback. Absence is worth a log line, never a failed job.
    if (!config.podchaserApiKey) {
      log.info("PODCHASER_API_KEY not configured — sweeping native-only");
    }

    const report: ResolveReport = await resolveEpisodeVideos(
      {
        podchaser: config.podchaserApiKey ? { apiKey: config.podchaserApiKey } : undefined,
      },
      {
        lookback: payload.lookback,
        maxPodcasts: payload.maxPodcasts,
        recheckBefore: payload.recheckBefore,
      },
    );

    return { result: report, stats: {
      podcastsQueried: report.podcastsQueried,
      episodesQueried: report.episodesQueried,
      matchedNative: report.matchedNative,
      matchedPodchaser: report.matchedPodchaser,
      episodesMatched: report.episodesMatched,
      episodesMissed: report.episodesMissed,
      episodesDeferred: report.episodesDeferred,
      episodesRejected: report.episodesRejected,
      pointsRemaining: report.pointsRemaining,
    } };
  },
});
