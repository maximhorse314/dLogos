-- web_search_calls: the usage/cost ledger for web-people search.
--
-- WHY A SECOND TABLE. `web_people_searches` is a RESULT CACHE keyed by
-- query_normalized, and it was doubling as the daily meter (rows created today
-- == calls made today). That undercounts exactly the calls that cost money and
-- return nothing: a search that finds nobody is deliberately not cached, and a
-- search that errors throws before the write. Both were invisible AND free of
-- the daily cap. This table records one row per PROVIDER CALL regardless of
-- outcome, so the cap bounds real spend and "where did the credits go" is a
-- query rather than a guess.
--
-- search_queries is the billable unit for grounded providers: Gemini reports
-- candidates[].groundingMetadata.webSearchQueries, Anthropic reports
-- usage.server_tool_use.web_search_requests. NULL means the provider did not
-- report one -- never 0, which would assert "it searched zero times".

CREATE TABLE IF NOT EXISTS public.web_search_calls (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  query_normalized text        NOT NULL,
  surface          text,
  provider         text        NOT NULL,
  model            text,
  outcome          text        NOT NULL CHECK (outcome IN ('ok', 'empty', 'error')),
  result_count     integer     NOT NULL DEFAULT 0,
  search_queries   integer,
  tokens_in        integer,
  tokens_out       integer,
  latency_ms       integer,
  error_code       text,
  -- Salted hash of the caller IP, never the IP itself: enough to bound one
  -- client per day and to spot an abuser, not enough to rebuild a browsing
  -- history from the raw queries stored alongside it.
  caller_hash      text,
  -- Which daily allowance the call drew from: 'app' (our own web app, by
  -- browser-set Origin/Sec-Fetch-Site) or 'external' (everything else).
  caller_tier      text CHECK (caller_tier IN ('app', 'external'))
);

-- The daily meter reads (created_at >= start of day); the cap runs on every
-- uncached search, so this index is on the hot path.
CREATE INDEX IF NOT EXISTS web_search_calls_created_at_idx
  ON public.web_search_calls (created_at DESC);

-- The per-caller limit runs on every uncached search, so it gets its own index
-- rather than filtering the whole day's rows.
CREATE INDEX IF NOT EXISTS web_search_calls_caller_day_idx
  ON public.web_search_calls (caller_hash, created_at DESC);

COMMENT ON TABLE public.web_search_calls IS
  'One row per web-people search provider call (ok/empty/error). Usage + cost ledger; the daily cap counts these rows.';
COMMENT ON COLUMN public.web_search_calls.caller_hash IS
  'Salted hash of the caller IP (never the IP). Backs the per-caller daily limit.';
COMMENT ON COLUMN public.web_search_calls.search_queries IS
  'Provider-reported billable grounded searches for this call. NULL = not reported, which is not the same as 0.';

-- Service-role only: written by the server on behalf of anonymous callers and
-- it carries raw queries, so it is never readable with the public anon key.
REVOKE ALL ON public.web_search_calls FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.web_search_calls TO service_role;
ALTER TABLE public.web_search_calls ENABLE ROW LEVEL SECURITY;
