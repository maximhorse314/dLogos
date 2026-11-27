-- tg_sync_pledge_nominee_profile + tg_sync_boost_nominee_profile triggers:
-- fixture integrity, podcast-level pledge (both NULL), handle-only pledge,
-- FK-only pledge, boost handle-only links/creates, boost normalization,
-- boost mismatch throws, CHECK constraint exists for boosts.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

-- ─── 1. Fixture integrity — pledges all linked ───────────────────────────────
-- After the migration backfill, every pledge row with x_handle set must have
-- nominee_profile_id. (Podcast-level pledges with both NULL are fine.)
SELECT is(
  (SELECT count(*)::int
   FROM public.podcast_pledges
   WHERE x_handle IS NOT NULL AND nominee_profile_id IS NULL),
  0,
  'every fixture pledge with a guest handle got nominee_profile_id from backfill'
);

-- NOTE: the legacy `amount_cents` column was dropped in 20260812100102 (it
-- duplicated total_amount_cents), so the inserts below no longer set it.

-- ─── 2. Podcast-level pledge (both NULL) ─────────────────────────────────────
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, backer_id, total_amount_cents,
        send_now_amount_cents, split_now_percent, split_later_percent, currency, status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        1000, 1000, 100, 0, 'usd', 'pending') $$,
  'podcast-level pledge (x_handle and nominee_profile_id both NULL) inserts without error'
);

-- ─── 3. Handle-only pledge → auto-creates reserved profile ──────────────────
-- Distinct nominee from #2 (which had none), so podcast_pledges_pending_draft_key
-- does not see these two pending rows as the same draft.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, x_handle, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent, currency, status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
   '@BrandNewPledgeGuy', 1000, 1000, 100, 0, 'usd', 'pending');

SELECT is(
  (SELECT p.profile_type::text
   FROM public.podcast_pledges pp
   JOIN public.profiles p ON pp.nominee_profile_id = p.id
   WHERE pp.x_handle = '@brandnewpledgeguy'),
  'reserved',
  'pledge handle-only insert auto-created a reserved nominee profile'
);

-- ─── 4. FK-only pledge → x_handle derived from profile ──────────────────────
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent, currency, status)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
  p.id,
  1500, 1500, 100, 0, 'usd', 'pending'
FROM public.profiles p WHERE p.x_handle = '@sama';

SELECT is(
  (SELECT pp.x_handle
   FROM public.podcast_pledges pp
   JOIN public.profiles p ON pp.nominee_profile_id = p.id
   WHERE p.x_handle = '@sama' AND pp.total_amount_cents = 1500),
  '@sama',
  'FK-only pledge insert derives x_handle from the profile'
);

-- ─── 5. Boost handle-only → links/creates profile ────────────────────────────
INSERT INTO public.nomination_boosts
  (podcast_id, x_handle, amount_cents, currency, status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk', 500, 'usd', 'pending');

SELECT is(
  (SELECT p.x_handle
   FROM public.nomination_boosts nb
   JOIN public.profiles p ON nb.nominee_profile_id = p.id
   WHERE nb.x_handle = '@elonmusk' AND nb.amount_cents = 500),
  '@elonmusk',
  'boost handle-only insert links to the existing elonmusk profile'
);

-- ─── 6. Boost normalization — bare mixed-case input → canonical ───────────────
INSERT INTO public.nomination_boosts
  (podcast_id, x_handle, amount_cents, currency, status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@SamaUPPERCASE', 600, 'usd', 'pending');

SELECT is(
  (SELECT x_handle FROM public.nomination_boosts WHERE amount_cents = 600),
  '@samauppercase',
  'boost trigger normalizes mixed-case handle to @lowercase'
);

-- ─── 7. Boost mismatch — x_handle disagrees with nominee_profile_id → P0001 ──
SELECT throws_ok(
  $$ INSERT INTO public.nomination_boosts
       (podcast_id, x_handle, nominee_profile_id, amount_cents, currency, status)
     SELECT
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       '@elonmusk',
       p.id,
       700, 'usd', 'pending'
     FROM public.profiles p WHERE p.x_handle = '@sama' $$,
  'P0001',
  NULL,
  'boost trigger rejects x_handle/nominee_profile_id mismatch with P0001'
);

-- ─── 8. CHECK constraint exists on nomination_boosts ─────────────────────────
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'nomination_boosts'
      AND c.contype = 'c'
      AND c.conname = 'nomination_boosts_x_handle_canonical'
  ),
  'nomination_boosts has the x_handle canonical CHECK constraint'
);

SELECT * FROM finish();
ROLLBACK;
