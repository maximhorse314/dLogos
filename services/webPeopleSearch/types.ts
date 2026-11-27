// Domain types for web-people search. NO runtime imports — client components import these.

export type WebPersonPlatform =
  | "x" | "linkedin" | "instagram" | "wikipedia" | "wikidata"
  | "github" | "youtube" | "website" | "other";

export interface WebPersonProfile {
  platform: WebPersonPlatform;
  url: string;
  handle?: string;
}

export interface WebPerson {
  name: string;
  headline: string;
  image_url?: string;
  profiles: WebPersonProfile[];
}

/** A person as stored in web_people_searches.results — carries the
 *  server-computed person_key the create endpoint re-reads by (spec D3). */
export interface CachedWebPerson extends WebPerson {
  person_key: string;
}

export type WebSearchProvider = "anthropic" | "openai" | "gemini";

/** Where the search was triggered from. Sent by the client so the usage ledger
 *  can attribute spend to a surface instead of one undifferentiated total.
 *
 *  `product_api`, `spin_research` and `campaign_ops` (ops-runner's campaign activation) are server-set only: they are deliberately NOT in the query enum
 *  the public GET /api/v2/search/web-people accepts, so a browser caller cannot
 *  label its own spend as token-gated traffic. `web_search_calls.surface` is a
 *  bare text column (no CHECK), so adding a member needs no migration. */
export type WebSearchSurface =
  | "search_overlay"
  | "engage_picker"
  | "admin_hosts"
  | "nominate"
  | "product_api"
  | "spin_research"
  | "campaign_ops";

/** What one provider call actually cost, as the PROVIDER reported it - never
 *  inferred. `searchQueries` is the billable grounded-search count; null means
 *  the provider did not report one, which is not the same as zero. */
export interface WebSearchCallMeta {
  model: string;
  searchQueries: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
}

/** A row of web_search_calls (the usage ledger). */
export interface WebSearchCallLog {
  query_normalized: string;
  surface: WebSearchSurface | null;
  provider: WebSearchProvider;
  model: string | null;
  outcome: "ok" | "empty" | "error";
  result_count: number;
  search_queries: number | null;
  tokens_in: number | null;
  tokens_out: number | null;
  latency_ms: number;
  error_code: string | null;
  caller_hash: string | null;
  caller_tier: "app" | "external" | null;
}

export interface WebPeopleSearchResult {
  search_id: string;
  query: string;
  provider: WebSearchProvider;
  people: CachedWebPerson[];
  cached: boolean;
}

/** A web pick minted (`mintPersonFromPick` / `mintPersonByName`): `profiles.createPersonFromWeb`'s answer. */
export type CreateFromWebData = import("@/services/profiles/people").PersonFromWeb;
