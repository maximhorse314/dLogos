DROP POLICY IF EXISTS "Users can update their own profile or profiles without supabase" 
ON "public"."profiles";

CREATE POLICY "Authenticated users can update their own rows" 
ON "public"."profiles" 
FOR UPDATE 
USING (
  (SELECT auth.uid()) = supabase_user_id
  OR 
  ((SELECT auth.uid()) IS NULL AND (SELECT auth.jwt()->>'email') = email)
) 
WITH CHECK (
  (SELECT auth.uid()) = supabase_user_id 
  OR 
  ((SELECT auth.uid()) IS NULL AND (SELECT auth.jwt()->>'email') = email)
);

DROP POLICY IF EXISTS "Only creators can update their own petitions"
ON "public"."petitions";

CREATE POLICY "Authenticated users can view their own deleted rows" 
ON "public"."petitions"
FOR SELECT 
TO authenticated
USING (
  deleted_at IS NOT NULL 
  AND 
  creator_id IN (SELECT id FROM profiles WHERE supabase_user_id = (SELECT auth.uid()))
);

CREATE POLICY "Authenticated users can update their own rows" 
ON "public"."petitions" 
FOR UPDATE 
USING (
  creator_id IN (SELECT id FROM profiles WHERE supabase_user_id = (SELECT auth.uid()))
) 
WITH CHECK (
  creator_id IN (SELECT id FROM profiles WHERE supabase_user_id = (SELECT auth.uid()))
);

ALTER TABLE "public"."petitions" ENABLE ROW LEVEL SECURITY;
