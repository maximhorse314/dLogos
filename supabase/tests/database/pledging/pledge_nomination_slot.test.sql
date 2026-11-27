-- podcast_pledges_active_nomination_slot (20260812100501).
--
-- P5-R3: ONE slot-occupying pledge per (backer, podcast, nominee). P0 shipped
-- only the draft half (podcast_pledges_pending_draft_key, WHERE status =
-- 'pending'), so a backer could hold any number of CONFIRMED pledges on one
-- nomination -- which is what made `can_pledge_more` a hardcoded literal and
-- what would have made "you pledged $X, #N on the board" a sum with a footnote.
--
-- The two boundary facts are the ones worth pinning, because they are the ones
-- a reader would guess wrong: a CURABLE DECLINE holds the slot (P4-R2 keeps that
-- pledge counting publicly, and the backer has not withdrawn), and every
-- TERMINAL state releases it (that is the revoke-plus-new path P5-R3 names).
-- Both follow from the predicate rather than from a status list written here.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(10);

-- ─── 1. The index exists, is unique, and is partial ──────────────────────────
-- Read the catalog, not pg_indexes.indexdef: Postgres's rendering of a
-- predicate is not a contract, and a test that fails on a reformatted WHERE
-- clause teaches nobody anything.
SELECT ok(
  (SELECT i.indisunique AND i.indpred IS NOT NULL
   FROM pg_index i
   WHERE i.indexrelid = 'public.podcast_pledges_active_nomination_slot'::regclass),
  'podcast_pledges_active_nomination_slot exists, is unique, and is partial'
);

-- ─── 2. Its predicate CALLS pledge_counts_publicly ───────────────────────────
-- The point of S3 is that the slot and the public pot cannot disagree. If this
-- index ever stops depending on that function, someone inlined a status list and
-- the two definitions have started drifting.
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_depend d
    JOIN pg_proc p ON p.oid = d.refobjid
    WHERE d.objid = 'public.podcast_pledges_active_nomination_slot'::regclass
      AND d.classid = 'pg_class'::regclass
      AND d.refclassid = 'pg_proc'::regclass
      AND p.proname = 'pledge_counts_publicly'
  ),
  'the slot predicate depends on pledge_counts_publicly rather than an inlined status list'
);

-- THE TEST'S OWN ROWS CARRY EXPLICIT IDS, and every UPDATE below is scoped to one.
--
-- This is not tidiness. `_load.sql` seeds a pledge for the EXACT (backer, podcast, nominee)
-- this suite uses -- `aaaaaaaa-…-600000000001`, Alice on Lex x Elon, at
-- (confirmed, 'expired'). That row is deliberately OUTSIDE pledge_counts_publicly(), so it
-- does not hold the slot and coexists with the row below. But an UPDATE scoped only by
-- `status = 'confirmed' AND backer_id = …` reaches it too, and flipping it to 'failed' -- a
-- state that DOES hold the slot -- puts two slot-occupying rows in one group and aborts the
-- whole transaction on 23505. That is exactly what happened: the suite emitted 4 of its
-- declared 10 assertions and every later one, including the ones added to it, never ran.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
SELECT
  'dddddddd-dddd-dddd-dddd-000000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
  2500, 0, 0, 100, 'confirmed', 'active';

-- ─── 3. A second slot-occupying pledge is refused with 23505 ─────────────────
-- 23505 is the whole reason this is an index and not a trigger: P5 mints no new
-- SQLSTATE, and every writer already handles a uniqueness conflict.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        5000, 0, 0, 100, 'confirmed', 'active') $$,
  '23505',
  NULL,
  'a second slot-occupying pledge for the same (backer, podcast, nominee) is refused'
);

-- ─── 4. A pending draft is not in the slot ──────────────────────────────────
-- The draft key (20260812100104) is the other half of the rule; a redraft in
-- progress must not be blocked by the confirmed pledge it will supersede.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        1000, 0, 0, 100, 'pending', 'none') $$,
  'a pending draft coexists with a slot-occupying pledge'
);

-- ─── 5. A curable decline HOLDS the slot ────────────────────────────────────
UPDATE public.podcast_pledges
SET conditional_status = 'failed'
WHERE id = 'dddddddd-dddd-dddd-dddd-000000000001';

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        5000, 0, 0, 100, 'confirmed', 'active') $$,
  '23505',
  NULL,
  '(confirmed, failed) holds the slot: a declined charge is not a withdrawn commitment'
);

-- ─── 6. A terminal state RELEASES the slot ──────────────────────────────────
-- BOTH AXES, because that is what `revoke_pledge` actually writes: the transition sets
-- status AND conditional_status to 'canceled'. The first version of this test moved only the
-- conditional axis, leaving (confirmed, canceled) -- a real pair the CHECK admits and a state
-- staging rows are in, but NOT the one the revocation path produces. Testing a pair no writer
-- creates would have proven the index tolerates something while leaving the actual revoke
-- path unverified.
UPDATE public.podcast_pledges
SET status = 'canceled', conditional_status = 'canceled'
WHERE id = 'dddddddd-dddd-dddd-dddd-000000000001';

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (id, podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('dddddddd-dddd-dddd-dddd-000000000002',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        5000, 0, 0, 100, 'confirmed', 'active') $$,
  'a revoked pledge releases the slot, so revoke-plus-new-pledge works'
);

-- ─── 6b. The legacy (confirmed, canceled) pair releases it too ──────────────
-- A real pair the CHECK admits and staging rows carry, reached by the webhook's cancel path
-- rather than by `revoke_pledge`. Kept as its OWN case rather than as the primary fixture, so
-- the test above exercises the writer that matters and this one covers the shape that exists.
UPDATE public.podcast_pledges
SET status = 'confirmed', conditional_status = 'canceled'
WHERE id = 'dddddddd-dddd-dddd-dddd-000000000002';

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (id, podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('dddddddd-dddd-dddd-dddd-000000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        900, 0, 0, 100, 'confirmed', 'active') $$,
  'the legacy (confirmed, canceled) pair also leaves the slot free'
);

-- ─── 7. A different nominee on the same show is a different slot ─────────────
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000002',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        700, 0, 0, 100, 'confirmed', 'active') $$,
  'backing a second guest on the same show is a second slot, not a collision'
);

-- ─── 8. Orphaned pledges do not collide with each other ─────────────────────
-- backer_id is nullable and ON DELETE SET NULL, and NULLs are DISTINCT in a
-- unique index. Two pledges from two deleted accounts are two people; making
-- them collide would refuse a slot neither of them can occupy any more.
INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
   111, 0, 0, 100, 'confirmed', 'active');

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        222, 0, 0, 100, 'confirmed', 'active') $$,
  'two orphaned (null backer) slot-occupying pledges coexist'
);

-- ─── 9. A nominee-less pledge shares one "general" slot ─────────────────────
-- COALESCE(nominee_profile_id::text, 'general') mirrors the application's
-- buildNominationKey; if the two disagree, podcast-level pledges stop deduping
-- and nothing errors.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
   300, 0, 0, 100, 'confirmed', 'active');

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
        400, 0, 0, 100, 'confirmed', 'active') $$,
  '23505',
  NULL,
  'two nominee-less pledges from one backer on one show share the general slot'
);

SELECT * FROM finish();
ROLLBACK;
