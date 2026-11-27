-- Podcast form responses: a free-text "more context" answer under the
-- "Work with Beyond Tomorrow" choices, so someone who wants to sponsor or be a
-- guest can say how. Optional and nullable, so every existing row stays valid.

ALTER TABLE public.podcast_form_responses
  ADD COLUMN IF NOT EXISTS context text CHECK (context IS NULL OR char_length(context) <= 2000);

COMMENT ON COLUMN public.podcast_form_responses.context IS
  'Optional free text the person added about how they want to work with the show.';
