-- Add RLS policy to allow users with @dlogos.xyz email full access to profiles table
-- This policy enables dLogos team members to manage any profile in the system

-- Policy: dLogos team members have full access to profiles table
-- Allows authenticated users with @dlogos.xyz email to perform all operations (SELECT, INSERT, UPDATE, DELETE)
CREATE POLICY "dLogos team members have full access to profiles"
ON public.profiles
FOR ALL
TO authenticated
USING (
  LOWER((SELECT auth.jwt()->>'email')) LIKE '%@dlogos.xyz'
)
WITH CHECK (
  LOWER((SELECT auth.jwt()->>'email')) LIKE '%@dlogos.xyz'
);
