-- Self-bootstrap public.nomination_updates for prod.
--
-- The table was supposed to be created by 20260116000001_petition_style_nominations.sql,
-- but that migration partially failed on prod: schema_migrations claims it ran, yet the
-- table is absent. This caused get_admin_seeding_overview to error with
-- "relation public.nomination_updates does not exist" on prod.
--
-- Everything below uses IF NOT EXISTS / DROP ... IF EXISTS + CREATE so it is a no-op on
-- any environment where the table already exists (dev, staging) and creates it cleanly
-- on prod. Schema, indexes, trigger, RLS, and policies are identical to the originals
-- in 20260116000001_petition_style_nominations.sql.

BEGIN;

CREATE TABLE IF NOT EXISTS public.nomination_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  title VARCHAR(200),
  content TEXT NOT NULL,
  author_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nomination_updates_podcast_id
  ON public.nomination_updates(podcast_id);

CREATE INDEX IF NOT EXISTS idx_nomination_updates_x_handle
  ON public.nomination_updates(x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_updates_podcast_x_handle
  ON public.nomination_updates(podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_updates_created_at
  ON public.nomination_updates(created_at DESC);

DROP TRIGGER IF EXISTS update_nomination_updates_updated_at ON public.nomination_updates;
CREATE TRIGGER update_nomination_updates_updated_at
  BEFORE UPDATE ON public.nomination_updates
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE public.nomination_updates IS
'Admin-posted updates for podcast nominations, similar to campaign updates.';

ALTER TABLE public.nomination_updates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read access for updates" ON public.nomination_updates;
CREATE POLICY "Public read access for updates"
  ON public.nomination_updates FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admin insert for updates" ON public.nomination_updates;
CREATE POLICY "Admin insert for updates"
  ON public.nomination_updates FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND email LIKE '%@dlogos.xyz'
    )
  );

DROP POLICY IF EXISTS "Admin update for updates" ON public.nomination_updates;
CREATE POLICY "Admin update for updates"
  ON public.nomination_updates FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND email LIKE '%@dlogos.xyz'
    )
  );

DROP POLICY IF EXISTS "Admin delete for updates" ON public.nomination_updates;
CREATE POLICY "Admin delete for updates"
  ON public.nomination_updates FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND email LIKE '%@dlogos.xyz'
    )
  );

COMMIT;
