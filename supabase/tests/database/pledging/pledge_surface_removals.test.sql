-- The first-generation pledge surface is gone, and the stats RPCs are no longer
-- reachable from the browser (20260812100102, 20260812100105 -- S1/S2/S3/S4).
--
-- Every assertion here is about absence, which is the hardest thing to notice
-- going wrong: a resurrected overload or a re-granted EXECUTE looks like
-- nothing at all on every screen in the app.
BEGIN;

SELECT plan(11);

-- ─── 1. S1 -- pledge_causes is gone ──────────────────────────────────────────
-- It carried a mutable total_raised_cents that no ledger backed.
SELECT ok(
  to_regclass('public.pledge_causes') IS NULL,
  'pledge_causes table is gone'
);

-- ─── 2-3. S2 -- the legacy write RPCs are gone, every overload ───────────────
-- create_podcast_pledge was granted to `authenticated`, so any signed-in caller
-- could mint a pledge row that knew nothing about consent, fees or the
-- kill-switches.
SELECT is(
  (SELECT count(*)::int
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'create_podcast_pledge'),
  0,
  'no create_podcast_pledge overload survives'
);

SELECT is(
  (SELECT count(*)::int
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'confirm_podcast_pledge'),
  0,
  'no confirm_podcast_pledge overload survives'
);

-- ─── 4-5. S1 + S3 -- the two dead columns are gone ───────────────────────────
-- amount_cents was a duplicate of total_amount_cents; two columns for one
-- amount is how a public total and a receipt end up disagreeing.
SELECT hasnt_column(
  'public', 'podcast_pledges', 'causes',
  'podcast_pledges.causes is gone'
);

SELECT hasnt_column(
  'public', 'podcast_pledges', 'amount_cents',
  'podcast_pledges.amount_cents is gone'
);

-- ─── 6-8. S4 -- the stats RPCs are service-role only ─────────────────────────
-- podcast_pledges has had RLS on and anon/authenticated revoked since
-- 20260407000003; these functions were the remaining way around that.
SELECT ok(
  NOT has_function_privilege('anon', 'public.get_recent_pledges(integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.get_recent_pledges(integer)', 'EXECUTE'),
  'neither anon nor authenticated may execute get_recent_pledges'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.get_podcast_pledge_stats(uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.get_podcast_pledge_stats(uuid, text)', 'EXECUTE'),
  'neither anon nor authenticated may execute get_podcast_pledge_stats'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.get_public_podcast_pledge_stats(uuid, uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.get_public_podcast_pledge_stats(uuid, uuid, text)', 'EXECUTE'),
  'neither anon nor authenticated may execute get_public_podcast_pledge_stats'
);

-- ─── 9. ...but service_role still can ────────────────────────────────────────
-- Revoking from the browser roles is only correct if the real callers keep
-- working; get_podcast_pledge_stats in particular is called by the product-api
-- nomination snapshot.
SELECT ok(
  has_function_privilege('service_role', 'public.get_recent_pledges(integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.get_podcast_pledge_stats(uuid, text)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.get_public_podcast_pledge_stats(uuid, uuid, text)', 'EXECUTE'),
  'service_role may execute all three pledge stats functions'
);

-- ─── 10-11. P1 -- the stats RPC was rekeyed, not overloaded ──────────────────
-- Leaving the old 2-arg version in place would let a caller keep asking a
-- handle-keyed question that cannot answer for an X-less nominee.
SELECT is(
  (SELECT count(*)::int
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'get_public_podcast_pledge_stats'),
  1,
  'exactly one get_public_podcast_pledge_stats exists (the old 2-arg one is gone)'
);

SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'get_public_podcast_pledge_stats'),
  -- pg_get_function_identity_arguments includes parameter NAMES when the
  -- function declares them (first live run on the preview branch proved it).
  'p_podcast_id uuid, p_nominee_profile_id uuid, p_x_handle text',
  'get_public_podcast_pledge_stats is keyed (podcast, nominee_profile_id, x_handle)'
);

SELECT * FROM finish();
ROLLBACK;
