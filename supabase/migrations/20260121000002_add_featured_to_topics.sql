-- Add is_featured column to topics table
ALTER TABLE public.topics ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT FALSE;

-- Create index for featured topics
CREATE INDEX IF NOT EXISTS idx_topics_is_featured ON public.topics(is_featured) WHERE is_featured = TRUE;

-- Add admin UPDATE policy for topics (allows @dlogos.xyz users to update any topic)
CREATE POLICY "Admin update for topics"
ON public.topics FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);
