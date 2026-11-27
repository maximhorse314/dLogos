import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

/**
 * How long a YouTube video actually is, without an API key.
 *
 * The watch page carries `"lengthSeconds":"1234"` in its player payload. This
 * is deliberately NOT the YouTube Data API: videos.list would do the same job
 * with a formal contract, but it needs a key and a quota, and the only thing we
 * want the number for is a sanity check.
 *
 * EVERY FAILURE RETURNS NULL RATHER THAN THROWING, because the caller treats an
 * unknown duration as "accept". Dropping a real video because YouTube changed
 * its page shape, or because one request timed out, would be a worse outcome
 * than occasionally trusting a mapping unverified.
 */

export interface YoutubeDeps {
  fetch?: typeof fetch;
}

const MIN_RATIO = 0.8;
const MAX_RATIO = 1.25;

const LENGTH_SECONDS = /"lengthSeconds"\s*:\s*"(\d+)"/;

export async function fetchVideoDurationSeconds(
  deps: YoutubeDeps,
  videoId: string,
): Promise<number | null> {
  const doFetch = deps.fetch ?? fetch;
  try {
    const res = await doFetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        // A bare client gets a consent interstitial with no player payload.
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return null;
    const match = LENGTH_SECONDS.exec(await res.text());
    if (!match) return null;
    const seconds = Number(match[1]);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch (err) {
    log.warn("youtube duration lookup failed", {
      videoId,
      error: errorMessage(err),
    });
    return null;
  }
}

/**
 * Is this video plausibly the FULL episode rather than a clip of it?
 *
 * Length is the one signal that separates them cleanly. Title cannot: several
 * shows publish a different title to YouTube than to their RSS feed (Pod Save
 * America's "Donald J. Plump" is the same 92-minute episode as a Trump-themed
 * YouTube title), so a title check flags correct mappings and misses wrong ones.
 *
 * The band is wide because an audio cut and a video cut legitimately differ by
 * their ads and intros — a few minutes either way is normal, an 8-minute
 * highlight of a 92-minute episode is not.
 *
 * UNKNOWN MEANS ACCEPT. See the note on fetchVideoDurationSeconds.
 */
export function durationMatches(
  episodeSeconds: number | null | undefined,
  videoSeconds: number | null | undefined,
): boolean {
  if (!episodeSeconds || !videoSeconds) return true;
  const ratio = videoSeconds / episodeSeconds;
  return ratio >= MIN_RATIO && ratio <= MAX_RATIO;
}

export const __testing = { MIN_RATIO, MAX_RATIO };
