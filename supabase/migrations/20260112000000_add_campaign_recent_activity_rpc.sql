-- Create RPC function to get recent campaign activity (signatures, comments, videos, votes)
-- Used by the CampaignActivityCarousel to show unified activity feed

CREATE OR REPLACE FUNCTION get_campaign_recent_activity(
    p_campaign_id UUID,
    p_limit INTEGER DEFAULT 30
)
RETURNS TABLE (
    id UUID,
    activity_type TEXT,
    actor_name TEXT,
    actor_image_url TEXT,
    target_name TEXT,
    target_image_url TEXT,
    comment TEXT,
    video_playback_id TEXT,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY

    -- Videos (highest priority)
    SELECT
        cv.id,
        'video'::TEXT as activity_type,
        COALESCE(cs.display_name, 'Supporter')::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        NULL::TEXT as target_name,
        NULL::TEXT as target_image_url,
        NULL::TEXT as comment,
        cv.mux_playback_id::TEXT as video_playback_id,
        cv.created_at
    FROM campaign_videos cv
    LEFT JOIN campaign_signatures cs ON cv.signature_id = cs.id
    LEFT JOIN profiles p ON cv.signer_id = p.id
    WHERE cv.campaign_id = p_campaign_id
        AND cv.status = 'ready'
        AND cv.moderation_status = 'approved'
        AND cv.mux_playback_id IS NOT NULL

    UNION ALL

    -- Signatures with comments (second priority)
    SELECT
        cs.id,
        'comment'::TEXT as activity_type,
        COALESCE(cs.display_name, 'Anonymous')::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        NULL::TEXT as target_name,
        NULL::TEXT as target_image_url,
        cs.comment::TEXT,
        NULL::TEXT as video_playback_id,
        cs.created_at
    FROM campaign_signatures cs
    LEFT JOIN profiles p ON cs.signer_id = p.id
    WHERE cs.campaign_id = p_campaign_id
        AND cs.is_public = true
        AND cs.comment IS NOT NULL

    UNION ALL

    -- Speaker votes (third priority)
    SELECT
        sv.id,
        'speaker_vote'::TEXT as activity_type,
        COALESCE(
            cs.display_name,
            CONCAT(cs.first_name, ' ', LEFT(cs.last_name, 1), '.'),
            'Supporter'
        )::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        COALESCE(sp.display_name, CONCAT(rp.first_name, ' ', rp.last_name))::TEXT as target_name,
        COALESCE(sp.image_url, rp.image_url)::TEXT as target_image_url,
        NULL::TEXT as comment,
        NULL::TEXT as video_playback_id,
        sv.created_at
    FROM campaign_speaker_votes sv
    JOIN campaign_speakers sp ON sv.campaign_speaker_id = sp.id
    LEFT JOIN reserved_profiles rp ON sp.x_handle = rp.x_handle
    LEFT JOIN campaign_signatures cs ON sv.signature_id = cs.id
    LEFT JOIN profiles p ON cs.signer_id = p.id
    WHERE sp.campaign_id = p_campaign_id

    UNION ALL

    -- Podcast votes (fourth priority)
    SELECT
        pv.id,
        'podcast_vote'::TEXT as activity_type,
        COALESCE(
            cs.display_name,
            CONCAT(cs.first_name, ' ', LEFT(cs.last_name, 1), '.'),
            'Supporter'
        )::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        pod.name::TEXT as target_name,
        pod.image_url::TEXT as target_image_url,
        NULL::TEXT as comment,
        NULL::TEXT as video_playback_id,
        pv.created_at
    FROM campaign_podcast_votes pv
    JOIN campaign_podcast_nominations pn ON pv.nomination_id = pn.id
    JOIN podcasts pod ON pn.podcast_id = pod.id
    LEFT JOIN campaign_signatures cs ON pv.signature_id = cs.id
    LEFT JOIN profiles p ON cs.signer_id = p.id
    WHERE pn.campaign_id = p_campaign_id

    UNION ALL

    -- Plain signatures (lowest priority)
    SELECT
        cs.id,
        'signature'::TEXT as activity_type,
        COALESCE(cs.display_name, 'Anonymous')::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        NULL::TEXT as target_name,
        NULL::TEXT as target_image_url,
        NULL::TEXT as comment,
        NULL::TEXT as video_playback_id,
        cs.created_at
    FROM campaign_signatures cs
    LEFT JOIN profiles p ON cs.signer_id = p.id
    WHERE cs.campaign_id = p_campaign_id
        AND cs.is_public = true
        AND cs.comment IS NULL

    ORDER BY created_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_campaign_speaker_votes_created_at
    ON campaign_speaker_votes(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaign_podcast_votes_created_at
    ON campaign_podcast_votes(created_at DESC);
