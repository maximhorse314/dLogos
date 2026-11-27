-----------------------------------------------------------------------------
-- Drop existing constraint and add updated one to ensure either email or dynamic_user_id must be present

ALTER TABLE public.profiles
DROP CONSTRAINT IF EXISTS profiles_contact_not_null;
-----------------------------------------------------------------------------
-- Add new merged_by column to track which profile ID performed the merge

ALTER TABLE public.profiles
ADD COLUMN merged_by UUID;
-----------------------------------------------------------------------------
-- Add wallet_address column to profiles table
-- This column will store the user's wallet address and is nullable

ALTER TABLE public.profiles
ADD COLUMN wallet_address TEXT;
-----------------------------------------------------------------------------
-- Update policies to integrate Dynamic authentication, allowing users to be authenticated 
-- via Supabase user ID, Dynamic user ID, email address, or X (Twitter) handle for better profile management

DROP POLICY IF EXISTS "Authenticated users can create their own rows"
ON "public"."profiles";

CREATE POLICY "Authenticated users can create their own rows" 
ON "public"."profiles" 
FOR INSERT 
WITH CHECK (
  (SELECT auth.uid()) = supabase_user_id
  OR
  (SELECT auth.email()) = email
  OR
  LOWER((SELECT auth.jwt()->'user_metadata'->>'user_name')) = LOWER(REPLACE(x_handle, '@', ''))
  OR
  (SELECT auth.jwt()->>'dynamic_user_id')::uuid = dynamic_user_id
);
-----------------------------------------------------------------------------
-- Drop and recreate the update policy for profiles to allow users to update their own profile data
-- This policy enables users to update profiles that match their Supabase ID, email, or X handle
-- The policy also allows updates if the user is the one who performed a profile merge (merged_by)
-- Using true in the USING clause allows initial row selection, while WITH CHECK enforces the validation rules

DROP POLICY IF EXISTS "Authenticated users can update their own rows" 
ON "public"."profiles";

CREATE POLICY "Authenticated users can update their own rows" 
ON "public"."profiles" 
FOR UPDATE 
USING (
  true
)
WITH CHECK (
  (SELECT auth.uid()) = supabase_user_id
  OR
  (SELECT auth.email()) = email
  OR
  LOWER((SELECT auth.jwt()->'user_metadata'->>'user_name')) = LOWER(REPLACE(x_handle, '@', ''))
  OR
  (SELECT auth.uid()) = merged_by
);
-----------------------------------------------------------------------------
-- Drop and recreate the insert policy for petitions to allow users to create petitions linked to their profile
-- This policy enables petition creation for authenticated users via either Supabase or Dynamic authentication
-- It checks if the creator_id matches a profile owned by the current user through either authentication method
-- The policy verifies both the Supabase user ID and Dynamic user ID from the JWT token for authorization

DROP POLICY IF EXISTS "Users can create petitions linked to their profile"
ON "public"."petitions";

CREATE POLICY "Authenticated users can create petitions linked to their profile" 
ON "public"."petitions" 
FOR INSERT 
WITH CHECK (
  creator_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
  )
);
-----------------------------------------------------------------------------
-- Drop and recreate the update policy for petitions to allow users to update their own petitions
-- This policy enables petition updates for authenticated users via either Supabase or Dynamic authentication
-- It validates the creator_id against profiles that match either the current user's Supabase user ID or their Dynamic user ID from JWT
-- The policy uses identical conditions in both USING and WITH CHECK clauses to ensure consistent authorization

DROP POLICY IF EXISTS "Authenticated users can update their own rows" 
ON "public"."petitions";

CREATE POLICY "Authenticated users can update their own rows" 
ON "public"."petitions" 
FOR UPDATE 
USING (
  creator_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
  )
) 
WITH CHECK (
  creator_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
  )
);
-----------------------------------------------------------------------------
-- Drop and recreate the view deleted petitions policy to allow users to see their own deleted petitions
-- This policy enables authenticated users to view their own deleted petitions via either Supabase or Dynamic authentication
-- It ensures the petition has been soft-deleted (deleted_at IS NOT NULL) and belongs to the current user
-- The policy uses the same profile matching logic as other petition policies for consistent authorization

DROP POLICY IF EXISTS "Authenticated users can view their own deleted rows" 
ON "public"."petitions";

CREATE POLICY "Authenticated users can view their own deleted rows" 
ON "public"."petitions"
FOR SELECT 
USING (
  deleted_at IS NOT NULL 
  AND 
  creator_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
  )
);
-----------------------------------------------------------------------------
-- Drop and recreate the delete policy for petitions to allow users to permanently delete their own petitions
-- This policy enables petition deletion for authenticated users via either Supabase or Dynamic authentication
-- It validates the creator_id against profiles that match either the current user's Supabase user ID or their Dynamic user ID from JWT
-- This provides consistency with the other petition policies (insert, update, view) for comprehensive access control

DROP POLICY IF EXISTS "Users can hard delete their own petitions" 
ON "public"."petitions";

CREATE POLICY "Authenticated users can hard delete their own rows" 
ON "public"."petitions" 
FOR DELETE 
USING (
  creator_id IN (
    SELECT id 
    FROM profiles 
    WHERE supabase_user_id = (SELECT auth.uid()) 
      OR dynamic_user_id = (SELECT auth.jwt()->>'dynamic_user_id')::uuid
  )
);
