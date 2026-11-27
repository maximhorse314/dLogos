-- Podcast managers: people outside dLogos who run a show's pages through the
-- Admin Hub (the podcast page and its nomination pages). Many managers per
-- podcast, many podcasts per manager — a join table, not a column.
--
-- Keyed by EMAIL, not profile id: a dLogos admin (or another manager) adds
-- someone before they have ever signed in, and the grant applies the first time
-- they sign in with that address. Stored lowercase so the lookup is exact.
--
-- Not `profiles.host_podcast_id`: that is the public "hosts <Show>" line on a
-- profile, not a permission.
--
-- Service-role only: the Admin Hub API gate (lib/api/adminGate.ts) and the page
-- loaders read it with the service client; no browser ever does.

CREATE TABLE IF NOT EXISTS public.podcast_managers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id     uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  email          text NOT NULL CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  added_by_email text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT podcast_managers_podcast_email_unique UNIQUE (podcast_id, email)
);

ALTER TABLE public.podcast_managers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.podcast_managers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podcast_managers TO service_role;

COMMENT ON TABLE public.podcast_managers IS
  'Emails granted Admin Hub access to one podcast and its nomination pages. Service-role only.';
