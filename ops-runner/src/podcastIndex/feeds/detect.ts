// ops-runner/src/podcastIndex/feeds/detect.ts
// A fetched or pushed feed written into the show's catalog as a detection:
// the app's services/episodes detectNewEpisodes (the one parser and the one
// catalog write the app's own syncs use), run through callService. A body
// that is not a feed throws the `feed_unreadable` AppError.
import { isAppError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { detectNewEpisodes, type FeedDetection } from "@/services/episodes";

export type { FeedDetection };

export async function detectFeed(podcastId: string, xml: string, now: Date): Promise<FeedDetection> {
  return (await callService(detectNewEpisodes, { podcastId, xml, now })).data;
}

/** The body was not RSS or Atom (an HTML page, a bot wall): the check failed, nothing was written. */
export function isUnreadableFeed(err: unknown): boolean {
  return isAppError(err) && err.code === "feed_unreadable";
}
