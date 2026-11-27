-- Polls: a short question with 2-4 options, attached to a REAL platform object.
--
-- Design notes that are load-bearing (full rationale in docs/architecture/polls.md):
--
--   * The subject is four nullable typed FKs + a CHECK that exactly one is set,
--     not a generic (subject_type, subject_id) pair. Postgres has no polymorphic
--     FK, so a generic id cannot be constrained: a deleted podcast would leave
--     polls pointing at nothing, and nothing in the database would stop a
--     generator writing a subject that never existed. That is the one failure
--     this feature must not have. `subject_type` is GENERATED from which column
--     is set, so readers still get a single discriminator to filter on.
--
--   * subject_topic_id ships now and is unused, so topic polls need no migration.
--
--   * Polls do NOT close on a clock. A poll stays open until a host or editorial
--     acts on it, at which point it is decided and keeps its receipt. There is
--     deliberately no closes_at column.
--
--   * slug is minted once at insert and never rewritten by an edit: a shared
--     permalink that rots is worse than a slug that reads slightly stale.

CREATE TABLE IF NOT EXISTS public.polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- ── Subject: exactly one ────────────────────────────────────────────────
  subject_nomination_id uuid REFERENCES public.podcast_nomination_metadata(id) ON DELETE CASCADE,
  subject_speaker_id    uuid REFERENCES public.profiles(id)                    ON DELETE CASCADE,
  subject_podcast_id    uuid REFERENCES public.podcasts(id)                    ON DELETE CASCADE,
  subject_topic_id      uuid REFERENCES public.topics(id)                      ON DELETE CASCADE,
  CONSTRAINT polls_exactly_one_subject CHECK (
    num_nonnulls(subject_nomination_id, subject_speaker_id, subject_podcast_id, subject_topic_id) = 1
  ),
  subject_type text GENERATED ALWAYS AS (
    CASE
      WHEN subject_nomination_id IS NOT NULL THEN 'nomination'
      WHEN subject_speaker_id    IS NOT NULL THEN 'speaker'
      WHEN subject_podcast_id    IS NOT NULL THEN 'podcast'
      ELSE 'topic'
    END
  ) STORED,

  -- ── Content ─────────────────────────────────────────────────────────────
  slug       text NOT NULL UNIQUE,
  kind       text NOT NULL CHECK (kind IN ('guest', 'format', 'cause')),
  archetype  text NOT NULL,
  question   text NOT NULL,
  stake      text NOT NULL,
  categories text[] NOT NULL DEFAULT '{}',

  -- ── Lifecycle ───────────────────────────────────────────────────────────
  -- open   = public (generation auto-publishes)
  -- draft  = held back (an option could not be linked and requireLinkedOptions
  --          is on, or an admin is mid-edit)
  -- hidden = an admin pulled it; reversible, keeps its votes
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'draft', 'hidden', 'decided', 'archived')),
  opened_at  timestamptz DEFAULT now(),
  hidden_at  timestamptz,
  hidden_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  edited_at  timestamptz,
  edited_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decided_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  outcome    text,

  -- ── Provenance: a generated poll must be able to show its work ──────────
  source        text NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'admin', 'host')),
  generation_id uuid,
  evidence      jsonb NOT NULL DEFAULT '[]'::jsonb,
  model_meta    jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- An entity-shaped option we could not resolve to a dLogos page. Drives the
  -- "unlinked" filter in the admin tab.
  needs_link boolean NOT NULL DEFAULT false,

  votes_count integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT polls_decided_needs_date CHECK (
    status <> 'decided' OR decided_at IS NOT NULL
  ),
  -- "Trending" has to be evidenced. A generated poll with no sources is exactly
  -- the fabrication this pipeline is built to avoid.
  CONSTRAINT polls_ai_needs_evidence CHECK (
    source <> 'ai' OR jsonb_array_length(evidence) > 0
  )
);

CREATE INDEX IF NOT EXISTS idx_polls_status_created ON public.polls (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_polls_subject_type ON public.polls (subject_type);
CREATE INDEX IF NOT EXISTS idx_polls_subject_nomination ON public.polls (subject_nomination_id)
  WHERE subject_nomination_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_polls_subject_speaker ON public.polls (subject_speaker_id)
  WHERE subject_speaker_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_polls_subject_podcast ON public.polls (subject_podcast_id)
  WHERE subject_podcast_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_polls_categories ON public.polls USING GIN (categories);
CREATE INDEX IF NOT EXISTS idx_polls_generation ON public.polls (generation_id)
  WHERE generation_id IS NOT NULL;

-- One live poll per subject: the generator checks this, but the index is what
-- makes it true under concurrency.
CREATE UNIQUE INDEX IF NOT EXISTS idx_polls_one_open_per_nomination
  ON public.polls (subject_nomination_id)
  WHERE status = 'open' AND subject_nomination_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_polls_one_open_per_speaker
  ON public.polls (subject_speaker_id)
  WHERE status = 'open' AND subject_speaker_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_polls_one_open_per_podcast
  ON public.polls (subject_podcast_id)
  WHERE status = 'open' AND subject_podcast_id IS NOT NULL;

-- ── Options ───────────────────────────────────────────────────────────────
-- Typed option references matter: "Which mic should Saylor take first?" has
-- options that ARE podcasts, so the card renders their artwork and links their
-- page instead of re-typing their names. Nullable, so free text stays legal.
CREATE TABLE IF NOT EXISTS public.poll_options (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id  uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  position smallint NOT NULL,
  label    text NOT NULL,
  option_podcast_id uuid REFERENCES public.podcasts(id) ON DELETE SET NULL,
  option_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  option_cause_id   text,
  votes_count integer NOT NULL DEFAULT 0,
  is_winner   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (poll_id, position)
);

CREATE INDEX IF NOT EXISTS idx_poll_options_poll ON public.poll_options (poll_id);

-- ── Votes ─────────────────────────────────────────────────────────────────
-- Anonymous voting is allowed: the anon key comes from the shallow-auth
-- identity already in localStorage. Signed-in votes are attributable; both hit
-- their own partial unique index, so one voter gets one vote either way.
CREATE TABLE IF NOT EXISTS public.poll_votes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id    uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  option_id  uuid NOT NULL REFERENCES public.poll_options(id) ON DELETE CASCADE,
  profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  anon_id    text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT poll_votes_has_voter CHECK (num_nonnulls(profile_id, anon_id) = 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_poll_votes_one_per_profile
  ON public.poll_votes (poll_id, profile_id) WHERE profile_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_poll_votes_one_per_anon
  ON public.poll_votes (poll_id, anon_id) WHERE anon_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_poll_votes_poll ON public.poll_votes (poll_id);

-- ── Counts ────────────────────────────────────────────────────────────────
-- Maintained by trigger rather than aggregated on read: the index renders a
-- dozen cards each showing every option's share, so a join per card per request
-- is the worse trade.
CREATE OR REPLACE FUNCTION public.sync_poll_vote_counts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.poll_options SET votes_count = votes_count + 1 WHERE id = NEW.option_id;
    UPDATE public.polls SET votes_count = votes_count + 1, updated_at = now() WHERE id = NEW.poll_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.poll_options SET votes_count = GREATEST(votes_count - 1, 0) WHERE id = OLD.option_id;
    UPDATE public.polls SET votes_count = GREATEST(votes_count - 1, 0), updated_at = now() WHERE id = OLD.poll_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS poll_votes_sync_counts ON public.poll_votes;
CREATE TRIGGER poll_votes_sync_counts
  AFTER INSERT OR DELETE ON public.poll_votes
  FOR EACH ROW EXECUTE FUNCTION public.sync_poll_vote_counts();

-- updated_at
CREATE OR REPLACE FUNCTION public.touch_polls_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS polls_touch_updated_at ON public.polls;
CREATE TRIGGER polls_touch_updated_at
  BEFORE UPDATE ON public.polls
  FOR EACH ROW EXECUTE FUNCTION public.touch_polls_updated_at();

-- ── RLS ───────────────────────────────────────────────────────────────────
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;

-- Public sees open + decided only. A hidden or draft poll is invisible to
-- everyone but the service role, which is what makes hide a one-click removal
-- from /polls, the podcast page and the rails at once.
DROP POLICY IF EXISTS polls_public_read ON public.polls;
CREATE POLICY polls_public_read ON public.polls
  FOR SELECT USING (status IN ('open', 'decided'));

DROP POLICY IF EXISTS poll_options_public_read ON public.poll_options;
CREATE POLICY poll_options_public_read ON public.poll_options
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.polls p WHERE p.id = poll_id AND p.status IN ('open', 'decided'))
  );

DROP POLICY IF EXISTS poll_votes_public_read ON public.poll_votes;
CREATE POLICY poll_votes_public_read ON public.poll_votes FOR SELECT USING (true);

GRANT SELECT ON public.polls, public.poll_options, public.poll_votes TO anon, authenticated;
GRANT ALL ON public.polls, public.poll_options, public.poll_votes TO service_role;

COMMENT ON TABLE public.polls IS
  'Fan polls attached to a real platform object. Exactly one subject_* FK is set; subject_type is generated from it. Polls do not close on a clock.';
COMMENT ON COLUMN public.polls.slug IS
  'Permalink segment for /polls/<slug>. Minted once at insert; never rewritten by an edit.';
COMMENT ON COLUMN public.polls.evidence IS
  'Grounded sources the poll was generated from. A source=ai poll must carry at least one.';
