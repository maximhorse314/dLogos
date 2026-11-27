-- Add GoFundMe stats fields to campaigns table
ALTER TABLE campaigns
ADD COLUMN IF NOT EXISTS gofundme_amount_raised INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS gofundme_donor_count INTEGER DEFAULT 0;

-- Update the get_campaign_with_counts function to include new fields
CREATE OR REPLACE FUNCTION get_campaign_with_counts(p_slug TEXT)
RETURNS TABLE(
    id UUID,
    slug VARCHAR,
    title VARCHAR,
    hook TEXT,
    description TEXT,
    gofundme_url TEXT,
    hero_image_url TEXT,
    hero_video_url TEXT,
    status VARCHAR,
    metadata JSONB,
    media JSONB,
    topics TEXT[],
    signature_goal INTEGER,
    video_goal INTEGER,
    signature_count BIGINT,
    video_count BIGINT,
    gofundme_amount_raised INTEGER,
    gofundme_donor_count INTEGER,
    created_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.id,
        c.slug,
        c.title,
        c.hook,
        c.description,
        c.gofundme_url,
        c.hero_image_url,
        c.hero_video_url,
        c.status,
        c.metadata,
        c.media,
        c.topics,
        c.signature_goal,
        c.video_goal,
        (SELECT COUNT(*) FROM campaign_signatures cs WHERE cs.campaign_id = c.id)::BIGINT as signature_count,
        (SELECT COUNT(*) FROM campaign_videos cv WHERE cv.campaign_id = c.id AND cv.moderation_status = 'approved')::BIGINT as video_count,
        c.gofundme_amount_raised,
        c.gofundme_donor_count,
        c.created_at,
        c.updated_at
    FROM campaigns c
    WHERE c.slug = p_slug AND c.deleted_at IS NULL;
END;
$$;
