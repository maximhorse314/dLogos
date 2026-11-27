-- Fix: Add WITH CHECK clause to allow users to update their own signatures
-- The original policy only had USING clause, which controls which rows can be selected for update
-- but UPDATE also requires WITH CHECK to allow setting new values

DROP POLICY IF EXISTS "Users can update their own signatures" ON public.nomination_signatures;

CREATE POLICY "Users can update their own signatures"
ON public.nomination_signatures FOR UPDATE
TO authenticated
USING (signer_id = auth.uid())
WITH CHECK (signer_id = auth.uid());
