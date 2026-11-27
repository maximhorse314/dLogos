-- Podcast form responses: what people send through a show's own form on
-- dLogos. The first form is the Beyond Tomorrow x The AI Collective live panel
-- (SF Tech Week, 2026-10-08): who they are, how they want to work with the show,
-- and a question for the panel. `form_key` names the form, so a later one needs
-- no new table.
--
-- Service-role only: the public POST route (pages/api/v2/podcasts/[id]/
-- form-responses.ts) writes it and the host's responses page reads it with the
-- service client after its own access check. No browser reads it directly,
-- and it holds emails.

CREATE TABLE IF NOT EXISTS public.podcast_form_responses (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id   uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  form_key     text NOT NULL CHECK (form_key ~ '^[a-z0-9-]{1,64}$'),
  name         text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  email        text NOT NULL CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%' AND char_length(email) <= 254),
  occupation   text CHECK (occupation IS NULL OR char_length(occupation) <= 160),
  involvement  text[] NOT NULL DEFAULT '{}',
  question     text CHECK (question IS NULL OR char_length(question) <= 1000),
  question_for text CHECK (question_for IS NULL OR char_length(question_for) <= 80),
  source       text NOT NULL CHECK (source IN ('page', 'widget')),
  profile_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS podcast_form_responses_podcast_form_created_idx
  ON public.podcast_form_responses (podcast_id, form_key, created_at DESC);

ALTER TABLE public.podcast_form_responses ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.podcast_form_responses FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podcast_form_responses TO service_role;

COMMENT ON TABLE public.podcast_form_responses IS
  'Submissions to a podcast''s own forms (first: the Beyond Tomorrow live panel). Holds emails. Service-role only.';
