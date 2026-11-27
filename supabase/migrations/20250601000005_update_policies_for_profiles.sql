DROP POLICY IF EXISTS "Authenticated users can update their own rows" 
ON "public"."profiles";

CREATE POLICY "Authenticated users can update their own rows" 
ON "public"."profiles" 
FOR UPDATE 
USING (
  (SELECT auth.uid()) = supabase_user_id
  OR
  (SELECT auth.email()) = email
  OR
  LOWER((SELECT auth.jwt()->'user_metadata'->>'user_name')) = LOWER(REPLACE(x_handle, '@', ''))
  OR
  ((SELECT auth.jwt()->'user_metadata'->>'user_name') IS NOT NULL AND x_handle IS NULL)
)
WITH CHECK (
  (SELECT auth.uid()) = supabase_user_id
  OR
  (SELECT auth.email()) = email
  OR
  LOWER((SELECT auth.jwt()->'user_metadata'->>'user_name')) = LOWER(REPLACE(x_handle, '@', ''))
);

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
);

DROP POLICY IF EXISTS "Authenticated users can delete their own rows"
ON "public"."profiles";

CREATE POLICY "Authenticated users can delete their own rows" 
ON "public"."profiles" 
FOR DELETE 
USING (
  (SELECT auth.uid()) = supabase_user_id
  OR
  (SELECT auth.email()) = email
  OR
  LOWER((SELECT auth.jwt()->'user_metadata'->>'user_name')) = LOWER(REPLACE(x_handle, '@', ''))
);
