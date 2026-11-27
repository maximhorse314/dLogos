-- Allow authenticated users to update profiles they own through multiple authentication methods
-- This policy supports both Supabase Auth and Dynamic Auth (wallet-based) authentication
-- Users can update profiles that match any of the following conditions:
--   1. supabase_user_id matches their Supabase auth ID
--   2. email matches their authenticated email address
--   3. x_handle matches their Twitter username (case-insensitive, handles @ prefix)
--   4. merged_by matches their user ID (for profiles that were merged into their account)
--   5. dynamic_user_id matches their Dynamic wallet authentication ID
-- This comprehensive approach ensures users can manage their profiles regardless of 
-- which authentication method they used or if they've linked multiple auth methods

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
  OR
  (SELECT auth.jwt()->>'dynamic_user_id')::uuid = dynamic_user_id
);
