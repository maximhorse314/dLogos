-- Nomination short links (20261007110000): naming, the ladder, the trigger,
-- precedence, the queue. Fixture entities (supabase/tests/fixtures/nominee_migration_seed.sql):
--   Lex 200000000001 'Lex Fridman Podcast' · All-In 200000000002 · Tim 200000000003 'Tim Ferriss Show'
--   Elon 100000000001 · Sama 100000000002 · Naval 100000000003 · Marc 100000000004 · Tucker 100000000005
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(31);

-- ── Shape ──────────────────────────────────────────────────────────────────
SELECT has_column('public', 'url_aliases', 'source', 'url_aliases.source exists');
SELECT has_view('public', 'share_link_aliases', 'share_link_aliases view exists');
SELECT has_table('public', 'share_card_regen_queue', 'regen queue exists');
SELECT ok(NOT has_table_privilege('anon', 'public.share_link_aliases', 'SELECT'), 'anon cannot read the share-link view');
SELECT ok(NOT has_table_privilege('anon', 'public.share_card_regen_queue', 'SELECT'), 'anon cannot read the regen queue');

-- ── The fixture's own votes already went through the trigger ───────────────
SELECT is(
  (SELECT alias FROM public.url_aliases WHERE source = 'auto' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'elon-on-lex-fridman', 'first vote minted speaker-first-name-on-show');
SELECT is(
  (SELECT alias FROM public.url_aliases WHERE source = 'auto' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004'),
  'marc-on-tim-ferriss', 'a trailing "Show" is dropped from the show part');

-- A later vote mints nothing new.
INSERT INTO public.nomination_signatures (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001', 'Late', 'Voter', 'late@test.dlogos', 'lexelo99', 99);
SELECT is(
  (SELECT count(*)::int FROM public.url_aliases WHERE source = 'auto' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  1, 'a second vote does not mint a second auto alias');

-- ── The show part ──────────────────────────────────────────────────────────
INSERT INTO public.podcasts (id, name, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a1', 'The Diary Of A CEO with Steven Bartlett', 'doac-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a2', 'This Past Weekend w/ Theo Von', 'tpw-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a3', 'The Joe Rogan Experience', 'jre-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a4', 'Pod Save America', 'psa-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a5', 'The Beyond Tomorrow Podcast with Julian Issa', 'btp-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a6', 'All-In with Chamath, Jason, Sacks & Friedberg', 'allin-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a7', 'Theo Von: This Past Weekend w/ Friends', 'theo-t1');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a1'), 'diary-of-a-ceo', 'cut at " with ", leading "The" dropped');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a2'), 'this-past-weekend', 'cut at " w/ "');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a3'), 'joe-rogan-experience', 'whole words up to 20 chars');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a4'), 'pod-save-america', 'a LEADING generic word stays');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a5'), 'beyond-tomorrow', 'trailing "podcast" dropped after the cut');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a6'), 'all-in', 'one word before " with " is enough to cut');
SELECT is(public.nomination_alias_show('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a7'), 'theo-von', 'the FIRST separator cuts, not the last');

-- ── The speaker part and the ladder ────────────────────────────────────────
INSERT INTO public.profiles (id, profile_type, first_name, last_name, x_handle, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b1', 'reserved', 'Elon', 'Tusk', '@elontusk', 'elon-tusk-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b2', 'reserved', 'Elon', 'Tusk', '@elontusk2', 'elon-tusk-t2'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b3', 'reserved', 'Dr', 'John Vervaeke', '@vervaeke', 'john-vervaeke-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b4', 'reserved', 'อันโดรเมด้า', 'ชุน', '@chenrcj', 'chun-t1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b5', 'reserved', 'Dr', NULL, '@onlyhonorific', 'dr-t1');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b1'),
  'elon-tusk-on-lex-fridman', 'first-name collision steps to the full name');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b2'),
  'elon-tusk-on-lex-fridman-2', 'full-name collision steps to a number');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b3'),
  'john-on-lex-fridman', 'an honorific is not a first name');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b4'),
  'chenrcj-on-lex-fridman', 'a name with no Latin letters falls back to the handle');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b5'),
  'onlyhonorific-on-lex-fridman', 'a name that is only an honorific falls back to the handle');

-- An admin alias holds its name: Marc on Lex cannot take "marc-on-lex-fridman".
INSERT INTO public.url_aliases (alias, entity_type, podcast_id, source)
VALUES ('marc-on-lex-fridman', 'podcast', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'admin');
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004'),
  'marc-andreessen-on-lex-fridman', 'an admin-held name is skipped, not taken');

-- Idempotent: the pair already has one, so it is returned, not re-minted.
SELECT is(public.ensure_nomination_alias('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004'),
  'marc-andreessen-on-lex-fridman', 'ensure returns the existing auto alias');

-- ── Precedence (the view) ──────────────────────────────────────────────────
INSERT INTO public.url_aliases (alias, entity_type, podcast_id, profile_id, source, created_at)
VALUES ('saylor-campaign', 'nomination', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001', 'admin', now() - interval '1 day');
SELECT is(
  (SELECT alias FROM public.share_link_aliases WHERE entity_type = 'nomination' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'saylor-campaign', 'an enabled admin link wins over the auto alias');
UPDATE public.url_aliases SET disabled = true WHERE alias = 'saylor-campaign';
SELECT is(
  (SELECT alias FROM public.share_link_aliases WHERE entity_type = 'nomination' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  'elon-on-lex-fridman', 'a disabled admin link hands the share back to the auto alias');

-- ── Two first votes in one statement mint one alias ────────────────────────
INSERT INTO public.profiles (id, profile_type, first_name, last_name, x_handle, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-1000000000b6', 'reserved', 'Sam', 'Harris', '@samharris_t1', 'sam-harris-t1');
INSERT INTO public.nomination_signatures (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a3', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b6', 'Bulk', 'One', 'bulk1@test.dlogos', 'bulkone1', 1),
  ('aaaaaaaa-aaaa-aaaa-aaaa-2000000000a3', 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b6', 'Bulk', 'Two', 'bulk2@test.dlogos', 'bulktwo2', 2);
SELECT is(
  (SELECT count(*)::int FROM public.url_aliases WHERE source = 'auto' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-2000000000a3' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b6'),
  1, 'a bulk insert of two first votes mints exactly one auto alias');
SELECT is(
  (SELECT alias FROM public.url_aliases WHERE source = 'auto' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-2000000000a3' AND profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-1000000000b6'),
  'sam-on-joe-rogan-experience', 'the bulk-minted alias is the first rung');

-- ── The trigger never fails a vote ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ensure_nomination_alias(p_podcast_id uuid, p_profile_id uuid)
RETURNS text LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$;
SELECT lives_ok(
  $$INSERT INTO public.nomination_signatures (podcast_id, nominee_profile_id, first_name, last_name, email, invite_code, signature_number)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001', 'Brave', 'Voter', 'brave@test.dlogos', 'allelo01', 1)$$,
  'a naming failure does not fail the vote');

-- ── The queue dedupes a NULL ref ───────────────────────────────────────────
INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, reason) VALUES ('podcast', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'test');
SELECT throws_ok(
  $$INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, reason) VALUES ('podcast', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'again')$$,
  '23505', NULL, 'a podcast row with a NULL profile_id is still unique');

-- The admin hub enqueues with exactly this upsert (pages/api/v2/admin/hub/links.ts,
-- onConflict "entity_type,podcast_id,profile_id"). It must infer the NULLS NOT
-- DISTINCT unique index as its arbiter for a row whose profile_id is NULL.
SELECT lives_ok(
  $$INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, profile_id, reason, attempts, last_error)
    VALUES ('podcast', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL, 'link created', 0, NULL)
    ON CONFLICT (entity_type, podcast_id, profile_id) DO UPDATE
      SET reason = EXCLUDED.reason, attempts = EXCLUDED.attempts, last_error = EXCLUDED.last_error$$,
  'the hub''s queue upsert infers the NULLS NOT DISTINCT index for a NULL ref');
SELECT is(
  (SELECT count(*)::int FROM public.share_card_regen_queue WHERE entity_type = 'podcast' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  1, 'the upsert updated the queued row instead of adding one');
SELECT is(
  (SELECT reason FROM public.share_card_regen_queue WHERE entity_type = 'podcast' AND podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
  'link created', 'the upsert took the new reason');

SELECT * FROM finish();
ROLLBACK;
