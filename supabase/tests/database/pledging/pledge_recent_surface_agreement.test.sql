-- The two halves of /api/v2/recent-pledges answer from ONE definition each, and the
-- difference between them is the documented one (20260812100503, F4).
--
-- `get_recent_pledge_totals` inlined `status = 'confirmed'` while
-- `get_recent_public_pledges` called the predicate, so one API response carried a WIDER
-- notion of public money than the rows beside it: revoked, expired, refunded and legacy
-- send-now pledges were all in the total.
--
-- The fixture is mixed on purpose. Every row below is a state a real pledge reaches, and each
-- one lands in a different combination of the two surfaces -- which is what makes "the two
-- agree" a meaningful assertion rather than a tautology over a fixture where everything counts.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(9);

INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, is_public,
   customer_name, created_at)
VALUES
  -- counts, and names its backer
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000001','aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 1000,0,0,100,'confirmed','active',   TRUE, 'Alice Signer','2026-02-01T00:00:00Z'),
  -- counts, and names its backer
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000002','aaaaaaaa-aaaa-aaaa-aaaa-000000000002', 2000,0,0,100,'confirmed','charged',  TRUE, 'Bob Signer','2026-02-02T00:00:00Z'),
  -- counts toward the TOTAL, off the BOARD: a declined charge is not a withdrawn commitment,
  -- but naming someone under it would be a claim we cannot stand behind
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000003','aaaaaaaa-aaaa-aaaa-aaaa-000000000003', 4000,0,0,100,'confirmed','failed',   TRUE, 'Carol Signer','2026-02-03T00:00:00Z'),
  -- counts toward the TOTAL, off the BOARD: the backer chose not to be named
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001','aaaaaaaa-aaaa-aaaa-aaaa-100000000004','aaaaaaaa-aaaa-aaaa-aaaa-000000000005', 8000,0,0,100,'confirmed','active',   FALSE,'Eve Signer','2026-02-04T00:00:00Z'),
  -- retired: revoked. Counted by the OLD inline filter, correctly excluded now.
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002','aaaaaaaa-aaaa-aaaa-aaaa-100000000001','aaaaaaaa-aaaa-aaaa-aaaa-000000000006',16000,0,0,100,'confirmed','canceled', TRUE, 'Frank Signer','2026-02-05T00:00:00Z'),
  -- retired: the window lapsed
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002','aaaaaaaa-aaaa-aaaa-aaaa-100000000002','aaaaaaaa-aaaa-aaaa-aaaa-000000000007',32000,0,0,100,'confirmed','expired',  TRUE, 'Grace Signer','2026-02-06T00:00:00Z'),
  -- retired: the money went back
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002','aaaaaaaa-aaaa-aaaa-aaaa-100000000003','aaaaaaaa-aaaa-aaaa-aaaa-000000000008',64000,0,0,100,'confirmed','refunded', TRUE, 'Heidi Signer','2026-02-07T00:00:00Z'),
  -- a pending draft is not public money at all
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003','aaaaaaaa-aaaa-aaaa-aaaa-100000000005','aaaaaaaa-aaaa-aaaa-aaaa-000000000004',128000,0,0,100,'pending','none',    TRUE, 'Dan Signer','2026-02-08T00:00:00Z');

-- ─── 1. The totals delegate to the predicate ─────────────────────────────────
SELECT ok(
  (SELECT p.prosrc LIKE '%pledge_counts_publicly%'
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'get_recent_pledge_totals'),
  'get_recent_pledge_totals calls pledge_counts_publicly rather than filtering on status itself'
);

-- ─── 2. ...and no longer inlines the wider filter ───────────────────────────
SELECT ok(
  (SELECT p.prosrc NOT LIKE '%status = ''confirmed''%'
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'get_recent_pledge_totals'),
  'the inline status = confirmed filter is gone from the totals'
);

-- ─── 3. The total is the predicate's set, not every confirmed row ────────────
-- 1000 + 2000 + 4000 + 8000 = 15000. The four retired rows (16000 + 32000 + 64000) and the
-- pending draft (128000) are excluded; the old filter would have returned 127000.
SELECT is(
  (SELECT total_amount_cents FROM public.get_recent_pledge_totals()),
  15000::bigint,
  'the total counts live and declined pledges only, not revoked, expired, refunded or draft'
);

SELECT is(
  (SELECT total_fans FROM public.get_recent_pledge_totals()),
  4::bigint,
  'four distinct backers hold counting pledges'
);

SELECT is(
  (SELECT total_pledges FROM public.get_recent_pledge_totals()),
  4::bigint,
  'the pledge-row count uses the same countable set as the amount'
);

-- ─── 4. The two surfaces agree, computed rather than asserted ────────────────
-- Neither side is allowed to admit a row the other's predicate rejects, which is the property
-- that broke: one response carried a wider notion of public money than the rows beside it.
SELECT is(
  (SELECT COUNT(*)::bigint FROM public.podcast_pledges pp
   WHERE public.pledge_on_leaderboard(pp.status, pp.conditional_status, pp.is_public)
     AND NOT public.pledge_counts_publicly(pp.status, pp.conditional_status)),
  0::bigint,
  'nothing on the recent LIST is outside the set the recent TOTAL counts'
);

-- ─── 5. And the difference between them is the documented one ───────────────
SELECT results_eq(
  $$ SELECT DISTINCT pp.conditional_status
     FROM public.podcast_pledges pp
     WHERE public.pledge_counts_publicly(pp.status, pp.conditional_status)
       AND NOT public.pledge_on_leaderboard(pp.status, pp.conditional_status, pp.is_public)
       AND pp.is_public
     ORDER BY 1 $$,
  $$ VALUES ('failed'::text) $$,
  'among named backers the ONLY state in the total and off the list is a declined charge'
);

-- ─── 6. A private pledge is in the total and off the list ───────────────────
SELECT ok(
  public.pledge_counts_publicly('confirmed', 'active')
    AND NOT public.pledge_on_leaderboard('confirmed', 'active', FALSE),
  'a not-public pledge counts toward the total and is never listed'
);

-- ─── 7. The list itself excludes both, on real rows ────────────────────────
SELECT is_empty(
  $$ SELECT 1 FROM public.get_recent_public_pledges(50)
     WHERE display_name IN ('Carol Signer','Eve Signer','Frank Signer','Grace Signer','Heidi Signer','Dan Signer') $$,
  'the recent list names neither the declined, the private, nor any retired pledge'
);

SELECT * FROM finish();
ROLLBACK;
