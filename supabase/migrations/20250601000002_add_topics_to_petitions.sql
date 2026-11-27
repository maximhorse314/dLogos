-- Add topics column to petitions table as text array
ALTER TABLE "public"."petitions" 
ADD COLUMN IF NOT EXISTS "topics" text[] DEFAULT '{}';

-- Add comment to explain the column purpose
COMMENT ON COLUMN "public"."petitions"."topics" IS 'Array of topics/categories for the petition to enhance discoverability';

-- Create a GIN index for efficient search on the topics array
CREATE INDEX IF NOT EXISTS idx_petitions_topics ON "public"."petitions" USING GIN ("topics");

-- Create a function to get petitions by topic
CREATE OR REPLACE FUNCTION get_petitions_by_topic(topic_names text[])
RETURNS SETOF petitions
LANGUAGE sql
STABLE
AS $$
    SELECT * 
    FROM petitions 
    WHERE topics && topic_names
    AND deleted_at IS NULL
    ORDER BY created_at DESC;
$$;

-- Create a function to get top topics
CREATE OR REPLACE FUNCTION get_top_topics(limit_count integer DEFAULT 6)
RETURNS TABLE(topic text, count bigint)
LANGUAGE sql
STABLE
AS $$
    SELECT 
        unnest(topics) as topic,
        COUNT(*) as count
    FROM 
        petitions
    WHERE
        deleted_at IS NULL
    GROUP BY 
        topic
    ORDER BY 
        count DESC
    LIMIT limit_count;
$$; 