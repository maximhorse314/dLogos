-- Add sources column to campaigns table for credible links
-- Sources are displayed as "Sources" section below "Why This Matters"

ALTER TABLE "public"."campaigns"
ADD COLUMN IF NOT EXISTS "sources" JSONB DEFAULT '[]'::jsonb;

-- Add comment for documentation
COMMENT ON COLUMN "public"."campaigns"."sources" IS 'Array of source links for credibility: [{id, title, url, source, index}]';

-- Drop all versions and recreate the RPC function to include sources
DROP FUNCTION IF EXISTS get_campaign_with_counts(VARCHAR);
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
    updated_at TIMESTAMP WITH TIME ZONE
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
            WHERE cv.campaign_id = c.id
                AND cv.moderation_status = 'approved'
        ), 0) as video_count,
        c.created_at,
        c.updated_at
    FROM campaigns c
    WHERE c.slug = p_slug
        AND c.deleted_at IS NULL
        AND c.status = 'active';
END;
$$ LANGUAGE plpgsql;

-- Seed sources for the justice-for-renee campaign
UPDATE "public"."campaigns"
SET sources = '[
  {
    "id": "1",
    "title": "Federal law enforcement involved in ICE-related shooting in Minneapolis",
    "url": "https://www.nbcnews.com/news/us-news/federal-law-enforcement-involved-ice-related-shooting-minneapolis-rcna252812",
    "source": "NBC News",
    "index": 0
  },
  {
    "id": "2",
    "title": "Democratic leaders respond to fatal ICE shooting in Minneapolis",
    "url": "https://www.npr.org/2026/01/07/nx-s1-5670289/ice-minneapolis-shooting-immigration-crackdown",
    "source": "NPR",
    "index": 1
  },
  {
    "id": "3",
    "title": "What we know so far about the ICE shooting in Minneapolis",
    "url": "https://www.pbs.org/newshour/nation/what-we-know-so-far-about-the-ice-shooting-in-minneapolis",
    "source": "PBS NewsHour",
    "index": 2
  },
  {
    "id": "4",
    "title": "ICE agent shoots and kills woman during Minneapolis raid",
    "url": "https://www.aljazeera.com/news/2026/1/7/ice-agent-shoots-and-kills-woman-during-minneapolis-raid",
    "source": "Al Jazeera",
    "index": 3
  },
  {
    "id": "5",
    "title": "Minnesota governor preparing National Guard amid furor over fatal ICE shooting",
    "url": "https://abcnews.go.com/US/ice-related-shooting-occurred-minnesota-governor/story?id=128984401",
    "source": "ABC News",
    "index": 4
  },
  {
    "id": "6",
    "title": "MN BCA says it cannot access Minneapolis ICE shooting evidence as FBI takes case",
    "url": "https://www.cbsnews.com/minnesota/live-updates/minneapolis-federal-agents-protesters-clash-portland-avenue/",
    "source": "CBS Minnesota",
    "index": 5
  }
]'::jsonb
WHERE slug = 'justice-for-renee';
