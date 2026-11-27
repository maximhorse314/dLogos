-- ============================================================================
-- pledge_enabled_by_default: what a show with NO pledging switch of its own gets.
--
-- `podcasts.page_config.pledge_enabled` is unset on almost every show, and unset has
-- read as OFF, so pledging only reached the handful of shows an admin switched on one
-- by one. This adds a global default, `app_configs.pledge_enabled_by_default`:
--
--   1. the nomination's own override (podcast_nomination_metadata.pledge_enabled)
--   2. else the show's own switch, when page_config.pledge_enabled is a JSON boolean
--   3. else the global default: on only for the exact text 'true'
--   4. else FALSE
--
-- NO ROW IS WRITTEN HERE. The default stays off until an admin turns it on in
-- /admin -> Pledges -> Settings, so this migration changes nothing on its own.
--
-- Step 2 now requires a JSON BOOLEAN. The previous body cast any string, so a stored
-- "false" read as off while TypeScript (`showPledgeSetting`) read it as "not set". A
-- non-boolean is not the show's own choice in either language now; both fall through
-- to the default. Every writer stores a boolean (schemas/admin-ops/podcastPageConfig.ts).
--
-- Every nomination-page read already goes through this one function
-- (get_nomination_page_core, _pledging, _beneficiary, get_nomination_pledged_profile_ids,
-- see 20261014130000), so redefining it is the whole SQL change. The TypeScript twin is
-- lib/pledging/pledgeSwitch.ts; the two must agree.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.nomination_pledge_enabled(
  p_podcast_id         UUID,
  p_nominee_profile_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT COALESCE(
    (SELECT m.pledge_enabled
       FROM public.podcast_nomination_metadata m
      WHERE m.podcast_id = p_podcast_id
        AND m.nominee_profile_id = p_nominee_profile_id
      LIMIT 1),
    (SELECT CASE
              WHEN jsonb_typeof(p.page_config->'pledge_enabled') = 'boolean'
              THEN (p.page_config->>'pledge_enabled')::boolean
            END
       FROM public.podcasts p
      WHERE p.id = p_podcast_id),
    (SELECT c.value = 'true'
       FROM public.app_configs c
      WHERE c.key = 'pledge_enabled_by_default'),
    FALSE
  );
$$;

GRANT EXECUTE ON FUNCTION public.nomination_pledge_enabled(UUID, UUID)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.nomination_pledge_enabled(UUID, UUID) IS
'Does this nomination take new pledges? The nomination''s own
podcast_nomination_metadata.pledge_enabled when it is set, else the show''s
podcasts.page_config->''pledge_enabled'' when it is a JSON boolean, else
app_configs.pledge_enabled_by_default (on only for the exact text ''true''), else
FALSE. A NULL nominee reads the show''s switch. The TypeScript twin is
lib/pledging/pledgeSwitch.ts; the two must agree.';
