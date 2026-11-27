-- Update RPC functions to check has_voted for both signature_id and anonymous_id

-- Drop and recreate podcast nominations function with anonymous has_voted support
DROP FUNCTION IF EXISTS get_campaign_podcast_nominations(UUID);
DROP FUNCTION IF EXISTS get_campaign_podcast_nominations(UUID, UUID);
DROP FUNCTION IF EXISTS get_campaign_podcast_nominations(UUID, UUID, UUID);

CREATE OR REPLACE FUNCTION get_campaign_podcast_nominations(
    p_campaign_id UUID,
    p_signature_id UUID DEFAULT NULL,
    p_anonymous_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    podcast_id UUID,
    podcast_name TEXT,
    podcast_image_url TEXT,
    podcast_slug TEXT,
    vote_count BIGINT,
    created_at TIMESTAMP WITH TIME ZONE,
    nominator_name TEXT,
    voters JSONB,
    has_voted BOOLEAN
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        n.id,
        n.campaign_id,
        n.podcast_id,
        p.name as podcast_name,
        p.image_url as podcast_image_url,
        p.slug::TEXT as podcast_slug,
        (SELECT COUNT(*) FROM campaign_podcast_votes v WHERE v.nomination_id = n.id)::BIGINT as vote_count,
        n.created_at,
        -- Nominator name from campaign_signatures (who nominated this podcast)
        (SELECT COALESCE(cs.display_name, CONCAT(cs.first_name, ' ', LEFT(cs.last_name, 1), '.'))
         FROM campaign_signatures cs
         WHERE cs.id = n.nominated_by)::TEXT as nominator_name,
        -- Voters array (top 10)
        (SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'name', COALESCE(cs.display_name, CONCAT(cs.first_name, ' ', LEFT(cs.last_name, 1), '.')),
                    'voted_at', v.created_at
                )
                ORDER BY v.created_at DESC
            ) FILTER (WHERE cs.id IS NOT NULL),
            '[]'::jsonb
        )
        FROM (
            SELECT * FROM campaign_podcast_votes
            WHERE nomination_id = n.id
            ORDER BY created_at DESC
            LIMIT 10
        ) v
        LEFT JOIN campaign_signatures cs ON v.signature_id = cs.id
        ) as voters,
        -- has_voted: check if this signature OR anonymous_id has voted for this nomination
        CASE
            WHEN p_signature_id IS NOT NULL THEN EXISTS (
                SELECT 1 FROM campaign_podcast_votes v
                WHERE v.nomination_id = n.id
                AND v.signature_id = p_signature_id
            )
            WHEN p_anonymous_id IS NOT NULL THEN EXISTS (
                SELECT 1 FROM campaign_podcast_votes v
                WHERE v.nomination_id = n.id
                AND v.anonymous_id = p_anonymous_id
            )
            ELSE FALSE
        END as has_voted
    FROM campaign_podcast_nominations n
    JOIN podcasts p ON n.podcast_id = p.id
    WHERE n.campaign_id = p_campaign_id
    ORDER BY vote_count DESC, n.created_at ASC;
END;
$$ LANGUAGE plpgsql;


-- Drop and recreate speaker function with anonymous has_voted support
DROP FUNCTION IF EXISTS get_campaign_speakers(UUID);
DROP FUNCTION IF EXISTS get_campaign_speakers(UUID, UUID);
DROP FUNCTION IF EXISTS get_campaign_speakers(UUID, UUID, UUID);

CREATE OR REPLACE FUNCTION get_campaign_speakers(
    p_campaign_id UUID,
    p_signature_id UUID DEFAULT NULL,
    p_anonymous_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    profile_id UUID,
    x_handle TEXT,
    display_name TEXT,
    title TEXT,
    bio TEXT,
    image_url TEXT,
    is_featured BOOLEAN,
    vote_count BIGINT,
    created_at TIMESTAMP WITH TIME ZONE,
    nominator_name TEXT,
    voters JSONB,
    has_voted BOOLEAN
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        s.id,
        s.campaign_id,
        s.profile_id,
        COALESCE(s.x_handle, rp.x_handle)::TEXT as x_handle,
        COALESCE(s.display_name, CONCAT(rp.first_name, ' ', rp.last_name))::TEXT as display_name,
        s.title,
        COALESCE(s.bio, rp.bio)::TEXT as bio,
        COALESCE(s.image_url, rp.image_url)::TEXT as image_url,
        s.is_featured,
        (SELECT COUNT(*) FROM campaign_speaker_votes v WHERE v.campaign_speaker_id = s.id)::BIGINT as vote_count,
        s.created_at,
        -- Nominator name from profiles (who created/nominated the speaker)
        (SELECT CONCAT(p.first_name, ' ', LEFT(p.last_name, 1), '.')
         FROM profiles p
         WHERE p.id = s.created_by)::TEXT as nominator_name,
        -- Voters array (top 10)
        (SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'name', COALESCE(cs.display_name, CONCAT(cs.first_name, ' ', LEFT(cs.last_name, 1), '.')),
                    'voted_at', v.created_at
                )
                ORDER BY v.created_at DESC
            ) FILTER (WHERE cs.id IS NOT NULL),
            '[]'::jsonb
        )
        FROM (
            SELECT * FROM campaign_speaker_votes
            WHERE campaign_speaker_id = s.id
            ORDER BY created_at DESC
            LIMIT 10
        ) v
        LEFT JOIN campaign_signatures cs ON v.signature_id = cs.id
        ) as voters,
        -- has_voted: check if this signature OR anonymous_id has voted for this speaker
        CASE
            WHEN p_signature_id IS NOT NULL THEN EXISTS (
                SELECT 1 FROM campaign_speaker_votes v
                WHERE v.campaign_speaker_id = s.id
                AND v.signature_id = p_signature_id
            )
            WHEN p_anonymous_id IS NOT NULL THEN EXISTS (
                SELECT 1 FROM campaign_speaker_votes v
                WHERE v.campaign_speaker_id = s.id
                AND v.anonymous_id = p_anonymous_id
            )
            ELSE FALSE
        END as has_voted
    FROM campaign_speakers s
    LEFT JOIN reserved_profiles rp ON s.x_handle = rp.x_handle
    WHERE s.campaign_id = p_campaign_id
    ORDER BY s.is_featured DESC, vote_count DESC, s.created_at ASC;
END;
$$ LANGUAGE plpgsql;
