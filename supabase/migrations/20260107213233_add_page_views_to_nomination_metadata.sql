-- Migration: Add page_views_count to podcast_nomination_metadata
-- Description: Adds a counter column for tracking page views on nomination pages

--------------------------------------------------------------------------------
-- COLUMN: page_views_count
--------------------------------------------------------------------------------
ALTER TABLE public.podcast_nomination_metadata
ADD COLUMN IF NOT EXISTS page_views_count BIGINT NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.podcast_nomination_metadata.page_views_count IS
'Counter for total page views on the nomination guest page';

--------------------------------------------------------------------------------
-- FUNCTION: increment_nomination_page_views
-- Description: Atomically increments the page view counter, creating row if needed
-- Note: Uses UPSERT to handle cases where metadata row doesn't exist yet
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION increment_nomination_page_views(
  p_podcast_id UUID,
  p_x_handle TEXT
)
RETURNS BIGINT
LANGUAGE plpgsql
AS $$
DECLARE
  result_count BIGINT;
BEGIN
  -- Upsert: insert new row or update existing
  INSERT INTO public.podcast_nomination_metadata (podcast_id, x_handle, page_views_count)
  VALUES (p_podcast_id, LOWER(p_x_handle), 1)
  ON CONFLICT (podcast_id, x_handle)
  DO UPDATE SET
    page_views_count = podcast_nomination_metadata.page_views_count + 1,
    updated_at = NOW()
  RETURNING page_views_count INTO result_count;

  RETURN result_count;
END;
$$;

COMMENT ON FUNCTION increment_nomination_page_views IS
'Atomically increments page view count for a nomination, creating the metadata row if needed';

--------------------------------------------------------------------------------
-- FUNCTION: get_nomination_page_views
-- Description: Returns current page view count for a nomination
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_nomination_page_views(
  p_podcast_id UUID,
  p_x_handle TEXT
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  result_count BIGINT;
BEGIN
  SELECT page_views_count INTO result_count
  FROM public.podcast_nomination_metadata
  WHERE podcast_id = p_podcast_id
    AND LOWER(x_handle) = LOWER(p_x_handle);

  RETURN COALESCE(result_count, 0);
END;
$$;

COMMENT ON FUNCTION get_nomination_page_views IS
'Returns the current page view count for a nomination';
