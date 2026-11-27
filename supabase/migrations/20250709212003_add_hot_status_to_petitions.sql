-- Modify the check constraint for the status column in the petitions table to include "hot"
ALTER TABLE "public"."petitions" DROP CONSTRAINT IF EXISTS "petitions_status_check";
ALTER TABLE "public"."petitions" ADD CONSTRAINT "petitions_status_check" 
  CHECK (("status")::text = ANY (ARRAY['active'::character varying, 'funded'::character varying, 'expired'::character varying, 'hidden'::character varying, 'hot'::character varying]::text[]));

-- Add comment
COMMENT ON CONSTRAINT "petitions_status_check" ON "public"."petitions" 
  IS 'Status can be one of: active, funded, expired, hidden, or hot';

DROP FUNCTION IF EXISTS get_petitions(text[], int, int, boolean);

CREATE FUNCTION get_petitions(
    topic_names text[] DEFAULT NULL,
    items_per_page int DEFAULT 20,
    current_page int DEFAULT 1,
    is_featured boolean DEFAULT NULL
)
RETURNS TABLE(
    id uuid,
    title text,
    hook text,
    description text,
    image_url text,
    topics text[],
    slug text,
    status text,
    current_amount numeric,
    total_signatures_count bigint,
    speakers json,
    created_at timestamptz
)
LANGUAGE sql
STABLE
AS $$
    SELECT 
        p.id,
        p.title,
        p.hook,
        p.description,
        p.image_url,
        p.topics,
        p.slug,
        p.status,
        p.current_amount,
        (SELECT COUNT(*)
         FROM petition_signatures ps
         WHERE ps.petition_id = p.id) as total_signatures_count,
        COALESCE(
            (SELECT json_agg(json_build_object(
                'id', speaker.id,
                'name', speaker.name,
                'image_url', speaker.image_url,
                'x_handle', speaker.x_handle
             ))
             FROM petition_speakers speaker
             WHERE speaker.petition_id = p.id),
            '[]'::json
        ) as speakers,
        p.created_at
    FROM petitions p
    WHERE (topic_names IS NULL OR p.topics && topic_names)
    AND p.deleted_at IS NULL
    AND p.status != 'hidden'
    AND (
        CASE 
            WHEN is_featured IS NULL THEN true
            WHEN is_featured = true THEN p.featured_index > 0
            WHEN is_featured = false THEN p.featured_index = 0
        END
    )
    ORDER BY 
        CASE WHEN is_featured = true THEN p.featured_index ELSE null END ASC,
        p.created_at DESC
    LIMIT items_per_page
    OFFSET (current_page - 1) * items_per_page;
$$;
