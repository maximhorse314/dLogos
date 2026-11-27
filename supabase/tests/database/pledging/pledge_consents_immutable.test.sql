-- podcast_pledge_consents + podcast_pledges.current_consent_id
-- (20260812100201, S11/S20).
--
-- The table exists so that affirming consent a second time cannot destroy the
-- first artifact. Everything asserted here is therefore about what CANNOT
-- happen: no UPDATE, no DELETE, no consent row without the inputs its hash was
-- taken over, no pointer to a consent that does not exist, and no pointer at
-- ANOTHER pledge's consent. If any of these stops holding, the pledge record
-- still looks fine and the evidence counsel relies on is quietly gone.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(14);

-- ─── 1-2. Table exists with RLS on ───────────────────────────────────────────
SELECT ok(
  to_regclass('public.podcast_pledge_consents') IS NOT NULL,
  'podcast_pledge_consents exists'
);

SELECT is(
  (SELECT relrowsecurity
   FROM pg_class
   WHERE oid = 'public.podcast_pledge_consents'::regclass),
  true,
  'podcast_pledge_consents has RLS enabled'
);

-- ─── 3. An affirmation can be written ────────────────────────────────────────
-- Immutable has to mean append-ONLY, not read-only.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_consents
       (id, pledge_id, consent_text_version, consent_text, consent_text_hash,
        consent_render_snapshot, consent_ip, consent_user_agent)
     VALUES (
       '00000000-0000-4000-8000-0000000003c1',
       'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
       '2.0',
       'Fixture consent text for the immutability assertions.',
       'f00dcafe',
       '{"total_cents":5000,"earmark_cents":4750,"fee_cents":250}'::jsonb,
       '198.51.100.7',
       'pgTAP'
     ) $$,
  'an affirmed consent can be inserted'
);

-- ─── 4-5. It can never be rewritten or removed, by anyone ────────────────────
-- pgTAP runs as the table owner, so the grants do not apply to this connection
-- at all, which is precisely why the trigger assertions are the meaningful ones.
SELECT throws_ok(
  $$ UPDATE public.podcast_pledge_consents
       SET consent_text = 'rewritten'
     WHERE id = '00000000-0000-4000-8000-0000000003c1' $$,
  'P0001',
  'podcast_pledge_consents is immutable',
  'UPDATE on podcast_pledge_consents raises, even as the table owner'
);

SELECT throws_ok(
  $$ DELETE FROM public.podcast_pledge_consents
     WHERE id = '00000000-0000-4000-8000-0000000003c1' $$,
  'P0001',
  'podcast_pledge_consents is immutable',
  'DELETE on podcast_pledge_consents raises, even as the table owner'
);

-- ─── 6. A hash with no inputs is not a consent ───────────────────────────────
-- consent_render_snapshot is NOT NULL because the hash proves the text was not
-- altered while the snapshot is what lets anyone reconstruct why it read that
-- way. A row without it is unfalsifiable rather than tamper-evident.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_consents
       (pledge_id, consent_text_version, consent_text, consent_text_hash)
     VALUES (
       'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
       '2.0',
       'No render snapshot.',
       'f00dcafe'
     ) $$,
  '23502',
  NULL,
  'a consent row without its render snapshot is rejected'
);

-- ─── 7. Supersession is an INSERT, never an UPDATE ───────────────────────────
-- Several consents per pledge is the normal case (redraft then re-affirm,
-- renewal). Nothing here dedupes them; the pointer picks the operative one.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_consents
       (id, pledge_id, consent_text_version, consent_text, consent_text_hash,
        consent_render_snapshot)
     VALUES (
       '00000000-0000-4000-8000-0000000003c2',
       'aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
       '2.0',
       'A second affirmation after a redraft.',
       'f00dcafe02',
       '{"total_cents":7500,"earmark_cents":7125,"fee_cents":375}'::jsonb
     ) $$,
  'a second consent for the same pledge is allowed -- supersession is by insertion'
);

-- ─── 8-11. The pointer, and the composite FK behind it ───────────────────────
SELECT lives_ok(
  $$ UPDATE public.podcast_pledges
       SET current_consent_id = '00000000-0000-4000-8000-0000000003c2'
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  'a pledge can point at its OWN consent'
);

-- The dangerous version of this failing is a pointer to nothing: P4 refuses to
-- charge a pledge whose current_consent_id is NULL, and a dangling non-null
-- pointer would pass that check while naming no terms at all.
SELECT throws_ok(
  $$ UPDATE public.podcast_pledges
       SET current_consent_id = '00000000-0000-4000-8000-0000000003ff'
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  '23503',
  NULL,
  'current_consent_id cannot point at a consent that does not exist'
);

-- THE ASSERTION THE SINGLE-COLUMN FK WOULD HAVE PASSED. Both consent rows above
-- belong to pledge ...0001. Pointing pledge ...0002 at one of them must fail, or
-- a pledge can carry a non-null pointer to terms a DIFFERENT person affirmed,
-- for a different amount and a different charity, and satisfy every non-null
-- check P4 makes. That is what the composite (current_consent_id, id) ->
-- (id, pledge_id) foreign key exists for.
SELECT throws_ok(
  $$ UPDATE public.podcast_pledges
       SET current_consent_id = '00000000-0000-4000-8000-0000000003c1'
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000002' $$,
  '23503',
  NULL,
  'a pledge cannot point at ANOTHER pledge''s consent'
);

-- NULL has to stay legal, or every draft becomes unwritable: MATCH SIMPLE skips
-- the check whenever a referencing column is NULL, which is the whole reason the
-- composite key does not need a default.
SELECT lives_ok(
  $$ UPDATE public.podcast_pledges
       SET current_consent_id = NULL
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  'a NULL pointer is legal -- drafts and redrafted pledges carry one'
);

-- ─── 12. A pledge with an affirmed consent cannot be deleted ─────────────────
-- pledge_id is ON DELETE CASCADE, so the cascade hits the immutability trigger.
-- Same reading P0 gave podcast_pledge_events: a pledge is retired by a status,
-- never a DELETE. (No events exist in this transaction, so the message proves
-- the refusal came from THIS table.)
SELECT throws_ok(
  $$ DELETE FROM public.podcast_pledges
     WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-600000000001' $$,
  'P0001',
  'podcast_pledge_consents is immutable',
  'deleting a pledge fails because its consent cannot be cascaded away'
);

-- ─── 13-14. Posture: backend-only, and append-only even for the backend ──────
-- The default privileges in this schema grant ALL on a new table to all three
-- roles (20250320224025), so these two assertions are what prove the migration's
-- REVOKEs actually ran.
SELECT ok(
  NOT has_table_privilege('anon', 'public.podcast_pledge_consents', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.podcast_pledge_consents', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.podcast_pledge_consents', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.podcast_pledge_consents', 'INSERT'),
  'neither anon nor authenticated can read or write consents'
);

SELECT ok(
  has_table_privilege('service_role', 'public.podcast_pledge_consents', 'SELECT')
  AND has_table_privilege('service_role', 'public.podcast_pledge_consents', 'INSERT')
  AND NOT has_table_privilege('service_role', 'public.podcast_pledge_consents', 'UPDATE')
  AND NOT has_table_privilege('service_role', 'public.podcast_pledge_consents', 'DELETE'),
  'service_role can append and read consents, and nothing else'
);

SELECT * FROM finish();
ROLLBACK;
