-- get_nomination_pledge_leaderboard + get_recent_public_pledges (20260812100502).
--
-- S4. `pledge_on_leaderboard` shipped in 20260812100103 with grants, a pgTAP
-- suite and ZERO callers; these two functions are the callers it was written
-- for, and the assertions below are the ones that distinguish a leaderboard from
-- a total:
--
--   * a (confirmed, failed) pledge COUNTS toward the money and does NOT name its
--     backer, because naming someone under a charge that did not go through is a
--     claim about them we cannot stand behind;
--   * an is_public = false pledge is EXCLUDED, not masked to "Anonymous" -- the
--     amount and the timestamp are disclosure too;
--   * a null backer_id (ON DELETE SET NULL) still lists, from the customer_name
--     snapshot, because the pledge outlives the account;
--   * ties go to the EARLIER pledge -- you do not displace someone by matching
--     them (round 8's tested potLogic.ts::insertPledge);
--   * the founder is computed over EVERY slot-occupying pledge, so an unnamed
--     first backer leaves NOBODY crowned rather than promoting the second
--     arrival to "first backer".
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(14);

-- ─── Board fixture ───────────────────────────────────────────────────────────
-- Lex x Elon: Carol 9000 (top, and her profile has no first/last so the
-- username fallback is exercised), Alice 5000 at T+2, Bob 5000 at T+3 (the tie),
-- Dan 20000 but (confirmed, failed) so off the board, one orphan with a usable
-- snapshot, one orphan whose snapshot is an email address.
UPDATE public.profiles SET first_name = NULL, last_name = NULL, username = 'carolonly'
WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000003';

INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, is_public,
   customer_name, created_at)
VALUES
  ('cccccccc-cccc-cccc-cccc-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001','aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 5000,0,0,100,'confirmed','active',  TRUE, 'Alice Signer',        '2026-01-02T00:00:00Z'),
  ('cccccccc-cccc-cccc-cccc-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001','aaaaaaaa-aaaa-aaaa-aaaa-000000000002', 5000,0,0,100,'confirmed','charged', TRUE, 'Bob Signer',          '2026-01-03T00:00:00Z'),
  ('cccccccc-cccc-cccc-cccc-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001','aaaaaaaa-aaaa-aaaa-aaaa-000000000003', 9000,0,0,100,'confirmed','active',  TRUE, 'carol@test.dlogos',   '2026-01-04T00:00:00Z'),
  ('cccccccc-cccc-cccc-cccc-000000000004','aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001','aaaaaaaa-aaaa-aaaa-aaaa-000000000004',20000,0,0,100,'confirmed','failed',  TRUE, 'Dan Signer',          '2026-01-05T00:00:00Z'),
  ('cccccccc-cccc-cccc-cccc-000000000005','aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,                                  1500,0,0,100,'confirmed','active',  TRUE, 'Orphan Snapshot',     '2026-01-06T00:00:00Z'),
  ('cccccccc-cccc-cccc-cccc-000000000006','aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,                                  1200,0,0,100,'confirmed','active',  TRUE, 'noreply@test.dlogos', '2026-01-07T00:00:00Z'),
  -- a different nominee on the same show, larger than everything: must never appear
  ('cccccccc-cccc-cccc-cccc-000000000007','aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000002','aaaaaaaa-aaaa-aaaa-aaaa-000000000005',99999,0,0,100,'confirmed','active',  TRUE, 'Eve Signer',          '2026-01-01T00:00:00Z');

-- ─── 1. The function exists with the S4 signature ────────────────────────────
SELECT has_function(
  'public',
  'get_nomination_pledge_leaderboard',
  ARRAY['uuid','uuid','text','integer'],
  'get_nomination_pledge_leaderboard(uuid, uuid, text, integer) exists'
);

-- ─── 2. It CALLS pledge_on_leaderboard ───────────────────────────────────────
-- The predicate's own comment forbids re-implementing it as a status filter, and
-- it is the only definition that excludes (confirmed, failed).
SELECT ok(
  (SELECT p.prosrc LIKE '%pledge_on_leaderboard%'
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'get_nomination_pledge_leaderboard'),
  'the leaderboard RPC calls pledge_on_leaderboard rather than filtering on status itself'
);

-- ─── 3. Only this nominee's board-eligible pledges are listed ────────────────
SELECT is(
  (SELECT COUNT(*)::int FROM public.get_nomination_pledge_leaderboard(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)),
  5,
  'five board rows: Carol, Alice, Bob and the two orphans (Dan and the other nominee excluded)'
);

-- ─── 4. Amount descending, and the username fallback ────────────────────────
-- profiles has NO `name` column (g140/g131): first + last compose, username is
-- the fallback, and a nameless profile must not fall through to the generic
-- label while it has a username.
SELECT is(
  (SELECT display_name FROM public.get_nomination_pledge_leaderboard(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)
   WHERE rank = 1),
  'carolonly',
  'rank 1 is the largest amount, named by the username fallback when first/last are empty'
);

-- ─── 5. Ties go to the earlier pledge ───────────────────────────────────────
SELECT results_eq(
  $$ SELECT rank, display_name FROM public.get_nomination_pledge_leaderboard(
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)
     WHERE display_name IN ('Alice Signer','Bob Signer') ORDER BY rank $$,
  $$ VALUES (2, 'Alice Signer'), (3, 'Bob Signer') $$,
  'two equal amounts rank by time: the earlier pledge is not displaced by a match'
);

-- ─── 6. A (confirmed, failed) pledge does not name its backer ───────────────
SELECT is_empty(
  $$ SELECT 1 FROM public.get_nomination_pledge_leaderboard(
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)
     WHERE display_name = 'Dan Signer' $$,
  'a (confirmed, failed) pledge is off the leaderboard'
);

-- ─── 7. ...while still counting toward the total ────────────────────────────
-- This is the pair that makes the two predicates worth having separately. If
-- this ever fails, the distinction has collapsed and test 6 is measuring nothing.
SELECT ok(
  public.pledge_counts_publicly('confirmed','failed')
    AND NOT public.pledge_on_leaderboard('confirmed','failed', TRUE),
  'the same declined pledge counts toward the public total and not toward the board'
);

-- ─── 8. A deleted account still lists from its snapshot ─────────────────────
SELECT is(
  (SELECT backer_id FROM public.get_nomination_pledge_leaderboard(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)
   WHERE display_name = 'Orphan Snapshot'),
  NULL::uuid,
  'a pledge whose backer was deleted still lists, from the customer_name snapshot'
);

-- ─── 9. An email-shaped snapshot is never published ─────────────────────────
-- customer_name is populated from the Stripe customer and has carried an address
-- before now. Publishing one would leak contact detail the backer never chose to
-- show, so it falls through to the generic label.
SELECT is_empty(
  $$ SELECT 1 FROM public.get_nomination_pledge_leaderboard(
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)
     WHERE display_name LIKE '%@%' $$,
  'no email address reaches display_name'
);

-- ─── 10. Exactly one founder, the earliest COUNTED pledge ───────────────────
SELECT results_eq(
  $$ SELECT display_name FROM public.get_nomination_pledge_leaderboard(
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)
     WHERE is_founder $$,
  $$ VALUES ('Alice Signer'::text) $$,
  'exactly one founder, and it is the earliest pledge that counts'
);

-- ─── 11. An unnamed first backer crowns NOBODY ──────────────────────────────
-- All-In x Elon: Dan pledges first but privately, Alice second and publicly.
-- Promoting Alice to "first backer" would be false, so is_founder is empty.
INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, is_public, created_at)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002','aaaaaaaa-aaaa-aaaa-aaaa-100000000001','aaaaaaaa-aaaa-aaaa-aaaa-000000000004', 100,0,0,100,'confirmed','active', FALSE,'2025-01-01T00:00:00Z'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002','aaaaaaaa-aaaa-aaaa-aaaa-100000000001','aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 200,0,0,100,'confirmed','active', TRUE, '2025-06-01T00:00:00Z');

SELECT is_empty(
  $$ SELECT 1 FROM public.get_nomination_pledge_leaderboard(
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000002','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)
     WHERE is_founder $$,
  'when the genuinely first backer chose not to be named, nobody is crowned founder'
);

-- ─── 12. is_public = false is excluded, not masked ──────────────────────────
SELECT is(
  (SELECT COUNT(*)::int FROM public.get_nomination_pledge_leaderboard(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000002','aaaaaaaa-aaaa-aaaa-aaaa-100000000001',NULL,50)),
  1,
  'a pledge marked not-public is absent from the board, not listed as Anonymous'
);

-- ─── 13. A nominee-less call RAISES rather than going show-wide ─────────────
-- This is why the function is plpgsql. Its sibling get_public_podcast_pledge_stats
-- has an `ELSE TRUE` arm, and that arm is exactly the S9 defect that reported a
-- whole show's total as one guest's. A board has no show-wide meaning at all, and
-- an empty board would read as "nobody has pledged".
SELECT throws_ok(
  $$ SELECT * FROM public.get_nomination_pledge_leaderboard(
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL, NULL, 10) $$,
  '22023',
  NULL,
  'a call that identifies no nominee raises 22023 instead of returning a show-wide board'
);

-- ─── 14. get_recent_public_pledges honours the same predicate ───────────────
-- The route that reads this inlined `status = confirmed`, so it named people
-- under failed charges and published the amount of pledges marked not-public.
SELECT is_empty(
  $$ SELECT 1 FROM public.get_recent_public_pledges(50)
     WHERE display_name = 'Dan Signer'
        OR display_name LIKE '%@%'
        OR created_at = '2025-01-01T00:00:00Z'::timestamptz $$,
  'the recent list excludes failed charges, email-shaped snapshots, and not-public pledges'
);

SELECT * FROM finish();
ROLLBACK;
