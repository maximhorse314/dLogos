import type { Db } from "@/db/client";
import { AppError, isAppError } from "@/lib/errors";
import type {
  WebPeopleSearchResult, WebSearchProvider, WebSearchSurface, CachedWebPerson,
} from "./types";
import { normalizeQuery, readCache, writeCache } from "./cache";
import { countCallerCallsToday, countSearchCallsToday, logSearchCall } from "./log";
import { callProvider } from "./provider";
import { enrichPeopleImages } from "./enrich";
import { personKey } from "./personKey";


/** The feature switch every web-people entry point honours (server-authoritative). */
export const webPeopleSearchEnabled = () => process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED === "true";

/** A caller's daily allowance by tier: our own web app (many people behind one address) or anyone else. */
export const callerDailyCap = (tier: "app" | "external") =>
  Number(
    tier === "app"
      ? process.env.WEB_PEOPLE_SEARCH_APP_DAILY_CAP ?? DEFAULT_APP_DAILY_CAP
      : process.env.WEB_PEOPLE_SEARCH_CALLER_DAILY_CAP ?? DEFAULT_EXTERNAL_DAILY_CAP,
  );

const DEFAULT_DAILY_CAP = 2000;
// Per-caller ceilings, tiered. The global cap protects the budget; these stop
// ONE client consuming everybody else's allowance.
//
// Our own web app gets the roomy tier because a single IP there is often many
// people -- office, campus and mobile-carrier NAT all share one address, so a
// tight per-IP number would cut off real users long before it cut off an agent.
// Everything else (scripts, agents, direct callers) draws the small tier.
const DEFAULT_APP_DAILY_CAP = 200;
const DEFAULT_EXTERNAL_DAILY_CAP = 20;

// Per-instance in-flight coalescing: identical concurrent queries share one
// LLM call (spec D1). Cross-instance duplicates are rare and accepted — the
// cache row settles them.
const inFlight = new Map<string, Promise<WebPeopleSearchResult>>();

/**
 * People on the web matching a query (an LLM with web search), cached a week per normalized query.
 * Throws `web_people_search_disabled`, `web_people_search_cap` (the platform's daily budget),
 * `web_people_search_caller_cap` (this caller's, `details.limit`), `web_people_search_not_configured`
 * or `web_people_search_failed` (the provider call failed; every call is metered either way).
 */
export async function searchWebPeople(
  db: Db,
  opts: {
    query: string;
    provider?: WebSearchProvider;
    nocache?: boolean;
    surface?: WebSearchSurface;
    /** Salted caller bucket for the per-caller daily limit. Null = unknown
     *  caller, which is exempt rather than lumped into one shared bucket
     *  everyone behind it would exhaust for each other. */
    callerHash?: string | null;
    /** "app" = our own web app (browser-set Origin), "external" = everything
     *  else. Decides which daily allowance the caller draws from. */
    callerTier?: "app" | "external";
  },
): Promise<WebPeopleSearchResult> {
  if (!webPeopleSearchEnabled()) throw new AppError("web_people_search_disabled");
  const qn = normalizeQuery(opts.query);
  // Default switched anthropic → gemini 2026-07-22 (4× faster, ~free at
  // current volume; see provider.ts). Haiku stays selectable via ?provider=.
  const provider: WebSearchProvider = opts.provider ?? "gemini";

  if (!opts.nocache) {
    const hit = await readCache(db, qn);
    // An empty cached result set is treated as a MISS: a transient LLM flop
    // must not pin "no results" to a query for the whole TTL. The retry
    // below overwrites the empty row when it succeeds.
    if (hit && hit.results.length > 0) {
      return { search_id: hit.id, query: qn, provider: hit.provider, people: hit.results, cached: true };
    }
    const pending = inFlight.get(qn);
    if (pending) return pending;
  }

  const run = (async () => {
    const cap = Number(process.env.WEB_PEOPLE_SEARCH_DAILY_CAP ?? DEFAULT_DAILY_CAP);
    if ((await countSearchCallsToday(db)) >= cap) throw new AppError("web_people_search_cap");
    // Checked AFTER the global cap so a caller is never told "you have hit your
    // limit" when the real reason is the platform budget.
    const tier = opts.callerTier ?? "external";
    const callerCap = callerDailyCap(tier);
    if (opts.callerHash && (await countCallerCallsToday(db, opts.callerHash)) >= callerCap) {
      throw new AppError("web_people_search_caller_cap", { details: { limit: callerCap } });
    }

    // Every provider call is metered, including the ones that cost money and
    // return nothing. The ledger write is fire-and-forget (see logSearchCall):
    // telemetry must never be able to fail a search.
    const startedAt = Date.now();
    const base = {
      query_normalized: qn,
      surface: opts.surface ?? null,
      provider,
      caller_hash: opts.callerHash ?? null,
      caller_tier: tier,
    } as const;
    let people;
    try {
      ({ people } = await (async () => {
        const r = await callProvider(qn, provider);
        void logSearchCall(db, {
          ...base,
          model: r.meta.model,
          outcome: r.people.length > 0 ? "ok" : "empty",
          result_count: r.people.length,
          search_queries: r.meta.searchQueries,
          tokens_in: r.meta.tokensIn,
          tokens_out: r.meta.tokensOut,
          latency_ms: Date.now() - startedAt,
          error_code: null,
        });
        return r;
      })());
    } catch (e) {
      void logSearchCall(db, {
        ...base,
        model: null,
        outcome: "error",
        result_count: 0,
        search_queries: null,
        tokens_in: null,
        tokens_out: null,
        latency_ms: Date.now() - startedAt,
        // A code, never the provider body -- this row is read by admins.
        error_code: e instanceof Error ? e.message.slice(0, 120) : "unknown",
      });
      throw isAppError(e) ? e : new AppError("web_people_search_failed", { cause: e });
    }
    const enriched = await enrichPeopleImages(people);
    const withKeys: CachedWebPerson[] = enriched.map((p) => ({ ...p, person_key: personKey(p) }));
    if (withKeys.length === 0) {
      // Don't cache empties (see the empty-hit rule above). No search_id —
      // there is nothing to reference for creation anyway.
      return { search_id: "", query: qn, provider, people: withKeys, cached: false };
    }
    const row = await writeCache(db, qn, provider, withKeys);
    return { search_id: row.id, query: qn, provider, people: withKeys, cached: false };
  })();

  inFlight.set(qn, run);
  try {
    return await run;
  } finally {
    inFlight.delete(qn);
  }
}
