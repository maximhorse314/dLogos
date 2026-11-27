-- Migration: Create campaign_appearances table
-- Purpose: Store podcast episodes that have discussed a campaign topic

-- Create the campaign_appearances table
CREATE TABLE IF NOT EXISTS "public"."campaign_appearances" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    "podcast_id" UUID NOT NULL,
    "episode_id" UUID,

    -- Episode details (denormalized for display, allows manual override)
    "episode_name" TEXT,
    "episode_image_url" TEXT,
    "episode_audio_url" TEXT,
    "episode_date_published" INTEGER,
    "episode_duration" INTEGER,

    -- Timestamp/segment options
    "is_full_episode" BOOLEAN DEFAULT true,
    "start_timestamp_seconds" INTEGER,
    "end_timestamp_seconds" INTEGER,

    -- Admin management
    "status" VARCHAR(20) DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
    "display_order" INTEGER DEFAULT 0,
    "added_by" UUID REFERENCES profiles(id),

    -- Metadata
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    -- Prevent duplicate podcast-episode combinations per campaign
    CONSTRAINT unique_campaign_podcast_episode UNIQUE (campaign_id, podcast_id, episode_id)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS "idx_campaign_appearances_campaign_id" ON "public"."campaign_appearances" ("campaign_id");
CREATE INDEX IF NOT EXISTS "idx_campaign_appearances_podcast_id" ON "public"."campaign_appearances" ("podcast_id");
CREATE INDEX IF NOT EXISTS "idx_campaign_appearances_status" ON "public"."campaign_appearances" ("status");
CREATE INDEX IF NOT EXISTS "idx_campaign_appearances_order" ON "public"."campaign_appearances" ("display_order");

-- Trigger for updated_at
CREATE TRIGGER "update_campaign_appearances_updated_at"
BEFORE UPDATE ON "public"."campaign_appearances"
FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

-- Enable RLS
ALTER TABLE campaign_appearances ENABLE ROW LEVEL SECURITY;

-- Public read for approved appearances
CREATE POLICY "campaign_appearances_select_approved" ON campaign_appearances
    FOR SELECT USING (status = 'approved');

-- Allow authenticated users to insert (backend validates admin)
CREATE POLICY "campaign_appearances_insert_policy" ON campaign_appearances
    FOR INSERT WITH CHECK (true);

-- Allow authenticated users to update (backend validates admin)
CREATE POLICY "campaign_appearances_update_policy" ON campaign_appearances
    FOR UPDATE USING (true);

-- Allow authenticated users to delete (backend validates admin)
CREATE POLICY "campaign_appearances_delete_policy" ON campaign_appearances
    FOR DELETE USING (true);

-- RPC function to fetch appearances with podcast data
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
    INNER JOIN podcasts p ON ca.podcast_id = p.taddy_id
    WHERE c.slug = p_campaign_slug
        AND ca.status = 'approved'
    ORDER BY ca.display_order ASC, ca.created_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;
