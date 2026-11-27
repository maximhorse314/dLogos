ALTER TABLE "public"."petitions" DROP CONSTRAINT IF EXISTS "petitions_status_check";
ALTER TABLE "public"."petitions" ADD CONSTRAINT "petitions_status_check" 
  CHECK (("status")::text = ANY (ARRAY['active'::character varying, 'funded'::character varying, 'expired'::character varying, 'hidden'::character varying, 'hot'::character varying, 'crowdfunding'::character varying]::text[]));

-- Add comment
COMMENT ON CONSTRAINT "petitions_status_check" ON "public"."petitions" 
  IS 'Status can be one of: active, funded, expired, hidden, hot, or crowdfunding';

-- Remove old columns
ALTER TABLE petition_backers
  DROP COLUMN IF EXISTS name,
  DROP COLUMN IF EXISTS email,
  DROP COLUMN IF EXISTS comment,
  DROP COLUMN IF EXISTS x_handle;

-- Add new columns
ALTER TABLE petition_backers
  ADD COLUMN backer_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  ADD COLUMN session_id TEXT,
  ADD COLUMN status TEXT CHECK (
    status IN ('pending', 'confirmed', 'expired', 'failed')
  ),
  ADD COLUMN is_public BOOLEAN DEFAULT TRUE;

-- An atomic function for creating pledges and updating petition amounts
-- This prevents race conditions when multiple users pledge simultaneously

CREATE OR REPLACE FUNCTION create_pledge(
  p_petition_id UUID,
  p_backer_id UUID,
  p_amount NUMERIC DEFAULT 0,
  p_is_public BOOLEAN DEFAULT TRUE
)
RETURNS TABLE (
  id UUID,
  petition_id UUID,
  backer_id UUID,
  amount NUMERIC,
  status TEXT,
  is_public BOOLEAN,
  created_at TIMESTAMPTZ
) 
LANGUAGE plpgsql
AS $$
DECLARE
  new_pledge_record RECORD;
  petition_status TEXT;
BEGIN
  -- Check if the petition exists and get its status
  SELECT petitions.status INTO petition_status
  FROM petitions
  WHERE petitions.id = p_petition_id
  AND petitions.deleted_at IS NULL;

  -- Raise exception if petition doesn't exist
  IF petition_status IS NULL THEN
    RAISE EXCEPTION 'Petition not found or has been deleted';
  END IF;

  -- Check if petition is in crowdfunding status
  IF petition_status != 'crowdfunding' THEN
    RAISE EXCEPTION 'Pledges can only be made on petitions with crowdfunding status. Current status: %', petition_status;
  END IF;

  -- Insert the new pledge (users can pledge multiple times)
  INSERT INTO petition_backers (
    petition_id,
    backer_id,
    amount,
    status,
    is_public
  ) VALUES (
    p_petition_id,
    p_backer_id,
    p_amount,
    'confirmed',
    p_is_public
  )
  RETURNING * INTO new_pledge_record;

  -- Update the petition's current amount atomically
  PERFORM increment_petition_amount(p_petition_id, p_amount);

  -- Return the new pledge data
  RETURN QUERY SELECT 
    new_pledge_record.id,
    new_pledge_record.petition_id,
    new_pledge_record.backer_id,
    new_pledge_record.amount,
    new_pledge_record.status,
    new_pledge_record.is_public,
    new_pledge_record.created_at;
END;
$$;

-- Helper function for incrementing petition amount (used as fallback)
CREATE OR REPLACE FUNCTION increment_petition_amount(
  petition_id UUID,
  increment_amount NUMERIC DEFAULT 0
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE petitions 
  SET current_amount = COALESCE(current_amount, 0) + increment_amount
  WHERE id = petition_id;
END;
$$; 

/*
Function: get_top_petition_backers
Description: Aggregates pledge amounts by backer and returns top backers with their profile information.
             For non-public backers, profile details are returned as empty strings to maintain privacy.
Input: 
  p_petition_id (UUID) - The petition ID to get backers for
  limit_count (INTEGER) - Maximum number of top backers to return
Output: Table with backer details and their total amounts

Usage: Used by /api/v2/petitions/[slug]/backers to efficiently get top backers
*/
CREATE OR REPLACE FUNCTION get_top_petition_backers(
  p_petition_id UUID,
  p_limit_count INTEGER DEFAULT 10
)
RETURNS TABLE (
  backer_id UUID,
  total_amount NUMERIC,
  last_pledged_at TIMESTAMP WITH TIME ZONE,
  first_name TEXT,
  last_name TEXT,
  email TEXT,
  x_handle TEXT,
  bio TEXT,
  image_url TEXT
)
LANGUAGE sql
STABLE
AS $$
  SELECT 
    pb.backer_id,
    SUM(pb.amount) as total_amount,
    MAX(pb.created_at) as last_pledged_at,
    CASE 
      WHEN bool_and(pb.is_public) THEN p.first_name 
      ELSE '' 
    END as first_name,
    CASE 
      WHEN bool_and(pb.is_public) THEN p.last_name 
      ELSE '' 
    END as last_name,
    CASE 
      WHEN bool_and(pb.is_public) THEN p.email 
      ELSE '' 
    END as email,
    CASE 
      WHEN bool_and(pb.is_public) THEN p.x_handle 
      ELSE '' 
    END as x_handle,
    CASE 
      WHEN bool_and(pb.is_public) THEN p.bio 
      ELSE '' 
    END as bio,
    CASE 
      WHEN bool_and(pb.is_public) THEN p.image_url 
      ELSE '' 
    END as image_url
  FROM petition_backers pb
  INNER JOIN profiles p ON p.id = pb.backer_id
  WHERE pb.petition_id = p_petition_id
    AND pb.status = 'confirmed'
  GROUP BY pb.backer_id, p.first_name, p.last_name, p.email, p.x_handle, p.bio, p.image_url
  ORDER BY total_amount DESC, last_pledged_at DESC
  LIMIT p_limit_count;
$$;

-- Grant permissions to the functions
GRANT EXECUTE ON FUNCTION get_top_petition_backers TO authenticated;
GRANT EXECUTE ON FUNCTION get_top_petition_backers TO service_role;
GRANT EXECUTE ON FUNCTION get_top_petition_backers TO anon;

-- Function to count distinct users who backed a petition
-- Counts unique backer_id values for confirmed pledges
CREATE OR REPLACE FUNCTION count_unique_petition_backers(p_petition_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  unique_count INTEGER;
BEGIN
  SELECT COUNT(DISTINCT backer_id)
  INTO unique_count
  FROM petition_backers 
  WHERE petition_id = p_petition_id
    AND status = 'confirmed';
  
  RETURN COALESCE(unique_count, 0);
END;
$$;

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION count_unique_petition_backers TO authenticated;
GRANT EXECUTE ON FUNCTION count_unique_petition_backers TO service_role;
GRANT EXECUTE ON FUNCTION count_unique_petition_backers TO anon; 
