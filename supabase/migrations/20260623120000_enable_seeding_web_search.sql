-- Enable live web/X search for the seeding sections whose prompts depend on
-- current, verifiable information. The seeding worker translates the canonical
-- marker `{"type":"web_search"}` in ai_prompts.tools into each provider's native
-- shape: Anthropic's web_search_20260209 server tool (Claude) and x.ai Live
-- Search `search_parameters` (grok). See ops-runner/src/services/llm/providers/*.
--
-- Until now tools was '[]' on every row, so generation ran on stale model
-- knowledge only — and the grok-backed embedded_media section did slow, search-
-- less work that overran the client poll deadline ("Seeding job timed out").
--
-- ai_prompts has no versioning post-Phase-5; the admin API edits the active row
-- in place, so we UPDATE the active rows here.
--   - why_this_matters : Claude — cites supporting sources.
--   - embedded_media   : grok  — finds real X/social demand posts (X source).
--   - catalysts        : Claude — verifies real people/orgs + handles.
--   - updates          : Claude — ties to a real, recent event/trend.
-- topics_questions is left search-off: it is pure ideation with no factual lookup.

BEGIN;

UPDATE public.ai_prompts
SET tools = '[{"type": "web_search"}]'::jsonb
WHERE is_active = true
  AND key IN (
    'nomination.why_this_matters',
    'nomination.embedded_media',
    'nomination.catalysts',
    'nomination.updates'
  );

COMMIT;
