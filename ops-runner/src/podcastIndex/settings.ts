// ops-runner/src/podcastIndex/settings.ts
// app_configs.podcast_index_settings through the app's fail-closed reader
// (services/appConfig getPodcastIndexSettings), cached briefly so the 5-second
// checker loop is not a database read per tick.
import { callService } from "@/lib/services/callService";
import { DISABLED_PODCAST_INDEX_SETTINGS, type PodcastIndexSettings } from "@/schemas/podcast-index";
import { getPodcastIndexSettings } from "@/services/appConfig";

export function createSettingsReader(
  ttlMs = 30_000,
  clock: () => number = Date.now,
  read: () => Promise<PodcastIndexSettings> = async () => (await callService(getPodcastIndexSettings, undefined)).data,
): () => Promise<PodcastIndexSettings> {
  let cached: { at: number; value: PodcastIndexSettings } | null = null;
  return async () => {
    if (cached && clock() - cached.at < ttlMs) return cached.value;
    let value = DISABLED_PODCAST_INDEX_SETTINGS;
    try {
      value = await read();
    } catch {
      value = DISABLED_PODCAST_INDEX_SETTINGS;
    }
    cached = { at: clock(), value };
    return value;
  };
}
