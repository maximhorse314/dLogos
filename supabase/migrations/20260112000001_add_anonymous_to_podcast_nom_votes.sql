-- Add anonymous_id support to podcast_nomination_votes
-- This allows users to create nominations from campaign voting without requiring login

-- Make voter_id nullable (can be null if anonymous_id is set)
ALTER TABLE podcast_nomination_votes
ALTER COLUMN voter_id DROP NOT NULL;

-- Add anonymous_id column
ALTER TABLE podcast_nomination_votes
ADD COLUMN IF NOT EXISTS anonymous_id UUID;

-- Add check constraint: must have either voter_id OR anonymous_id
ALTER TABLE podcast_nomination_votes
DROP CONSTRAINT IF EXISTS podcast_nom_votes_voter_or_anon;

ALTER TABLE podcast_nomination_votes
ADD CONSTRAINT podcast_nom_votes_voter_or_anon
CHECK (voter_id IS NOT NULL OR anonymous_id IS NOT NULL);

-- Index for anonymous lookups
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_votes_anonymous_id
ON podcast_nomination_votes(anonymous_id);

-- Drop existing unique constraint that requires voter_id
ALTER TABLE podcast_nomination_votes
DROP CONSTRAINT IF EXISTS podcast_nomination_votes_podcast_id_x_handle_voter_id_key;

-- Create partial unique indexes for voter and anonymous separately
-- This prevents duplicate votes from same user OR same anonymous device
CREATE UNIQUE INDEX IF NOT EXISTS idx_podcast_nom_votes_unique_voter
ON podcast_nomination_votes(podcast_id, x_handle, voter_id)
WHERE voter_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_podcast_nom_votes_unique_anon
ON podcast_nomination_votes(podcast_id, x_handle, anonymous_id)
WHERE anonymous_id IS NOT NULL;

-- Update link_anonymous_nominations_to_signature to also link podcast_nomination_votes
CREATE OR REPLACE FUNCTION link_anonymous_nominations_to_signature(
    p_anonymous_id UUID,
    p_signature_id UUID,
    p_campaign_id UUID
)
RETURNS void AS $$
DECLARE
    v_signer_profile_id UUID;
BEGIN
    -- Get the signer's profile_id from the signature
    SELECT signer_id INTO v_signer_profile_id
    FROM campaign_signatures
    WHERE id = p_signature_id;

    -- Link anonymous podcast nominations (campaign-specific)
    UPDATE campaign_podcast_nominations
    SET nominated_by = p_signature_id, anonymous_id = NULL
    WHERE anonymous_id = p_anonymous_id
    AND campaign_id = p_campaign_id;

    -- Link anonymous podcast votes (campaign-specific)
    UPDATE campaign_podcast_votes v
    SET signature_id = p_signature_id, anonymous_id = NULL
    FROM campaign_podcast_nominations n
    WHERE v.nomination_id = n.id
    AND v.anonymous_id = p_anonymous_id
    AND n.campaign_id = p_campaign_id;

    -- Link anonymous speaker votes (campaign-specific)
    UPDATE campaign_speaker_votes v
    SET signature_id = p_signature_id, anonymous_id = NULL
    FROM campaign_speakers s
    WHERE v.campaign_speaker_id = s.id
    AND v.anonymous_id = p_anonymous_id
    AND s.campaign_id = p_campaign_id;

    -- Link anonymous podcast_nomination_votes (global nominations)
    -- Only link if the signer has a profile
    IF v_signer_profile_id IS NOT NULL THEN
        UPDATE podcast_nomination_votes
        SET voter_id = v_signer_profile_id, anonymous_id = NULL
        WHERE anonymous_id = p_anonymous_id
        -- Avoid duplicate constraint violation: only update if not already voted
        AND NOT EXISTS (
            SELECT 1 FROM podcast_nomination_votes pnv
            WHERE pnv.podcast_id = podcast_nomination_votes.podcast_id
            AND pnv.x_handle = podcast_nomination_votes.x_handle
            AND pnv.voter_id = v_signer_profile_id
        );
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
