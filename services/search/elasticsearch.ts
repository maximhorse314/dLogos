import type { Client } from "@elastic/elasticsearch";
import type { Db } from "@/db/client";
import { AppError, logEvent } from "@/lib/errors";
import { rankPodcasts } from "@/services/discovery";
import { Podcast } from "@/interfaces/podcast";
import { UserIdentity } from "@/interfaces/petition";
import { NODE_TYPE_THRESHOLD } from "@/constants";
import { isDemoMode } from "@/mocks/demo/flags";

// Popularity-boost tuning knobs. Contribute `boost × log(1 + field)` to _score
// when present in bool.should as rank_feature queries. Lower = less popularity
// influence on ranking; raise if results still feel too relevance-dominated.
// Podcast boosts raised 10× after deploy: text-match gap between the real
// target and less-popular knockoffs (e.g. "Joe Rogan BioSnap" vs "The Joe Rogan
// Experience") is often ~1000-2000 points — the old 10/5 values added ~30-60
// points total, far short of what's needed to flip near-match cases.
// Speaker boost is unchanged: x_follower_count ranges into the hundreds of
// millions for global celebrities (log(225M+1) ≈ 19.2), so the same 10× bump
// would make Elon Musk / Obama / Ronaldo dominate any speaker query that even
// loosely matches them.
const PODCAST_POPULARITY_BOOST = 100;
const PODCAST_EPISODE_COUNT_BOOST = 50;
const SPEAKER_FOLLOWER_BOOST = 8;

// Nomination signature counts used to rerank search results: podcasts with dLogos activity are
// more likely what users are looking for than random podcasts with the same name. Read through the
// discovery ranking (one grouped statement, hidden pairs left out) and kept 5 minutes per instance.
const SIG_CACHE_TTL_MS = 5 * 60 * 1000;
const SIG_PODCASTS = 500;
let sigCache: { podcastIds: Set<string>; counts: Map<string, number>; fetchedAt: number } | null = null;

async function getSignatureCounts(db: Db): Promise<{ podcastIds: Set<string>; counts: Map<string, number> }> {
  if (sigCache && Date.now() - sigCache.fetchedAt < SIG_CACHE_TTL_MS) return sigCache;
  try {
    const counts = new Map((await rankPodcasts(db, { sort: "votes", limit: SIG_PODCASTS })).map((p) => [p.id, p.votes]));
    sigCache = { podcastIds: new Set(counts.keys()), counts, fetchedAt: Date.now() };
    return sigCache;
  } catch (error) {
    // The rerank is an addition: search still answers without it.
    logEvent("warn", "[search] signature counts for the rerank failed", { error: String(error) });
    return { podcastIds: new Set(), counts: new Map() };
  }
}

// Fields read from podcast hits when building results (see the transform in searchPodcasts).
const PODCAST_SOURCE_FIELDS = [
  "id",
  "name",
  "slug",
  "description",
  "categories",
  "image_url",
  "total_episodes_count",
  "pi_popularity_score",
];

interface ElasticsearchResponse {
  podcasts: Podcast[];
  total: number;
  took: number;
  suggestions: string[];
  aggregations?: any;
  /** Time spent loading signature counts for reranking (0 when cached). */
  sigFetchMs?: number;
}

interface SpeakerSearchResponse {
  speakers: UserIdentity[];
  total: number;
  took: number;
  suggestions: string[];
}

interface SearchOptions {
  page?: number;
  size?: number;
  sort?: "popularity" | "relevance" | "episodes" | "trending";
  filters?: {
    categories?: string[];
    min_episodes?: number;
    max_episodes?: number;
  };
  highlight?: boolean;
  suggest?: boolean;
}

interface SpeakerSearchOptions {
  page?: number;
  size?: number;
  is_kol?: boolean;
  highlight?: boolean;
  suggest?: boolean;
}

const PODCASTS_INDEX = process.env.ELASTICSEARCH_PODCASTS_ALIAS || "podcasts_active";
const SPEAKERS_INDEX = process.env.ELASTICSEARCH_SPEAKERS_ALIAS || "speakers_active";

/**
 * Podcast and speaker search over Elasticsearch, the engine half of `services/search` (index.ts
 * is the public surface). Each function takes `es` from `getSearchClient()` (client.ts, null when
 * there is none) and, for the podcast search's rerank, `db`.
 *
 * Demo mode: `getElasticsearchClient()` is null, `isElasticsearchAvailable` still says true and the
 * searches delegate to the in-memory matcher (mocks/demo/boundaries/elasticsearch.ts), so search
 * returns results from the store; index writes are a no-op success.
 */
export function isElasticsearchAvailable(es: Client | null): boolean {
  // Demo mode has no client but serves search from the in-memory store, so
  // report available - otherwise the podcast-search route hard-503s.
  if (isDemoMode()) return true;
  return es !== null;
}

/**
 * Ensure popularity score is positive for rank_feature field
 * Converts 0-9 range to 1-10 range for positive integer weights
 * @param score - The raw popularity score
 * @param podcastId - Optional podcast ID for logging
 * @returns Positive score (original score + 1)
 */
export function ensurePositiveScore(score: number | undefined | null, podcastId: string = "unknown"): number {
  const rawScore = score || 0;

  // Log negative scores for monitoring (shouldn't happen with 0-9 range)
  if (rawScore < 0) {
    logEvent("warn", "[search] negative podcast popularity score", { podcastId, rawScore });
  }

  // Add 1 to convert 0-9 range to 1-10 range for positive integer weights
  return rawScore + 1;
}

/**
 * Index a single podcast document
 * @param podcast - The podcast data to index
 * @returns Promise with the indexing result
 */
export async function indexPodcast(es: Client | null, podcast: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  categories: string[];
  image_url: string | null;
  total_episodes_count: number;
  pi_popularity_score?: number;
  itunes_id?: string;
  website_url?: string;
  author?: { name?: string; email?: string } | null;
}): Promise<{ success: boolean; error?: string }> {
  // Demo: no ES to write to; search reads live from the store, so indexing is
  // a no-op success (avoids a warn on every podcast create in demo).
  if (isDemoMode()) return { success: true };
  if (!es) {
    logEvent("warn", "[search] no Elasticsearch client: podcast not indexed", { podcastId: podcast.id });
    return { success: false, error: "Elasticsearch client not available" };
  }

  try {
    // Prepare search_text for full-text search
    const searchText = [
      podcast.name,
      podcast.description,
      podcast.categories?.join(" "),
      podcast.author?.name
    ].filter(Boolean).join(" ");

    // Ensure popularity score is positive for rank_feature field
    const safePopularityScore = ensurePositiveScore(podcast.pi_popularity_score, podcast.id);

    // Create auto-complete suggestions
    const nameSuggest = {
      input: [
        podcast.name,
        ...podcast.name.split(" ").filter(word => word.length > 2),
        ...(podcast.categories || [])
      ],
      weight: Math.round(safePopularityScore) // Convert to integer (range: 1-10)
    };

    // Prepare document for indexing
    const document = {
      id: podcast.id,
      name: podcast.name,
      slug: podcast.slug,
      description: podcast.description,
      categories: podcast.categories || [],
      image_url: podcast.image_url,
      total_episodes_count: Math.max(1, podcast.total_episodes_count || 0), // Ensure positive value for rank_feature
      pi_popularity_score: safePopularityScore,
      search_text: searchText,
      name_suggest: nameSuggest, // For autocomplete
    };

    await es.index({
      index: PODCASTS_INDEX,
      id: podcast.id,
      document,
      refresh: true // Make the document immediately searchable
    });

    return { success: true };
  } catch (error) {
    logEvent("error", "[search] podcast index failed", { podcastId: podcast.id, error: String(error) });
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error"
    };
  }
}

function buildSortOptions(sort: string, hasQuery: boolean) {
  if (hasQuery) {
    // Popularity contributes to _score via rank_feature queries in bool.should.
    // No need to re-sort by popularity here — would be redundant and mask the
    // rank_feature signal.
    return [{ _score: { order: "desc" } }];
  }
  // No query (browse/list mode): sort by popularity and episode count directly.
  return [
    { "pi_popularity_score": { order: "desc" } },
    { "total_episodes_count": { order: "desc" } }
  ];
}

export async function searchPodcasts(
  es: Client | null,
  db: Db,
  query: string,
  options: SearchOptions = {}
): Promise<ElasticsearchResponse> {
  if (isDemoMode()) {
    const { demoSearchPodcasts } = require("@/mocks/demo/boundaries/elasticsearch");
    return demoSearchPodcasts(query, options) as ElasticsearchResponse;
  }
  const {
    page = 0,
    size = 12,
    sort = "popularity", // Options: 'popularity', 'relevance', 'episodes'
    filters = {},
    highlight = true,
    suggest = true
  } = options;

  if (!es) {
    throw new AppError("search_unavailable");
  }

  // No exact total: the rank_feature clauses make every podcast match, so an
  // exact count scored all 2.8M docs on every keystroke (it always said
  // 2,831,378). Turning it off lets ES skip non-competitive docs. Nothing
  // reads the total, the UI's "load more" goes off page length.
  const searchBody: any = {
    from: page * size,
    size,
    track_total_hits: false,
    // Only the fields the transform below reads. The docs also carry
    // search_text (a copy of name/description/categories) and name_suggest,
    // which roughly doubled every response for nothing.
    _source: PODCAST_SOURCE_FIELDS
  };

  // Build query
  if (query.trim()) {
    const normalizedQuery = query.trim().toLowerCase();

    searchBody.query = {
      bool: {
        should: [
          // Exact match on name.raw (highest priority - keyword field)
          {
            term: {
              "name.raw": {
                value: query.trim(),
                boost: 1000,
                case_insensitive: true
              }
            }
          },
          // Autocomplete match using name.autocomplete field
          {
            match: {
              "name.autocomplete": {
                query: query.trim(),
                boost: 500
              }
            }
          },
          // Analyzed match on main name field
          {
            match: {
              name: {
                query: normalizedQuery,
                boost: 100
              }
            }
          },
          // Fuzzy match on name for typos
          {
            match: {
              name: {
                query: normalizedQuery,
                fuzziness: "AUTO",
                boost: 50
              }
            }
          },
          // Match on search text
          {
            match: {
              search_text: {
                query: normalizedQuery,
                boost: 10
              }
            }
          },
          // Match on categories
          {
            terms: {
              categories: normalizedQuery.split(" "),
              boost: 5
            }
          },
          // Match on description (lowest priority)
          {
            match: {
              description: {
                query: normalizedQuery,
                boost: 1
              }
            }
          },
          // Popularity boosts — contribute boost × log(1 + field) to _score.
          // Existing sort tiebreaker never fired because _score rarely ties.
          {
            rank_feature: {
              field: "pi_popularity_score.rank",
              boost: PODCAST_POPULARITY_BOOST,
              log: { scaling_factor: 1 }
            }
          },
          {
            rank_feature: {
              field: "total_episodes_count.rank",
              boost: PODCAST_EPISODE_COUNT_BOOST,
              log: { scaling_factor: 1 }
            }
          }
        ],
        minimum_should_match: 1
      }
    };
  } else {
    searchBody.query = { match_all: {} };
  }

  // Add filters
  if (Object.keys(filters).length > 0) {
    const filterClauses = [];

    if (filters.categories?.length) {
      filterClauses.push({
        terms: { categories: filters.categories }
      });
    }

    if (filters.min_episodes || filters.max_episodes) {
      const range: any = {};
      if (filters.min_episodes) range.gte = filters.min_episodes;
      if (filters.max_episodes) range.lte = filters.max_episodes;

      filterClauses.push({
        range: { total_episodes_count: range }
      });
    }

    if (filterClauses.length > 0) {
      searchBody.query = {
        bool: {
          must: searchBody.query,
          filter: filterClauses
        }
      };
    }
  }

  // Add sorting
  searchBody.sort = buildSortOptions(sort, query.trim() !== "");

  // Add highlighting
  if (highlight && query.trim()) {
    searchBody.highlight = {
      fields: {
        name: { pre_tags: ["<mark>"], post_tags: ["</mark>"] },
        description: {
          pre_tags: ["<mark>"],
          post_tags: ["</mark>"],
          fragment_size: 150,
          number_of_fragments: 1
        }
      }
    };
  }

  // No aggregations: nothing reads them, and a categories terms agg plus
  // an episodes range agg over every matching doc was most of the query cost.

  // Reranking: podcasts with dLogos nomination signatures are boosted above
  // generic matches. Without this, a query like "all in" returns 29 tiny
  // podcasts named "All In" before the famous one because BM25 favors short
  // names. We run two ES queries: one filtered to sig podcasts (guaranteed to
  // find them if they match the text), one normal. Sig results go first,
  // sorted by signature count, then normal results fill the rest.
  const sigStart = Date.now();
  const { podcastIds: sigPodcastIds, counts: sigCounts } = query.trim()
    ? await getSignatureCounts(db)
    : { podcastIds: new Set<string>(), counts: new Map<string, number>() };
  const sigFetchMs = Date.now() - sigStart;

  const hasSigPodcasts = sigPodcastIds.size > 0 && query.trim();

  let sigHits: any[] = [];
  let mainHits: any[] = [];
  let mainResponseMeta: { total: any; took: number; aggregations: any } | null = null;

  if (hasSigPodcasts) {
    // Sig query: must match TEXT (not rank_feature), filtered to sig IDs.
    // rank_feature is in the main query's should with minimum_should_match:1,
    // which means any podcast with a popularity score "matches". For the sig
    // query we need actual text relevance, so we split: text clauses go into
    // a nested must-bool, rank_feature stays as outer should (scoring only).
    const textClauses = (searchBody.query?.bool?.should || []).filter(
      (clause: any) => !clause.rank_feature
    );
    const rankClauses = (searchBody.query?.bool?.should || []).filter(
      (clause: any) => !!clause.rank_feature
    );
    const sigSearchBody: any = {
      _source: PODCAST_SOURCE_FIELDS,
      from: 0,
      // Not every sig podcast: the text clauses match nearly all of them
      // (median 231 of 259 on prod for any query), which was most of the
      // response. Replayed on prod data, capping at 50 returns identical
      // results for 43 queries x 3 page sizes; 30 already changes "the".
      // The 5x page margin covers the rerank boost (at most ~1.72x).
      size: Math.min(sigPodcastIds.size, Math.max(50, (page + 1) * size * 5)),
      track_total_hits: false,
      query: {
        bool: {
          must: {
            bool: {
              should: textClauses,
              minimum_should_match: 1
            }
          },
          should: rankClauses, // boost score but don't affect matching
          filter: { ids: { values: Array.from(sigPodcastIds) } }
        }
      },
      sort: searchBody.sort
    };

    // Main query leaves the sig podcasts to the sig query instead of
    // overfetching by the number of sig podcasts and deduping. That
    // overfetch meant (page+1)*size + 259 full docs per keystroke on prod
    // once the rerank saw every signature, and at ~110ms RTT to the box the
    // response size costs extra round trips. Wrapping the query in a
    // bool.must keeps the scores unchanged.
    const mainSearchBody = {
      ...searchBody,
      from: 0,
      size: (page + 1) * size,
      query: {
        bool: {
          must: searchBody.query,
          must_not: { ids: { values: Array.from(sigPodcastIds) } },
        },
      },
    };

    // Run both queries in parallel via msearch
    const msearchResult = await es.msearch({
      searches: [
        { index: PODCASTS_INDEX },
        sigSearchBody,
        { index: PODCASTS_INDEX },
        mainSearchBody,
      ]
    });

    const [sigResponse, mainResponse] = msearchResult.responses as any[];
    sigHits = sigResponse.hits?.hits || [];
    mainHits = mainResponse.hits?.hits || [];
    mainResponseMeta = {
      total: mainResponse.hits?.total,
      took: (sigResponse.took || 0) + (mainResponse.took || 0),
      aggregations: mainResponse.aggregations,
    };
  } else {
    // No sig podcasts or no query, just run the normal search
    const response = await es.search({
      index: PODCASTS_INDEX,
      ...searchBody
    });
    mainHits = response.hits.hits as any[];
    mainResponseMeta = {
      total: response.hits.total,
      took: response.took,
      aggregations: response.aggregations,
    };
  }

  // Merge sig + main hits, deduplicate, sort by composite score.
  // Composite = ES_score * (1 + log(1+sigs) / 8). Multiplicative so the
  // bonus scales with text relevance: a sig podcast that barely matches the
  // query stays low, while one with a strong text match gets meaningfully
  // boosted. The /8 divisor keeps the boost proportional:
  //   1 sig  -> +8.7%,  18 sigs -> +37%,  135 sigs -> +61%,  329 sigs -> +72%
  const sigHitIds = new Set(sigHits.map((h: any) => h._id));
  const dedupedMainHits = mainHits.filter((h: any) => !sigHitIds.has(h._id));
  const mergedHits = [...sigHits, ...dedupedMainHits];

  for (const hit of mergedHits) {
    const sigs = sigCounts.get(hit._id) || 0;
    (hit as any)._compositeScore = (hit._score || 0) * (1 + Math.log(1 + sigs) / 8);
  }
  mergedHits.sort((a: any, b: any) => (b._compositeScore || 0) - (a._compositeScore || 0));

  // Apply pagination to the merged results
  const pagedHits = mergedHits.slice(page * size, (page + 1) * size);

  // Transform results
  const podcasts = pagedHits.map((hit: any) => ({
    id: hit._source.id,
    name: hit._source.name,
    slug: hit._source.slug,
    description: hit._source.description,
    categories: hit._source.categories,
    image_url: hit._source.image_url,
    total_episodes_count: hit._source.total_episodes_count,
    pi_popularity_score: hit._source.pi_popularity_score,
    relevance_score: hit._score,
    _highlight: hit.highlight
  }));

  // Get suggestions if enabled
  let suggestions = [];
  if (suggest && query.trim()) {
    const suggestResponse = await es.search({
      index: PODCASTS_INDEX,
      suggest: {
        podcast_suggest: {
          prefix: query.trim().toLowerCase(),
          completion: {
            field: "name_suggest",
            size: 5
          }
        }
      }
    });

    suggestions = (suggestResponse.suggest as any)?.podcast_suggest[0].options
      .map((option: any) => option.text);
  }

  return {
    podcasts,
    total: mainResponseMeta
      ? (((mainResponseMeta.total as any)?.value || mainResponseMeta.total) ?? mergedHits.length)
      : mergedHits.length,
    took: mainResponseMeta?.took || 0,
    suggestions,
    aggregations: mainResponseMeta?.aggregations || undefined,
    sigFetchMs
  };
}

/**
 * Transform speaker data for Elasticsearch indexing
 * @param speaker - The speaker data to transform
 * @returns Transformed document ready for indexing
 */
function transformSpeakerForElasticsearch(speaker: UserIdentity & { id: string }) {
  // Create full name
  const fullName = [speaker.first_name, speaker.last_name].filter(Boolean).join(" ");

  // Create search text combining relevant fields
  const searchText = [
    fullName,
    speaker.x_handle,
    speaker.bio
  ].filter(Boolean).join(" ");

  // Ensure follower count is positive for rank_feature field
  const safeFollowerCount = Math.max(1, speaker.x_follower_count || 0);

  // Create auto-complete suggestions with logarithmic weight based on followers
  const nameSuggest = {
    input: [
      fullName,
      speaker.first_name,
      speaker.last_name,
      speaker.x_handle
    ].filter(Boolean),
    weight: Math.min(100, Math.floor(Math.log10(safeFollowerCount + 1) * 10)) // Logarithmic weight
  };

  return {
    id: speaker.id,
    slug: speaker.slug ?? null,
    first_name: speaker.first_name,
    last_name: speaker.last_name,
    full_name: fullName,
    x_handle: speaker.x_handle,
    bio: speaker.bio,
    image_url: speaker.image_url,
    x_follower_count: safeFollowerCount,
    name_suggest: nameSuggest,
    search_text: searchText
  };
}

/**
 * Index a single speaker document
 * @param speaker - The speaker data to index
 * @returns Promise with the indexing result
 */
export async function indexSpeaker(
  es: Client | null,
  speaker: UserIdentity & { id: string }
): Promise<{ success: boolean; error?: string }> {
  if (isDemoMode()) return { success: true };
  if (!es) {
    logEvent("warn", "[search] no Elasticsearch client: speaker not indexed", { speakerId: speaker.id });
    return { success: false, error: "Elasticsearch client not available" };
  }

  try {
    // Transform speaker data using shared transformation logic
    const document = transformSpeakerForElasticsearch(speaker);

    await es.index({
      index: SPEAKERS_INDEX,
      id: speaker.id,
      document,
      refresh: true // Make the document immediately searchable
    });

    return { success: true };
  } catch (error) {
    logEvent("error", "[search] speaker index failed", { speakerId: speaker.id, error: String(error) });
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error"
    };
  }
}

/**
 * Search speakers by name or X handle
 * @param query - The search query (name or @handle)
 * @param options - Search options
 * @returns Promise with search results
 */
export async function searchSpeakers(
  es: Client | null,
  query: string,
  options: SpeakerSearchOptions = {}
): Promise<SpeakerSearchResponse> {
  if (isDemoMode()) {
    const { demoSearchSpeakers } = require("@/mocks/demo/boundaries/elasticsearch");
    return demoSearchSpeakers(query, options) as SpeakerSearchResponse;
  }
  const {
    page = 0,
    size = 10,
    is_kol = false,
    highlight = true,
    suggest = true
  } = options;

  if (!es) {
    throw new AppError("search_unavailable");
  }

  const searchBody: any = {
    from: page * size,
    size,
    track_total_hits: true
  };

  // Build query
  if (query.trim()) {
    const normalizedQuery = query.trim().toLowerCase();
    const isXHandleSearch = normalizedQuery.startsWith("@");

    if (isXHandleSearch) {
      // Search only X handles when query starts with @
      searchBody.query = {
        bool: {
          should: [
            // X handle exact match (highest priority)
            {
              term: {
                x_handle: {
                  value: normalizedQuery,
                  boost: 1000,
                  case_insensitive: true
                }
              }
            },
            // X handle prefix match - use prefix query on keyword field
            {
              prefix: {
                x_handle: {
                  value: normalizedQuery,
                  boost: 500,
                  case_insensitive: true
                }
              }
            },
            // X handle wildcard for partial matching
            {
              wildcard: {
                x_handle: {
                  value: `${normalizedQuery}*`,
                  boost: 400,
                  case_insensitive: true
                }
              }
            },
            // X handle text field match for tokenized search
            {
              match: {
                "x_handle.text": {
                  query: normalizedQuery,
                  boost: 200
                }
              }
            }
          ],
          minimum_should_match: 1
        }
      };
    } else {
      // Search names, X handles, and bio when query doesn't start with @
      searchBody.query = {
        bool: {
          should: [
            // Full name exact match (highest priority)
            {
              match_phrase: {
                full_name: {
                  query: normalizedQuery,
                  boost: 800
                }
              }
            },
            // First name match
            {
              match: {
                first_name: {
                  query: normalizedQuery,
                  boost: 300
                }
              }
            },
            // Last name match
            {
              match: {
                last_name: {
                  query: normalizedQuery,
                  boost: 300
                }
              }
            },
            // X handle text match (uses text analyzer so "@AOC" tokenizes to "aoc")
            {
              match: {
                "x_handle.text": {
                  query: normalizedQuery,
                  boost: 250
                }
              }
            },
            // X handle prefix match with @ prepended so "aoc" finds "@aoc"
            {
              prefix: {
                x_handle: {
                  value: `@${normalizedQuery.replace(/^@/, "")}`,
                  boost: 400,
                  case_insensitive: true
                }
              }
            },
            // X handle wildcard for partial matches anywhere in the handle
            {
              wildcard: {
                x_handle: {
                  value: `*${normalizedQuery.replace(/^@/, "")}*`,
                  boost: 150,
                  case_insensitive: true
                }
              }
            },
            // Full name match with fuzziness for typos
            {
              match: {
                full_name: {
                  query: normalizedQuery,
                  fuzziness: "AUTO",
                  boost: 100
                }
              }
            },
            // Popularity boost on name queries only (not @handle, where exact match
            // should dominate). Targets .rank SUBFIELD — rank_feature queries don't
            // work against the top-level integer field.
            {
              rank_feature: {
                field: "x_follower_count.rank",
                boost: SPEAKER_FOLLOWER_BOOST,
                log: { scaling_factor: 1 }
              }
            }
          ],
          minimum_should_match: 1
        }
      };
    }

    // Add KOL filter if requested
    if (is_kol) {
      searchBody.query.bool.filter = [
        {
          range: { 
            "x_follower_count": { 
              gte: NODE_TYPE_THRESHOLD 
            } 
          }
        }
      ];
    }
  } else {
    searchBody.query = { match_all: {} };
    
    // Add KOL filter if requested
    if (is_kol) {
      searchBody.query = {
        bool: {
          must: { match_all: {} },
          filter: [
            {
              range: { 
                "x_follower_count": { 
                  gte: NODE_TYPE_THRESHOLD 
                } 
              }
            }
          ]
        }
      };
    }
  }

  // Sort: when a query is present, _score reflects both text match and the
  // rank_feature popularity boost (name-query branch). Tiebreaker sort is
  // redundant and would mask the rank_feature signal.
  // For match_all (no query), fall back to explicit popularity sort so
  // browse mode isn't Lucene-internal order.
  if (query.trim()) {
    searchBody.sort = [{ _score: { order: "desc" } }];
  } else {
    searchBody.sort = [{ "x_follower_count": { order: "desc" } }];
  }

  // Add highlighting
  if (highlight && query.trim()) {
    searchBody.highlight = {
      fields: {
        full_name: { pre_tags: ["<mark>"], post_tags: ["</mark>"] },
        first_name: { pre_tags: ["<mark>"], post_tags: ["</mark>"] },
        last_name: { pre_tags: ["<mark>"], post_tags: ["</mark>"] },
        x_handle: { pre_tags: ["<mark>"], post_tags: ["</mark>"] },
        bio: {
          pre_tags: ["<mark>"],
          post_tags: ["</mark>"],
          fragment_size: 150,
          number_of_fragments: 1
        }
      }
    };
  }

  // Execute search
  const response = await es.search({
    index: SPEAKERS_INDEX,
    ...searchBody
  });

  // Transform results
  const speakers = response.hits.hits.map((hit: any) => ({
    id: hit._source.id,
    // Canonical profile slug (may be absent on docs indexed before the
    // consolidation re-sync) — needed to vote for X-less speakers.
    slug: hit._source.slug ?? null,
    first_name: hit._source.first_name,
    last_name: hit._source.last_name,
    x_handle: hit._source.x_handle,
    bio: hit._source.bio,
    image_url: hit._source.image_url,
    x_follower_count: hit._source.x_follower_count,
    // node_type: hit._source.node_type,
    // is_public: hit._source.is_public,
    // created_at: hit._source.created_at,
    // updated_at: hit._source.updated_at,
    relevance_score: hit._score,
    _highlight: hit.highlight
  })) as UserIdentity[];

  // Get suggestions if enabled
  let suggestions: string[] = [];
  if (suggest && query.trim()) {
    const suggestResponse = await es.search({
      index: SPEAKERS_INDEX,
      suggest: {
        speaker_suggest: {
          prefix: query.trim().toLowerCase(), // Keep this for consistency with suggest API
          completion: {
            field: "name_suggest",
            size: 5
          }
        }
      }
    });

    suggestions = (suggestResponse.suggest as any)?.speaker_suggest[0].options
      .map((option: any) => option.text);
  }

  return {
    speakers,
    total: (response.hits.total as any)?.value || response.hits.total,
    took: response.took,
    suggestions
  };
}

export type { ElasticsearchResponse, SearchOptions, SpeakerSearchResponse, SpeakerSearchOptions }; 
