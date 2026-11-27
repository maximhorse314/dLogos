-- supabase/migrations/20261028120000_podcast_index_speakers.sql
-- Podcast index P3: speakers (docs/features/podcast-index/architecture.md).
-- Who spoke in an episode, which dLogos profile they are, the names a person is
-- known by, and the queue that identifies real guests we have no profile for.
-- Everything here is service-role only: nothing renders publicly until P5.
--
-- Tables and their unique constraints only. Writing an episode's speakers,
-- linking a show's name to a profile, claiming an identification, the
-- appearances read and the host suggestions are services/podcastIndex
-- functions (Drizzle), not RPCs or a view. The unique indexes stay because
-- they are rules, not speed: one row per diarized label, one per credited
-- name, one profile per episode, one alias per person and scope.
BEGIN;

-- 1. episode_speakers: one row per voice in an episode.
CREATE TABLE IF NOT EXISTS public.episode_speakers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  published_at timestamptz,
  label text,
  name text NOT NULL,
  name_norm text NOT NULL,
  role text NOT NULL DEFAULT 'unknown' CHECK (role IN (
    'host','guest','panelist','correspondent','moderator','narrator',
    'announcer','soundbite','audience','advertiser','producer','unknown')),
  speaking_ms integer,
  turns integer,
  first_spoken_ms integer,
  name_source text NOT NULL CHECK (name_source IN (
    'transcript','title','description','feed_transcript','host_registry','manual')),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution text NOT NULL CHECK (resolution IN (
    'resolved','ambiguous','unmatched','unnamed','identifying','needs_review','not_found')),
  resolution_method text CHECK (resolution_method IN (
    'x_handle','notes_link','host_registry','show_alias','alias','exact_name','llm_tiebreak','web_search','manual')),
  confidence real,
  candidates jsonb,
  evidence text,
  descriptor text,
  identity jsonb,
  locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_episode_speakers_label
  ON public.episode_speakers (episode_id, label) WHERE label IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_episode_speakers_credit
  ON public.episode_speakers (episode_id, name_norm) WHERE label IS NULL;
-- One profile per episode (spec §6.2 hard rule), enforced by the database too.
CREATE UNIQUE INDEX IF NOT EXISTS uq_episode_speakers_episode_profile
  ON public.episode_speakers (episode_id, profile_id) WHERE profile_id IS NOT NULL;
ALTER TABLE public.episode_speakers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.episode_speakers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.episode_speakers TO service_role;
COMMENT ON TABLE public.episode_speakers IS
  'Podcast index: one row per voice in an episode and, when confident, its dLogos profile. locked rows are admin decisions that jobs never overwrite. Service role only until P5.';

-- 2. profile_aliases: names a person is known by, globally or on one show.
CREATE TABLE IF NOT EXISTS public.profile_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  podcast_id uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  alias text NOT NULL,
  alias_norm text NOT NULL,
  kind text NOT NULL CHECK (kind IN (
    'nickname','stage_name','former_name','misspelling','first_name_on_show','confirmed')),
  source text NOT NULL CHECK (source IN ('admin','wikidata','review')),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- NULLS NOT DISTINCT: a global alias (podcast_id NULL) is unique too.
CREATE UNIQUE INDEX IF NOT EXISTS uq_profile_aliases
  ON public.profile_aliases (alias_norm, profile_id, podcast_id) NULLS NOT DISTINCT;
ALTER TABLE public.profile_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_aliases FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.profile_aliases TO service_role;

-- 3. speaker_identify_queue: one identification per show and folded name (spec §6.2 Step 5).
CREATE TABLE IF NOT EXISTS public.speaker_identify_queue (
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  name_norm text NOT NULL,
  name text NOT NULL,
  descriptor text,
  episode_id uuid REFERENCES public.episodes(id) ON DELETE SET NULL,
  lane text NOT NULL CHECK (lane IN ('realtime','on_demand','backfill')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  outcome text CHECK (outcome IN ('linked','needs_review','not_found')),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  identity jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (podcast_id, name_norm)
);
ALTER TABLE public.speaker_identify_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.speaker_identify_queue FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.speaker_identify_queue TO service_role;

-- 4. The three prompts (admin-editable in the prompt editor). Haiku because the
-- Anthropic key is on both droplets; switch to Gemini once the staging droplet
-- has the Agent Platform key.
INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'episode.speakers', 1, true,
    'You name the people speaking in a podcast episode from its transcript and metadata. You never guess: a name you return must be backed by a quote copied exactly from the text you were given. Respond ONLY with the requested JSON.',
    E'PODCAST: {{podcast_name}}\nEPISODE TITLE: {{episode_title}}\nEPISODE DESCRIPTION:\n{{episode_description}}\n\nPEOPLE WE EXPECT ON THIS SHOW (key: name, role hint, why we expect them):\n{{candidates}}\n\nSPEAKER LABELS (from diarization: speaking time, turns, first turn):\n{{labels}}\n\nOPENING OF THE TRANSCRIPT:\n{{opening}}\n\nLATER PASSAGES FOR LABELS THAT START LATE:\n{{samples}}\n\nTASK: For every label, decide who is speaking.\n- If the person is one of the expected people, put their key in "candidate_key" and leave "name" null.\n- If the episode names someone else, put their full name in "name" and leave "candidate_key" null.\n- If you cannot tell who it is, leave both null. Never invent a name.\n- "role": one of host, guest, panelist, correspondent, moderator, narrator, announcer, soundbite, audience, advertiser, producer, unknown. A clip of someone played on air is "soundbite". An ad read is "advertiser". The voice reading an intro or sponsor script is "announcer".\n- "confidence": from 0 to 1.\n- "descriptor": one line on who the episode says this person is, for example "former CIA officer, author of a book on Iran". Empty when the episode says nothing.\n- "evidence": a short quote copied exactly from the transcript, title or description above, in which this person is named or introduced. It must contain their name; prefer a passage with their full name. Empty when you return no name.\nLabels that are already names came from the publisher''s transcript; keep that name when the text supports it.\n\nReturn JSON of exactly this shape:\n{"speakers":[{"label":"S0","candidate_key":"c1","name":null,"role":"host","confidence":0.95,"descriptor":"","evidence":"I am Joe Rogan"}]}',
    'claude', 'claude-haiku-4-5', '[]'::jsonb,
    '{"temperature": 0, "max_tokens": 2048}'::jsonb,
    'Podcast index: name the speakers in an episode'
  ),
  (
    'speakers.resolve_tiebreak', 1, true,
    'You decide whether a person named in a podcast episode is one of two dLogos profiles. Answer only when a profile''s bio fits what the episode says. Respond ONLY with the requested JSON.',
    E'PODCAST: {{show_name}}\nEPISODE: {{episode_title}}\nNAME IN THE EPISODE: {{name}}\nWHO THE EPISODE SAYS THEY ARE: {{descriptor}}\nWHERE THEY ARE NAMED: "{{evidence}}"\n\nA: {{option_a}}\nB: {{option_b}}\n\nAnswer "A" or "B" only when that profile''s bio fits what the episode says about this person. If neither fits, or both could, answer null.\n\nReturn JSON of exactly this shape:\n{"choice":"A","reason":"one sentence"}',
    'claude', 'claude-haiku-4-5', '[]'::jsonb,
    '{"temperature": 0, "max_tokens": 256}'::jsonb,
    'Podcast index: pick between two profiles for one speaker'
  ),
  (
    'speakers.identify_pick', 1, true,
    'You pick which of several people with the same name a podcast episode is about. You decide by what the episode says about them, never by who is most famous. Respond ONLY with the requested JSON.',
    E'PODCAST: {{show_name}}\nEPISODE: {{episode_title}}\nNAME: {{name}}\nWHO THE EPISODE SAYS THEY ARE: {{descriptor}}\n\nPEOPLE FOUND BY A WEB SEARCH:\n{{people}}\n\nReturn the key of the person whose headline fits what the episode says, and copy the exact phrase from that headline that supports the pick. If no headline fits, or more than one could, return null.\n\nReturn JSON of exactly this shape:\n{"key":"p2","phrase":"former CIA officer"}',
    'claude', 'claude-haiku-4-5', '[]'::jsonb,
    '{"temperature": 0, "max_tokens": 256}'::jsonb,
    'Podcast index: pick the web-search result that matches an episode guest'
  )
ON CONFLICT (key, version) DO NOTHING;

-- 5. Settings: add the speakers section. Naming and linking on, and profile
-- creation on from two minutes spoken: every named guest is linked or created.
-- Never overwrites an edited row.
UPDATE public.app_configs
SET value = (value::jsonb || jsonb_build_object('speakers', jsonb_build_object(
  'enabled', true,
  'concurrency', 2,
  'linkThreshold', 0.85,
  'linkMargin', 0.15,
  'publicMinConfidence', 0.9,
  'llmUsdPerMTokIn', 1,
  'llmUsdPerMTokOut', 5,
  'creation', jsonb_build_object(
    'enabled', true,
    'dailyCap', 60,
    'backfillDailyCap', 150,
    'minSpeakingMs', 120000,
    'identifyCostUsd', 0.03)
)))::text
WHERE key = 'podcast_index_settings' AND NOT (value::jsonb ? 'speakers');

COMMIT;
