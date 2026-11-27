-- Seed two representative prompts so the AI Core pipeline is exercisable end-to-end.
-- Full prompt migration happens as each section is wired (later phases).
INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'nomination.why_this_matters', 1, true,
    'You are an editorial assistant for the podcast "{{podcast_name}}". Write tight, factual copy. Respond ONLY with the requested JSON.',
    'In 2-4 sentences, explain why having {{nominee_name}} on {{podcast_name}} matters. Include 0-3 supporting sources (title + url) if you find strong ones.',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.4, "max_tokens": 1024}'::jsonb,
    'Nomination: why this guest matters'
  ),
  (
    'nomination.topics_questions', 1, true,
    'You generate discussion topics and questions for the podcast "{{podcast_name}}". Respond ONLY with the requested JSON.',
    'Produce a mix of statements and questions to explore with {{nominee_name}} on {{podcast_name}}.',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.6, "max_tokens": 2048}'::jsonb,
    'Nomination: topics and questions'
  )
ON CONFLICT (key, version) DO NOTHING;
