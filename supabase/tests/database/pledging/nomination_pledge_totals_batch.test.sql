-- get_nomination_pledge_totals — the batch per-nomination total (20260812100601).
--
-- What is under test is the set of things that are SILENT when broken, because
-- this function feeds a money chip on discovery cards:
--   * it counts through pledge_counts_publicly(), not an inline status list, so
--     a revoked or expired pledge never inflates a card;
--   * it does NOT use pledge_on_leaderboard(), so a PRIVATE backer's money is
--     still counted (a total is money, not a name) and a curable declined charge
--     still counts (P4-R2);
--   * a nomination with no countable pledge produces NO ROW at all, which is the
--     structural half of P6a's "hidden at zero" rule -- there is no zero for a
--     renderer to leak;
--   * backer_count agrees with get_public_podcast_pledge_stats.unique_backers,
--     so a card and the nomination page behind it cannot state different counts;
--   * with neither argument it refuses by returning nothing, rather than
--     scanning every pledge on the platform.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(15);

-- ─── Fixture money ───────────────────────────────────────────────────────────
-- The seed already holds two (confirmed, 'expired') pledges on Lex for 5000 and
-- 2500 cents. An expired conditional leg is outside pledge_counts_publicly(), so
-- every assertion below is meaningful only because those must not appear.

-- Lex x @elonmusk: two countable pledges from two different backers, one of them
-- PRIVATE. 1000 + 2500 = 3500 across 2 backers.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
  p.id, 1000, 0, 0, 100, 'confirmed', 'active', TRUE
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
  p.id, 2500, 0, 0, 100, 'confirmed', 'active', FALSE
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

-- Lex x @sama: one countable pledge whose charge DECLINED. (confirmed, failed)
-- is inside pledge_counts_publicly and outside pledge_on_leaderboard, so this
-- row is the one that tells the two predicates apart.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, is_public)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000005',
  p.id, 700, 0, 0, 100, 'confirmed', 'failed', TRUE
FROM public.profiles p WHERE p.x_handle = '@sama';

-- Lex, podcast-level: no nominee at all. Real money on the show, matched by no
-- discovery card, and it must still reach the show-level aggregate.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000003', 4000, 0, 0, 100, 'confirmed', 'charged');

-- All-In x @tuckercarlson: a REVOKED pledge and an abandoned draft. Neither
-- counts, so this nomination must produce no row whatsoever.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000008',
  p.id, 9900, 0, 0, 100, 'confirmed', 'canceled'
FROM public.profiles p WHERE p.x_handle = '@tuckercarlson';

INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000007',
  p.id, 8000, 0, 0, 100, 'pending', 'none'
FROM public.profiles p WHERE p.x_handle = '@tuckercarlson';

-- Tim Ferriss x @elonmusk: the same PERSON, a different show. Proves the
-- nominee-only filter reaches across shows for the speaker page's aggregate.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000004',
  p.id, 600, 0, 0, 100, 'confirmed', 'active'
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

-- ─── 1-2. The per-nomination total, and the private backer inside it ─────────
SELECT is(
  (SELECT total_amount_cents
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )
   WHERE nominee_profile_id = (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  3500::bigint,
  'a nomination total sums every countable pledge, including a private backer''s'
);

SELECT is(
  (SELECT backer_count
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )
   WHERE nominee_profile_id = (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  2::bigint,
  'backer_count counts distinct backers, the private one among them'
);

-- ─── 3. The declined charge still counts (P4-R2, and the predicate split) ────
SELECT is(
  (SELECT total_amount_cents
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )
   WHERE nominee_profile_id = (SELECT id FROM public.profiles WHERE x_handle = '@sama')),
  700::bigint,
  'a (confirmed, failed) pledge counts toward a total -- this is pledge_counts_publicly, not pledge_on_leaderboard'
);

-- ─── 4. Agreement with the nomination page's own stats RPC ───────────────────
-- The chip and the Pledges section state the same two numbers about the same
-- nomination. If these two ever diverge, a fan clicking a card watches the
-- backer count change.
SELECT is(
  (SELECT ARRAY[total_amount_cents, backer_count]
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )
   WHERE nominee_profile_id = (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  (SELECT ARRAY[total_amount_cents, unique_backers]
   FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')
   )),
  'the batch read and get_public_podcast_pledge_stats agree on total and backer count'
);

-- ─── 5-6. Hidden at zero is STRUCTURAL: no row, not a zero ───────────────────
SELECT is(
  (SELECT COUNT(*)::int
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000002']::uuid[]
   )),
  0,
  'a nomination whose only pledges are revoked or draft produces NO ROW at all'
);

SELECT is(
  (SELECT COUNT(*)::int
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-999999999999']::uuid[]
   )),
  0,
  'a podcast with no pledges at all produces no row -- there is no zero to render'
);

-- ─── 7. The expired fixture rows are excluded ────────────────────────────────
-- @naval's only money on Lex is the seed's (confirmed, 'expired') pair.
SELECT is(
  (SELECT COUNT(*)::int
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )
   WHERE nominee_profile_id = (SELECT id FROM public.profiles WHERE x_handle = '@naval')),
  0,
  'an expired conditional leg is not a countable pledge'
);

-- ─── 8. The podcast-level (NULL nominee) group is returned, not dropped ──────
SELECT is(
  (SELECT total_amount_cents
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )
   WHERE nominee_profile_id IS NULL),
  4000::bigint,
  'a podcast-level pledge is returned under a NULL nominee so the show aggregate can include it'
);

-- ─── 9. The show-level aggregate a caller derives from these rows ────────────
SELECT is(
  (SELECT SUM(total_amount_cents)::bigint
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )),
  8200::bigint,
  'summing the rows for one show gives the show-level total (3500 + 700 + 4000)'
);

-- ─── 10-11. The nominee-only filter reaches across shows ─────────────────────
SELECT is(
  (SELECT COUNT(*)::int
   FROM public.get_nomination_pledge_totals(
     p_nominee_profile_ids => ARRAY[(SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')]
   )),
  2,
  'a nominee-only call returns that person''s nominations on every show'
);

SELECT is(
  (SELECT SUM(total_amount_cents)::bigint
   FROM public.get_nomination_pledge_totals(
     p_nominee_profile_ids => ARRAY[(SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')]
   )),
  4100::bigint,
  'the speaker-level aggregate is the sum across shows (3500 + 600)'
);

-- ─── 12. Both filters intersect ──────────────────────────────────────────────
SELECT is(
  (SELECT SUM(total_amount_cents)::bigint
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000003']::uuid[],
     ARRAY[(SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')]
   )),
  600::bigint,
  'supplying both arguments intersects them rather than unioning them'
);

-- ─── 13. Neither argument refuses, rather than scanning the platform ─────────
SELECT is(
  (SELECT COUNT(*)::int FROM public.get_nomination_pledge_totals()),
  0,
  'with neither filter the function returns nothing instead of every pledge that exists'
);

-- ─── 14-15. The nominee slug rides along, so a slug-keyed grid can index ─────
-- The discovery loaders key their cards `${podcast_id}:${slug || x_handle}` and
-- never hold a nominee profile id, so a total that could only be found by id
-- would be unreachable from the surface that needs it.
SELECT is(
  (SELECT nominee_slug
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )
   WHERE nominee_profile_id = (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  (SELECT slug FROM public.profiles WHERE x_handle = '@elonmusk'),
  'a nominee-keyed row carries that nominee''s canonical profiles.slug'
);

SELECT is(
  (SELECT nominee_slug
   FROM public.get_nomination_pledge_totals(
     ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000001']::uuid[]
   )
   WHERE nominee_profile_id IS NULL),
  NULL,
  'the podcast-level group carries no slug, because it belongs to no nominee'
);

SELECT * FROM finish();
ROLLBACK;
