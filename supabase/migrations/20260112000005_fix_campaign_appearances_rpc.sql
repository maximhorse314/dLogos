-- Fix RPC function to use correct column name (id instead of taddy_id)
CREATE OR REPLACE FUNCTION get_campaign_appearances(
    p_campaign_slug VARCHAR,
    p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    podcast_id UUID,
    podcast_name TEXT,
    podcast_slug TEXT,
    podcast_image_url TEXT,
    episode_id UUID,
    episode_name TEXT,
    episode_image_url TEXT,
    episode_audio_url TEXT,
    episode_date_published INTEGER,
    episode_duration INTEGER,
    is_full_episode BOOLEAN,
    start_timestamp_seconds INTEGER,
    end_timestamp_seconds INTEGER,
    display_order INTEGER,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        ca.id,
        ca.campaign_id,
        ca.podcast_id,
        p.name AS podcast_name,
        p.slug AS podcast_slug,
        p.image_url AS podcast_image_url,
        ca.episode_id,
        ca.episode_name AS episode_name,
        COALESCE(ca.episode_image_url, p.image_url) AS episode_image_url,
        ca.episode_audio_url AS episode_audio_url,
        ca.episode_date_published AS episode_date_published,
        ca.episode_duration AS episode_duration,
        ca.is_full_episode,
        ca.start_timestamp_seconds,
        ca.end_timestamp_seconds,
        ca.display_order,
        ca.created_at
    FROM campaign_appearances ca
    INNER JOIN campaigns c ON ca.campaign_id = c.id
    INNER JOIN podcasts p ON ca.podcast_id = p.id
    WHERE c.slug = p_campaign_slug
        AND ca.status = 'approved'
    ORDER BY ca.display_order ASC, ca.created_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;
