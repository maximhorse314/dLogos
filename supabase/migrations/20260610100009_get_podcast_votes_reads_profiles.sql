-- get_podcast_votes: swap the reserved_profiles join to profiles.
--
-- The function (last redefined in 20260122000000) joined both reserved_profiles
-- (rp) and profiles (prof) and coalesced them for the nominee JSONB.
-- reserved_profiles is now frozen/deprecated; all nominee data lives in profiles.
-- This rewrite keeps the function signature and return shape identical;
-- only the nominee JSONB join changes — defensive LOWER/REPLACE normalization
-- is preserved for back-compat with any callers that pass non-canonical handles.
--
-- GRANTs and COMMENT are preserved from the original.

DROP FUNCTION IF EXISTS get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN);

CREATE OR REPLACE FUNCTION public.get_podcast_votes(
  p_podcast_id       UUID    DEFAULT NULL,
  p_x_handle         TEXT    DEFAULT NULL,
  p_voter_id         UUID    DEFAULT NULL,
  p_current_page     INTEGER DEFAULT 1,
  p_items_per_page   INTEGER DEFAULT 10,
  p_include_podcast  BOOLEAN DEFAULT TRUE,
  p_include_nominee  BOOLEAN DEFAULT TRUE,
  p_include_voter    BOOLEAN DEFAULT TRUE
)
RETURNS TABLE (
  id                     UUID,
  podcast_id             UUID,
  voter_id               UUID,
  x_handle               TEXT,
  comment                TEXT,
  field                  TEXT,
  has_warm_connection    BOOLEAN,
  warm_connection_details TEXT,
  source                 TEXT,
  content_url            TEXT,
  image_url              TEXT,
  created_at             TIMESTAMP WITH TIME ZONE,
  updated_at             TIMESTAMP WITH TIME ZONE,
  -- conditional details
  podcast                JSONB,
  nominee                JSONB,
  voter                  JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_offset INTEGER;
BEGIN
  v_offset := (p_current_page - 1) * p_items_per_page;

  RETURN QUERY
  SELECT
    ns.id,
    ns.podcast_id,
    ns.signer_id           AS voter_id,
    ns.x_handle,
    ns.comment,
    ns.field,
    ns.has_warm_connection,
    ns.warm_connection_details,
    ns.source,
    ns.content_url,
    ns.image_url,
    ns.created_at,
    ns.updated_at,
    -- Conditionally include podcast details.
    CASE
      WHEN p_include_podcast THEN
        jsonb_build_object(
          'id',          pod.id,
          'name',        pod.name,
          'slug',        pod.slug,
          'image_url',   pod.image_url,
          'description', pod.description
        )
      ELSE NULL
    END AS podcast,
    -- Conditionally include nominee details.
    -- Joins profiles via ns.nominee_profile_id (phase-4 FK) when available,
    -- with a defensive handle-based fallback for any rows not yet migrated.
    CASE
      WHEN p_include_nominee THEN
        jsonb_build_object(
          'first_name', COALESCE(nom.first_name,
                          nom_fb.first_name),
          'last_name',  COALESCE(nom.last_name,
                          nom_fb.last_name),
          'x_handle',   ns.x_handle,
          'bio',        COALESCE(nom.bio,
                          nom_fb.bio),
          'image_url',  COALESCE(nom.image_url,
                          nom_fb.image_url)
        )
      ELSE NULL
    END AS nominee,
    -- Conditionally include voter details.
    CASE
      WHEN p_include_voter THEN
        jsonb_build_object(
          'first_name', voter.first_name,
          'last_name',  voter.last_name,
          'x_handle',   voter.x_handle,
          'email',      voter.email,
          'bio',        voter.bio,
          'image_url',  voter.image_url
        )
      ELSE NULL
    END AS voter
  FROM public.nomination_signatures ns
  -- Primary nominee join via the new FK (fast, uses the profiles PK index).
  LEFT JOIN public.profiles nom
    ON nom.id = ns.nominee_profile_id
  -- Defensive fallback join via handle normalization for any rows whose
  -- nominee_profile_id is not yet populated (should be 0 post-migration).
  LEFT JOIN public.profiles nom_fb
    ON nom.id IS NULL
   AND LOWER(REPLACE(nom_fb.x_handle, '@', '')) = LOWER(REPLACE(ns.x_handle, '@', ''))
  LEFT JOIN public.podcasts pod   ON pod.id  = ns.podcast_id
  LEFT JOIN public.profiles voter ON voter.id = ns.signer_id
  WHERE
    (p_podcast_id IS NULL OR ns.podcast_id = p_podcast_id)
    AND (p_x_handle IS NULL
         OR LOWER(REPLACE(ns.x_handle, '@', '')) = LOWER(REPLACE(p_x_handle, '@', '')))
    AND (p_voter_id IS NULL OR ns.signer_id = p_voter_id)
  ORDER BY ns.created_at DESC
  LIMIT  p_items_per_page
  OFFSET v_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_podcast_votes(UUID, TEXT, UUID, INTEGER, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) IS
'Retrieves podcast nomination signatures (votes) from nomination_signatures with '
'pagination and conditional joins. Nominee data sourced from profiles '
'(via nominee_profile_id FK, with defensive handle fallback). '
'Updated in phase 4 of the profiles-consolidation rollout to remove the '
'reserved_profiles join.';
