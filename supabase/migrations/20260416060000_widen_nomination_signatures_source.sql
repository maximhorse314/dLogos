-- Widen the `valid_signature_source` CHECK constraint so admin CSV imports
-- can tag content_url-bearing votes with the correct platform (Reddit,
-- Instagram, Threads, Facebook, TikTok, YouTube, LinkedIn, Substack,
-- Discord, Bluesky) instead of collapsing everything to 'app' or 'x'.
--
-- The new list mirrors the platform enum used on the front-end
-- (components/podcast/v3/v3DataMappers.ts KNOWN_PLATFORMS) and the helper
-- utils/voteSource.ts.
--
-- Safe to run: existing rows are already 'app' | 'x' | 'migrated', all of
-- which remain allowed.

ALTER TABLE public.nomination_signatures
  DROP CONSTRAINT IF EXISTS valid_signature_source;

ALTER TABLE public.nomination_signatures
  ADD CONSTRAINT valid_signature_source CHECK (
    source IS NULL OR source IN (
      'app',
      'x',
      'migrated',
      'admin',
      'reddit',
      'instagram',
      'threads',
      'facebook',
      'tiktok',
      'youtube',
      'linkedin',
      'substack',
      'discord',
      'bluesky'
    )
  );

COMMENT ON COLUMN public.nomination_signatures.source IS
  'Origin platform for the vote. One of: app (organic dLogos), x, reddit, instagram, threads, facebook, tiktok, youtube, linkedin, substack, discord, bluesky, admin, migrated (V1 legacy).';
