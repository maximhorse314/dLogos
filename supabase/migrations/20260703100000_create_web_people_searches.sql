-- Web people search cache + provenance (general-purpose nominations PR 3).
-- Durable server-side cache for GET /api/v2/search/web-people; ALSO the trust
-- source for POST /api/v2/profiles/from-web-search — the client only ever
-- references {search_id, person_key}, never supplies profile fields (spec D3).
-- created_at doubles as the daily LLM-spend meter: every row write (insert OR
-- expired-row refresh) stamps created_at = now(), so "rows created today" ==
-- "LLM calls today" (spec §9 daily cap).

CREATE TABLE IF NOT EXISTS public.web_people_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  query_normalized text NOT NULL UNIQUE,
  provider text NOT NULL,
  results jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  expires_at timestamptz NOT NULL,
  hit_count integer NOT NULL DEFAULT 0,
  last_hit_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_web_people_searches_created_at
  ON public.web_people_searches (created_at);

REVOKE ALL ON public.web_people_searches FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.web_people_searches TO service_role;

-- Provenance for web-created profiles (mirrors the wikidata_metadata pattern;
-- consolidating the provenance columns is logged tech debt, not done here).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS web_search_metadata jsonb;

COMMENT ON COLUMN public.profiles.web_search_metadata IS
  'Provenance for profiles created via web-people search: {query, person_key, provider, searched_at, source_profiles[]}. NULL for all other profiles.';
