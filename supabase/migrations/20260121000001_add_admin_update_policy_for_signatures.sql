-- Add admin UPDATE policy for nomination_signatures
-- Allows @dlogos.xyz users to update any signature (e.g., to feature comments)

CREATE POLICY "Admin update for signatures"
ON public.nomination_signatures FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);
