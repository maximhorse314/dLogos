-- Central registry for all LLM prompts (current + future work).
-- Versioned by (key, version); one active version per key. Service-role only.

BEGIN;

CREATE TABLE IF NOT EXISTS public.ai_prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identity & versioning: stable `key` (e.g. 'topic_classifier'),
  -- many versions per key, exactly one active.
  key text NOT NULL,
  version int NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT false,

  -- Prompt content
  system_prompt text,
  user_prompt text,
  provider text NOT NULL,            -- 'openai' | 'anthropic' | 'xai' (free text, future-proof)
  model text,                        -- e.g. 'gpt-5-nano', 'claude-sonnet-4-6'
  tools jsonb NOT NULL DEFAULT '[]'::jsonb,            -- tool definitions / enabled tools
  output_structure jsonb,            -- structured-output / response_format schema
  model_params jsonb NOT NULL DEFAULT '{}'::jsonb,     -- temperature, max_tokens, top_p, ...

  -- Metadata
  description text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  UNIQUE (key, version)
);

-- At most one active version per key.
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_prompts_active_per_key
  ON public.ai_prompts (key)
  WHERE is_active;

-- Service-role only: no anon/authenticated access.
REVOKE ALL ON public.ai_prompts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_prompts TO service_role;

COMMENT ON TABLE public.ai_prompts IS
  'Central registry of LLM prompts. Versioned by (key, version); one is_active version per key. Service-role only.';

COMMIT;
