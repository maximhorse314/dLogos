import type { Db } from "@/db/client";
import {
  DISABLED_PODCAST_INDEX_SETTINGS,
  PODCAST_INDEX_SETTINGS_KEY,
  parsePodcastIndexSettings,
  type PodcastIndexSettings,
} from "@/schemas/podcast-index";
import { readConfigValues } from "./config";

/**
 * The podcast index settings (`app_configs.podcast_index_settings`). Fails closed like
 * `getPollsSettings`: the index spends money with no human in the loop, so a missing, malformed or
 * unreadable row is everything off.
 */
export async function getPodcastIndexSettings(db: Db): Promise<PodcastIndexSettings> {
  try {
    const values = await readConfigValues(db, [PODCAST_INDEX_SETTINGS_KEY]);
    return parsePodcastIndexSettings(values[PODCAST_INDEX_SETTINGS_KEY] ?? null);
  } catch {
    return DISABLED_PODCAST_INDEX_SETTINGS;
  }
}
