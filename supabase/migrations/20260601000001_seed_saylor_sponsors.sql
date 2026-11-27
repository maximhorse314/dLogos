-- Seed the JRE x @saylor nomination with the 6 sponsors from the
-- /prototypes/saylor-on-rogan design, mapped to Gold/Silver/Bronze tiers.
-- Logos use the committed /public/logos/sponsors/*.png assets (host-relative
-- paths so they resolve on testnet AND prod). Idempotent + guarded: skips when
-- the table or the podcast row is absent, and clears+reinserts on re-run.

BEGIN;

DO $$
DECLARE
  v_podcast_id uuid;
  v_handle     text := '@saylor';
BEGIN
  IF to_regclass('public.nomination_sponsors') IS NULL THEN
    RAISE NOTICE 'seed_saylor_sponsors skipped: nomination_sponsors table missing';
    RETURN;
  END IF;

  SELECT id INTO v_podcast_id
  FROM public.podcasts
  WHERE slug = 'the-joe-rogan-experience-684639a4'
  LIMIT 1;

  IF v_podcast_id IS NULL THEN
    RAISE NOTICE 'seed_saylor_sponsors skipped: JRE podcast slug not found';
    RETURN;
  END IF;

  -- Idempotent: clear this nomination's sponsors, then re-insert.
  DELETE FROM public.nomination_sponsors
  WHERE podcast_id = v_podcast_id
    AND lower(x_handle) = lower(v_handle);

  INSERT INTO public.nomination_sponsors
    (podcast_id, x_handle, name, logo_url, link, accent_color, tagline, comment, metadata, sort_order)
  VALUES
    (v_podcast_id, v_handle, 'Strike', '/logos/sponsors/strike.png', 'https://strike.me', '#0A0A0A',
      'Buy, send, and receive Bitcoin instantly. Powered by Lightning.',
      'Presenting backer — funding $50k of the appearance pot.',
      '{"tier":"gold","bg_color":"#FFB800","fg_color":"#0A0A0A"}'::jsonb, 0),
    (v_podcast_id, v_handle, 'Casa', '/logos/sponsors/casa.png', 'https://casa.io', '#F2A765',
      'Multi-key self-custody for serious Bitcoiners.',
      'Funding the pot, plus 1-year custody plans for the top 25 backers.',
      '{"tier":"gold","bg_color":"#0F1F2E","fg_color":"#FFE7C2"}'::jsonb, 1),
    (v_podcast_id, v_handle, 'River', '/logos/sponsors/river.png', 'https://river.com', '#1955FF',
      'Bitcoin-only platform for buying, holding, and earning.',
      'Matching every fan pledge above $100.',
      '{"tier":"gold","bg_color":"#0F2DA8","fg_color":"#F5F4EE"}'::jsonb, 2),
    (v_podcast_id, v_handle, 'Swan Bitcoin', '/logos/sponsors/swan.png', 'https://www.swanbitcoin.com', '#ECC07A',
      'Automatic, recurring Bitcoin accumulation.',
      'Covers Saylor''s travel and post-show share-card distribution.',
      '{"tier":"silver","bg_color":"#FBF7F0","fg_color":"#0A0A0A"}'::jsonb, 0),
    (v_podcast_id, v_handle, 'Unchained', '/logos/sponsors/unchained.png', 'https://unchained.com', '#F5C24A',
      'Bitcoin financial services — multisig vaults, IRAs, loans.',
      'Backing $25k toward the show-day production budget.',
      '{"tier":"silver","bg_color":"#0A0A0A","fg_color":"#F5C24A"}'::jsonb, 1),
    (v_podcast_id, v_handle, 'Bitwise', '/logos/sponsors/bitwise.png', 'https://bitwiseinvestments.com', '#7FC6FF',
      'The world''s largest crypto-focused asset manager.',
      'Sponsoring the research dossier delivered to Rogan''s team.',
      '{"tier":"bronze","bg_color":"#0C2A4A","fg_color":"#E6F1FF"}'::jsonb, 0);
END $$;

COMMIT;
