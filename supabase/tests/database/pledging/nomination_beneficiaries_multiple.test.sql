-- nomination_beneficiaries, up to three per nomination (20261008100000).
--
--   * At most three rows per nomination (position 1-3), one org at most once.
--   * chosen_by is enumerated (dlogos, speaker, show, fans) or NULL.
--   * The freeze is per row: a live pledge naming org A pins A's row only, so an
--     admin can still remove an un-pledged beneficiary and add new ones.
--   * get_nomination_page_beneficiary returns the primary plus the full list.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(14);

INSERT INTO public.verified_organizations
  (id, name, website_url, display_description, ein, is_501c3_verified, is_active)
VALUES
  ('00000000-0000-4000-8000-0000000003a1', 'Multi Org A', 'https://a.test', 'A.', '11-0000001', true, true),
  ('00000000-0000-4000-8000-0000000003a2', 'Multi Org B', 'https://b.test', 'B.', '11-0000002', true, true),
  ('00000000-0000-4000-8000-0000000003a3', 'Multi Org C', 'https://c.test', 'C.', '11-0000003', true, true),
  ('00000000-0000-4000-8000-0000000003a4', 'Multi Org D', 'https://d.test', 'D.', '11-0000004', true, true);

-- Tim Ferriss Show x Marc Andreessen, pledging on.
UPDATE public.podcasts
   SET page_config = COALESCE(page_config, '{}'::jsonb) || '{"pledge_enabled": true}'::jsonb
 WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003';

-- ─── 1-3. Three beneficiaries fit ────────────────────────────────────────────
SELECT lives_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (id, podcast_id, nominee_profile_id, organization_id, organization_name_snapshot, position, chosen_by)
     VALUES
       ('00000000-0000-4000-8000-0000000003b1', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004', '00000000-0000-4000-8000-0000000003a1', 'Multi Org A', 1, 'dlogos'),
       ('00000000-0000-4000-8000-0000000003b2', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004', '00000000-0000-4000-8000-0000000003a2', 'Multi Org B', 2, 'speaker'),
       ('00000000-0000-4000-8000-0000000003b3', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004', '00000000-0000-4000-8000-0000000003a3', 'Multi Org C', 3, NULL) $$,
  'a nomination holds three beneficiaries at positions 1-3'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (podcast_id, nominee_profile_id, organization_id, organization_name_snapshot, position)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
             '00000000-0000-4000-8000-0000000003a4', 'Multi Org D', 4) $$,
  '23514', NULL,
  'a fourth position is refused by the position check'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (podcast_id, nominee_profile_id, organization_id, organization_name_snapshot, position)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
             '00000000-0000-4000-8000-0000000003a4', 'Multi Org D', 2) $$,
  '23505', NULL,
  'a second row at a taken position is refused'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET position = 3
     WHERE id = '00000000-0000-4000-8000-0000000003b1' $$,
  '23505', NULL,
  'moving a row onto a taken position is refused'
);

-- ─── 5-6. One org at most once; chosen_by enumerated ─────────────────────────
DELETE FROM public.nomination_beneficiaries WHERE id = '00000000-0000-4000-8000-0000000003b3';

SELECT throws_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (podcast_id, nominee_profile_id, organization_id, organization_name_snapshot, position)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
             '00000000-0000-4000-8000-0000000003a1', 'Multi Org A', 3) $$,
  '23505', NULL,
  'the same organization cannot appear twice on one nomination'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries SET chosen_by = 'host'
     WHERE id = '00000000-0000-4000-8000-0000000003b1' $$,
  '23514', NULL,
  'chosen_by is limited to dlogos, speaker, show and fans'
);

-- ─── 7-11. The freeze is per row ─────────────────────────────────────────────
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status, recipient_organization_id)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-620000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
        5000, 0, 5000, 0, 100, 'confirmed', 'active',
        '00000000-0000-4000-8000-0000000003a1');

SELECT throws_ok(
  $$ DELETE FROM public.nomination_beneficiaries
     WHERE id = '00000000-0000-4000-8000-0000000003b1' $$,
  'PLD02', NULL,
  'the beneficiary a live pledge names cannot be removed'
);

SELECT lives_ok(
  $$ UPDATE public.nomination_beneficiaries SET chosen_by = 'fans'
     WHERE id = '00000000-0000-4000-8000-0000000003b1' $$,
  'its chosen_by label can still be corrected'
);

SELECT lives_ok(
  $$ DELETE FROM public.nomination_beneficiaries
     WHERE id = '00000000-0000-4000-8000-0000000003b2' $$,
  'a beneficiary no pledge names can still be removed'
);

SELECT lives_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (id, podcast_id, nominee_profile_id, organization_id, organization_name_snapshot, position, chosen_by)
     VALUES
       ('00000000-0000-4000-8000-0000000003b5', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004', '00000000-0000-4000-8000-0000000003a2', 'Multi Org B', 2, 'show'),
       ('00000000-0000-4000-8000-0000000003b6', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004', '00000000-0000-4000-8000-0000000003a4', 'Multi Org D', 3, NULL) $$,
  'beneficiaries can still be added once pledges exist'
);

SELECT is(
  (SELECT out_freezing_pledge_count
   FROM public.nomination_beneficiary_freeze_counts_by_org(ARRAY['aaaaaaaa-aaaa-aaaa-aaaa-200000000003'::uuid])
   WHERE out_organization_id = '00000000-0000-4000-8000-0000000003a1'),
  1::bigint,
  'freeze counts are reported per organization'
);

-- ─── 12-14. The page read lists all three, primary first ────────────────────
SELECT is(
  jsonb_array_length(public.get_nomination_page_beneficiary('tim-ferriss', 'marc-andreessen-test1')->'beneficiaries'),
  3,
  'the page read returns every beneficiary'
);

SELECT is(
  public.get_nomination_page_beneficiary('tim-ferriss', 'marc-andreessen-test1')->'organization'->>'id',
  '00000000-0000-4000-8000-0000000003a1',
  'the top-level beneficiary is position 1, as before'
);

SELECT is(
  (SELECT string_agg(b->>'chosen_by', ',' ORDER BY (b->>'position')::int)
   FROM jsonb_array_elements(
     public.get_nomination_page_beneficiary('tim-ferriss', 'marc-andreessen-test1')->'beneficiaries') b),
  'fans,show,dlogos',
  'each beneficiary carries its chosen_by, NULL derived to dlogos'
);

SELECT * FROM finish();
ROLLBACK;
