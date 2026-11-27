-- Update get_campaign_with_counts to include sharing/SEO fields
DROP FUNCTION IF EXISTS get_campaign_with_counts(TEXT);

CREATE FUNCTION get_campaign_with_counts(p_slug TEXT)
RETURNS TABLE (
    id UUID,
    slug VARCHAR,
    title TEXT,
    hook TEXT,
    description TEXT,
    gofundme_url TEXT,
    gofundme_amount_raised INTEGER,
    gofundme_donor_count INTEGER,
    hero_image_url TEXT,
    hero_video_url TEXT,
    status VARCHAR,
    metadata JSONB,
    media JSONB,
    sources JSONB,
    topics TEXT[],
    signature_goal INTEGER,
    video_goal INTEGER,
    signature_count BIGINT,
    video_count BIGINT,
    created_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE,
    -- New sharing/SEO fields
    seo_image_url TEXT,
    spread_headline TEXT,
    spread_context TEXT,
    spread_cta TEXT,
    share_messages JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.id,
        c.slug,
        c.title,
        c.hook,
        c.description,
        c.gofundme_url,
        c.gofundme_amount_raised,
        c.gofundme_donor_count,
        c.hero_image_url,
        c.hero_video_url,
        c.status,
        c.metadata,
        c.media,
        c.sources,
        c.topics,
        c.signature_goal,
        c.video_goal,
        COALESCE((
            SELECT COUNT(*)::BIGINT
            FROM campaign_signatures cs
            WHERE cs.campaign_id = c.id
        ), 0) as signature_count,
        COALESCE((
            SELECT COUNT(*)::BIGINT
            FROM campaign_videos cv
            WHERE cv.campaign_id = c.id AND cv.status = 'ready'
        ), 0) as video_count,
        c.created_at,
        c.updated_at,
        -- New sharing/SEO fields
        c.seo_image_url,
        c.spread_headline,
        c.spread_context,
        c.spread_cta,
        c.share_messages
    FROM campaigns c
    WHERE c.slug = p_slug AND c.deleted_at IS NULL;
END;
$$ LANGUAGE plpgsql;
