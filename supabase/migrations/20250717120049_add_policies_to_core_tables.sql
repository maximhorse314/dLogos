-----------------------------------------------------------------------------
-- petition_backers table policies
-----------------------------------------------------------------------------

-- Enable Row Level Security on petition_backers table
ALTER TABLE "public"."petition_backers" ENABLE ROW LEVEL SECURITY;

-- Drop and recreate create_pledge function with SECURITY DEFINER
-- This allows the function to bypass RLS policies and enforce business logic
DROP FUNCTION IF EXISTS create_pledge(UUID, UUID, NUMERIC, BOOLEAN);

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
SECURITY DEFINER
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

-- Grant permissions to the function
GRANT EXECUTE ON FUNCTION create_pledge TO authenticated;
GRANT EXECUTE ON FUNCTION create_pledge TO service_role;
GRANT EXECUTE ON FUNCTION create_pledge TO anon;

-- Policy: Anyone can view all rows
-- Allows public access to view all rows
CREATE POLICY "Anyone can view all rows" 
ON "public"."petition_backers" 
FOR SELECT 
USING (true);

-- Policy: No direct inserts allowed - must use "create_pledge" function
-- This ensures all pledges go through proper business logic validation
-- The "create_pledge" function has SECURITY DEFINER privileges to bypass this policy
CREATE POLICY "No direct inserts allowed" 
ON "public"."petition_backers" 
FOR INSERT 
WITH CHECK (false);

-- Policy: No direct updates allowed - rows are immutable
-- This ensures rows cannot be modified once created
-- Maintains audit trail and prevents tampering with data
-- Any necessary changes should go through proper business logic functions
CREATE POLICY "No direct updates allowed" 
ON "public"."petition_backers" 
FOR UPDATE 
USING (false);

-- Policy: No direct deletes allowed - rows are permanent
-- This ensures rows cannot be deleted once created
-- Maintains complete audit trail and prevents data loss
-- Any necessary removals should go through proper business logic functions (e.g., soft delete)
CREATE POLICY "No direct deletes allowed" 
ON "public"."petition_backers" 
FOR DELETE 
USING (false);

-----------------------------------------------------------------------------
-- petition_signatures table policies
-----------------------------------------------------------------------------

-- Enable Row Level Security on petition_signatures table
ALTER TABLE "public"."petition_signatures" ENABLE ROW LEVEL SECURITY;

-- Policy: Anyone can view all rows
-- Allows public access to view all rows
CREATE POLICY "Anyone can view all rows" 
ON "public"."petition_signatures" 
FOR SELECT 
USING (true);

-- Policy: Authenticated users can create their own rows
-- Allows users to create rows linking to their own profile
-- Validates that the signer_id references a profile owned by the authenticated user
-- Supports both deep and shallow login
CREATE POLICY "Authenticated users can create their own rows" 
ON "public"."petition_signatures" 
FOR INSERT 
WITH CHECK (
  signer_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
      OR email = (SELECT auth.email())
  )
);

-- Policy: Authenticated users can update their own rows
-- Allows users to update their own rows (comment, display_name)
-- Uses identical conditions in both USING and WITH CHECK for consistent authorization
-- Supports both deep and shallow login
CREATE POLICY "Authenticated users can update their own rows" 
ON "public"."petition_signatures" 
FOR UPDATE 
USING (
  signer_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
      OR email = (SELECT auth.email())
  )
) 
WITH CHECK (
  signer_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
      OR email = (SELECT auth.email())
  )
);

-- Policy: No direct deletes allowed - rows are permanent
-- This maintains the complete history and audit trail
-- Prevents tampering with petition data
-- Any necessary removals should go through proper business logic functions
CREATE POLICY "No direct deletes allowed" 
ON "public"."petition_signatures" 
FOR DELETE 
USING (false);
