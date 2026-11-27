-- podcast_pledges.podcast_id is ON DELETE RESTRICT (20260812100103, S19).
--
-- Before this, deleting a podcast row silently deleted every pledge attached to
-- it, and with it the consent snapshots and the transaction ledger.
--
-- WHY THIS FILE EXISTS SEPARATELY, and the trap it avoids: the append-only test
-- also deletes a podcast_pledges row and expects failure, but that assertion
-- passes identically under ON DELETE CASCADE, because the events trigger raises
-- first and never lets the FK be reached. So the fixture here is built to make
-- the FK the ONLY thing that can refuse:
--   * a podcast created in-test, so no other table has a child row pointing at
--     it and no unrelated RESTRICT can be the thing that fires, and
--   * a pledge with NO events, so the append-only trigger has nothing to raise on.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(3);

-- ─── 1. The catalog says RESTRICT ────────────────────────────────────────────
-- confdeltype: 'r' = RESTRICT, 'c' = CASCADE. This is the assertion that cannot
-- pass under the old CASCADE definition, whatever any trigger does.
SELECT is(
  (SELECT confdeltype
   FROM pg_constraint
   WHERE conname = 'podcast_pledges_podcast_id_fkey'
     AND conrelid = 'public.podcast_pledges'::regclass),
  'r'::"char",
  'podcast_pledges_podcast_id_fkey is ON DELETE RESTRICT, not CASCADE'
);

INSERT INTO public.podcasts (id, name, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000f1', 'FK Restrict Fixture', 'fk-restrict-fixture'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000f2', 'FK Restrict Control', 'fk-restrict-control');

-- One pledge, deliberately with no events and no transactions.
INSERT INTO public.podcast_pledges
  (podcast_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000f1', 1000, 0, 0, 100, 'pending', 'none');

-- ─── 2. The delete is refused, by the FK ─────────────────────────────────────
-- 23503 is foreign_key_violation. Under the old CASCADE this DELETE would have
-- succeeded and taken the pledge with it.
SELECT throws_ok(
  $$ DELETE FROM public.podcasts
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-2000000000f1' $$,
  '23503',
  NULL,
  'deleting a podcast that has a pledge is refused by the FK'
);

-- ─── 3. Control: a podcast with no pledges still deletes ─────────────────────
-- Without this, assertion 2 could be passing because of something else entirely
-- about deleting a podcast in this schema.
SELECT lives_ok(
  $$ DELETE FROM public.podcasts
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-2000000000f2' $$,
  'RESTRICT only bites when a pledge exists: a pledge-free podcast still deletes'
);

SELECT * FROM finish();
ROLLBACK;
