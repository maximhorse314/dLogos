-- pledge_enabled_by_default (20261015100000): what a show with NO pledging switch of
-- its own gets. Under test: off when the row is absent or not exactly 'true', on when it
-- is 'true'; a show's explicit switch and a nomination's override still win; a stored
-- value that is not a JSON boolean is not the show's own choice (matches TypeScript).
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(7);

-- Lex Fridman with NO switch of its own, and no override for Elon.
UPDATE public.podcasts
   SET page_config = COALESCE(page_config, '{}'::jsonb) - 'pledge_enabled'
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001';
DELETE FROM public.podcast_nomination_metadata
 WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001';
DELETE FROM public.app_configs WHERE key = 'pledge_enabled_by_default';

SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
    (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  FALSE, 'no default row: a show with no switch takes no pledges (fail-closed)');

INSERT INTO public.app_configs (key, value) VALUES ('pledge_enabled_by_default', 'TRUE');
SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
    (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  FALSE, 'a default that is not exactly ''true'' reads as off');

UPDATE public.app_configs SET value = 'true' WHERE key = 'pledge_enabled_by_default';
SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
    (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  TRUE, 'default on: a show with no switch of its own takes pledges');

SELECT is(
  (public.get_nomination_page_pledging(
     (SELECT slug FROM public.podcasts WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
     (SELECT slug FROM public.profiles WHERE x_handle = '@elonmusk')
   )->>'pledge_enabled')::boolean,
  TRUE, 'and the nomination page read follows it');

UPDATE public.podcasts
   SET page_config = page_config || '{"pledge_enabled": "false"}'::jsonb
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001';
SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL),
  TRUE, 'a stored value that is not a JSON boolean is not the show''s own switch: it follows the default');

UPDATE public.podcasts
   SET page_config = page_config || '{"pledge_enabled": false}'::jsonb
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001';
SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL),
  FALSE, 'a show switched off stays off under a default of on');

INSERT INTO public.podcast_nomination_metadata (podcast_id, nominee_profile_id, pledge_enabled)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', p.id, TRUE
  FROM public.profiles p WHERE p.x_handle = '@elonmusk'
ON CONFLICT (podcast_id, nominee_profile_id) DO UPDATE SET pledge_enabled = EXCLUDED.pledge_enabled;
SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
    (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  TRUE, 'a nomination override still wins over a show switched off');

SELECT * FROM finish();
ROLLBACK;
