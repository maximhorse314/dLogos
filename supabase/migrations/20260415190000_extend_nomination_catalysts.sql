-- Extend nomination_catalysts with comment, multi-socials, supported flag, proof URL
-- + create nomination_catalyst_rallies dedupe table for fan rally counts.
--
-- Bootstrap: prod drifted from 20260116000001 (table never actually created
-- there even though schema_migrations claimed it ran). Recreate the table +
-- indexes + trigger + RLS policies idempotently before extending it, so this
-- migration is self-sufficient on any env where the catalysts table is missing.
-- All blocks use IF NOT EXISTS / DROP IF EXISTS, so they are no-ops on envs
-- that already have the table.

CREATE TABLE IF NOT EXISTS public.nomination_catalysts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  name VARCHAR(200) NOT NULL,
  image_url TEXT,
  social_url TEXT,
  descriptor TEXT,
  display_order INTEGER DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT nomination_catalysts_podcast_handle_name_unique
    UNIQUE (podcast_id, x_handle, name)
);

CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_podcast_id
  ON public.nomination_catalysts(podcast_id);
CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_x_handle
  ON public.nomination_catalysts(x_handle);
CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_podcast_x_handle
  ON public.nomination_catalysts(podcast_id, x_handle);
CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_display_order
  ON public.nomination_catalysts(podcast_id, x_handle, display_order);

DROP TRIGGER IF EXISTS update_nomination_catalysts_updated_at ON public.nomination_catalysts;
CREATE TRIGGER update_nomination_catalysts_updated_at
  BEFORE UPDATE ON public.nomination_catalysts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.nomination_catalysts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read access for catalysts" ON public.nomination_catalysts;
CREATE POLICY "Public read access for catalysts"
  ON public.nomination_catalysts FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admin insert for catalysts" ON public.nomination_catalysts;
CREATE POLICY "Admin insert for catalysts"
  ON public.nomination_catalysts FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND email LIKE '%@dlogos.xyz'
    )
  );

DROP POLICY IF EXISTS "Admin update for catalysts" ON public.nomination_catalysts;
CREATE POLICY "Admin update for catalysts"
  ON public.nomination_catalysts FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND email LIKE '%@dlogos.xyz'
    )
  );

DROP POLICY IF EXISTS "Admin delete for catalysts" ON public.nomination_catalysts;
CREATE POLICY "Admin delete for catalysts"
  ON public.nomination_catalysts FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND email LIKE '%@dlogos.xyz'
    )
  );

ALTER TABLE public.nomination_catalysts
  ADD COLUMN IF NOT EXISTS comment TEXT,
  ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS supported BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS support_proof_url TEXT;

CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_supported
  ON public.nomination_catalysts(podcast_id, x_handle, supported, display_order);

-- Rallies dedupe table.
-- DELETE/UPDATE intentionally forbidden (no policy): rallies are append-only.
CREATE TABLE IF NOT EXISTS public.nomination_catalyst_rallies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalyst_id UUID NOT NULL REFERENCES public.nomination_catalysts(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT nomination_catalyst_rallies_unique UNIQUE (catalyst_id, dedupe_key),
  CONSTRAINT nomination_catalyst_rallies_dedupe_key_len
    CHECK (char_length(dedupe_key) BETWEEN 8 AND 128)
);

CREATE INDEX IF NOT EXISTS idx_nomination_catalyst_rallies_catalyst_id
  ON public.nomination_catalyst_rallies(catalyst_id);

ALTER TABLE public.nomination_catalyst_rallies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read rally counts" ON public.nomination_catalyst_rallies;
CREATE POLICY "Public can read rally counts"
  ON public.nomination_catalyst_rallies FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can insert rallies" ON public.nomination_catalyst_rallies;
CREATE POLICY "Public can insert rallies"
  ON public.nomination_catalyst_rallies FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

COMMENT ON COLUMN public.nomination_catalysts.comment IS
  'Long-form admin context: why this catalyst would be a great fit.';
COMMENT ON COLUMN public.nomination_catalysts.social_links IS
  'JSONB array of {platform, url} objects (max 6, validated server-side).';
COMMENT ON COLUMN public.nomination_catalysts.supported IS
  'True when admin has confirmed this catalyst actively supported the nomination.';
COMMENT ON COLUMN public.nomination_catalysts.support_proof_url IS
  'Optional URL (tweet, post, article) showing the catalyst''s support.';
COMMENT ON TABLE public.nomination_catalyst_rallies IS
  'One row per browser-id rally click. UNIQUE on (catalyst_id, dedupe_key) for soft dedupe.';
