-- get_public_nomination_pledge_totals_by_cause (20261012120000): what each cause on a
-- nomination has been pledged. Under test: the same predicate as the headline total
-- (pledge_counts_publicly), private backers counted, pledges with no cause left out,
-- other nominees kept out, and service-role-only access.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

INSERT INTO public.verified_organizations
  (id, name, website_url, display_description, ein, is_501c3_verified, is_active)
VALUES
  ('00000000-0000-4000-8000-0000000004a1', 'Cause Org A', 'https://a.test', 'A.', '12-0000001', true, true),
  ('00000000-0000-4000-8000-0000000004a2', 'Cause Org B', 'https://b.test', 'B.', '12-0000002', true, true);

-- Lex x @elonmusk. One counting pledge per backer (the nomination slot index allows no more).
--   Org A: 1000 (backer 1, confirmed/active) + 700 (backer 5, confirmed/failed: a curable
--          decline still counts publicly) = 1700, 2 backers.
--   Org B: 2500 (backer 2, PRIVATE) = 2500, 1 backer.
--   No cause: 300 (backer 3). Counts in the headline total, not here.
--   Org A, revoked: 9900 (backer 8, canceled/canceled). Does not count.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, is_public, recipient_organization_id)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', b.backer, p.id, b.cents, 0, 0, 100, b.status, b.cond, b.pub, b.org
FROM public.profiles p,
  (VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000001'::uuid, 1000, 'confirmed', 'active',   TRUE,  '00000000-0000-4000-8000-0000000004a1'::uuid),
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000005'::uuid,  700, 'confirmed', 'failed',   TRUE,  '00000000-0000-4000-8000-0000000004a1'::uuid),
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000002'::uuid, 2500, 'confirmed', 'active',   FALSE, '00000000-0000-4000-8000-0000000004a2'::uuid),
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000003'::uuid,  300, 'confirmed', 'active',   TRUE,  NULL::uuid),
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000008'::uuid, 9900, 'canceled',  'canceled', TRUE,  '00000000-0000-4000-8000-0000000004a1'::uuid)
  ) AS b(backer, cents, status, cond, pub, org)
WHERE p.x_handle = '@elonmusk';

-- Lex x @sama: a pledge to Org A on ANOTHER nominee. Must not leak in.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, recipient_organization_id)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000004', p.id,
       400, 0, 0, 100, 'confirmed', 'active', '00000000-0000-4000-8000-0000000004a1'
FROM public.profiles p WHERE p.x_handle = '@sama';

CREATE TEMP TABLE elon_causes AS
SELECT * FROM public.get_public_nomination_pledge_totals_by_cause(
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')
);

SELECT is((SELECT count(*) FROM elon_causes), 2::bigint, 'one row per cause with countable pledges');
SELECT is((SELECT total_amount_cents FROM elon_causes WHERE organization_id = '00000000-0000-4000-8000-0000000004a1'),
          1700::bigint, 'a cause sums its countable pledges, a declined charge included, a revoked one not');
SELECT is((SELECT unique_backers FROM elon_causes WHERE organization_id = '00000000-0000-4000-8000-0000000004a1'),
          2::bigint, 'a cause counts its distinct backers');
SELECT is((SELECT total_amount_cents FROM elon_causes WHERE organization_id = '00000000-0000-4000-8000-0000000004a2'),
          2500::bigint, 'a private backer''s money counts for its cause');
SELECT is((SELECT count(*) FROM elon_causes WHERE organization_id IS NULL), 0::bigint,
          'pledges that name no cause are left out');
SELECT is(
  (SELECT total_amount_cents FROM public.get_public_nomination_pledge_totals_by_cause(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', (SELECT id FROM public.profiles WHERE x_handle = '@sama'))),
  400::bigint, 'another nominee''s pledges stay on that nominee');
SELECT ok(NOT has_function_privilege('anon', 'public.get_public_nomination_pledge_totals_by_cause(uuid, uuid)', 'EXECUTE'),
          'anon cannot call it');
SELECT ok(NOT has_function_privilege('authenticated', 'public.get_public_nomination_pledge_totals_by_cause(uuid, uuid)', 'EXECUTE'),
          'authenticated cannot call it');

SELECT * FROM finish();
ROLLBACK;
