-- ============================================================================
-- Pledging P0: remove the dead / dangerous first-generation pledge surface.
--
-- Four defects, one file, because they are one thing: the 20260407000001
-- "causes" generation of pledging was superseded by the split/organization
-- generation in 20260407000002 and never fully removed. What is left is a
-- second way to write a pledge that bypasses every guard the current flow has.
--
--   S1  pledge_causes -- a seeded lookup table with a mutable running total
--       (total_raised_cents) that nothing reconciles and nothing audits. A
--       money figure that no ledger backs is worse than no figure.
--   S2  create_podcast_pledge / confirm_podcast_pledge -- SECURITY DEFINER
--       RPCs, and create_podcast_pledge is granted to `authenticated`. They
--       write podcast_pledges directly, know nothing about total_amount_cents,
--       fee_cents, consent, the beneficiary, or the kill-switches, and
--       confirm_podcast_pledge flips a pledge to 'confirmed' from a Stripe
--       session id alone. Any signed-in caller could mint a pledge row.
--   S3  podcast_pledges.amount_cents -- a legacy duplicate of
--       total_amount_cents. Two columns for one amount is how a public total
--       and a receipt end up disagreeing.
--   S4  get_recent_pledges / get_podcast_pledge_stats -- both still read
--       amount_cents (so both would read 0 once every writer moved to
--       total_amount_cents), and both are granted to anon + authenticated
--       despite podcast_pledges having RLS on and anon/authenticated revoked
--       since 20260407000003. SECURITY-INVOKER + no grant they can use is the
--       posture; going forward they are service-role only, like every other
--       pledge function.
--
-- ORDER IS DELIBERATE: the functions that read `amount_cents` are recreated,
-- and the functions that read `pledge_causes` / `causes` are dropped, BEFORE
-- the table and columns go. Postgres does not dependency-track string function
-- bodies, so this does not change whether the DDL succeeds -- it keeps the file
-- correct at every line rather than only at the end.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. S2 -- drop the legacy write RPCs, every overload.
--    Iterating pg_proc rather than naming one signature: the brief calls for
--    all overloads, and a stale overload left behind is still a live write
--    path granted to `authenticated`.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_signature TEXT;
BEGIN
  FOR v_signature IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('create_podcast_pledge', 'confirm_podcast_pledge')
  LOOP
    RAISE NOTICE 'dropping legacy pledge RPC %', v_signature;
    EXECUTE format('DROP FUNCTION %s;', v_signature);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 2. S4 + S3 -- get_recent_pledges: no causes, real amount column, no public
--    grant.
--
--    The per-row money field is named `total_amount_cents` (not the old
--    `amount_cents`) because it now reads that column, and a JSON key that
--    names a different column than it reads is the exact confusion S3 is
--    about. Safe to rename: this RPC has no caller in the repo (the recent
--    pledges route calls get_recent_pledge_totals instead).
--
--    Still filters `status = 'confirmed'` rather than the new
--    pledge_counts_publicly() predicate -- that function is created in the
--    next migration, and moving this RPC onto it belongs with the P4 surface
--    work that decides whether this RPC survives at all.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_recent_pledges(INTEGER);

CREATE FUNCTION public.get_recent_pledges(
    p_limit INTEGER DEFAULT 10
)
RETURNS JSON
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_rows JSON;
    v_totals JSON;
BEGIN
    SELECT json_agg(r) INTO v_rows
    FROM (
        SELECT
            CASE WHEN pp.is_public AND pp.customer_name IS NOT NULL
                THEN pp.customer_name
                ELSE 'Anonymous'
            END AS display_name,
            CASE WHEN pp.is_public AND pp.customer_name IS NOT NULL
                THEN CONCAT(
                    LEFT(split_part(pp.customer_name, ' ', 1), 1),
                    LEFT(COALESCE(split_part(pp.customer_name, ' ', 2), ''), 1)
                )
                ELSE '?'
            END AS initials,
            pp.total_amount_cents,
            pp.created_at
        FROM public.podcast_pledges pp
        WHERE pp.status = 'confirmed'
        ORDER BY pp.created_at DESC
        LIMIT p_limit
    ) r;

    SELECT json_build_object(
        'total_fans', COUNT(DISTINCT backer_id),
        'total_amount_cents', COALESCE(SUM(total_amount_cents), 0)
    ) INTO v_totals
    FROM public.podcast_pledges
    WHERE status = 'confirmed';

    RETURN json_build_object(
        'pledges', COALESCE(v_rows, '[]'::json),
        'totals', v_totals
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_recent_pledges(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_recent_pledges(INTEGER) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. S4 + S3 -- get_podcast_pledge_stats: reads total_amount_cents, never
--    amount_cents. The SIGNATURE AND RETURN SHAPE ARE UNCHANGED ON PURPOSE:
--    it has a live service-role caller in
--    pages/api/v2/product/nominations/[slug]/[handle]/index.ts, which calls it
--    with { p_podcast_id, p_x_handle } and reads total_amount_cents.
--
--    Left SECURITY INVOKER (as it was). service_role bypasses RLS and holds
--    SELECT on podcast_pledges, so the caller keeps working without this
--    function being handed definer rights it does not need.
--
--    Not rekeyed onto nominee_profile_id here; the public-facing stats RPC is
--    rekeyed in 20260812100105 and this one is the internal snapshot reader.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_podcast_pledge_stats(UUID, TEXT);

CREATE FUNCTION public.get_podcast_pledge_stats(
    p_podcast_id UUID,
    p_x_handle TEXT DEFAULT NULL
)
RETURNS TABLE (
    total_amount_cents BIGINT,
    pledge_count BIGINT,
    unique_backers BIGINT
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        COALESCE(SUM(pp.total_amount_cents), 0)::BIGINT AS total_amount_cents,
        COUNT(*)::BIGINT AS pledge_count,
        COUNT(DISTINCT pp.backer_id)::BIGINT AS unique_backers
    FROM public.podcast_pledges pp
    WHERE pp.podcast_id = p_podcast_id
      AND pp.status = 'confirmed'
      AND (p_x_handle IS NULL OR pp.x_handle = p_x_handle);
$$;

REVOKE ALL ON FUNCTION public.get_podcast_pledge_stats(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_podcast_pledge_stats(UUID, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. S1 -- drop pledge_causes.
--    No CASCADE, deliberately: nothing in supabase/ or in the app references
--    this table once the two RPCs above are gone (verified by grep), so a
--    dependency error here would be news worth failing the deploy for rather
--    than something to silently drop along with it.
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS public.pledge_causes;

-- ----------------------------------------------------------------------------
-- 5. S1 + S3 -- drop the two dead columns.
--    podcast_pledges.causes was only ever read by confirm_podcast_pledge and
--    get_recent_pledges, both handled above. amount_cents is the legacy
--    duplicate; total_amount_cents has been NOT NULL and backfilled since
--    20260407000002.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP COLUMN IF EXISTS causes,
  DROP COLUMN IF EXISTS amount_cents;
