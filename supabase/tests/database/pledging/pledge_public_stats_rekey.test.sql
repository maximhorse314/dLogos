-- get_public_podcast_pledge_stats keyed on nominee_profile_id (20260812100105).
--
-- Two things are under test and both are silent when broken: that the RPC can be
-- narrowed by nominee identity rather than only by handle, and that it counts
-- through pledge_counts_publicly() instead of an inline status filter. A wrong
-- answer here is a wrong money figure on a public page, with no error anywhere.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(10);

-- The fixtures already hold two (confirmed, 'expired') pledges on this podcast
-- for 5000 and 2500 cents. An expired conditional leg is outside
-- pledge_counts_publicly(), so those must NOT be counted, which is what makes the
-- podcast-wide assertion below meaningful.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
  p.id, 1000, 0, 0, 100, 'confirmed', 'active'
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
   send_now_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000005',
  p.id, 2000, 0, 0, 100, 'confirmed', 'active'
FROM public.profiles p WHERE p.x_handle = '@sama';

-- Podcast-level pledge: no nominee at all.
INSERT INTO public.podcast_pledges
  (podcast_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 4000, 0, 0, 100, 'confirmed', 'charged');

-- An abandoned draft, which must never appear in a public total.
INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  p.id, 8000, 0, 0, 100, 'pending', 'none'
FROM public.profiles p WHERE p.x_handle = '@elonmusk';

-- ─── 1-2. Narrowed by nominee identity ───────────────────────────────────────
SELECT is(
  (SELECT total_amount_cents
   FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')
   )),
  1000::bigint,
  'nominee-keyed stats return only that nominee''s counting pledges'
);

SELECT is(
  (SELECT pledge_count
   FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')
   )),
  1::bigint,
  'the nominee''s pending draft and expired-leg fixture row are not counted'
);

-- ─── 3. The handle parameter still answers, for existing callers ─────────────
-- pages/api/v2/podcasts/[id]/pledge-stats.ts passes { p_podcast_id, p_x_handle }
-- and must keep working across the rekey.
SELECT is(
  (SELECT total_amount_cents
   FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     p_x_handle => '@elonmusk'
   )),
  1000::bigint,
  'p_x_handle resolves through profiles to the same answer'
);

-- ─── 4-5. Podcast-wide, and the predicate is genuinely wired ────────────────
-- 1000 + 2000 + 4000. If this came back 14500 the two (confirmed, 'expired')
-- fixture rows would be leaking in, i.e. the RPC would still be filtering on
-- status = 'confirmed' rather than calling pledge_counts_publicly() -- which is
-- exactly the bug this assertion exists to catch, since both rows ARE confirmed.
SELECT is(
  (SELECT total_amount_cents
   FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
   )),
  7000::bigint,
  'podcast-wide stats sum every counting pledge and exclude expired + draft rows'
);

SELECT is(
  (SELECT unique_backers
   FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
   )),
  2::bigint,
  'unique_backers ignores the backer-less podcast-level pledge'
);

-- ─── 6. An unknown nominee is zero, not the podcast-wide total ──────────────
-- The dangerous failure would be a NULL-ish filter collapsing to "no filter",
-- which shows one nominee's page the whole show's money.
SELECT is(
  (SELECT total_amount_cents
   FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
     '00000000-0000-4000-8000-0000000009ff'
   )),
  0::bigint,
  'a nominee with no pledges reads 0, never the podcast-wide total'
);

-- ─── 7-10. private_backer_count (20260812100504, C1 residual) ────────────────
-- WHY THIS COLUMN EXISTS. The section says "N more backers are not shown by choice", and it
-- used to compute N as `unique_backers - <leaderboard rows>`. Those two come from DIFFERENT
-- predicates: `pledge_counts_publicly` admits `(confirmed, failed)` and `pledge_on_leaderboard`
-- does not, and the board lists each null-backer pledge separately. So the difference contained
-- named backers whose charge declined -- reported to fans as people who chose privacy -- and
-- deleted accounts, which skewed it the other way.
--
-- The fixture below is the reviewer's: 8 named backers whose pledges are live, 2 who chose
-- privacy, and 1 named backer whose charge DECLINED. Old answer 3, true answer 2.
-- `profiles_contact_not_null` requires an email or an x_handle, so these carry one.
INSERT INTO public.profiles (id, first_name, last_name, username, email)
SELECT
  ('eeeeeeee-0000-0000-0000-00000000000' || i)::uuid,
  'Backer', i::text, 'backer' || i, 'backer' || i || '@test.dlogos'
FROM generate_series(1, 9) AS i;

INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, is_public)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
  'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
  ('eeeeeeee-0000-0000-0000-00000000000' || i)::uuid,
  1000 * i, 0, 0, 100, 'confirmed', 'active', TRUE
FROM generate_series(1, 8) AS i;

INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, is_public)
VALUES
  -- two who chose privacy
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000004','aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 500,0,0,100,'confirmed','active', FALSE),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000004','aaaaaaaa-aaaa-aaaa-aaaa-000000000002', 600,0,0,100,'confirmed','active', FALSE),
  -- one NAMED backer whose charge declined: counts publicly, off the board, chose nothing
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000004','eeeeeeee-0000-0000-0000-000000000009',9000,0,0,100,'confirmed','failed', TRUE);

SELECT is(
  (SELECT private_backer_count FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000004')),
  2::bigint,
  'private_backer_count is the two backers who chose not to be named'
);

SELECT is(
  (SELECT unique_backers FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000004')),
  11::bigint,
  'unique_backers counts all eleven, including the declined charge'
);

-- The heart of it: the OLD formula and the true figure disagree on this fixture, so a surface
-- that went back to subtracting would be caught here rather than by a fan reading it.
SELECT isnt(
  (SELECT private_backer_count FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000004')),
  (SELECT unique_backers - (SELECT COUNT(*) FROM public.get_nomination_pledge_leaderboard(
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000004', NULL, 50))
   FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000004')),
  'the measured privacy count differs from unique_backers minus the board size'
);

-- And a declined NAMED charge must not move it at all.
SELECT is(
  (SELECT private_backer_count FROM public.get_public_podcast_pledge_stats(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001')),
  0::bigint,
  'a nomination whose backers are all named reports nobody as having chosen privacy'
);

SELECT * FROM finish();
ROLLBACK;
