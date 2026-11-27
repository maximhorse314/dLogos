-- Fix: replace_explore_featured_nominations RPC's bare DELETE was rejected by
-- Supabase's pg_safeupdate / safe-delete check ("DELETE requires WHERE clause").
-- Add WHERE TRUE so the same all-rows behaviour is explicit.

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

REVOKE ALL ON FUNCTION public.replace_explore_featured_nominations(jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_explore_featured_nominations(jsonb, uuid) TO service_role;
