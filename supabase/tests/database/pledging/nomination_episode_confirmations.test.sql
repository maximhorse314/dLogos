-- nomination_episode_confirmations and nomination_episode_confirmed
-- (20260812100401).
--
-- This table is the claim's only authority for moving money, so the properties
-- below are not hygiene. Three of them fail SILENTLY if they break:
--
--   * THE TWO PARTIAL UNIQUE INDEXES. nominee_profile_id is nullable and NULLs
--     are distinct in a unique index, so without the second index a show could
--     accumulate any number of "the podcast-level confirmation" rows and the
--     predicate would answer true off whichever one it found. Nothing errors.
--   * THE PREDICATE'S EXACTNESS. A fallback from a named nominee to the
--     podcast-level row would let ONE attestation about ONE episode authorize
--     charging every backer of every other guest on the show. That is the
--     opposite of what nomination_beneficiaries does with the same key, one
--     migration earlier, which is exactly why it is asserted rather than assumed.
--   * THE FREEZE, IN BOTH DIRECTIONS. A trigger that refused every UPDATE would
--     pass every "is it frozen" assertion here and make un-confirmation
--     impossible, and nobody would find out until an admin needed to retract a
--     confirmation. So the one legal transition gets its own assertion.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(37);

-- ─── 1-2. The table ──────────────────────────────────────────────────────────
SELECT ok(
  to_regclass('public.nomination_episode_confirmations') IS NOT NULL,
  'nomination_episode_confirmations exists'
);

SELECT is(
  (SELECT relrowsecurity FROM pg_class
    WHERE oid = 'public.nomination_episode_confirmations'::regclass),
  true,
  'nomination_episode_confirmations has RLS enabled'
);

-- ─── 3-7. Posture ────────────────────────────────────────────────────────────
-- The default privileges in this schema grant ALL on a new table to all three
-- roles (20250320224025), so these assertions are what prove the migration's
-- REVOKEs actually ran rather than a bare GRANT leaving the inherited DELETE.
SELECT ok(
  NOT has_table_privilege('anon', 'public.nomination_episode_confirmations', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.nomination_episode_confirmations', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.nomination_episode_confirmations', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.nomination_episode_confirmations', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.nomination_episode_confirmations', 'UPDATE'),
  'neither anon nor authenticated can read or write episode confirmations'
);

SELECT ok(
  has_table_privilege('service_role', 'public.nomination_episode_confirmations', 'SELECT')
  AND has_table_privilege('service_role', 'public.nomination_episode_confirmations', 'INSERT')
  AND has_table_privilege('service_role', 'public.nomination_episode_confirmations', 'UPDATE')
  AND NOT has_table_privilege('service_role', 'public.nomination_episode_confirmations', 'DELETE'),
  'service_role may attest and revoke, and may never delete an attestation'
);

-- pg_get_function_identity_arguments includes parameter NAMES when the function
-- declares them (the P0 preview run proved it), so the signature is asserted in
-- the named form.
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'nomination_episode_confirmed'),
  'p_podcast_id uuid, p_nominee_profile_id uuid',
  'nomination_episode_confirmed takes the nomination key, named'
);

-- REVOKE FROM PUBLIC strips the grant every role inherits, so without the
-- explicit re-grant service_role would lose EXECUTE and the claim could never
-- read the fact.
SELECT ok(
  NOT has_function_privilege('anon', 'public.nomination_episode_confirmed(uuid,uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.nomination_episode_confirmed(uuid,uuid)', 'EXECUTE'),
  'neither anon nor authenticated may ask whether an episode shipped'
);

SELECT ok(
  has_function_privilege('service_role', 'public.nomination_episode_confirmed(uuid,uuid)', 'EXECUTE'),
  'service_role may: the re-grant after REVOKE FROM PUBLIC is present'
);

-- ─── 8-9. The indexes ────────────────────────────────────────────────────────
-- Read from pg_index rather than matching pg_indexes.indexdef as a string: the
-- catalog's rendering of a predicate is not a contract, and a test that fails
-- because Postgres reformatted a WHERE clause teaches nobody anything.
SELECT ok(
  (SELECT i.indisunique AND i.indpred IS NOT NULL FROM pg_index i
    WHERE i.indexrelid = 'public.nomination_episode_confirmations_live_nominee_key'::regclass),
  'the named-nominee index exists, is unique, and is partial on live rows'
);

SELECT ok(
  (SELECT i.indisunique AND i.indpred IS NOT NULL FROM pg_index i
    WHERE i.indexrelid = 'public.nomination_episode_confirmations_live_podcast_key'::regclass),
  'the podcast-level index exists too: without it, NULL nominees would never dedupe'
);

-- ─── 10-11. One live confirmation per nomination ─────────────────────────────
INSERT INTO public.nomination_episode_confirmations
  (id, podcast_id, nominee_profile_id, episode_url, confirmed_by)
VALUES
  ('00000000-0000-4000-8000-0000000005a1',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL,
   'https://example.test/episodes/podcast-level',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000009');

SELECT throws_ok(
  $$ INSERT INTO public.nomination_episode_confirmations
       (podcast_id, nominee_profile_id, episode_url)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL,
             'https://example.test/episodes/second-podcast-level') $$,
  '23505',
  NULL,
  'a second LIVE podcast-level confirmation is refused, which a plain UNIQUE could not do'
);

-- A real episodes row, so the episode_id freeze can be asserted against a CHANGE
-- rather than a no-op. Setting a NULL column to NULL is not distinct from itself,
-- so the trigger correctly does not fire and the assertion would pass vacuously.
INSERT INTO public.episodes (id, podcast_id, guid, slug, title)
VALUES ('00000000-0000-4000-8000-0000000005e1',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'pgtap-episode-guid-5e1', 'pgtap-episode-5e1', 'A pgTAP episode');

INSERT INTO public.nomination_episode_confirmations
  (id, podcast_id, nominee_profile_id, episode_url, episode_id, confirmed_by)
VALUES
  ('00000000-0000-4000-8000-0000000005a2',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
   'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
   'https://example.test/episodes/elon',
   '00000000-0000-4000-8000-0000000005e1',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000009');

SELECT throws_ok(
  $$ INSERT INTO public.nomination_episode_confirmations
       (podcast_id, nominee_profile_id, episode_url)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
             'https://example.test/episodes/elon-again') $$,
  '23505',
  NULL,
  'a second LIVE confirmation for the same nominee is refused'
);

-- ─── 12-16. The predicate, and the fallback it must NOT have ─────────────────
SELECT ok(
  public.nomination_episode_confirmed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'a nominee with their own live confirmation is confirmed'
);

SELECT ok(
  public.nomination_episode_confirmed('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL),
  'the podcast-level confirmation answers for the podcast-level nomination'
);

-- THE ASSERTION THIS FILE EXISTS FOR. Sama has no confirmation of his own, and
-- the show has one. If this ever returns true, one attestation about one episode
-- authorizes charging the backers of a guest who never appeared.
SELECT ok(
  NOT public.nomination_episode_confirmed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000002'),
  'a named nominee does NOT inherit the podcast-level confirmation'
);

SELECT ok(
  NOT public.nomination_episode_confirmed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'and a confirmation does not travel to another show'
);

-- Total rather than NULL-returning, so a caller cannot forget to COALESCE and
-- get a NULL that silently drops a WHERE clause.
SELECT is(
  public.nomination_episode_confirmed(
    '00000000-0000-4000-8000-0000000005ff', '00000000-0000-4000-8000-0000000005fe'),
  false,
  'an unknown nomination answers false, never NULL'
);

-- ─── 17-24. PLD04: every frozen column, refused individually ─────────────────
-- One assertion per column rather than one UPDATE touching all of them: a
-- combined test passes as soon as ANY single column is guarded, so it would keep
-- passing if seven of the eight guards were deleted.
--
-- The SQLSTATE is the contract, not the message. PLD04 continues the ladder P2
-- and P3 built (PLD01 unverified org, PLD02 frozen beneficiary, PLD03 frozen
-- communication content), and P0001 is already raised by this table's own DELETE
-- guard and by at least three other triggers reachable from a pledge write. The
-- exact message is asserted once, on the first one.
SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET episode_url = 'https://example.test/episodes/rewritten'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04',
  'nomination_episode_confirmations is immutable except for its revocation',
  'episode_url is frozen: the attested fact cannot be re-pointed after the fact'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000002'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'nominee_profile_id is frozen: an attestation cannot be moved onto another person'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'podcast_id is frozen: nor onto another show'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET id = '00000000-0000-4000-8000-0000000005ee'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'the primary key is frozen: an attestation that can be re-keyed is not a record'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET episode_id = NULL
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'episode_id is frozen, and a future backfill therefore needs a migration (deliberate)'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET confirmed_at = TIMESTAMPTZ '2020-01-01 00:00:00+00'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'confirmed_at is frozen: when it was attested is the fact'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET confirmed_by = NULL
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'confirmed_by is frozen: who attested cannot be erased'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET created_at = TIMESTAMPTZ '2020-01-01 00:00:00+00'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'created_at is frozen'
);

-- ─── 25. DELETE, by anyone ───────────────────────────────────────────────────
-- The grant already withholds it from service_role; this proves the owner cannot
-- either. P0001 rather than PLD04 on purpose: PLD04 means "you tried to rewrite
-- frozen content", a refused DELETE is a different refusal, and no route can even
-- issue one.
SELECT throws_ok(
  $$ DELETE FROM public.nomination_episode_confirmations
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'P0001',
  'nomination_episode_confirmations rows cannot be deleted; revoke instead',
  'DELETE raises even as the table owner'
);

-- ─── 26-31. The ONE legal transition, both directions ────────────────────────
-- Without this first assertion the freeze could be vacuously strict: a trigger
-- refusing every UPDATE passes all eight assertions above and makes retraction
-- impossible.
SELECT lives_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET revoked_at = NOW(),
            revoked_by = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000009',
            revocation_reason = 'the wrong episode was linked',
            updated_at = NOW()
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'a confirmation CAN be revoked: revoked_at, revoked_by, revocation_reason and updated_at all move together'
);

SELECT ok(
  NOT public.nomination_episode_confirmed(
    'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'and the predicate stops answering true, so the claim stops being authorized'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET revoked_at = NULL
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04',
  'nomination_episode_confirmations: a revoked confirmation cannot be un-revoked, re-dated, re-attributed or re-explained; confirm again with a new row',
  'un-revoking is refused: one live confirmation must be a fact about the record, not a claim about the present'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET revoked_at = NOW() + INTERVAL '1 day'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'and re-dating a revocation is refused too'
);

-- THE WHOLE REVOCATION IS SEALED, not just its timestamp. Guarding revoked_at alone
-- would leave a retraction re-attributable to a different admin and re-explainable
-- with a different reason, forever, on a record whose own comments promise the
-- opposite.
SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET revoked_by = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'a revoked confirmation cannot be re-attributed to a different admin'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET revocation_reason = 'a different story about why'
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'PLD04', NULL,
  'nor re-explained after the fact'
);

-- The other direction for the seal, so it is not vacuously strict: pure bookkeeping
-- still moves, because updated_at is not part of the attestation.
SELECT lives_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET updated_at = NOW()
      WHERE id = '00000000-0000-4000-8000-0000000005a2' $$,
  'and updated_at still moves on a revoked row: the seal covers the attestation, not the bookkeeping'
);

-- ─── The window the trigger cannot reach ─────────────────────────────────────
-- The seal starts when revoked_at lands, which leaves the time before it: on a LIVE
-- confirmation the two revocation columns would otherwise be freely writable, so a
-- row could read "revoked by this admin, for that reason" while revoked_at is NULL
-- and the confirmation is still authorizing charges. That is a retraction that never
-- happened, showing up in every history read. A CHECK covers it, because the rule is
-- a property of the ROW rather than of a transition, so it holds at INSERT too.
SELECT throws_ok(
  $$ UPDATE public.nomination_episode_confirmations
        SET revoked_by = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000009'
      WHERE id = '00000000-0000-4000-8000-0000000005a1' $$,
  '23514', NULL,
  'a live confirmation cannot carry a revoking admin while revoked_at is NULL'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_episode_confirmations
       (podcast_id, nominee_profile_id, episode_url, revocation_reason)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000002',
             'https://example.test/episodes/born-retracted',
             'a reason for a retraction that has not happened') $$,
  '23514', NULL,
  'nor can one be INSERTED already carrying a revocation reason'
);

-- The other direction, so the CHECK is not vacuously strict: a revocation carrying
-- nothing but its timestamp is legal, because revoked_at alone is the operative fact
-- and refusing a thin explanation would block the one legal mutation this table has.
SELECT lives_ok(
  $$ INSERT INTO public.nomination_episode_confirmations
       (podcast_id, nominee_profile_id, episode_url, revoked_at)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000002',
             'https://example.test/episodes/retracted-bare', NOW()) $$,
  'a revocation carrying only its timestamp is permitted'
);

-- The revoked row is out of both partial indexes, so the slot is free again and
-- re-confirmation is additive rather than an edit.
SELECT lives_ok(
  $$ INSERT INTO public.nomination_episode_confirmations
       (podcast_id, nominee_profile_id, episode_url)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
             'https://example.test/episodes/elon-the-right-one') $$,
  'a revoked confirmation frees the slot: re-confirming is a NEW row, and the history keeps both'
);

SELECT is(
  (SELECT count(*)::int FROM public.nomination_episode_confirmations
    WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
      AND nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  2,
  'both the retracted attestation and its replacement are on the record'
);

SELECT * FROM finish();
ROLLBACK;
