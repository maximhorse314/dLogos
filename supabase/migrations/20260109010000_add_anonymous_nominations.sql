-- Add anonymous_id support for nominations without signing
-- This allows users to nominate podcasts/speakers before signing the petition

-- Add anonymous_id to podcast nominations
ALTER TABLE campaign_podcast_nominations
ADD COLUMN IF NOT EXISTS anonymous_id UUID;

-- Add anonymous_id to podcast votes
ALTER TABLE campaign_podcast_votes
ADD COLUMN IF NOT EXISTS anonymous_id UUID;

-- Add anonymous_id to speaker votes
ALTER TABLE campaign_speaker_votes
ADD COLUMN IF NOT EXISTS anonymous_id UUID;

-- Make nominated_by nullable (already nullable, but ensure it)
ALTER TABLE campaign_podcast_nominations
ALTER COLUMN nominated_by DROP NOT NULL;

-- Make signature_id nullable in votes tables
ALTER TABLE campaign_podcast_votes
ALTER COLUMN signature_id DROP NOT NULL;

ALTER TABLE campaign_speaker_votes
ALTER COLUMN signature_id DROP NOT NULL;

-- Add unique constraint for anonymous podcast nominations
-- Either signature_id OR anonymous_id can be used, but not neither
CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_podcast_nominations_anonymous
ON campaign_podcast_nominations (campaign_id, podcast_id, anonymous_id)
WHERE anonymous_id IS NOT NULL;

-- Add unique constraint for anonymous podcast votes
CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_podcast_votes_anonymous
ON campaign_podcast_votes (nomination_id, anonymous_id)
WHERE anonymous_id IS NOT NULL;

-- Add unique constraint for anonymous speaker votes
CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_speaker_votes_anonymous
ON campaign_speaker_votes (campaign_speaker_id, anonymous_id)
WHERE anonymous_id IS NOT NULL;

-- Function to link anonymous nominations/votes to a signature after user signs
CREATE OR REPLACE FUNCTION link_anonymous_nominations_to_signature(
    p_anonymous_id UUID,
    p_signature_id UUID,
    p_campaign_id UUID
)
RETURNS void AS $$
BEGIN
    -- Link anonymous podcast nominations
    UPDATE campaign_podcast_nominations
    SET nominated_by = p_signature_id, anonymous_id = NULL
    WHERE anonymous_id = p_anonymous_id
    AND campaign_id = p_campaign_id;

    -- Link anonymous podcast votes
    UPDATE campaign_podcast_votes v
    SET signature_id = p_signature_id, anonymous_id = NULL
    FROM campaign_podcast_nominations n
    WHERE v.nomination_id = n.id
    AND v.anonymous_id = p_anonymous_id
    AND n.campaign_id = p_campaign_id;

    -- Link anonymous speaker votes
    UPDATE campaign_speaker_votes v
    SET signature_id = p_signature_id, anonymous_id = NULL
    FROM campaign_speakers s
    WHERE v.campaign_speaker_id = s.id
    AND v.anonymous_id = p_anonymous_id
    AND s.campaign_id = p_campaign_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
