-- Create RPC function to get key amplifiers for a petition
-- Returns a JSON object with amplifiers array and separate total_count

CREATE OR REPLACE FUNCTION get_key_amplifiers(
  petition_uuid UUID,
  limit_count INTEGER DEFAULT NULL
)
RETURNS JSON
LANGUAGE SQL
STABLE
AS $$
  WITH amplifier_signatures AS (
    -- Get all signatures with invite codes for the petition
    -- Only signatures with invite codes can be amplifiers
    SELECT 
      ps.id,
      ps.signer_id,
      ps.display_name,
      ps.comment,
      ps.invite_code,
      ps.created_at,
      p.image_url as signer_image,
      p.x_handle as signer_x_handle
    FROM petition_signatures ps
    LEFT JOIN profiles p ON ps.signer_id = p.id
    WHERE 
      ps.petition_id = petition_uuid
      AND ps.invite_code IS NOT NULL
  ),
  referral_counts AS (
    -- Count how many referrals each signature has generated
    -- Groups by referrer_signature_id to get counts per amplifier
    SELECT 
      pr.referrer_signature_id,
      COUNT(*) as referral_count
    FROM petition_referrals pr
    WHERE pr.petition_id = petition_uuid
    GROUP BY pr.referrer_signature_id
  ),
  amplifiers_with_counts AS (
    -- Join signatures with their referral counts
    -- Filter to only include amplifiers who have at least 1 referral
    SELECT 
      a.id as signature_id,
      a.signer_id,
      a.display_name,
      a.signer_image,
      a.signer_x_handle,
      a.invite_code,
      COALESCE(rc.referral_count, 0) as referral_count,
      a.comment,
      a.created_at
    FROM amplifier_signatures a
    LEFT JOIN referral_counts rc ON a.id = rc.referrer_signature_id
    WHERE COALESCE(rc.referral_count, 0) > 0  -- Only include amplifiers with referrals
  ),
  ordered_amplifiers AS (
    -- Order by referral count descending, then by creation date ascending
    SELECT 
      signature_id,
      signer_id,
      display_name,
      signer_image,
      signer_x_handle,
      invite_code,
      referral_count,
      comment,
      created_at
    FROM amplifiers_with_counts
    ORDER BY 
      referral_count DESC,
      created_at ASC
  ),
  limited_amplifiers AS (
    -- Apply optional limit and calculate total count before limiting
    SELECT 
      *,
      COUNT(*) OVER() as total_count
    FROM ordered_amplifiers
    LIMIT CASE WHEN limit_count IS NOT NULL THEN limit_count ELSE NULL END
  ),
  result_data AS (
    -- Get the total count (same for all rows, so use MAX)
    SELECT 
      COALESCE(MAX(total_count), 0) as total_count,
      -- Convert amplifiers to JSON array, excluding total_count from each record
      json_agg(
        json_build_object(
          'signature_id', signature_id,
          'signer_id', signer_id,
          'display_name', display_name,
          'signer_image', signer_image,
          'signer_x_handle', signer_x_handle,
          'invite_code', invite_code,
          'referral_count', referral_count,
          'comment', comment,
          'created_at', created_at
        ) ORDER BY referral_count DESC, created_at ASC
      ) as amplifiers
    FROM limited_amplifiers
  )
  -- Return final JSON structure with separate amplifiers array and total_count
  SELECT json_build_object(
    'amplifiers', COALESCE(amplifiers, '[]'::json),
    'total_count', total_count
  )
  FROM result_data;
$$;

-- Add comprehensive function description
COMMENT ON FUNCTION get_key_amplifiers(UUID, INTEGER) IS 'Returns key amplifiers for a petition as JSON object with amplifiers array and total_count. Only includes amplifiers with at least one referral. Optionally limits results based on limit_count parameter.'; 
