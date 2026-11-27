-- Deterministic test fixture for nominee identity migration.
-- IDs use the pattern aaaaaaaa-aaaa-aaaa-aaaa-XXXXXXXXXXXX where X is a counter
-- so assertions can reference them by literal.
--
-- Verified against schema as of 2026-05-21:
--   profiles, podcasts (id renamed from taddy_id in 20250829),
--   nomination_signatures, nomination_catalysts, podcast_nomination_metadata
--     (column is page_views_count, not page_views — added in 20260107213233),
--   topics, podcast_pledges (column is backer_id, status enum is
--     'pending'|'confirmed'|'expired'|'failed').

-- Profiles (signers and one podcast host)
INSERT INTO public.profiles (id, first_name, last_name, email, x_handle) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 'Alice',   'Signer',  'alice@test.dlogos',  '@alice'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000002', 'Bob',     'Signer',  'bob@test.dlogos',    '@bob'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000003', 'Carol',   'Signer',  'carol@test.dlogos',  '@carol'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000004', 'Dan',     'Signer',  'dan@test.dlogos',    NULL),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000005', 'Eve',     'Signer',  'eve@test.dlogos',    '@eve'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000006', 'Frank',   'Signer',  'frank@test.dlogos',  '@frank'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000007', 'Grace',   'Signer',  'grace@test.dlogos',  '@grace'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000008', 'Heidi',   'Signer',  'heidi@test.dlogos',  '@heidi'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-000000000009', 'LexHost', 'Fridman', 'host@test.dlogos',   '@lexfridman');

-- Nominee profiles (public figures who can be nominated; profile_type='reserved').
-- These are the profiles-side canonical records for the nominees below.
-- The slug is deliberately set to avoid the auto-slug trigger collision check in test transactions.
INSERT INTO public.profiles (id, profile_type, first_name, last_name, x_handle, bio, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-100000000001', 'reserved', 'Elon',     'Musk',      '@elonmusk',      'Tesla, SpaceX',  'elon-musk-test1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-100000000002', 'reserved', 'Sam',      'Altman',    '@sama',           'OpenAI CEO',     'sam-altman-test1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-100000000003', 'reserved', 'Naval',    'Ravikant',  '@naval',          'AngelList',      'naval-ravikant-test1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-100000000004', 'reserved', 'Marc',     'Andreessen','@pmarca',         'a16z',           'marc-andreessen-test1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-100000000005', 'reserved', 'Tucker',   'Carlson',   '@tuckercarlson',  'Journalist',     'tucker-carlson-test1');

-- Podcasts (host_x_handle is nullable)
INSERT INTO public.podcasts (id, name, slug, host_x_handle) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'Lex Fridman Podcast', 'lex-fridman', '@lexfridman'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'All-In',              'all-in',      NULL),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'Tim Ferriss Show',    'tim-ferriss', NULL);

-- Nominations (nomination_signatures = source of truth for votes)
-- Lex: 3 nominees (Elon, Sama, Naval). Elon has 4 signers, Sama has 2, Naval has 1.
-- All-In: 1 nominee (Tucker). 2 signers.
-- Tim: 1 nominee (Marc). 1 signer.
INSERT INTO public.nomination_signatures
  (id, podcast_id, x_handle, signer_id, first_name, last_name, email, invite_code, signature_number, comment, is_featured) VALUES
  -- Lex × Elon (4 signatures)
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 'Alice', 'Signer', 'alice@test.dlogos', 'lexelo01', 1, 'Need this!', true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000002', 'Bob',   'Signer', 'bob@test.dlogos',   'lexelo02', 2, NULL,        false),
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000003', 'Carol', 'Signer', 'carol@test.dlogos', 'lexelo03', 3, 'AGI talk',  false),
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk', NULL,                                       'Dan',   'Signer', 'dan@test.dlogos',   'lexelo04', 4, NULL,        false),
  -- Lex × Sama (2)
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000005', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@sama',     'aaaaaaaa-aaaa-aaaa-aaaa-000000000005', 'Eve',   'Signer', 'eve@test.dlogos',   'lexsam01', 1, 'Yes!',      true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000006', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@sama',     'aaaaaaaa-aaaa-aaaa-aaaa-000000000006', 'Frank', 'Signer', 'frank@test.dlogos', 'lexsam02', 2, NULL,        false),
  -- Lex × Naval (1)
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000007', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@naval',    'aaaaaaaa-aaaa-aaaa-aaaa-000000000007', 'Grace', 'Signer', 'grace@test.dlogos', 'lexnav01', 1, NULL,        false),
  -- All-In × Tucker (2)
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000008', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', '@tuckercarlson', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000008', 'Heidi', 'Signer', 'heidi@test.dlogos', 'aintuc01', 1, 'Real talk', true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000009', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', '@tuckercarlson', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 'Alice', 'Signer', 'alice@test.dlogos', 'aintuc02', 2, NULL,        false),
  -- Tim × Marc (1)
  ('aaaaaaaa-aaaa-aaaa-aaaa-300000000010', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000003', '@pmarca',   'aaaaaaaa-aaaa-aaaa-aaaa-000000000002', 'Bob',   'Signer', 'bob@test.dlogos',   'timmar01', 1, 'It''s time', false);

-- Nomination catalysts (1 per top nominee)
INSERT INTO public.nomination_catalysts (id, podcast_id, x_handle, name, descriptor, display_order) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-400000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk',      'Walter Isaacson', 'Biographer', 0),
  ('aaaaaaaa-aaaa-aaaa-aaaa-400000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', '@tuckercarlson', 'Glenn Greenwald', 'Journalist', 0);

-- Nomination metadata (page views). Column is page_views_count (added in 20260107213233).
INSERT INTO public.podcast_nomination_metadata (podcast_id, x_handle, page_views_count) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk',      1500),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@sama',           800),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', '@tuckercarlson',  600);

-- Topics (a mix of speaker-scoped and podcast-level).
-- speaker_x_handle nullable; type CHECK ('statement','question').
INSERT INTO public.topics (id, podcast_id, speaker_x_handle, type, title, creator_id) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-500000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk', 'question',  'When Mars colony?',     'aaaaaaaa-aaaa-aaaa-aaaa-000000000001'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-500000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk', 'statement', 'Neuralink ethics',      'aaaaaaaa-aaaa-aaaa-aaaa-000000000002'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-500000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', NULL,        'question',  'Best episode ever?',    'aaaaaaaa-aaaa-aaaa-aaaa-000000000003');

-- Pledges (one per nominee for Lex). Schema (verified via \d at fixture time):
--   backer_id (not signer_id), status enum ('pending','confirmed','expired','failed'),
--   total_amount_cents / send_now_amount_cents / split_now_percent / split_later_percent
--   added in 20260407000002_split_podcast_pledges.sql — all NOT NULL.
--
-- The legacy `amount_cents` column was dropped in 20260812100102 (it duplicated
-- total_amount_cents); these rows no longer set it.
--
-- SHAPE: conditional-only (0:100, send_now = 0) at (confirmed, 'expired') — a
-- real staging shape (the sweeper closed the window on a live conditional leg)
-- and the most common one there, 10 of staging's 20 rows.
--
-- These rows used to be (confirmed, 'none'), the pre-D1 100:0 "send now" shape.
-- That pair is NO LONGER LEGAL: podcast_pledges_status_pair_check (20260812100103)
-- ships the computed closure of the conditional-only lifecycle, and under D1 no
-- send-now charge is ever created, so nothing can produce (confirmed, 'none').
-- Leaving it here would fail every test that loads this fixture.
--
-- Both rows are still deliberately OUTSIDE pledge_counts_publicly(): an expired
-- conditional leg does not count toward a public total, so a test asserting a
-- public total over these fixtures should expect them to be excluded.
INSERT INTO public.podcast_pledges
  (id, podcast_id, x_handle, backer_id, total_amount_cents,
   send_now_amount_cents, send_later_amount_cents,
   split_now_percent, split_later_percent,
   currency, status, conditional_status, customer_email, customer_name) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@elonmusk',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000001', 5000, 0, 5000, 0, 100,
   'usd', 'confirmed', 'expired', 'alice@test.dlogos', 'Alice Signer'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-600000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', '@sama',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000005', 2500, 0, 2500, 0, 100,
   'usd', 'confirmed', 'expired', 'eve@test.dlogos',   'Eve Signer');
