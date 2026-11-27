-- get_public_pledge_activity — publishable pledge activity rows (20260812100602).
--
-- The assertions that matter are the ABSENCES, because a wrong one publishes a
-- person:
--   * an is_public = false pledge must have NO ROW, not an anonymised one;
--   * a (confirmed, failed) pledge must be absent, even though it still counts
--     toward a public total;
--   * every terminal state must be absent.
-- Plus the shape: the TOTAL only, never a breakdown; a null-backer row still
-- lists from its snapshot; and the global and scoped forms agree.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(14);

-- ─── Fixture money ───────────────────────────────────────────────────────────
-- Alice, named, on Lex x @elonmusk.
INSERT INTO public.podcast_pledges
  (id, podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public, created_at)
SELECT
  'cccccccc-cccc-cccc-cccc-000000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
  p.id, 1000, 0, 0, 100, 'confirmed', 'active', TRUE, now() - interval '1 hour'
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

-- Bob, PRIVATE, same nomination. Must produce no row at all.
INSERT INTO public.podcast_pledges
  (id, podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public, created_at)
SELECT
  'cccccccc-cccc-cccc-cccc-000000000002',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
  p.id, 2500, 0, 0, 100, 'confirmed', 'active', FALSE, now() - interval '2 hours'
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

-- Carol, named, but her charge DECLINED. Counts toward a total, must not be named.
INSERT INTO public.podcast_pledges
  (id, podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public, created_at)
SELECT
  'cccccccc-cccc-cccc-cccc-000000000003',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000003',
  p.id, 700, 0, 0, 100, 'confirmed', 'failed', TRUE, now() - interval '3 hours'
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

-- A deleted account: named, no backer_id, a usable customer_name snapshot.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, total_amount_cents, customer_name,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public, created_at)
SELECT
  'cccccccc-cccc-cccc-cccc-000000000004',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  p.id, 300, 'Grace Hopper', 0, 0, 100,
  'confirmed', 'charged', TRUE, now() - interval '4 hours'
FROM public.profiles p WHERE p.x_handle = '@sama';

-- A deleted account whose snapshot is an EMAIL. It must list, but never under
-- the address.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, total_amount_cents, customer_name,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public, created_at)
SELECT
  'cccccccc-cccc-cccc-cccc-000000000005',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  p.id, 400, 'someone@example.com', 0, 0, 100,
  'confirmed', 'charged', TRUE, now() - interval '5 hours'
FROM public.profiles p WHERE p.x_handle = '@sama';

-- A REVOKED pledge and an abandoned draft on another show. Both absent.
INSERT INTO public.podcast_pledges
  (id, podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public, created_at)
SELECT
  'cccccccc-cccc-cccc-cccc-000000000006',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000008',
  p.id, 9900, 0, 0, 100, 'confirmed', 'canceled', TRUE, now() - interval '6 hours'
FROM public.profiles p WHERE p.x_handle = '@tuckercarlson';

INSERT INTO public.podcast_pledges
  (id, podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public, created_at)
SELECT
  'cccccccc-cccc-cccc-cccc-000000000007',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000007',
  p.id, 8000, 0, 0, 100, 'pending', 'none', TRUE, now() - interval '7 hours'
FROM public.profiles p WHERE p.x_handle = '@tuckercarlson';

-- ─── 1. The named row lists, with its own name ───────────────────────────────
SELECT is(
  (SELECT display_name FROM public.get_public_pledge_activity(50)
   WHERE pledge_id = 'cccccccc-cccc-cccc-cccc-000000000001'),
  'Alice Signer',
  'a named backer''s row carries their profile name'
);

-- ─── 2-3. THE PRIVACY ASSERTIONS ─────────────────────────────────────────────
SELECT is(
  (SELECT COUNT(*)::int FROM public.get_public_pledge_activity(50)
   WHERE pledge_id = 'cccccccc-cccc-cccc-cccc-000000000002'),
  0,
  'an is_public = false pledge produces NO ROW, not an anonymised one'
);

SELECT is(
  (SELECT COUNT(*)::int FROM public.get_public_pledge_activity(50)
   WHERE pledge_id = 'cccccccc-cccc-cccc-cccc-000000000003'),
  0,
  'a (confirmed, failed) pledge is absent -- it counts toward a total but names nobody'
);

-- ─── 4-5. Terminal states are absent ─────────────────────────────────────────
SELECT is(
  (SELECT COUNT(*)::int FROM public.get_public_pledge_activity(50)
   WHERE pledge_id = 'cccccccc-cccc-cccc-cccc-000000000006'),
  0,
  'a revoked pledge is absent from the feed'
);

SELECT is(
  (SELECT COUNT(*)::int FROM public.get_public_pledge_activity(50)
   WHERE pledge_id = 'cccccccc-cccc-cccc-cccc-000000000007'),
  0,
  'an abandoned draft is absent from the feed'
);

-- ─── 6-7. A deleted account still lists, from its snapshot, never as an email ─
SELECT is(
  (SELECT display_name FROM public.get_public_pledge_activity(50)
   WHERE pledge_id = 'cccccccc-cccc-cccc-cccc-000000000004'),
  'Grace Hopper',
  'a null-backer row lists from its customer_name snapshot'
);

SELECT is(
  (SELECT display_name FROM public.get_public_pledge_activity(50)
   WHERE pledge_id = 'cccccccc-cccc-cccc-cccc-000000000005'),
  'A backer',
  'an email-shaped snapshot is never published as a name'
);

-- ─── 8. Newest first ─────────────────────────────────────────────────────────
SELECT is(
  (SELECT pledge_id FROM public.get_public_pledge_activity(50) LIMIT 1),
  'cccccccc-cccc-cccc-cccc-000000000001'::uuid,
  'rows come back newest first'
);

-- ─── 9-10. The scoped forms ──────────────────────────────────────────────────
SELECT is(
  (SELECT COUNT(*)::int FROM public.get_public_pledge_activity(
     50, 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
   )),
  3,
  'the podcast-scoped form returns only that show''s publishable rows'
);

SELECT is(
  (SELECT COUNT(*)::int FROM public.get_public_pledge_activity(
     50,
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')
   )),
  1,
  'the nomination-scoped form narrows to one nominee'
);

-- ─── 11. The handle compat arm answers the same question ─────────────────────
SELECT is(
  (SELECT pledge_id FROM public.get_public_pledge_activity(
     50,
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_x_handle => '@elonmusk'
   )),
  'cccccccc-cccc-cccc-cccc-000000000001'::uuid,
  'the x_handle compat arm resolves to the same nomination'
);

-- ─── 12. The row carries the nomination it belongs to ────────────────────────
SELECT is(
  (SELECT ARRAY[podcast_slug, nominee_slug]
   FROM public.get_public_pledge_activity(50)
   WHERE pledge_id = 'cccccccc-cccc-cccc-cccc-000000000001'),
  ARRAY['lex-fridman', (SELECT slug FROM public.profiles WHERE x_handle = '@elonmusk')],
  'a row carries its show slug and its nominee slug, so the feed can link to the nomination'
);

-- ─── 13. THE TOTAL, AND NOTHING BUT ──────────────────────────────────────────
-- D7: no breakdown reaches a public feed. Asserted against the declared RESULT
-- TYPE rather than against a row, so adding an earmark or fee column fails here
-- instead of shipping quietly. (`information_schema.columns` does not describe a
-- set-returning function's output columns; pg_get_function_result does.)
SELECT ok(
  pg_get_function_result(p.oid) LIKE '%total_amount_cents bigint%'
    AND pg_get_function_result(p.oid) NOT LIKE '%earmark%'
    AND pg_get_function_result(p.oid) NOT LIKE '%fee_cents%'
    AND pg_get_function_result(p.oid) NOT LIKE '%recipient_organization%',
  'the result type carries the total and no earmark, fee or beneficiary column'
)
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'get_public_pledge_activity';

-- ─── 14. The limit is clamped ────────────────────────────────────────────────
SELECT is(
  (SELECT COUNT(*)::int FROM public.get_public_pledge_activity(0)),
  1,
  'a limit of 0 is clamped up to 1 rather than returning nothing'
);

SELECT * FROM finish();
ROLLBACK;
