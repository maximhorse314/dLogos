-- Create campaigns table for grassroots activism pages
CREATE TABLE IF NOT EXISTS "public"."campaigns" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "slug" VARCHAR(255) UNIQUE NOT NULL,
    "title" TEXT NOT NULL,
    "hook" TEXT,
    "description" TEXT,
    "gofundme_url" TEXT,
    "hero_image_url" TEXT,
    "hero_video_url" TEXT,
    "status" VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'archived')),
    "metadata" JSONB DEFAULT '{}'::jsonb,
    "media" JSONB DEFAULT '[]'::jsonb,  -- Curated social embeds (Twitter, Reddit, YouTube URLs)
    "topics" TEXT[] DEFAULT '{}',       -- For nomination pre-filling
    "signature_goal" INTEGER DEFAULT 1000,
    "video_goal" INTEGER DEFAULT 10,
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "deleted_at" TIMESTAMP WITH TIME ZONE
);

-- Create campaign signatures table
CREATE TABLE IF NOT EXISTS "public"."campaign_signatures" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    "signer_id" UUID REFERENCES profiles(id),
    "first_name" VARCHAR(100),
    "last_name" VARCHAR(100),
    "email" VARCHAR(255),
    "display_name" VARCHAR(200),
    "is_public" BOOLEAN DEFAULT true,
    "comment" TEXT,
    "ip_hash" VARCHAR(64),  -- For anonymous spam prevention
    "invite_code" VARCHAR(10) UNIQUE,
    "referrer_code" VARCHAR(10),  -- Who referred this signer
    "chipped_in" BOOLEAN DEFAULT false,
    "shared" BOOLEAN DEFAULT false,
    "share_platform" VARCHAR(50),
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    -- Prevent duplicate signatures per campaign by email
    CONSTRAINT unique_campaign_email UNIQUE (campaign_id, email)
);

-- Create campaign videos table for testimonials
CREATE TABLE IF NOT EXISTS "public"."campaign_videos" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    "signature_id" UUID REFERENCES campaign_signatures(id) ON DELETE SET NULL,
    "signer_id" UUID REFERENCES profiles(id),
    "mux_upload_id" VARCHAR(255),
    "mux_asset_id" VARCHAR(255),
    "mux_playback_id" VARCHAR(255),
    "status" VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'uploading', 'processing', 'ready', 'error')),
    "duration_seconds" INTEGER,
    "thumbnail_url" TEXT,
    "is_featured" BOOLEAN DEFAULT false,
    "moderation_status" VARCHAR(50) DEFAULT 'pending' CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS "idx_campaigns_slug" ON "public"."campaigns" ("slug");
CREATE INDEX IF NOT EXISTS "idx_campaigns_status" ON "public"."campaigns" ("status");
CREATE INDEX IF NOT EXISTS "idx_campaign_signatures_campaign_id" ON "public"."campaign_signatures" ("campaign_id");
CREATE INDEX IF NOT EXISTS "idx_campaign_signatures_email" ON "public"."campaign_signatures" ("email");
CREATE INDEX IF NOT EXISTS "idx_campaign_signatures_created_at" ON "public"."campaign_signatures" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_campaign_signatures_is_public" ON "public"."campaign_signatures" ("is_public");
CREATE INDEX IF NOT EXISTS "idx_campaign_videos_campaign_id" ON "public"."campaign_videos" ("campaign_id");
CREATE INDEX IF NOT EXISTS "idx_campaign_videos_status" ON "public"."campaign_videos" ("status");
CREATE INDEX IF NOT EXISTS "idx_campaign_videos_moderation" ON "public"."campaign_videos" ("moderation_status");

-- Create RPC function for getting campaign with counts
CREATE OR REPLACE FUNCTION get_campaign_with_counts(p_slug VARCHAR)
RETURNS TABLE (
    id UUID,
    slug VARCHAR,
    title TEXT,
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
        c.created_at,
        c.updated_at
    FROM campaigns c
    WHERE c.slug = p_slug AND c.deleted_at IS NULL;
END;
$$ LANGUAGE plpgsql;

-- Create RPC function for creating signature with invite code
CREATE OR REPLACE FUNCTION create_campaign_signature(
    p_campaign_id UUID,
    p_first_name VARCHAR(100),
    p_last_name VARCHAR(100),
    p_email VARCHAR(255),
    p_display_name VARCHAR(200),
    p_is_public BOOLEAN DEFAULT true,
    p_comment TEXT DEFAULT NULL,
    p_referrer_code VARCHAR(10) DEFAULT NULL,
    p_signer_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    display_name VARCHAR,
    is_public BOOLEAN,
    invite_code VARCHAR,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
DECLARE
    new_invite_code VARCHAR(10);
    result_record RECORD;
BEGIN
    -- Generate unique invite code (6 chars alphanumeric)
    LOOP
        new_invite_code := upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 6));
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM campaign_signatures WHERE invite_code = new_invite_code
        );
    END LOOP;

    INSERT INTO campaign_signatures (
        campaign_id, signer_id, first_name, last_name, email,
        display_name, is_public, comment, invite_code, referrer_code
    ) VALUES (
        p_campaign_id, p_signer_id, p_first_name, p_last_name, p_email,
        p_display_name, p_is_public, p_comment, new_invite_code, p_referrer_code
    )
    RETURNING * INTO result_record;

    RETURN QUERY SELECT
        result_record.id,
        result_record.campaign_id,
        result_record.display_name,
        result_record.is_public,
        result_record.invite_code,
        result_record.created_at;
END;
$$ LANGUAGE plpgsql;

-- Create RPC function for getting recent signatures with pagination
CREATE OR REPLACE FUNCTION get_campaign_signatures(
    p_campaign_id UUID,
    p_limit INTEGER DEFAULT 20,
    p_offset INTEGER DEFAULT 0,
    p_public_only BOOLEAN DEFAULT true
)
RETURNS TABLE (
    id UUID,
    first_name VARCHAR,
    last_name VARCHAR,
    display_name VARCHAR,
    comment TEXT,
    is_public BOOLEAN,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        cs.id,
        CASE WHEN cs.is_public THEN cs.first_name ELSE NULL END,
        CASE WHEN cs.is_public THEN cs.last_name ELSE NULL END,
        cs.display_name,
        cs.comment,
        cs.is_public,
        cs.created_at
    FROM campaign_signatures cs
    WHERE cs.campaign_id = p_campaign_id
        AND (NOT p_public_only OR cs.is_public = true)
    ORDER BY cs.created_at DESC
    LIMIT p_limit
    OFFSET p_offset;
END;
$$ LANGUAGE plpgsql;

-- Enable RLS
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_videos ENABLE ROW LEVEL SECURITY;

-- Campaigns: Public read for active campaigns
CREATE POLICY "campaigns_select_policy" ON campaigns
    FOR SELECT USING (deleted_at IS NULL AND status = 'active');

-- Signatures: Public read (respecting is_public flag for names), anyone can insert
CREATE POLICY "campaign_signatures_select_policy" ON campaign_signatures
    FOR SELECT USING (true);

CREATE POLICY "campaign_signatures_insert_policy" ON campaign_signatures
    FOR INSERT WITH CHECK (true);

CREATE POLICY "campaign_signatures_update_own" ON campaign_signatures
    FOR UPDATE USING (
        signer_id = auth.uid() OR
        email = (SELECT email FROM auth.users WHERE id = auth.uid())
    );

-- Videos: Read approved videos, anyone can insert, update own
CREATE POLICY "campaign_videos_select_approved" ON campaign_videos
    FOR SELECT USING (moderation_status = 'approved');

CREATE POLICY "campaign_videos_select_own" ON campaign_videos
    FOR SELECT USING (signer_id = auth.uid());

CREATE POLICY "campaign_videos_insert_policy" ON campaign_videos
    FOR INSERT WITH CHECK (true);

CREATE POLICY "campaign_videos_update_own" ON campaign_videos
    FOR UPDATE USING (signer_id = auth.uid());

-- Add updated_at trigger
CREATE TRIGGER "update_campaigns_updated_at"
BEFORE UPDATE ON "public"."campaigns"
FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE TRIGGER "update_campaign_signatures_updated_at"
BEFORE UPDATE ON "public"."campaign_signatures"
FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE TRIGGER "update_campaign_videos_updated_at"
BEFORE UPDATE ON "public"."campaign_videos"
FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

-- Seed the ICE shooting campaign
INSERT INTO campaigns (
    slug,
    title,
    hook,
    description,
    gofundme_url,
    status,
    topics,
    signature_goal,
    video_goal,
    metadata,
    media
)
VALUES (
    'justice-for-renee',
    'Minneapolis Is Demanding Answers. Stand With Renee''s Family.',
    'On January 7, 2026, Renee was shot by an ICE agent in Minneapolis. Witness videos tell a different story than official claims. Her family deserves answers. We all do.',
    'On January 7, 2026, an ICE agent fatally shot a woman during an immigration operation in Minneapolis. Conflicting narratives have emerged between federal officials and local witnesses. Local officials, including Mayor Jacob Frey, dispute claims that the woman weaponized her vehicle. Video evidence captured by bystanders appears to contradict official accounts. We are calling for transparent investigations, community dialogue, and accountability. Stand with Renee''s family.',
    'https://gofundme.com/f/support-renees-family', -- Placeholder - update with real URL
    'active',
    ARRAY['immigration', 'police accountability', 'civil rights', 'Minneapolis', 'ICE', 'Renee'],
    1000,
    10,
    '{"urgent": true}'::jsonb,
    '[]'::jsonb  -- To be filled with curated social media URLs
);
