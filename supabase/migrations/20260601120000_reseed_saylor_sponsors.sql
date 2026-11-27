-- Re-seed the JRE x @saylor sponsors to the curated tier layout:
--   Gold (2):    Strike, River              — prominent gold-ring cards
--   Silver (3):  Swan Bitcoin, Unchained, Casa
--   Bronze (6):  Bitwise, Ledger, Trezor, Blockstream, Foundation, Voltage
--                — logo-only carousel, no descriptions
-- Supersedes 20260601000001 (DELETE + re-INSERT). New bronze brands use the
-- committed /public/logos/sponsors/*.svg marks. Idempotent + guarded.

BEGIN;

DO $$
DECLARE
  v_podcast_id uuid;
  v_handle     text := '@saylor';
BEGIN
  IF to_regclass('public.nomination_sponsors') IS NULL THEN
    RAISE NOTICE 'reseed_saylor_sponsors skipped: nomination_sponsors table missing';
    RETURN;
  END IF;

  SELECT id INTO v_podcast_id
  FROM public.podcasts
  WHERE slug = 'the-joe-rogan-experience-684639a4'
  LIMIT 1;

  IF v_podcast_id IS NULL THEN
    RAISE NOTICE 'reseed_saylor_sponsors skipped: JRE podcast slug not found';
    RETURN;
  END IF;

  DELETE FROM public.nomination_sponsors
  WHERE podcast_id = v_podcast_id
    AND lower(x_handle) = lower(v_handle);

  INSERT INTO public.nomination_sponsors
    (podcast_id, x_handle, name, logo_url, link, accent_color, tagline, comment, metadata, sort_order)
  VALUES
    -- Gold (2)
    (v_podcast_id, v_handle, 'Strike', '/logos/sponsors/strike.png', 'https://strike.me', '#0A0A0A',
      'Buy, send, and receive Bitcoin instantly. Powered by Lightning.',
      'Presenting backer — funding $50k of the appearance pot.',
      '{"tier":"gold","bg_color":"#FFB800","fg_color":"#0A0A0A"}'::jsonb, 0),
    (v_podcast_id, v_handle, 'River', '/logos/sponsors/river.png', 'https://river.com', '#1955FF',
      'Bitcoin-only platform for buying, holding, and earning.',
      'Matching every fan pledge above $100.',
      '{"tier":"gold","bg_color":"#0F2DA8","fg_color":"#F5F4EE"}'::jsonb, 1),
    -- Silver (3) — Casa moved down from gold
    (v_podcast_id, v_handle, 'Swan Bitcoin', '/logos/sponsors/swan.png', 'https://www.swanbitcoin.com', '#ECC07A',
      'Automatic, recurring Bitcoin accumulation.',
      'Covers Saylor''s travel and post-show share-card distribution.',
      '{"tier":"silver","bg_color":"#FBF7F0","fg_color":"#0A0A0A"}'::jsonb, 0),
    (v_podcast_id, v_handle, 'Unchained', '/logos/sponsors/unchained.png', 'https://unchained.com', '#F5C24A',
      'Bitcoin financial services — multisig vaults, IRAs, loans.',
      'Backing $25k toward the show-day production budget.',
      '{"tier":"silver","bg_color":"#0A0A0A","fg_color":"#F5C24A"}'::jsonb, 1),
    (v_podcast_id, v_handle, 'Casa', '/logos/sponsors/casa.png', 'https://casa.io', '#F2A765',
      'Multi-key self-custody for serious Bitcoiners.',
      'Funding the pot, plus 1-year custody plans for the top 25 backers.',
      '{"tier":"silver","bg_color":"#0F1F2E","fg_color":"#FFE7C2"}'::jsonb, 2),
    -- Bronze (6) — logo-only, no descriptions
    (v_podcast_id, v_handle, 'Bitwise', '/logos/sponsors/bitwise.png', 'https://bitwiseinvestments.com', '#7FC6FF',
      NULL, NULL, '{"tier":"bronze","bg_color":"#0C2A4A","fg_color":"#E6F1FF"}'::jsonb, 0),
    (v_podcast_id, v_handle, 'Ledger', '/logos/sponsors/ledger.svg', 'https://www.ledger.com', NULL,
      NULL, NULL, '{"tier":"bronze"}'::jsonb, 1),
    (v_podcast_id, v_handle, 'Trezor', '/logos/sponsors/trezor.svg', 'https://trezor.io', NULL,
      NULL, NULL, '{"tier":"bronze"}'::jsonb, 2),
    (v_podcast_id, v_handle, 'Blockstream', '/logos/sponsors/blockstream.svg', 'https://blockstream.com', NULL,
      NULL, NULL, '{"tier":"bronze"}'::jsonb, 3),
    (v_podcast_id, v_handle, 'Foundation', '/logos/sponsors/foundation.svg', 'https://foundation.xyz', NULL,
      NULL, NULL, '{"tier":"bronze"}'::jsonb, 4),
    (v_podcast_id, v_handle, 'Voltage', '/logos/sponsors/voltage.svg', 'https://voltage.cloud', NULL,
      NULL, NULL, '{"tier":"bronze"}'::jsonb, 5);
END $$;

COMMIT;
