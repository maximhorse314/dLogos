import type { ChannelUpload } from "./channel";
import { durationMatches } from "./duration";

/**
 * The native matcher — what the vendor's "algorithm_match" does, done by us.
 *
 * A channel's uploads are a noisy field: Shorts, clips, trailers, sometimes a
 * different show entirely, and up to nine uploads on a single day (measured).
 * Two facts cut through all of it, and both are ours for free:
 *
 *   1. The episode aired at a KNOWN TIME, and its video lands within days.
 *   2. The episode has a KNOWN LENGTH (from its own RSS), and a full-episode
 *      video matches it — while a clip of it never can. Title cannot do this:
 *      several shows rewrite their video titles wholesale.
 *
 * The match must be PROVEN to count — a skipped episode is recoverable while a
 * wrongly attached video poisons the clipping pipeline. Two proofs are
 * accepted: a UNIQUE duration survivor, or — for shows that post near-daily
 * episodes of near-identical length, where the duration band alone catches
 * several — TIME DOMINANCE: the nearest survivor is accepted when the runner-up
 * is at least 4x further from the episode's air time (measured: JRE's video
 * posts ~18 seconds after the episode; the next episode's video is ~24 hours
 * away). Two full-length videos posted the same day still refuse. An episode
 * with no RSS duration is skipped outright — the one verifiable signal is
 * missing, so there is nothing to prove anything with.
 */

export interface MatchableEpisode {
  date_published: string | null;
  duration_seconds: number | null;
}

/** How far a video may land from the episode's air time. */
const WINDOW_MS = 3 * 86_400_000;
/** Duration fetches per episode are capped; candidates are tried nearest-first. */
const MAX_DURATION_FETCHES = 6;
/** Time dominance: the runner-up must be at least this many times further away. */
const DOMINANCE_RATIO = 4;
/** ...with the winner's own distance floored, so exact-time is not infinitely dominant. */
const DOMINANCE_FLOOR_MS = 30 * 60_000;

export async function pickUploadForEpisode(
  episode: MatchableEpisode,
  uploads: ChannelUpload[],
  getDurationSeconds: (videoId: string) => Promise<number | null>,
): Promise<string | null> {
  if (!episode.date_published || !episode.duration_seconds) return null;
  const airTime = Date.parse(episode.date_published);
  if (Number.isNaN(airTime)) return null;

  const windowed = uploads
    .map((u) => ({ ...u, distance: Math.abs(Date.parse(u.published) - airTime) }))
    .filter((u) => Number.isFinite(u.distance) && u.distance <= WINDOW_MS)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_DURATION_FETCHES);

  const surviving: { videoId: string; distance: number }[] = [];
  for (const candidate of windowed) {
    const seconds = await getDurationSeconds(candidate.videoId);
    // Unknown length is NOT a pass here, unlike the vendor-mapping guard: there
    // the mapping is the vendor's claim and length is a cross-check, so failing
    // open preserves their answer. Here length IS the claim — a candidate we
    // cannot measure proves nothing and must not survive.
    if (!seconds) continue;
    if (durationMatches(episode.duration_seconds, seconds)) {
      surviving.push({ videoId: candidate.videoId, distance: candidate.distance });
    }
  }

  if (surviving.length === 1) return surviving[0].videoId;
  if (surviving.length > 1) {
    surviving.sort((a, b) => a.distance - b.distance);
    const [best, runnerUp] = surviving;
    if (runnerUp.distance >= DOMINANCE_RATIO * Math.max(best.distance, DOMINANCE_FLOOR_MS)) {
      return best.videoId;
    }
  }
  return null;
}

export const __testing = { WINDOW_MS, MAX_DURATION_FETCHES, DOMINANCE_RATIO, DOMINANCE_FLOOR_MS };
