// Demo Elasticsearch: in-memory text match over the store so the search bar
// actually returns results (phase 2 only disabled ES -> podcast search 503'd,
// the most visible demo dead-end). elasticsearchService delegates here in demo
// mode. Return shapes mirror the service's ElasticsearchResponse /
// SpeakerSearchResponse (podcasts/speakers + total/took/suggestions).
import { getDemoStore, Row } from "../store";

function tokens(q: string): string[] {
  return q.toLowerCase().split(/\s+/).filter(Boolean);
}

// A row matches if every query token appears somewhere in its searchable text.
// Substring-per-token (not exact) so "rogan"/"joe rog" both hit "The Joe Rogan
// Experience" - plausible demo relevance, not real ES scoring.
function matches(haystack: string, q: string): boolean {
  const h = haystack.toLowerCase();
  const ts = tokens(q);
  return ts.length > 0 && ts.every((t) => h.includes(t));
}

export interface DemoPodcastSearch {
  podcasts: Row[];
  total: number;
  took: number;
  suggestions: string[];
  aggregations?: unknown;
}

export function demoSearchPodcasts(
  query: string,
  options: { page?: number; size?: number; filters?: { categories?: string[] } } = {},
): DemoPodcastSearch {
  const { page = 0, size = 12, filters = {} } = options;
  const all = getDemoStore().table("podcasts");
  let hits = all.filter((p) =>
    matches(
      [p.name, p.description, p.host].filter(Boolean).join(" ") as string,
      query,
    ),
  );
  if (filters.categories?.length) {
    hits = hits.filter((p) =>
      Array.isArray(p.categories)
        ? (p.categories as string[]).some((c) => filters.categories!.includes(c))
        : false,
    );
  }
  return {
    podcasts: hits.slice(page * size, page * size + size),
    total: hits.length,
    took: 1,
    suggestions: [],
    aggregations: undefined,
  };
}

export interface DemoSpeakerSearch {
  speakers: Row[];
  total: number;
  took: number;
  suggestions: string[];
}

export function demoSearchSpeakers(
  query: string,
  options: { page?: number; size?: number; is_kol?: boolean } = {},
): DemoSpeakerSearch {
  const { page = 0, size = 10, is_kol = false } = options;
  let pool = getDemoStore()
    .table("profiles")
    .filter((p) => p.profile_type === "reserved" || p.node_type === "kol");
  if (is_kol) pool = pool.filter((p) => p.node_type === "kol");
  const hits = pool.filter((p) =>
    matches(
      [p.first_name, p.last_name, p.x_handle].filter(Boolean).join(" ") as string,
      query,
    ),
  );
  return {
    speakers: hits.slice(page * size, page * size + size),
    total: hits.length,
    took: 1,
    suggestions: [],
  };
}
