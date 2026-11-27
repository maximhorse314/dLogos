-- Add featured_index column to petitions table
ALTER TABLE petitions 
ADD COLUMN featured_index INTEGER DEFAULT 0;

-- Add check constraint to ensure values are between 0 and 3
ALTER TABLE petitions 
ADD CONSTRAINT petitions_featured_index_range_check 
CHECK (featured_index >= 0 AND featured_index <= 3);

-- Add unique constraint for non-zero values only
-- This allows multiple rows to have 0, but ensures uniqueness for values 1, 2, and 3
CREATE UNIQUE INDEX petitions_featured_index_unique_nonzero 
ON petitions (featured_index) 
WHERE featured_index > 0;

DROP FUNCTION IF EXISTS get_petitions_by_topics(text[], int, int);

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
