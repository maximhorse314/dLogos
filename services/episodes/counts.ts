import type { Db } from "@/db/client";
import { runBundle } from "@/db/bundle";
import { episodeCountsColumn, toEpisodeCounts } from "./pageColumns";
import type { EpisodeCounts, EpisodeSubject } from "./types";

/**
 * The live numbers of one episode: its saves by kind, its fan notes and its rating (average to
 * one decimal, and count). Read per request, never cached, so the hero's stats strip and rating
 * chip are current while the rest of the page is a saved copy. One statement (`episodeCountsColumn`),
 * each count on an `episode_id` index.
 */
export async function getEpisodeCounts(db: Db, { episodeId }: EpisodeSubject): Promise<EpisodeCounts> {
  const row = await runBundle(db, { counts: episodeCountsColumn(db, episodeId) });
  return toEpisodeCounts(row.counts as Parameters<typeof toEpisodeCounts>[0]);
}
