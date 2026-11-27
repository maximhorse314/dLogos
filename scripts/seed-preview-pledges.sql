-- Seed realistic pledge data into a Supabase PREVIEW BRANCH database.
--
-- PREVIEW BRANCHES ONLY. Never run against staging or production: this writes
-- money-table rows. The runner guard lives in the invocation, not here, so
-- keep using: psql "$PREVIEW_DB_URL" -v ON_ERROR_STOP=1 -f scripts/seed-preview-pledges.sql
--
-- What it seeds, and why these shapes: one row for most of the lifecycle pairs
-- the P0 pair CHECK admits, so /pledges, the stats RPC, the release queue and
-- the admin surfaces all have something real to render, and so the INSERTs
-- themselves exercise the new constraints (pair CHECK, event-type CHECK,
-- pending-draft unique index, attempts unique key). Backers/nominee/podcast
-- are taken from whatever seed.sql created — nothing here hardcodes ids.
--
-- Idempotent: fixed synthetic UUIDs + ON CONFLICT DO NOTHING, so re-running
-- adds nothing and changes nothing.

BEGIN;

-- ---------------------------------------------------------------------------
-- Beneficiary organizations
-- ---------------------------------------------------------------------------
INSERT INTO public.verified_organizations
  (id, name, website_url, display_description, cause_category, ein, is_501c3_verified, is_active)
VALUES
  ('feed0000-0000-4000-8000-000000000001', 'Against Malaria Foundation',
   'https://www.againstmalaria.com', 'Funds long-lasting insecticidal nets.',
   'global-health', '20-3069841', true, true),
  ('feed0000-0000-4000-8000-000000000002', 'St. Jude Children''s Research Hospital',
   'https://www.stjude.org', 'Pediatric treatment and research facility.',
   'health', '62-0646012', true, true)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Actors: 1 podcast, 1 nominee (with a handle), 6 distinct backers.
-- Deterministic picks (alphabetical) so re-runs choose the same rows.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_podcast   public.podcasts%ROWTYPE;
  v_nominee   public.profiles%ROWTYPE;
  v_backers   UUID[];
  v_org1 UUID := 'feed0000-0000-4000-8000-000000000001';
  v_org2 UUID := 'feed0000-0000-4000-8000-000000000002';
  v_now  TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_podcast FROM public.podcasts ORDER BY name LIMIT 1;
  IF v_podcast.id IS NULL THEN RAISE EXCEPTION 'seed.sql provided no podcasts'; END IF;

  SELECT * INTO v_nominee FROM public.profiles
    WHERE x_handle IS NOT NULL ORDER BY x_handle LIMIT 1;
  IF v_nominee.id IS NULL THEN RAISE EXCEPTION 'seed.sql provided no handle-carrying profiles'; END IF;

  SELECT COALESCE(array_agg(id), ARRAY[]::UUID[]) INTO v_backers FROM (
    SELECT id FROM public.profiles WHERE id <> v_nominee.id ORDER BY created_at, id LIMIT 6
  ) b;
  IF COALESCE(array_length(v_backers, 1), 0) < 6 THEN
    RAISE EXCEPTION 'seed.sql provided fewer than 7 profiles';
  END IF;

  -- -------------------------------------------------------------------------
  -- Pledges. Pairs used: (pending,none), (confirmed,active) x2,
  -- (confirmed,scheduled_for_charge), (confirmed,expired),
  -- (canceled,canceled), (confirmed,charged). All conditional-only (0:100).
  -- fee = max(50c, 5%); consent columns populated plausibly (nothing at the
  -- DB layer validates the hash — the app re-derives it on real consents).
  -- -------------------------------------------------------------------------
  INSERT INTO public.podcast_pledges
    (id, podcast_id, x_handle, nominee_profile_id, backer_id,
     total_amount_cents, send_now_amount_cents, send_later_amount_cents,
     split_now_percent, split_later_percent, fee_cents, earmark_cents, currency,
     status, conditional_status,
     recipient_organization_id, recipient_organization_name_snapshot,
     podcast_name_snapshot, podcast_slug_snapshot, guest_name_snapshot,
     customer_email, customer_name, is_public, expires_at,
     consent_text_version, consent_text_hash, consent_text_snapshot,
     consent_render_snapshot, consent_confirmed_at, created_at, updated_at)
  VALUES
    -- draft: card never saved
    ('feed0000-0000-4000-8000-00000000a001', v_podcast.id, v_nominee.x_handle, v_nominee.id, v_backers[1],
     2500, 0, 2500, 0, 100, 125, 2375, 'usd', 'pending', 'none',
     v_org1, 'Against Malaria Foundation',
     v_podcast.name, v_podcast.slug, 'Seed Nominee',
     'seed-backer-1@preview.test', 'Seed Backer One', true, v_now + INTERVAL '90 days',
     'seed-v1', NULL, NULL, NULL, NULL, v_now - INTERVAL '2 days', v_now - INTERVAL '2 days'),
    -- live pledges, window open
    ('feed0000-0000-4000-8000-00000000a002', v_podcast.id, v_nominee.x_handle, v_nominee.id, v_backers[2],
     10000, 0, 10000, 0, 100, 500, 9500, 'usd', 'confirmed', 'active',
     v_org1, 'Against Malaria Foundation',
     v_podcast.name, v_podcast.slug, 'Seed Nominee',
     'seed-backer-2@preview.test', 'Seed Backer Two', true, v_now + INTERVAL '80 days',
     'seed-v1', 'seedhash-a002', 'I pledge $100, charged only if the episode happens before the date shown.',
     '{"total_cents":10000,"fee_cents":500,"recipient":"Against Malaria Foundation"}'::jsonb,
     v_now - INTERVAL '10 days', v_now - INTERVAL '10 days', v_now - INTERVAL '10 days'),
    ('feed0000-0000-4000-8000-00000000a003', v_podcast.id, v_nominee.x_handle, v_nominee.id, v_backers[3],
     50000, 0, 50000, 0, 100, 2500, 47500, 'usd', 'confirmed', 'active',
     v_org2, 'St. Jude Children''s Research Hospital',
     v_podcast.name, v_podcast.slug, 'Seed Nominee',
     'seed-backer-3@preview.test', 'Seed Backer Three', true, v_now + INTERVAL '85 days',
     'seed-v1', 'seedhash-a003', 'I pledge $500, charged only if the episode happens before the date shown.',
     '{"total_cents":50000,"fee_cents":2500,"recipient":"St. Jude Children''s Research Hospital"}'::jsonb,
     v_now - INTERVAL '5 days', v_now - INTERVAL '5 days', v_now - INTERVAL '5 days'),
    -- staged for charge (episode verified)
    ('feed0000-0000-4000-8000-00000000a004', v_podcast.id, v_nominee.x_handle, v_nominee.id, v_backers[4],
     20000, 0, 20000, 0, 100, 1000, 19000, 'usd', 'confirmed', 'scheduled_for_charge',
     v_org1, 'Against Malaria Foundation',
     v_podcast.name, v_podcast.slug, 'Seed Nominee',
     'seed-backer-4@preview.test', 'Seed Backer Four', true, v_now + INTERVAL '30 days',
     'seed-v1', 'seedhash-a004', 'I pledge $200, charged only if the episode happens before the date shown.',
     '{"total_cents":20000,"fee_cents":1000,"recipient":"Against Malaria Foundation"}'::jsonb,
     v_now - INTERVAL '40 days', v_now - INTERVAL '40 days', v_now - INTERVAL '1 day'),
    -- lapsed
    ('feed0000-0000-4000-8000-00000000a005', v_podcast.id, v_nominee.x_handle, v_nominee.id, v_backers[5],
     5000, 0, 5000, 0, 100, 250, 4750, 'usd', 'confirmed', 'expired',
     v_org2, 'St. Jude Children''s Research Hospital',
     v_podcast.name, v_podcast.slug, 'Seed Nominee',
     'seed-backer-5@preview.test', 'Seed Backer Five', true, v_now - INTERVAL '3 days',
     'seed-v1', 'seedhash-a005', 'I pledge $50, charged only if the episode happens before the date shown.',
     '{"total_cents":5000,"fee_cents":250,"recipient":"St. Jude Children''s Research Hospital"}'::jsonb,
     v_now - INTERVAL '95 days', v_now - INTERVAL '95 days', v_now - INTERVAL '3 days'),
    -- revoked
    ('feed0000-0000-4000-8000-00000000a006', v_podcast.id, v_nominee.x_handle, v_nominee.id, v_backers[6],
     7500, 0, 7500, 0, 100, 375, 7125, 'usd', 'canceled', 'canceled',
     v_org1, 'Against Malaria Foundation',
     v_podcast.name, v_podcast.slug, 'Seed Nominee',
     'seed-backer-6@preview.test', 'Seed Backer Six', true, v_now + INTERVAL '60 days',
     'seed-v1', 'seedhash-a006', 'I pledge $75, charged only if the episode happens before the date shown.',
     '{"total_cents":7500,"fee_cents":375,"recipient":"Against Malaria Foundation"}'::jsonb,
     v_now - INTERVAL '20 days', v_now - INTERVAL '20 days', v_now - INTERVAL '4 days'),
    -- charged (episode happened, money moved)
    ('feed0000-0000-4000-8000-00000000a007', v_podcast.id, v_nominee.x_handle, v_nominee.id, v_backers[1],
     30000, 0, 30000, 0, 100, 1500, 28500, 'usd', 'confirmed', 'charged',
     v_org2, 'St. Jude Children''s Research Hospital',
     v_podcast.name, v_podcast.slug, 'Seed Nominee',
     'seed-backer-1@preview.test', 'Seed Backer One', true, v_now + INTERVAL '10 days',
     'seed-v1', 'seedhash-a007', 'I pledge $300, charged only if the episode happens before the date shown.',
     '{"total_cents":30000,"fee_cents":1500,"recipient":"St. Jude Children''s Research Hospital"}'::jsonb,
     v_now - INTERVAL '70 days', v_now - INTERVAL '70 days', v_now - INTERVAL '2 days')
  ON CONFLICT (id) DO NOTHING;

  -- Ledger row for the charged pledge
  INSERT INTO public.podcast_pledge_transactions
    (id, pledge_id, transaction_type, amount_cents, status, stripe_payment_intent_id, created_at)
  VALUES
    ('feed0000-0000-4000-8000-00000000b001', 'feed0000-0000-4000-8000-00000000a007',
     'send_later_charge', 30000, 'succeeded', 'pi_seed_preview_a007', v_now - INTERVAL '2 days')
  ON CONFLICT (id) DO NOTHING;

  -- Reservation rows (attempts) for the two live pledges
  INSERT INTO public.podcast_pledge_charge_attempts
    (id, pledge_id, purpose, attempt_key, stripe_intent_id, status)
  VALUES
    ('feed0000-0000-4000-8000-00000000c001', 'feed0000-0000-4000-8000-00000000a002',
     'setup', 'feed0000-0000-4000-8000-00000000d001', 'seti_seed_a002', 'succeeded'),
    ('feed0000-0000-4000-8000-00000000c002', 'feed0000-0000-4000-8000-00000000a003',
     'setup', 'feed0000-0000-4000-8000-00000000d002', 'seti_seed_a003', 'succeeded'),
    ('feed0000-0000-4000-8000-00000000c003', 'feed0000-0000-4000-8000-00000000a007',
     'conditional_charge', 'feed0000-0000-4000-8000-00000000d003', 'pi_seed_preview_a007', 'succeeded')
  ON CONFLICT (id) DO NOTHING;

  -- Timeline events (types from the enforced union only)
  INSERT INTO public.podcast_pledge_events (id, pledge_id, event_type, description, payload)
  VALUES
    ('feed0000-0000-4000-8000-00000000e001', 'feed0000-0000-4000-8000-00000000a002', 'pledge_created', 'Seeded pledge.', '{"seed":true}'),
    ('feed0000-0000-4000-8000-00000000e002', 'feed0000-0000-4000-8000-00000000a002', 'later_portion_activated', 'Card saved; window open.', '{"seed":true}'),
    ('feed0000-0000-4000-8000-00000000e003', 'feed0000-0000-4000-8000-00000000a003', 'pledge_created', 'Seeded pledge.', '{"seed":true}'),
    ('feed0000-0000-4000-8000-00000000e004', 'feed0000-0000-4000-8000-00000000a003', 'later_portion_activated', 'Card saved; window open.', '{"seed":true}'),
    ('feed0000-0000-4000-8000-00000000e005', 'feed0000-0000-4000-8000-00000000a004', 'release_verified', 'Episode verified; staged for charge.', '{"seed":true}'),
    ('feed0000-0000-4000-8000-00000000e006', 'feed0000-0000-4000-8000-00000000a005', 'later_charge_expired', 'Window lapsed.', '{"seed":true}'),
    ('feed0000-0000-4000-8000-00000000e007', 'feed0000-0000-4000-8000-00000000a006', 'later_charge_canceled', 'Backer revoked.', '{"seed":true}'),
    ('feed0000-0000-4000-8000-00000000e008', 'feed0000-0000-4000-8000-00000000a007', 'later_charge_succeeded', 'Conditional charge captured.', '{"seed":true}')
  ON CONFLICT (id) DO NOTHING;
END $$;

COMMIT;

-- ---------------------------------------------------------------------------
-- The nomination itself. The guest page 404s a pairing with zero signatures
-- (pages/podcasts/[slug]/guests/[xHandle]/index.tsx:928), and a pledge board
-- with no votes under it would be dishonest anyway — every pledger here is
-- also a voter, plus a few voters who have not pledged.
-- ---------------------------------------------------------------------------
BEGIN;
DO $$
DECLARE
  v_podcast_id UUID;
  v_nominee public.profiles%ROWTYPE;
  v_backers UUID[];
  i INT;
BEGIN
  SELECT DISTINCT podcast_id INTO v_podcast_id FROM public.podcast_pledges;
  SELECT * INTO v_nominee FROM public.profiles
    WHERE id = (SELECT DISTINCT nominee_profile_id FROM public.podcast_pledges);
  SELECT COALESCE(array_agg(id), ARRAY[]::UUID[]) INTO v_backers FROM (
    SELECT id FROM public.profiles WHERE id <> v_nominee.id ORDER BY created_at, id LIMIT 9
  ) b;

  FOR i IN 1..LEAST(9, array_length(v_backers, 1)) LOOP
    INSERT INTO public.nomination_signatures
      (id, podcast_id, x_handle, nominee_profile_id, signer_id,
       first_name, last_name, email, display_name, is_public, invite_code,
       comment, source, created_at)
    VALUES
      (('feed0000-0000-4000-8000-00000000f00' || i)::uuid,
       v_podcast_id, v_nominee.x_handle, v_nominee.id, v_backers[i],
       'Seed', 'Voter ' || i, 'seed-voter-' || i || '@preview.test',
       'Seed Voter ' || i, true, 'SEED' || i,
       CASE WHEN i <= 3 THEN 'Would genuinely love this conversation.' END,
       'app', NOW() - (i || ' days')::interval)
    ON CONFLICT (id) DO NOTHING;
  END LOOP;
END $$;
COMMIT;
