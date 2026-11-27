-- get_nomination_page_boosting: a slug-addressed, self-gating front door for
-- nomination-page boosts, mirroring get_nomination_page_pledging's shape
-- (20260917110000) exactly -- same reasoning applies here, not repeated in
-- full. Resolves podcast_id/nominee_profile_id from slugs, checks
-- podcasts.page_config->>'boost_enabled' (default TRUE -- see
-- lib/nomination/boostEnabled.ts's boostEnabledFor: boosting shipped opt-in
-- but an ABSENT flag was never a "no"), and only touches nomination_boosts
-- when boosting is actually on for this show.
--
-- Powers THIS page's SSR: the aggregate, a capped paid-boost list for the
-- Boosting tab, and the viewer's own cumulative boost, in one call instead of
-- the client-side /boost-summary + /boost-history round trips. Capped at
-- p_limit (default 10, matching get_nomination_page_pledging's own default)
-- -- not the 50 the SSR call used to ask the client hook for.
--
-- get_nomination_boost_summary (the older, aggregate-only, id-addressed RPC)
-- is NOT replaced or dropped: /boost-summary and /boost-history are still the
-- live, client-fetched data source for OTHER surfaces that mount without this
-- page's SSR context -- the nominate takeover's rally step (StepRally.tsx)
-- and NominateFlow.tsx both call useNominationBoostSummary directly for a
-- just-created nomination. Those routes/hook stay exactly as they are; this
-- page additionally passes its SSR seed into the same hooks as `initialData`
-- (mirroring useSignerStats' existing fallbackData pattern) so it never shows
-- a loading flash, without touching the other two consumers.
-- nomination-boosts/mine.ts (the account-wide "my boosts across every
-- nomination" reader) is a different feature entirely and is untouched.
--
-- See also get_nomination_boosted_profile_ids below: THIS function powers the
-- dedicated "Boosting" tab list; that one answers "did these already-loaded
-- signer ids also boost" for the All/Featured/Comments rows, and is what
-- get_nomination_page_sections and the /signatures REST route call per page.
CREATE OR REPLACE FUNCTION public.get_nomination_page_boosting(
  p_podcast_slug      TEXT,
  p_nominee_slug      TEXT,
  p_limit             INTEGER DEFAULT 10,
  p_viewer_profile_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id      UUID;
  v_podcast_cfg     JSONB;
  v_boost_enabled   BOOLEAN;
  v_nominee_id      UUID;
  v_boost_count     BIGINT;
  v_total_cents     BIGINT;
  v_boosts          JSONB;
  v_my_amount_cents BIGINT;
  v_my_boost_count  BIGINT;
  v_my_last_paid_at TIMESTAMPTZ;
BEGIN
  SELECT id, page_config INTO v_podcast_id, v_podcast_cfg
  FROM public.podcasts
  WHERE slug = p_podcast_slug;

  -- Same degrade-gracefully shape as every sibling bundle: an unresolved slug
  -- is never a 404/exception from this function -- get_nomination_page_core
  -- already owns that decision.
  IF v_podcast_id IS NULL THEN
    RETURN jsonb_build_object(
      'boost_enabled', FALSE, 'podcast_id', NULL, 'nominee_profile_id', NULL,
      'boost_count', 0, 'total_amount_cents', 0, 'boosts', '[]'::jsonb,
      'my_amount_cents', 0, 'my_boost_count', 0, 'my_last_paid_at', NULL
    );
  END IF;

  v_boost_enabled := COALESCE((v_podcast_cfg->>'boost_enabled')::boolean, TRUE);

  SELECT id INTO v_nominee_id
  FROM public.profiles
  WHERE slug = p_nominee_slug;

  IF NOT v_boost_enabled OR v_nominee_id IS NULL THEN
    RETURN jsonb_build_object(
      'boost_enabled', v_boost_enabled,
      'podcast_id', v_podcast_id,
      'nominee_profile_id', v_nominee_id,
      'boost_count', 0, 'total_amount_cents', 0, 'boosts', '[]'::jsonb,
      'my_amount_cents', 0, 'my_boost_count', 0, 'my_last_paid_at', NULL
    );
  END IF;

  SELECT COUNT(*)::BIGINT, COALESCE(SUM(amount_cents), 0)::BIGINT
    INTO v_boost_count, v_total_cents
  FROM public.nomination_boosts
  WHERE podcast_id = v_podcast_id
    AND nominee_profile_id = v_nominee_id
    AND status = 'paid';

  -- Same projection boost-history.ts built (id/amount/paid_at/profile_id +
  -- joined display name/avatar), just produced in SQL instead of a route.
  SELECT jsonb_agg(t.row_json ORDER BY t.paid_at DESC)
    INTO v_boosts
  FROM (
    SELECT
      jsonb_build_object(
        'id',           b.id,
        'amount_cents', b.amount_cents,
        'paid_at',      b.paid_at,
        'profile_id',   b.profile_id,
        'display_name', NULLIF(
          TRIM(BOTH ' ' FROM COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')),
          ''
        ),
        'avatar_url',   p.image_url
      ) AS row_json,
      b.paid_at AS paid_at
    FROM public.nomination_boosts b
    LEFT JOIN public.profiles p ON p.id = b.profile_id
    WHERE b.podcast_id = v_podcast_id
      AND b.nominee_profile_id = v_nominee_id
      AND b.status = 'paid'
    ORDER BY b.paid_at DESC
    LIMIT p_limit
  ) t;

  IF p_viewer_profile_id IS NOT NULL THEN
    SELECT COUNT(*)::BIGINT, COALESCE(SUM(amount_cents), 0)::BIGINT, MAX(paid_at)
      INTO v_my_boost_count, v_my_amount_cents, v_my_last_paid_at
    FROM public.nomination_boosts
    WHERE podcast_id = v_podcast_id
      AND nominee_profile_id = v_nominee_id
      AND status = 'paid'
      AND profile_id = p_viewer_profile_id;
  ELSE
    v_my_boost_count := 0;
    v_my_amount_cents := 0;
    v_my_last_paid_at := NULL;
  END IF;

  RETURN jsonb_build_object(
    'boost_enabled', TRUE,
    'podcast_id', v_podcast_id,
    'nominee_profile_id', v_nominee_id,
    'boost_count', v_boost_count,
    'total_amount_cents', v_total_cents,
    'boosts', COALESCE(v_boosts, '[]'::jsonb),
    'my_amount_cents', COALESCE(v_my_amount_cents, 0),
    'my_boost_count', COALESCE(v_my_boost_count, 0),
    'my_last_paid_at', v_my_last_paid_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_boosting(TEXT, TEXT, INTEGER, UUID)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_page_boosting(TEXT, TEXT, INTEGER, UUID) IS
'Slug-addressed, self-gating front door for nomination-page boosts, mirroring
get_nomination_page_pledging. Resolves ids from slugs, checks
podcasts.page_config->>''boost_enabled'' (default TRUE), and only queries
nomination_boosts when boosting is on. Returns the aggregate, a capped
(default 10) paid-boost list for the Boosting tab ordered by paid_at DESC, and
-- when p_viewer_profile_id is given -- that viewer''s own cumulative boost.
Powers THIS page''s SSR seed only; get_nomination_boost_summary (id-addressed,
aggregate-only) stays in place for StepRally/NominateFlow''s live client
fetches -- see the header comment above for why both coexist.';

-- get_nomination_boosted_profile_ids: answers "which of these ALREADY-LOADED
-- signer ids also boosted this nomination" for exactly the page of rows a
-- caller has in hand -- never a separately-capped top-N list to cross-
-- reference. That cross-referencing was the actual bug: the old
-- boostedProfileIds derivation intersected a top-50-by-recency boost list
-- against whatever signatures page happened to be loaded, so a signer whose
-- boost was older than the most recent 50, or who was on page 2+ of the
-- REST-paginated Comments/All tabs (a different code path entirely), silently
-- never got the "Boosted" badge. This function is called with the exact
-- signer ids being rendered, so it is correct regardless of how many total
-- boosts exist or which page loaded.
--
-- Self-gates on boost_enabled the same way get_nomination_page_boosting does,
-- so a show with boosting off never touches nomination_boosts here either --
-- callers (get_nomination_page_sections, the /signatures REST route) do not
-- need to know the flag themselves.
CREATE OR REPLACE FUNCTION public.get_nomination_boosted_profile_ids(
  p_podcast_id         UUID,
  p_nominee_profile_id UUID,
  p_profile_ids        UUID[]
)
RETURNS TABLE (
  profile_id    UUID,
  amount_cents  BIGINT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_boost_enabled BOOLEAN;
BEGIN
  IF p_profile_ids IS NULL OR array_length(p_profile_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE((page_config->>'boost_enabled')::boolean, TRUE)
    INTO v_boost_enabled
  FROM public.podcasts
  WHERE id = p_podcast_id;

  IF NOT COALESCE(v_boost_enabled, TRUE) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT b.profile_id, SUM(b.amount_cents)::BIGINT AS amount_cents
  FROM public.nomination_boosts b
  WHERE b.podcast_id = p_podcast_id
    AND b.nominee_profile_id = p_nominee_profile_id
    AND b.status = 'paid'
    AND b.profile_id = ANY(p_profile_ids)
  GROUP BY b.profile_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_boosted_profile_ids(UUID, UUID, UUID[])
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_boosted_profile_ids(UUID, UUID, UUID[]) IS
'Given a page of already-loaded signer ids, returns which of them have a paid
boost on this (podcast, nominee) and their summed amount_cents. Bounded to
whatever the caller passes -- never a separate capped list to intersect in JS.
Self-gates on podcasts.page_config->>''boost_enabled'' (default TRUE); returns
no rows at all when boosting is off, so callers never need to check the flag
themselves. Used by get_nomination_page_sections (signatures/featured_signatures)
and the /nominations/[xHandle]/signatures REST route (page 2+ of All/Featured/
Comments) to set each row''s boosted/boost_amount_cents.';
