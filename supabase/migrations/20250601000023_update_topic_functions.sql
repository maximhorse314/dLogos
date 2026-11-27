-- Drop the existing functions first
DROP FUNCTION IF EXISTS get_petitions_by_topic(text[]);
DROP FUNCTION IF EXISTS get_top_topics(integer);

CREATE OR REPLACE FUNCTION get_petitions_by_topics(
    topic_names text[] DEFAULT NULL,
    items_per_page int DEFAULT 20,
    current_page int DEFAULT 1
)
RETURNS TABLE(
    id uuid,
    title text,
    hook text,
    description text,
    image_url text,
    topics text[],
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
    ORDER BY p.created_at DESC
    LIMIT items_per_page
    OFFSET (current_page - 1) * items_per_page;
$$;

-- Add a companion function to get total count for pagination metadata
CREATE OR REPLACE FUNCTION count_petitions_by_topics(
    topic_names text[] DEFAULT NULL
)
RETURNS bigint
LANGUAGE sql
STABLE 
AS $$
    SELECT COUNT(*)
    FROM petitions p
    WHERE (topic_names IS NULL OR p.topics && topic_names)
    AND p.deleted_at IS NULL
    AND p.status != 'hidden';
$$;

CREATE OR REPLACE FUNCTION get_topics(
    limit_count int DEFAULT NULL,
    keywords text[] DEFAULT NULL
)
RETURNS TABLE(topic text, count bigint)
LANGUAGE sql
STABLE
AS $$
    WITH filtered_topics AS (
        SELECT 
            unnest(topics) as topic
        FROM 
            petitions
        WHERE
            deleted_at IS NULL
            AND status != 'hidden'
    )
    SELECT 
        topic,
        COUNT(*) as count
    FROM 
        filtered_topics
    WHERE
        keywords IS NULL 
        OR 
        EXISTS (
            SELECT 1 
            FROM unnest(keywords) k 
            WHERE filtered_topics.topic ILIKE '%' || k || '%'
        )
    GROUP BY 
        topic
    ORDER BY 
        count DESC
    LIMIT CASE WHEN limit_count IS NULL THEN NULL ELSE limit_count END;
$$;
