-- podcast_pledges_pending_draft_key (20260812100104).
--
-- One pending draft per (backer, podcast, nominee). Without it, re-opening the
-- pledge flow leaves another 'pending' row behind every time and the backer's
-- dashboard shows several drafts for one nomination.
--
-- The index key is COALESCE(nominee_profile_id::text, 'general') so that it
-- matches the application's buildNominationKey exactly; if those two ever
-- disagree, podcast-level pledges stop deduping and nothing errors.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(5);

-- ─── 1. The index exists, is unique, and is partial ──────────────────────────
-- Read from pg_index rather than matching pg_indexes.indexdef as a string: the
-- catalog's rendering of a predicate is not a contract, and a test that fails
-- because Postgres reformatted a WHERE clause teaches nobody anything.
SELECT ok(
  (SELECT i.indisunique AND i.indpred IS NOT NULL
   FROM pg_index i
   WHERE i.indexrelid = 'public.podcast_pledges_pending_draft_key'::regclass),
  'podcast_pledges_pending_draft_key exists, is unique, and is partial'
);

INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
   1000, 0, 0, 100, 'pending', 'none');

-- ─── 2. A second draft for the same nomination is refused ────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        2000, 0, 0, 100, 'pending', 'none') $$,
  '23505',
  NULL,
  'a second pending draft for the same (backer, podcast, no nominee) is refused'
);

-- ─── 3. A draft for a different nominee on the same show is fine ─────────────
-- The key includes the nominee, so backing two guests on one podcast is two
-- separate drafts, not a collision.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, backer_id, nominee_profile_id, total_amount_cents,
        send_now_amount_cents, split_now_percent, split_later_percent,
        status, conditional_status)
     SELECT
       'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
       'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
       p.id, 1000, 0, 0, 100, 'pending', 'none'
     FROM public.profiles p WHERE p.x_handle = '@elonmusk' $$,
  'a pending draft for a different nominee on the same podcast is allowed'
);

-- ─── 4. Anonymous drafts are deliberately not deduped ────────────────────────
-- backer_id is nullable and NULLs are distinct in a unique index. There is no
-- identity to dedupe an anonymous draft by, so two of them must not collide.
INSERT INTO public.podcast_pledges
  (podcast_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 0, 100, 'pending', 'none');

SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 1000, 0, 0, 100, 'pending', 'none') $$,
  'two backer-less pending drafts do not collide (NULLs are distinct)'
);

-- ─── 5. The index does not constrain settled pledges ─────────────────────────
-- A backer who already pledged for a nomination and starts another one is a
-- product question, not a uniqueness violation -- the index is partial on
-- status = 'pending' precisely so it stays out of that.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledges
       (podcast_id, backer_id, total_amount_cents, send_now_amount_cents,
        split_now_percent, split_later_percent, status, conditional_status)
     VALUES
       ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        3000, 0, 0, 100, 'confirmed', 'active') $$,
  'a confirmed pledge alongside a pending draft for the same key is allowed'
);

SELECT * FROM finish();
ROLLBACK;
