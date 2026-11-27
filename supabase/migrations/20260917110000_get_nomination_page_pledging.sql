-- get_nomination_page_pledging: a slug-addressed, self-gating FRONT DOOR onto
-- the existing get_nomination_pledge_leaderboard -- written to unblock the
-- single-wave gSSP merge WITHOUT touching that function's contract at all.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY A NEW FUNCTION INSTEAD OF CHANGING THE EXISTING ONE
-- ─────────────────────────────────────────────────────────────────────────────
-- get_nomination_pledge_leaderboard (20260812100502) is payment-critical,
-- heavily documented (founder detection over every slot-occupying pledge
-- including anonymous ones, per-backer aggregation with a proven subset
-- invariant, deliberate RAISE instead of a show-wide fallback), and this
-- environment has no way to execute a change to it against real Postgres to
-- verify one (no local Docker/psql, no Supabase access token for a preview
-- branch). Changing its calling contract -- ids-only to slugs, caller-gates to
-- self-gates, RAISE to graceful-empty -- blind was judged not worth the risk
-- (see docs/tech-debt.md, 2026-09-17).
--
-- This function is the alternative: a thin, boring, easily-reasoned-about
-- wrapper that resolves identity, checks the one gate (`pledge_enabled`), and
-- DELEGATES the actual ranking/aggregation to the untouched original via a
-- plain function call. Zero duplication of the ranking logic; the "code
-- duplication" traded in is only the slug->id resolution every sibling bundle
-- already does (core, sections, discovery, viewer) -- a well-worn, low-risk
-- pattern in this file set, not new risk surface.
--
-- SECURITY DEFINER is what makes the delegation work despite
-- get_nomination_pledge_leaderboard being `REVOKE ALL ... FROM anon,
-- authenticated; GRANT ... TO service_role`: a function's owner has implicit
-- EXECUTE on functions it owns regardless of explicit REVOKEs on other roles,
-- and a DEFINER function runs its whole body -- including nested calls -- as
-- that owner. This is the exact same trust chain get_nomination_pledge_leaderboard
-- itself already relies on to call pledge_on_leaderboard (REVOKE'd the same
-- way); nothing new is being trusted here that isn't already trusted today.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY IT ALSO RETURNS podcast_id / nominee_profile_id, NOT JUST THE BOARD
-- ─────────────────────────────────────────────────────────────────────────────
-- resolveBeneficiary() (lib/pledging/beneficiary.ts) has its own multi-tier
-- resolution logic (nomination assignment -> podcast default -> verified
-- global default, S21 eligibility checks) that has NO SQL equivalent to
-- delegate to, and reimplementing ~250 lines of that reasoning in plpgsql
-- blind would be the exact risk this migration exists to avoid, just moved to
-- a different function. So it stays in TypeScript, completely unmodified --
-- but it currently needs `podcast.id` / `resolvedNominee.id` from
-- get_nomination_page_core's full bundle before it can run, which is what
-- pins it (and the pledge board) behind `core`'s full latency in gSSP's
-- current two-wave shape. Returning the resolved ids here lets gSSP chain
-- resolveBeneficiary(supabaseServiceRole, podcast_id, nominee_profile_id) off
-- THIS function's result instead -- a small, cheap (two single-row lookups)
-- resolve that fires in the SAME wave as everything else, rather than off the
-- full core bundle.

CREATE OR REPLACE FUNCTION public.get_nomination_page_pledging(
  p_podcast_slug TEXT,
  p_nominee_slug TEXT,
  p_limit        INTEGER DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id     UUID;
  v_podcast_cfg    JSONB;
  v_pledge_enabled BOOLEAN;
  v_nominee_id     UUID;
  v_board          JSONB;
BEGIN
  SELECT id, page_config INTO v_podcast_id, v_podcast_cfg
  FROM public.podcasts
  WHERE slug = p_podcast_slug;

  -- Same shape as every sibling bundle: an unresolved slug degrades to an
  -- empty/absent result, never a 404 or an exception from THIS function --
  -- get_nomination_page_core already owns the 404 decision.
  IF v_podcast_id IS NULL THEN
    RETURN jsonb_build_object(
      'pledge_enabled', FALSE, 'podcast_id', NULL,
      'nominee_profile_id', NULL, 'board', '[]'::jsonb
    );
  END IF;

  -- Same field, same default, as get_nomination_page_core's v_pledge_enabled
  -- (20260916120000): podcasts.page_config->>'pledge_enabled', COALESCE false.
  v_pledge_enabled := COALESCE((v_podcast_cfg->>'pledge_enabled')::boolean, FALSE);

  SELECT id INTO v_nominee_id
  FROM public.profiles
  WHERE slug = p_nominee_slug;

  IF NOT v_pledge_enabled OR v_nominee_id IS NULL THEN
    RETURN jsonb_build_object(
      'pledge_enabled', v_pledge_enabled,
      'podcast_id', v_podcast_id,
      'nominee_profile_id', v_nominee_id,
      'board', '[]'::jsonb
    );
  END IF;

  -- THE DELEGATION. Every ranking/aggregation/privacy rule lives in this one
  -- call and nowhere else -- see get_nomination_pledge_leaderboard's own
  -- extensive comment (20260812100502) for what it does and why.
  SELECT jsonb_agg(to_jsonb(b))
    INTO v_board
  FROM public.get_nomination_pledge_leaderboard(
    v_podcast_id, v_nominee_id, NULL, p_limit
  ) b;

  RETURN jsonb_build_object(
    'pledge_enabled', TRUE,
    'podcast_id', v_podcast_id,
    'nominee_profile_id', v_nominee_id,
    'board', COALESCE(v_board, '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_pledging(TEXT, TEXT, INTEGER)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_page_pledging(TEXT, TEXT, INTEGER) IS
'Slug-addressed, self-gating front door onto get_nomination_pledge_leaderboard
for the nomination page''s SSR. Resolves podcast_id/nominee_profile_id from
slugs, checks podcasts.page_config->>''pledge_enabled'', and -- only when both
resolve and pledging is on -- delegates to the existing, UNMODIFIED
get_nomination_pledge_leaderboard for the board itself. Never RAISEs; an
unresolved slug or disabled podcast returns an empty board, matching every
sibling nomination-page bundle''s degrade-gracefully shape. Also returns the
resolved ids so the caller can resolve the beneficiary (a separate,
TypeScript-only resolution chain -- see lib/pledging/beneficiary.ts) off this
cheap result instead of off the full get_nomination_page_core bundle.';
