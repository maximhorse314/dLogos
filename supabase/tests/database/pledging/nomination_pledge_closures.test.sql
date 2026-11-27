-- nomination_pledge_closures and nomination_pledging_closed (20260812100408).
--
-- R1's close shipped its actions and not its consequence: nothing recorded that a
-- nomination was closed, so a new pledge on the same pairing still succeeded end to
-- end. This table is the record the draft path refuses against.
--
-- The assertion this file exists for is THE FALLBACK, and it is the one place these
-- two fact tables deliberately disagree. nomination_episode_confirmed matches the
-- nominee exactly and never inherits, because it AUTHORIZES a charge. This predicate
-- inherits from the show down to every nominee, because it WITHHOLDS one: a
-- show-wide closure that a named nominee did not inherit could be walked around by
-- pledging for that nominee. An authorization must never be inherited; a prohibition
-- must always be. Both directions are pinned below, so neither helper can be
-- "made consistent" with the other by someone who has not read this.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(25);

-- ─── 1-6. The table, its posture and its function ────────────────────────────
SELECT ok(
  to_regclass('public.nomination_pledge_closures') IS NOT NULL,
  'nomination_pledge_closures exists'
);

SELECT is(
  (SELECT relrowsecurity FROM pg_class
    WHERE oid = 'public.nomination_pledge_closures'::regclass),
  true,
  'it has RLS enabled'
);

SELECT ok(
  NOT has_table_privilege('anon', 'public.nomination_pledge_closures', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.nomination_pledge_closures', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.nomination_pledge_closures', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.nomination_pledge_closures', 'UPDATE'),
  'neither anon nor authenticated can read or write a closure'
);

SELECT ok(
  has_table_privilege('service_role', 'public.nomination_pledge_closures', 'SELECT')
  AND has_table_privilege('service_role', 'public.nomination_pledge_closures', 'INSERT')
  AND has_table_privilege('service_role', 'public.nomination_pledge_closures', 'UPDATE')
  AND NOT has_table_privilege('service_role', 'public.nomination_pledge_closures', 'DELETE'),
  'service_role may close and reopen, and may never delete a closure'
);

SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'nomination_pledging_closed'),
  'p_podcast_id uuid, p_nominee_profile_id uuid',
  'nomination_pledging_closed takes the nomination key, named'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.nomination_pledging_closed(uuid,uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.nomination_pledging_closed(uuid,uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.nomination_pledging_closed(uuid,uuid)', 'EXECUTE'),
  'the predicate is service-role only: the re-grant after REVOKE FROM PUBLIC is present'
);

-- ─── 7-8. Both partial indexes ───────────────────────────────────────────────
SELECT ok(
  (SELECT i.indisunique AND i.indpred IS NOT NULL FROM pg_index i
    WHERE i.indexrelid = 'public.nomination_pledge_closures_active_nominee_key'::regclass),
  'the named-nominee index exists, is unique, and is partial on active closures'
);

SELECT ok(
  (SELECT i.indisunique AND i.indpred IS NOT NULL FROM pg_index i
    WHERE i.indexrelid = 'public.nomination_pledge_closures_active_podcast_key'::regclass),
  'the show-wide index exists too: without it, NULL nominees would never dedupe'
);

-- ─── 9-12. Nothing is closed until something says so ─────────────────────────
SELECT ok(
  NOT public.nomination_pledging_closed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'with no closure row, a nomination is open'
);

SELECT is(
  public.nomination_pledging_closed(
    '00000000-0000-4000-8000-000000000cff', NULL),
  false,
  'and an unknown podcast answers false, never NULL'
);

INSERT INTO public.nomination_pledge_closures
  (id, podcast_id, nominee_profile_id, reason, closed_by)
VALUES ('00000000-0000-4000-8000-000000000c01',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        'the guest declined and the show will not book it',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000009');

SELECT ok(
  public.nomination_pledging_closed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'a closure on the pairing closes it'
);

-- A per-nominee closure must NOT close the rest of the show. It is the same
-- direction of care as the confirmation helper's exactness, applied to the other
-- half: closing one nomination must not silently stop pledging everywhere, which is
-- exactly what page_config.pledge_enabled would have done.
SELECT ok(
  NOT public.nomination_pledging_closed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000002'),
  'and it does NOT close another nominee on the same show'
);

-- ─── 13-16. THE FALLBACK, which is the opposite of the confirmation helper's ──
INSERT INTO public.nomination_pledge_closures
  (id, podcast_id, nominee_profile_id, reason, closed_by)
VALUES ('00000000-0000-4000-8000-000000000c02',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
        NULL,
        'the show is pausing pledging entirely',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000009');

SELECT ok(
  public.nomination_pledging_closed('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', NULL),
  'a show-wide closure closes the show-level nomination'
);

-- THE ASSERTION THIS FILE EXISTS FOR. If this ever returns false, a show-wide
-- closure can be walked straight around by pledging for a named guest.
SELECT ok(
  public.nomination_pledging_closed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005'),
  'and it closes EVERY nominee on that show: a prohibition is inherited, unlike a confirmation'
);

-- The two helpers are asserted against each other on one nomination, so the
-- asymmetry is a pinned property rather than a coincidence of two files.
INSERT INTO public.nomination_episode_confirmations
  (podcast_id, nominee_profile_id, episode_url)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', NULL,
        'https://example.test/episodes/show-level');

SELECT ok(
  NOT public.nomination_episode_confirmed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005')
  AND public.nomination_pledging_closed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005'),
  'on ONE nominee with only show-level rows: the confirmation does NOT reach them and the closure DOES'
);

SELECT ok(
  NOT public.nomination_pledging_closed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005'),
  'and a closure does not travel to another show'
);

-- ─── 17-19. One active closure per pairing ───────────────────────────────────
SELECT throws_ok(
  $$ INSERT INTO public.nomination_pledge_closures
       (podcast_id, nominee_profile_id, reason)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000001', 'again') $$,
  '23505', NULL,
  'a second ACTIVE closure for the same nominee is refused'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_pledge_closures
       (podcast_id, nominee_profile_id, reason)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', NULL, 'again') $$,
  '23505', NULL,
  'a second ACTIVE show-wide closure is refused, which a plain UNIQUE could not do'
);

-- A closure with no reason is not a closure: R1 carries that sentence into every
-- revoked pledge's event and into the mandatory email.
SELECT throws_ok(
  $$ INSERT INTO public.nomination_pledge_closures
       (podcast_id, nominee_profile_id, reason)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000004', NULL) $$,
  '23502', NULL,
  'and a closure with no reason is refused outright'
);

-- ─── 20-24. Immutability, both directions, and the reopen ────────────────────
SELECT throws_ok(
  $$ UPDATE public.nomination_pledge_closures
        SET reason = 'a different story'
      WHERE id = '00000000-0000-4000-8000-000000000c01' $$,
  'PLD04',
  'nomination_pledge_closures is immutable except for its reopening',
  'the reason is frozen: it is what explains the revocations this closure caused'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_pledge_closures
        SET nominee_profile_id = NULL
      WHERE id = '00000000-0000-4000-8000-000000000c01' $$,
  'PLD04', NULL,
  'and the pairing is frozen: a per-nominee closure cannot be widened into a show-wide one in place'
);

SELECT throws_ok(
  $$ DELETE FROM public.nomination_pledge_closures
      WHERE id = '00000000-0000-4000-8000-000000000c01' $$,
  'P0001',
  'nomination_pledge_closures rows cannot be deleted; reopen instead',
  'DELETE raises even as the table owner'
);

-- A live closure cannot carry a reopening it has not had -- the CHECK the
-- confirmations table needed a review round to learn, applied here at the outset.
SELECT throws_ok(
  $$ UPDATE public.nomination_pledge_closures
        SET reopen_reason = 'a reopening that has not happened'
      WHERE id = '00000000-0000-4000-8000-000000000c01' $$,
  '23514', NULL,
  'an active closure cannot carry a reopen reason while reopened_at is NULL'
);

-- The one legal mutation, and the predicate following it. Without this the freeze
-- could be vacuously strict and a mistaken closure would be permanent.
SELECT lives_ok(
  $$ UPDATE public.nomination_pledge_closures
        SET reopened_at = NOW(),
            reopened_by = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000009',
            reopen_reason = 'closed by mistake',
            updated_at = NOW()
      WHERE id = '00000000-0000-4000-8000-000000000c01' $$,
  'a closure CAN be reopened, and pledging opens again'
);

SELECT ok(
  NOT public.nomination_pledging_closed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'the predicate stops answering true once the closure is reopened'
);

SELECT * FROM finish();
ROLLBACK;
