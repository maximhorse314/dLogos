-- Drop existing function and recreate with JOIN to podcasts table
DROP FUNCTION IF EXISTS get_campaign_podcast_nominations(UUID);

CREATE OR REPLACE FUNCTION get_campaign_podcast_nominations(p_campaign_id UUID)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    podcast_id UUID,
    podcast_name TEXT,
    podcast_image_url TEXT,
    podcast_slug TEXT,
    vote_count BIGINT,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        n.id,
        n.campaign_id,
        n.podcast_id,
        p.name as podcast_name,
        p.image_url as podcast_image_url,
        p.slug::TEXT as podcast_slug,
        (SELECT COUNT(*) FROM campaign_podcast_votes v WHERE v.nomination_id = n.id)::BIGINT as vote_count,
        n.created_at
    FROM campaign_podcast_nominations n
    JOIN podcasts p ON n.podcast_id = p.id
    WHERE n.campaign_id = p_campaign_id
    ORDER BY vote_count DESC, n.created_at ASC;
END;
$$ LANGUAGE plpgsql;
