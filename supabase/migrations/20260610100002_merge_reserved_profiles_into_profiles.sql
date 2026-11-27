-- One-time merge of reserved_profiles into profiles. reserved_profiles is FROZEN
-- after this (writers cut over in app code); readers migrate feature-set by
-- feature-set in follow-up PRs, then the table is dropped. NO sync-back by design.
--
-- Merge rules (per spec — NEVER overwrite profiles):
--  * match on canonical x_handle (both sides CHECK-locked to @lowercase since 20260429)
--  * matched row: fill scraped columns only where profiles' value is NULL/empty
--  * unmatched row (including NULL x_handle): new profiles row, profile_type='reserved'
--  * reserved_profiles.profile_id bridges every row; verifier hard-fails on gaps

ALTER TABLE public.reserved_profiles
  ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reserved_profiles_profile_id
  ON public.reserved_profiles (profile_id) WHERE profile_id IS NOT NULL;

-- NOTE: This DO-block is duplicated verbatim in
-- supabase/tests/helpers/run_reserved_profiles_merge.sql. If you change this
-- block, update that file to match (the pgTAP suite re-runs it on fixture data).
DO $$
DECLARE
  v_matched   INT;
  v_inserted  INT;
  v_unbridged INT;
BEGIN
  -- 1. Enrich matched profiles (fill-NULL-only; names only when BOTH are null).
  UPDATE public.profiles p
  SET
    first_name = CASE WHEN p.first_name IS NULL AND p.last_name IS NULL
                      THEN rp.first_name ELSE p.first_name END,
    last_name  = CASE WHEN p.first_name IS NULL AND p.last_name IS NULL
                      THEN rp.last_name ELSE p.last_name END,
    bio              = coalesce(p.bio, rp.bio),
    image_url        = coalesce(p.image_url, rp.image_url),
    seo_image_url    = coalesce(p.seo_image_url, rp.seo_image_url),
    host_podcast_id  = coalesce(p.host_podcast_id, rp.host_podcast_id),
    ai_research      = coalesce(p.ai_research, rp.ai_research),
    ai_updated_at    = coalesce(p.ai_updated_at, rp.ai_updated_at),
    x_follower_count = CASE WHEN coalesce(p.x_follower_count, 0) = 0
                            THEN coalesce(rp.x_follower_count, 0)
                            ELSE p.x_follower_count END,
    social_links     = CASE WHEN p.social_links = '[]'::jsonb
                            THEN coalesce(rp.social_links, '[]'::jsonb)
                            ELSE p.social_links END,
    wikidata_metadata = coalesce(p.wikidata_metadata, rp.wikidata_metadata),
    updated_at        = NOW()
  FROM public.reserved_profiles rp
  WHERE rp.x_handle IS NOT NULL
    AND rp.x_handle = p.x_handle;
  GET DIAGNOSTICS v_matched = ROW_COUNT;

  -- 2. Bridge matched rows.
  UPDATE public.reserved_profiles rp
  SET profile_id = p.id
  FROM public.profiles p
  WHERE rp.profile_id IS NULL
    AND rp.x_handle IS NOT NULL
    AND p.x_handle = rp.x_handle;

  -- 3. Insert unmatched rows (pre-generated ids so the bridge update is exact;
  -- includes rows with NULL x_handle, e.g. X-less wikidata people).
  CREATE TEMP TABLE _rp_to_insert ON COMMIT DROP AS
  SELECT rp.id AS reserved_id,
         gen_random_uuid() AS new_profile_id,
         rp.x_handle, rp.first_name, rp.last_name, rp.bio, rp.image_url,
         rp.seo_image_url, rp.host_podcast_id, rp.ai_research, rp.ai_updated_at,
         rp.x_follower_count, rp.social_links, rp.wikidata_metadata
  FROM public.reserved_profiles rp
  WHERE rp.profile_id IS NULL;

  INSERT INTO public.profiles (
    id, profile_type, node_type, x_handle, first_name, last_name, bio, image_url,
    seo_image_url, host_podcast_id, ai_research, ai_updated_at,
    x_follower_count, social_links, wikidata_metadata, slug
  )
  SELECT
    -- node_type 'kol' is an initial value: for rows WITH an x_handle, the legacy
    -- handle_x_profile_lookup BEFORE INSERT trigger overrides it by follower count
    -- (>=10k -> 'kol', else 'fan') — the existing product rule. X-less rows keep 'kol'.
    new_profile_id, 'reserved', 'kol', x_handle, first_name, last_name, bio, image_url,
    seo_image_url, host_podcast_id, ai_research, ai_updated_at,
    coalesce(x_follower_count, 0), coalesce(social_links, '[]'::jsonb), wikidata_metadata,
    public.generate_profile_slug(coalesce(
      NULLIF(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''),
      NULLIF(regexp_replace(coalesce(x_handle, ''), '^@', ''), ''),
      'profile'))
  FROM _rp_to_insert;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  UPDATE public.reserved_profiles rp
  SET profile_id = t.new_profile_id
  FROM _rp_to_insert t
  WHERE rp.id = t.reserved_id;

  -- 4. Verifier: every reserved_profiles row must be bridged.
  SELECT COUNT(*) INTO v_unbridged
  FROM public.reserved_profiles WHERE profile_id IS NULL;
  IF v_unbridged > 0 THEN
    RAISE EXCEPTION 'reserved_profiles merge incomplete: % rows unbridged', v_unbridged;
  END IF;

  RAISE NOTICE 'reserved_profiles merge: % profiles enriched from reserved_profiles, % inserted as reserved profiles',
    v_matched, v_inserted;
END $$;

-- Spec: expression index for wikidata lookups on the consolidated table
-- (mirrors idx_reserved_profiles_wikidata_id from 20260420120000).
CREATE INDEX IF NOT EXISTS idx_profiles_wikidata_id
  ON public.profiles ((wikidata_metadata->>'wikidata_id'))
  WHERE wikidata_metadata IS NOT NULL;

COMMENT ON TABLE public.reserved_profiles IS
  'DEPRECATED (2026-06): merged into profiles (see profiles.profile_type=''reserved''). Frozen — no new writes. Readers migrate per feature-set PR; table dropped in a cleanup PR.';
