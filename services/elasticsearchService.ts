import type { Client } from "@elastic/elasticsearch";
import { getDb } from "@/db/client";
import { searchPodcasts as searchPodcastsInEs, type SearchOptions } from "@/services/search/elasticsearch";

/**
 * TEMPORARY re-export: `services/search` is the search service now (its engine half is
 * `services/search/elasticsearch.ts`). Kept only for P4's files still importing this path
 * (podcastHosts, the hub's host action); deleted when they import `@/services/search`.
 * @deprecated Import from `@/services/search`.
 */
export { ensurePositiveScore, indexPodcast, indexSpeaker, isElasticsearchAvailable, searchSpeakers } from "@/services/search/elasticsearch";

/** @deprecated The old signature (a Supabase client for the rerank, now read through `db`). */
export async function searchPodcasts(es: Client | null, _client: unknown, query: string, options: SearchOptions = {}) {
  return searchPodcastsInEs(es, await getDb(), query, options);
}
