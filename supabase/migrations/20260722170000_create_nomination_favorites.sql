-- nomination_favorites: a user's favorited nominations.
--
-- A nomination is identified by (podcast_id, nominee_profile_id) — the same
-- profile-keyed identity nomination_signatures uses, so X-less nominees work.
-- Mirrors speaker_favorites / podcast_favorites: no RLS, written through the
-- API routes, read publicly (profile pages show other users' favorites).
--
-- Votes auto-favorite: the signatures POST route inserts here best-effort on
-- each new signature, and the backfill below applies the same rule to every
-- existing signature that is linked to a profile.

CREATE TABLE IF NOT EXISTS public.nomination_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  nominee_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  CONSTRAINT nomination_favorites_unique UNIQUE (profile_id, podcast_id, nominee_profile_id)
);

CREATE INDEX IF NOT EXISTS idx_nomination_favorites_profile_id
  ON public.nomination_favorites (profile_id);

CREATE OR REPLACE TRIGGER update_nomination_favorites_updated_at
  BEFORE UPDATE ON public.nomination_favorites
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE public.nomination_favorites IS
  'User favorites for nominations, keyed by (podcast_id, nominee_profile_id). Auto-populated on vote; removable independently of the vote.';

-- Backfill: every existing profile-linked signature becomes a favorite, so
-- users'' past votes appear immediately (one row per distinct nomination).
INSERT INTO public.nomination_favorites (profile_id, podcast_id, nominee_profile_id, created_at)
SELECT ns.signer_id, ns.podcast_id, ns.nominee_profile_id, MIN(ns.created_at)
FROM public.nomination_signatures ns
WHERE ns.signer_id IS NOT NULL
  AND ns.podcast_id IS NOT NULL
  AND ns.nominee_profile_id IS NOT NULL
GROUP BY ns.signer_id, ns.podcast_id, ns.nominee_profile_id
ON CONFLICT DO NOTHING;
