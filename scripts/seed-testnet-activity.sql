-- Seed MANY nominations with votes, boosts and pledges, so the whole app can be
-- judged with money on it: discovery chips, the landing activity band, the
-- nomination boards, Supporters' Boosting/Pledging tabs, /pledges, fan home.
--
-- WHERE IT MAY RUN. Preview branches freely. Staging (testnet) deliberately —
-- this writes money-table rows against real test users, so running it there is
-- an operator's explicit act, never CI's:
--
--   psql "$TESTNET_DB_URL" -v ON_ERROR_STOP=1 -f scripts/seed-testnet-activity.sql
--
-- NEVER against production. Every synthetic row is recognizable twice over:
-- ids under the fabricated 'ceed0000-…' prefix and payload/metadata {"seed":true}.
--
-- WHAT IT DOES, per pairing, for the N most-voted nominations that have a
-- nominee profile (N = 12, or `SET seed.pairs = '24';` first):
--   · flips the show's page_config.pledge_enabled on (idempotent jsonb write);
--   · assigns a beneficiary when the pairing has none — the product rule stands:
--     pledging is enabled by an admin assigning the beneficiary, and this script
--     is that admin act in bulk (set_by_role='admin', verified orgs only);
--   · 3–6 extra public votes, about half carrying a comment;
--   · 2–4 paid boosts ($5–$120), only when the nominee has an X handle
--     (the boosts table requires one — a real product constraint, not a seed
--     shortcut);
--   · 2–5 pledges: mostly (confirmed,active), every 3rd pairing one private
--     backer, every 4th a revoked row, every 5th a lapsed row — so privacy
--     counts, "not shown by choice", and terminal states all render somewhere.
--   · matching pledge_created / later_portion_activated events, and setup
--     reservations for the live pledges.
--
-- CONSTRAINTS IT RESPECTS BY CONSTRUCTION (these are the ones that bite):
--   · one slot-occupying pledge per (backer, podcast, nominee) — each backer is
--     used at most once per pairing;
--   · beneficiary rows precede pledges (the freeze trigger allows inserts, and
--     an existing assignment is never touched — ON CONFLICT DO NOTHING);
--   · pair CHECK: only admitted (status, conditional_status) pairs are written;
--   · every backer is also given a vote — a pledge board over zero votes is a
--     state the guest page treats as a 404.
--
-- Idempotent: deterministic md5-derived UUIDs + ON CONFLICT DO NOTHING.
-- Re-running adds nothing, changes nothing, and never duplicates.

BEGIN;

-- Deterministic v4-shaped UUID from a seed string; session-scoped helper.
CREATE OR REPLACE FUNCTION pg_temp.seed_uuid(key TEXT) RETURNS UUID AS $$
  SELECT (
    'ceed0000-' || substr(md5(key), 1, 4) || '-4' || substr(md5(key), 5, 3)
    || '-8' || substr(md5(key), 8, 3) || '-' || substr(md5(key), 11, 12)
  )::uuid
$$ LANGUAGE sql IMMUTABLE;

-- ---------------------------------------------------------------------------
-- Beneficiary organizations (verified + active, or the assignment trigger
-- refuses with PLD01). Digits-only EINs, matching every.org's own storage.
-- ---------------------------------------------------------------------------
INSERT INTO public.verified_organizations
  (id, name, website_url, display_description, cause_category, ein, is_501c3_verified, is_active)
VALUES
  (pg_temp.seed_uuid('org-amf'), 'Against Malaria Foundation',
   'https://www.againstmalaria.com', 'Funds long-lasting insecticidal nets.',
   'global-health', '203069841', true, true),
  (pg_temp.seed_uuid('org-stjude'), 'St. Jude Children''s Research Hospital',
   'https://www.stjude.org', 'Funds childhood cancer research and treatment.',
   'health', '620646012', true, true),
  (pg_temp.seed_uuid('org-aclu'), 'ACLU Foundation',
   'https://www.aclu.org', 'Defends civil liberties and the Bill of Rights.',
   'civil-rights', '136213516', true, true)
-- The table also carries UNIQUE(name): a DB where an admin already imported one
-- of these orgs (every.org import mints its own id) must reuse THAT row rather
-- than fail — so conflicts resolve by name, and the loop below re-reads ids by
-- name instead of trusting the synthetic ones.
ON CONFLICT (name) DO NOTHING;

DO $$
DECLARE
  v_pairs INT := COALESCE(NULLIF(current_setting('seed.pairs', true), '')::int, 12);
  v_orgs UUID[];
  v_org_names TEXT[] := ARRAY[
    'Against Malaria Foundation', 'St. Jude Children''s Research Hospital', 'ACLU Foundation'
  ];
  pairing RECORD;
  v_backers UUID[];
  v_backer RECORD;
  v_now TIMESTAMPTZ := NOW();
  v_org UUID; v_org_name TEXT;
  v_key TEXT; v_amount INT; v_fee INT;
  v_status TEXT; v_cond TEXT; v_public BOOLEAN;
  i INT; n INT := 0;
BEGIN
  SELECT ARRAY[
    (SELECT id FROM public.verified_organizations WHERE name = 'Against Malaria Foundation'),
    (SELECT id FROM public.verified_organizations WHERE name = 'St. Jude Children''s Research Hospital'),
    (SELECT id FROM public.verified_organizations WHERE name = 'ACLU Foundation')
  ] INTO v_orgs;

  FOR pairing IN
    SELECT s.podcast_id, s.nominee_profile_id,
           p.name AS podcast_name, p.slug AS podcast_slug,
           pr.x_handle, COUNT(*) AS vote_count,
           COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pr.first_name, pr.last_name)), ''), pr.slug, 'this guest') AS nominee_name
    FROM public.nomination_signatures s
    JOIN public.podcasts p ON p.id = s.podcast_id
    JOIN public.profiles pr ON pr.id = s.nominee_profile_id
    WHERE s.nominee_profile_id IS NOT NULL
    GROUP BY s.podcast_id, s.nominee_profile_id, p.name, p.slug, pr.x_handle, pr.first_name, pr.last_name, pr.slug
    ORDER BY COUNT(*) DESC, s.podcast_id, s.nominee_profile_id
    LIMIT v_pairs
  LOOP
    n := n + 1;
    v_org := v_orgs[1 + (n % 3)];
    v_org_name := v_org_names[1 + (n % 3)];

    -- The show takes pledges. Idempotent; leaves every other page_config key alone.
    UPDATE public.podcasts
      SET page_config = jsonb_set(COALESCE(page_config, '{}'::jsonb), '{pledge_enabled}', 'true')
      WHERE id = pairing.podcast_id
        AND COALESCE(page_config->>'pledge_enabled', 'false') <> 'true';

    -- The admin act that makes the nomination pledgeable. Existing assignments win.
    INSERT INTO public.nomination_beneficiaries
      (id, podcast_id, nominee_profile_id, organization_id, organization_name_snapshot, set_by_role)
    VALUES
      (pg_temp.seed_uuid('benef-' || n), pairing.podcast_id, pairing.nominee_profile_id,
       v_org, v_org_name, 'admin')
    ON CONFLICT DO NOTHING;

    -- Distinct backers for this pairing: real (test) profiles, deterministically
    -- rotated by pairing index so different nominations get different casts.
    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[]) INTO v_backers FROM (
      SELECT id FROM public.profiles
      WHERE id <> pairing.nominee_profile_id AND x_handle IS NOT NULL
      ORDER BY md5(id::text || '-' || n)
      LIMIT 8
    ) b;
    IF COALESCE(array_length(v_backers, 1), 0) < 8 THEN CONTINUE; END IF;

    FOR i IN 1..8 LOOP
      v_key := 'p' || n || '-b' || i;
      SELECT * INTO v_backer FROM public.profiles WHERE id = v_backers[i];

      -- Everyone votes (3-6 of these are net-new voters; ON CONFLICT keeps reruns quiet).
      INSERT INTO public.nomination_signatures
        (id, podcast_id, x_handle, nominee_profile_id, signer_id,
         first_name, last_name, email, display_name, is_public, invite_code,
         comment, source, created_at)
      VALUES
        (pg_temp.seed_uuid('sig-' || v_key), pairing.podcast_id, pairing.x_handle,
         pairing.nominee_profile_id, v_backer.id,
         COALESCE(v_backer.first_name, 'Seed'), COALESCE(v_backer.last_name, 'Fan ' || i),
         COALESCE(v_backer.email, 'seed-' || v_key || '@testnet.test'),
         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', v_backer.first_name, v_backer.last_name)), ''), 'Seed Fan ' || i),
         true, 'SEED' || n || i,
         CASE WHEN i % 2 = 0 THEN (ARRAY[
           'Would genuinely love this conversation.',
           'This is the pairing I keep hoping for.',
           'Take my money — this needs to happen.',
           'Been waiting years for this one.'
         ])[1 + (n + i) % 4] END,
         'app', v_now - ((n + i) || ' hours')::interval)
      ON CONFLICT (id) DO NOTHING;

      -- Backers 1-4: paid boosts, when the nominee has a handle to boost under.
      IF i <= 4 AND pairing.x_handle IS NOT NULL THEN
        INSERT INTO public.nomination_boosts
          (id, podcast_id, x_handle, profile_id, email, amount_cents, status,
           stripe_checkout_session_id, metadata, created_at, paid_at)
        VALUES
          (pg_temp.seed_uuid('boost-' || v_key), pairing.podcast_id,
           '@' || lower(regexp_replace(pairing.x_handle, '^@', '')),
           v_backer.id, v_backer.email,
           (ARRAY[500, 1500, 2500, 12000])[i] + (n * 100), 'paid',
           'cs_seed_' || v_key, '{"seed":true}'::jsonb,
           v_now - ((n * 3 + i) || ' hours')::interval,
           v_now - ((n * 3 + i) || ' hours')::interval)
        ON CONFLICT (id) DO NOTHING;
      END IF;

      -- Backers 4-8: pledges. One per backer per pairing (the slot index).
      IF i >= 4 THEN
        v_amount := (ARRAY[1000, 2500, 5000, 10000, 25000])[1 + (n + i) % 5];
        v_fee := GREATEST(50, v_amount / 20);
        v_public := NOT (i = 5 AND n % 3 = 0);           -- every 3rd pairing: one private backer
        v_status := 'confirmed'; v_cond := 'active';
        IF i = 6 AND n % 4 = 0 THEN v_status := 'canceled'; v_cond := 'canceled'; END IF;
        IF i = 7 AND n % 5 = 0 THEN v_cond := 'expired'; END IF;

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
          (pg_temp.seed_uuid('pledge-' || v_key), pairing.podcast_id, pairing.x_handle,
           pairing.nominee_profile_id, v_backer.id,
           v_amount, 0, v_amount, 0, 100, v_fee, v_amount - v_fee, 'usd',
           v_status, v_cond,
           v_org, v_org_name,
           pairing.podcast_name, pairing.podcast_slug, pairing.nominee_name,
           COALESCE(v_backer.email, 'seed-' || v_key || '@testnet.test'),
           COALESCE(NULLIF(TRIM(CONCAT_WS(' ', v_backer.first_name, v_backer.last_name)), ''), 'Seed Fan ' || i),
           v_public,
           CASE WHEN v_cond = 'expired' THEN v_now - INTERVAL '2 days'
                ELSE v_now + ((30 + (n * 7 + i * 3) % 60) || ' days')::interval END,
           'seed-v1', 'seedhash-' || v_key,
           'I pledge $' || (v_amount / 100) || ', charged only if the episode is confirmed before the date shown.',
           jsonb_build_object('seed', true, 'total_cents', v_amount, 'fee_cents', v_fee, 'recipient', v_org_name),
           v_now - ((n * 5 + i) || ' hours')::interval,
           v_now - ((n * 5 + i) || ' hours')::interval,
           v_now - ((n * 5 + i) || ' hours')::interval)
        -- Bare ON CONFLICT: the arbiter may be the id OR the active-nomination
        -- slot index — a backer holding a REAL active pledge on this pairing is
        -- skipped, never allowed to abort the whole run.
        ON CONFLICT DO NOTHING;

        IF EXISTS (SELECT 1 FROM public.podcast_pledges WHERE id = pg_temp.seed_uuid('pledge-' || v_key)) THEN
        INSERT INTO public.podcast_pledge_events (id, pledge_id, event_type, description, payload)
        VALUES
          (pg_temp.seed_uuid('ev1-' || v_key), pg_temp.seed_uuid('pledge-' || v_key),
           'pledge_created', 'Seeded pledge.', '{"seed":true}'),
          (pg_temp.seed_uuid('ev2-' || v_key), pg_temp.seed_uuid('pledge-' || v_key),
           'later_portion_activated', 'Card saved; window open.', '{"seed":true}')
        ON CONFLICT (id) DO NOTHING;

        IF v_status = 'confirmed' AND v_cond = 'active' THEN
          INSERT INTO public.podcast_pledge_charge_attempts
            (id, pledge_id, purpose, attempt_key, stripe_intent_id, status)
          VALUES
            (pg_temp.seed_uuid('att-' || v_key), pg_temp.seed_uuid('pledge-' || v_key),
             'setup', pg_temp.seed_uuid('key-' || v_key)::text, 'seti_seed_' || v_key, 'succeeded')
          ON CONFLICT (id) DO NOTHING;
        END IF;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'Seeded activity across % pairings.', n;
END $$;

COMMIT;
