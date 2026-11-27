-- Create x_pod_conversations table
CREATE TABLE public.x_pod_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NULL,
  conversation_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT x_pod_conversations_conversation_id_key UNIQUE (conversation_id),
  CONSTRAINT x_pod_conversations_podcast_id_fkey FOREIGN KEY (podcast_id) REFERENCES podcasts (taddy_id) ON DELETE CASCADE
) TABLESPACE pg_default;

-- Create indexes for better query performance
CREATE INDEX idx_x_pod_conversations_podcast_id ON public.x_pod_conversations(podcast_id);
CREATE INDEX idx_x_pod_conversations_conversation_id ON public.x_pod_conversations(conversation_id);

-- Enable Row Level Security
ALTER TABLE public.x_pod_conversations ENABLE ROW LEVEL SECURITY;

-- Policy: Only service role can perform all operations
CREATE POLICY "Service role only" ON public.x_pod_conversations
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- Policy: No public access (deny all other roles)
CREATE POLICY "No public access" ON public.x_pod_conversations
  FOR ALL
  USING (false)
  WITH CHECK (false);