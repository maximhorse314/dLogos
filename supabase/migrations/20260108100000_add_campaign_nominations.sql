-- Campaign podcast nominations (links to existing podcasts table)
CREATE TABLE IF NOT EXISTS "public"."campaign_podcast_nominations" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    "podcast_id" UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
    "podcast_name" TEXT NOT NULL,
    "podcast_image_url" TEXT,
    "podcast_slug" VARCHAR(255),
    "nominated_by" UUID REFERENCES campaign_signatures(id) ON DELETE SET NULL,
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(campaign_id, podcast_id)
);

-- Campaign podcast votes
CREATE TABLE IF NOT EXISTS "public"."campaign_podcast_votes" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "nomination_id" UUID NOT NULL REFERENCES campaign_podcast_nominations(id) ON DELETE CASCADE,
    "signature_id" UUID NOT NULL REFERENCES campaign_signatures(id) ON DELETE CASCADE,
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(nomination_id, signature_id)
);

-- Campaign speakers (admin-curated, may link to profiles)
CREATE TABLE IF NOT EXISTS "public"."campaign_speakers" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    "profile_id" UUID REFERENCES profiles(id) ON DELETE SET NULL,
    "x_handle" VARCHAR(50),
    "display_name" TEXT NOT NULL,
    "title" TEXT,
    "bio" TEXT,
    "image_url" TEXT,
    "is_featured" BOOLEAN DEFAULT false,
    "created_by" UUID REFERENCES profiles(id) ON DELETE SET NULL,
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Campaign speaker votes
CREATE TABLE IF NOT EXISTS "public"."campaign_speaker_votes" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "campaign_speaker_id" UUID NOT NULL REFERENCES campaign_speakers(id) ON DELETE CASCADE,
    "signature_id" UUID NOT NULL REFERENCES campaign_signatures(id) ON DELETE CASCADE,
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(campaign_speaker_id, signature_id)
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS "idx_campaign_podcast_nominations_campaign"
    ON "public"."campaign_podcast_nominations" ("campaign_id");
CREATE INDEX IF NOT EXISTS "idx_campaign_podcast_votes_nomination"
    ON "public"."campaign_podcast_votes" ("nomination_id");
CREATE INDEX IF NOT EXISTS "idx_campaign_speakers_campaign"
    ON "public"."campaign_speakers" ("campaign_id");
CREATE INDEX IF NOT EXISTS "idx_campaign_speaker_votes_speaker"
    ON "public"."campaign_speaker_votes" ("campaign_speaker_id");

-- Enable RLS
ALTER TABLE campaign_podcast_nominations ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_podcast_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_speakers ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_speaker_votes ENABLE ROW LEVEL SECURITY;

-- RLS Policies for podcast nominations
CREATE POLICY "campaign_podcast_nominations_select_policy" ON campaign_podcast_nominations
    FOR SELECT USING (true);

CREATE POLICY "campaign_podcast_nominations_insert_policy" ON campaign_podcast_nominations
    FOR INSERT WITH CHECK (true);

-- RLS Policies for podcast votes
CREATE POLICY "campaign_podcast_votes_select_policy" ON campaign_podcast_votes
    FOR SELECT USING (true);

CREATE POLICY "campaign_podcast_votes_insert_policy" ON campaign_podcast_votes
    FOR INSERT WITH CHECK (true);

-- RLS Policies for speakers (public read, admin insert)
CREATE POLICY "campaign_speakers_select_policy" ON campaign_speakers
    FOR SELECT USING (true);

CREATE POLICY "campaign_speakers_insert_policy" ON campaign_speakers
    FOR INSERT WITH CHECK (
        auth.uid() IN (
            SELECT id FROM profiles
            WHERE email LIKE '%@dlogos.xyz'
        )
    );

-- RLS Policies for speaker votes
CREATE POLICY "campaign_speaker_votes_select_policy" ON campaign_speaker_votes
    FOR SELECT USING (true);

CREATE POLICY "campaign_speaker_votes_insert_policy" ON campaign_speaker_votes
    FOR INSERT WITH CHECK (true);

-- Function to get campaign podcast nominations with vote counts
CREATE OR REPLACE FUNCTION get_campaign_podcast_nominations(p_campaign_id UUID)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    podcast_id UUID,
    podcast_name TEXT,
    podcast_image_url TEXT,
    podcast_slug VARCHAR,
    vote_count BIGINT,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        n.id,
        n.campaign_id,
        n.podcast_id,
        n.podcast_name,
        n.podcast_image_url,
        n.podcast_slug,
        (SELECT COUNT(*) FROM campaign_podcast_votes v WHERE v.nomination_id = n.id)::BIGINT as vote_count,
        n.created_at
    FROM campaign_podcast_nominations n
    WHERE n.campaign_id = p_campaign_id
    ORDER BY vote_count DESC, n.created_at ASC;
END;
$$ LANGUAGE plpgsql;

-- Function to get campaign speakers with vote counts
-- Joins with reserved_profiles to pull metadata (name, bio, image) when x_handle is provided
CREATE OR REPLACE FUNCTION get_campaign_speakers(p_campaign_id UUID)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    profile_id UUID,
    x_handle VARCHAR,
    display_name TEXT,
    title TEXT,
    bio TEXT,
    image_url TEXT,
    is_featured BOOLEAN,
    vote_count BIGINT,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        s.id,
        s.campaign_id,
        s.profile_id,
        COALESCE(s.x_handle, rp.x_handle) as x_handle,
        COALESCE(s.display_name, CONCAT(rp.first_name, ' ', rp.last_name)) as display_name,
        s.title,
        COALESCE(s.bio, rp.bio) as bio,
        COALESCE(s.image_url, rp.image_url) as image_url,
        s.is_featured,
        (SELECT COUNT(*) FROM campaign_speaker_votes v WHERE v.campaign_speaker_id = s.id)::BIGINT as vote_count,
        s.created_at
    FROM campaign_speakers s
    LEFT JOIN reserved_profiles rp ON s.x_handle = rp.x_handle
    WHERE s.campaign_id = p_campaign_id
    ORDER BY s.is_featured DESC, vote_count DESC, s.created_at ASC;
END;
$$ LANGUAGE plpgsql;
