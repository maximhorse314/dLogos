DROP POLICY IF EXISTS "Authenticated users can update their own rows" 
ON "public"."profiles";

CREATE POLICY "Authenticated users can update their own rows" 
ON "public"."profiles" 
FOR UPDATE 
USING (
  ((SELECT auth.email()) = email) 
  OR 
  ((SELECT auth.jwt()->>'email') = email)
) 
WITH CHECK (
  ((SELECT auth.email()) = email) 
  OR 
  ((SELECT auth.jwt()->>'email') = email)
);

DROP POLICY IF EXISTS "Users can create their own profile"
ON "public"."profiles";

CREATE POLICY "Authenticated users can create their own rows" 
ON "public"."profiles" 
FOR INSERT 
WITH CHECK (
  ((SELECT auth.email()) = email) 
  OR 
  ((SELECT auth.jwt()->>'email') = email)
);

DROP POLICY IF EXISTS "Users can only delete their own profile or profiles without sup"
ON "public"."profiles";

CREATE POLICY "Authenticated users can delete their own rows" 
ON "public"."profiles" 
FOR DELETE 
USING (
  ((SELECT auth.email()) = email) 
  OR 
  ((SELECT auth.jwt()->>'email') = email)
);
