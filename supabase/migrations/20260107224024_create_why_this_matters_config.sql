-- Create why_this_matters_config table for admin-controlled AI generation settings
CREATE TABLE IF NOT EXISTS why_this_matters_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enabled BOOLEAN NOT NULL DEFAULT false,
  prompt_template TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert default config (singleton pattern)
INSERT INTO why_this_matters_config (enabled, prompt_template) VALUES (
  false,
  'You are a researcher explaining why a public figure appearing on a specific podcast matters RIGHT NOW.

GUEST: {{x_handle}} ({{nominee_name}})
PODCAST: {{podcast_name}}

TASK: Search the web for recent news about this person. Find out what makes them relevant today.

Write a compelling 6-8 sentence explanation of why THIS person on THIS podcast matters now.

Requirements:
- Pull from current events and recent news
- Make it urgent. Why should people care TODAY?
- Sound human, not corporate
- NO em dashes (use commas or periods instead)
- Be specific with facts and context
- End with a call to action urging people to support this nomination

Return ONLY the text, no JSON wrapping.'
);

-- Enable RLS
ALTER TABLE why_this_matters_config ENABLE ROW LEVEL SECURITY;

-- Allow service role full access (for edge functions and admin API)
CREATE POLICY "Service role has full access to why_this_matters_config"
ON why_this_matters_config FOR ALL
USING (true)
WITH CHECK (true);

-- Add index on id for faster lookups (singleton pattern uses single row)
CREATE INDEX IF NOT EXISTS idx_why_this_matters_config_id ON why_this_matters_config(id);

-- Add trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION update_why_this_matters_config_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER why_this_matters_config_updated_at_trigger
  BEFORE UPDATE ON why_this_matters_config
  FOR EACH ROW
  EXECUTE FUNCTION update_why_this_matters_config_updated_at();

-- Add comments
COMMENT ON TABLE public.why_this_matters_config IS
'Configuration for AI-powered "Why This Matters" generation on first nominations. Uses singleton pattern (single row).';

COMMENT ON COLUMN public.why_this_matters_config.enabled IS
'Whether AI generation is enabled for new nominations';

COMMENT ON COLUMN public.why_this_matters_config.prompt_template IS
'The prompt template sent to GPT. Supports variables: {{x_handle}}, {{nominee_name}}, {{podcast_name}}';
