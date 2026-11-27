-- Drop and recreate the function to fix ambiguous column reference

DROP FUNCTION IF EXISTS create_campaign_signature(UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, BOOLEAN, TEXT, VARCHAR, UUID);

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
    first_name VARCHAR,
    display_name VARCHAR,
    is_public BOOLEAN,
    invite_code VARCHAR,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
DECLARE
    new_invite_code VARCHAR(10);
    v_id UUID;
    v_campaign_id UUID;
    v_first_name VARCHAR;
    v_display_name VARCHAR;
    v_is_public BOOLEAN;
    v_invite_code VARCHAR;
    v_created_at TIMESTAMP WITH TIME ZONE;
BEGIN
    -- Generate unique invite code (6 chars alphanumeric)
    LOOP
        new_invite_code := upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 6));
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM campaign_signatures cs WHERE cs.invite_code = new_invite_code
        );
    END LOOP;

    INSERT INTO campaign_signatures (
        campaign_id, signer_id, first_name, last_name, email,
        display_name, is_public, comment, invite_code, referrer_code
    ) VALUES (
        p_campaign_id, p_signer_id, p_first_name, p_last_name, p_email,
        p_display_name, p_is_public, p_comment, new_invite_code, p_referrer_code
    )
    RETURNING
        campaign_signatures.id,
        campaign_signatures.campaign_id,
        campaign_signatures.first_name,
        campaign_signatures.display_name,
        campaign_signatures.is_public,
        campaign_signatures.invite_code,
        campaign_signatures.created_at
    INTO v_id, v_campaign_id, v_first_name, v_display_name, v_is_public, v_invite_code, v_created_at;

    RETURN QUERY SELECT v_id, v_campaign_id, v_first_name, v_display_name, v_is_public, v_invite_code, v_created_at;
END;
$$ LANGUAGE plpgsql;

-- Add comment
COMMENT ON FUNCTION create_campaign_signature IS 'Creates a new campaign signature with auto-generated invite code';
