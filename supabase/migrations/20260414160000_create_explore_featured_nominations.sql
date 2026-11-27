-- Admin-curated featured nominations on /explore
-- Single global list; positions 1–16; replace atomically via RPC.

CREATE TABLE IF NOT EXISTS public.explore_featured_nominations (
  position    int PRIMARY KEY CHECK (position BETWEEN 1 AND 16),
  podcast_id  uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  x_handle    text NOT NULL,
  updated_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (podcast_id, x_handle)
);

-- The UNIQUE constraint on (podcast_id, x_handle) already creates a B-tree index,
-- so no separate index is needed for lookup queries.

ALTER TABLE public.explore_featured_nominations ENABLE ROW LEVEL SECURITY;

-- Public read so GET /api/v2/explore/featured-nominations can use a non-service client if needed.
DROP POLICY IF EXISTS "featured_explore_public_read" ON public.explore_featured_nominations;
CREATE POLICY "featured_explore_public_read"
  ON public.explore_featured_nominations
  FOR SELECT
  USING (true);

-- No INSERT/UPDATE/DELETE policies: writes go through service-role client after admin check in the API.

-- Atomic replace RPC. Accepts JSONB array of {position, podcast_id, x_handle}.
-- Invoked from the Next.js API via the service-role client after an isDLogosEmail check;
-- the admin email check inside the function is defense-in-depth. auth.uid() is not used
-- because service-role calls have no JWT context, so admin_id is passed explicitly.
CREATE OR REPLACE FUNCTION public.replace_explore_featured_nominations(
  items     jsonb,
  admin_id  uuid
)
RETURNS SETOF public.explore_featured_nominations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_email text;
BEGIN
  SELECT email INTO admin_email FROM public.profiles WHERE id = admin_id;
  IF admin_email IS NULL OR admin_email NOT ILIKE '%@dlogos.xyz' THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  -- WHERE TRUE satisfies pg_safeupdate / Supabase's safe-delete check while still matching every row.
  DELETE FROM public.explore_featured_nominations WHERE TRUE;

  INSERT INTO public.explore_featured_nominations (position, podcast_id, x_handle, updated_by, updated_at)
  SELECT
    (item->>'position')::int,
    (item->>'podcast_id')::uuid,
    item->>'x_handle',
    admin_id,
    now()
  FROM jsonb_array_elements(items) AS item;

  RETURN QUERY
  SELECT * FROM public.explore_featured_nominations ORDER BY position;
END;
$$;

-- Lock down: only the server-side service-role client may invoke this function.
REVOKE ALL ON FUNCTION public.replace_explore_featured_nominations(jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_explore_featured_nominations(jsonb, uuid) TO service_role;
