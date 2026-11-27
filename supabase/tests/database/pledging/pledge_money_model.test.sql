-- earmark_cents + the amount bounds (20260812100203, D3/O1).
--
-- The earmark is the figure the consent sentence names and the remittance ledger
-- pays out, so the failure this file exists to prevent is a row where the three
-- money columns disagree. Nothing about such a row looks wrong: it renders, it
-- charges, and only the charity's statement is short.
--
-- The bounds are asserted at both edges rather than in the middle, because an
-- off-by-one on an inclusive bound is the plausible mistake and a mid-range
-- value cannot see it.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(11);

-- ─── 1. The column ───────────────────────────────────────────────────────────
SELECT has_column(
  'public', 'podcast_pledges', 'earmark_cents',
  'podcast_pledges has earmark_cents'
);

-- ─── 2-3. The two constraints were added with the validity they were meant to ──
-- These are properties of the MIGRATION, not of any row, and they are the part a
-- future edit is most likely to get wrong in either direction.
--
-- earmark: VALIDATED, because the migration backfills exactly this arithmetic
-- immediately before adding it, so no existing row can violate it.
SELECT is(
  (SELECT convalidated
   FROM pg_constraint
   WHERE conname = 'podcast_pledges_earmark_cents_check'),
  true,
  'podcast_pledges_earmark_cents_check exists and is VALIDATED'
);

-- bounds: authored NOT VALID in P2 (legacy rows predate any minimum, and an
-- unaudited environment must not fail the deploy over a row nobody will
-- charge), then VALIDATEd by P4 (20260812100406) after its DO-block audit
-- proved no offending row exists. This assertion tracks the LIVE property.
SELECT is(
  (SELECT convalidated
   FROM pg_constraint
   WHERE conname = 'podcast_pledges_total_amount_bounds_check'),
  true,
  'podcast_pledges_total_amount_bounds_check exists and is VALIDATED (P4)'
);

-- ─── 4-6. earmark + fee = total, or nothing ──────────────────────────────────
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, fee_cents, earmark_cents,
        status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             50, 950, 'pending', 'none') $$,
  'a row whose earmark is total minus fee is accepted'
);

-- The whole point of storing the earmark: this row is what a per-caller
-- derivation drifting from the stored figure would look like.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, fee_cents, earmark_cents,
        status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             50, 900, 'pending', 'none') $$,
  '23514',
  NULL,
  'a row whose earmark, fee and total disagree is rejected'
);

-- NULL stays legal, and this is not about legacy rows keeping one: the migration
-- backfilled every row that existed. It is legal because the column can carry no
-- sensible DEFAULT, so a row written without it must be refused by a writer's own
-- contract rather than by a constraint that would also reject an honest "no
-- earmark computed" on some future import.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, fee_cents,
        status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             50, 'pending', 'none') $$,
  'a NULL earmark is accepted -- legacy rows predate the concept'
);

-- ─── 7. A negative earmark that still sums correctly ─────────────────────────
-- Reachable only with a fee larger than the total, which nothing produces today.
-- It is rejected anyway: a remittance is built from this column, and a negative
-- amount there is not a number anyone can act on.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, fee_cents, earmark_cents,
        status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 1000, 0, 100,
             1050, -50, 'pending', 'none') $$,
  '23514',
  NULL,
  'a negative earmark is rejected even though it sums to the total'
);

-- ─── 8-11. The bounds, at both edges (O1: $1 to $250,000) ────────────────────
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 100, 0, 100, 0, 100,
             'pending', 'none') $$,
  'the floor is inclusive: 100 cents is accepted'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 99, 0, 99, 0, 100,
             'pending', 'none') $$,
  '23514',
  NULL,
  '99 cents is below the floor and is rejected'
);

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 25000000, 0, 25000000, 0, 100,
             'pending', 'none') $$,
  'the ceiling is inclusive: 25,000,000 cents is accepted'
);

SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents, send_later_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 25000001, 0, 25000001, 0, 100,
             'pending', 'none') $$,
  '23514',
  NULL,
  'one cent over the ceiling is rejected'
);

SELECT * FROM finish();
ROLLBACK;
