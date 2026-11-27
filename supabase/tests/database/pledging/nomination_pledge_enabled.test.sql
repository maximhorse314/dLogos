-- nomination_pledge_enabled (20261014130000): the per-nomination pledging switch.
-- Under test: NULL uses the show's switch, a nomination override wins either way, a
-- podcast-level read (no nominee) follows the show, and the page reads follow the rule.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

SELECT col_is_null('public', 'podcast_nomination_metadata', 'pledge_enabled',
  'the override is nullable: NULL means use the show');

-- Lex Fridman, show switch OFF to start.
UPDATE public.podcasts
   SET page_config = COALESCE(page_config, '{}'::jsonb) || '{"pledge_enabled": false}'::jsonb
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001';

SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
    (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  FALSE, 'no override and the show off: no pledges');

INSERT INTO public.podcast_nomination_metadata (podcast_id, nominee_profile_id, pledge_enabled)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', p.id, TRUE
  FROM public.profiles p WHERE p.x_handle = '@elonmusk'
ON CONFLICT (podcast_id, nominee_profile_id) DO UPDATE SET pledge_enabled = EXCLUDED.pledge_enabled;

SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
    (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  TRUE, 'an override of TRUE takes pledges on a show that is off');

SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
    (SELECT id FROM public.profiles WHERE x_handle = '@sama')),
  FALSE, 'another nomination on the same show still follows the show');

SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL),
  FALSE, 'a podcast-level read follows the show');

-- Show ON, Elon's override FALSE.
UPDATE public.podcasts
   SET page_config = page_config || '{"pledge_enabled": true}'::jsonb
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001';
UPDATE public.podcast_nomination_metadata
   SET pledge_enabled = FALSE
 WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
   AND nominee_profile_id = (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk');

SELECT is(
  public.nomination_pledge_enabled('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
    (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')),
  FALSE, 'an override of FALSE refuses pledges on a show that is on');

SELECT is(
  (public.get_nomination_page_pledging(
     (SELECT slug FROM public.podcasts WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
     (SELECT slug FROM public.profiles WHERE x_handle = '@elonmusk')
   )->>'pledge_enabled')::boolean,
  FALSE, 'the nomination page read follows the override');

SELECT is(
  (public.get_nomination_page_pledging(
     (SELECT slug FROM public.podcasts WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'),
     (SELECT slug FROM public.profiles WHERE x_handle = '@sama')
   )->>'pledge_enabled')::boolean,
  TRUE, 'and a nomination with no override follows the show');

SELECT * FROM finish();
ROLLBACK;
