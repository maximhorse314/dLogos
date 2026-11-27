-- Active ai_prompts rows for the two poll prompt keys.
--
-- The {{tokens}} below MUST equal the declaredVars in constants/ai_prompt_registry.ts
-- for these keys. A drift makes ops-runner throw PromptVarError on EVERY generation
-- (that is how nomination.catalysts failed 100% of the time in production for days,
-- silently). The DO block at the bottom asserts the token set rather than trusting
-- this comment — and any future edit should use replace() on a needle rather than
-- SET user_prompt = <whole template>, which is what clobbered catalysts.

INSERT INTO public.ai_prompts (key, version, is_active, provider, model, tools, model_params, system_prompt, user_prompt)
VALUES (
  'polls.trending_probe',
  1,
  true,
  'gemini',
  '',
  -- The canonical provider-agnostic marker; the google provider maps it to
  -- Google Search grounding (ops-runner/src/services/llm/providers/google.ts).
  '[{"type":"web_search"}]'::jsonb,
  '{"temperature":0.2}'::jsonb,
  'You research what has genuinely happened involving a person or a podcast in a recent window. You only report items you can point to a real, citable source for. If nothing of note happened, you say so plainly — an empty answer is correct and useful, and inventing activity is the worst possible outcome.',
  E'Subject: {{subject_name}}\nSubject type: {{subject_type}}\nContext: {{subject_context}}\n\nUsing web search, find what has actually happened involving this subject in the last {{freshness_days}} days.\n\nRules:\n- Only include items with a real URL you retrieved. Never construct a plausible-looking link.\n- Prefer news, interviews, launches, public statements, or notable appearances.\n- Ignore routine promotion and anything older than the window.\n- If nothing of note happened, return has_news: false with an empty items array. Do NOT pad.\n\nReturn a short factual summary and the items you found.'
)
ON CONFLICT DO NOTHING;

INSERT INTO public.ai_prompts (key, version, is_active, provider, model, tools, model_params, system_prompt, user_prompt)
VALUES (
  'polls.generate',
  1,
  true,
  'gemini',
  '',
  '[]'::jsonb,
  '{"temperature":0.7}'::jsonb,
  'You write short polls for a podcast platform where fans decide which conversations happen. A poll asks the audience to settle something concrete about a CONVERSATION: who should be in the room, what shape the episode takes, or where its cause slice goes. You never ask the audience to judge a person''s character, honesty, guilt, health or private life. You write plainly: no hype, no exclamation marks, no em dashes.',
  E'Subject: {{subject_name}} ({{subject_type}})\nContext: {{subject_context}}\n\nWhat has just happened:\n{{news_summary}}\n\nSources:\n{{news_items}}\n\nThe shape of poll to write:\n{{archetype_instruction}}\n\nOptions must come from this pool where it is non-empty, using the names exactly as written:\n{{option_pool}}\n\nCategory slugs you may use (use ONLY these, at most three):\n{{category_registry}}\n\nQuestion shapes that are forbidden (regular expressions; your question must match none of them):\n{{banned_shapes}}\n\nWrite one poll:\n- question: one sentence ending in a question mark, under 120 characters, grounded in what just happened.\n- stake: what the result changes, in twelve words or fewer.\n- options: two to four, mutually exclusive, each under 80 characters. Where an option names a real person or show, set entity accordingly.\n- categories: the slugs from the registry that fit.\n- evidence: the sources above that the question actually rests on. At least one.'
)
ON CONFLICT DO NOTHING;

-- Assert the templates carry exactly the tokens the registry declares. Fails the
-- migration loudly rather than shipping a prompt that throws on every call.
DO $$
DECLARE
  probe_tokens TEXT;
  gen_tokens TEXT;
BEGIN
  SELECT string_agg(DISTINCT m[1], ',' ORDER BY m[1]) INTO probe_tokens
  FROM public.ai_prompts p,
       LATERAL regexp_matches(p.user_prompt, '\{\{([a-z_]+)\}\}', 'g') AS m
  WHERE p.key = 'polls.trending_probe' AND p.is_active;

  IF probe_tokens IS DISTINCT FROM 'freshness_days,subject_context,subject_name,subject_type' THEN
    RAISE EXCEPTION 'polls.trending_probe token drift: got %', probe_tokens;
  END IF;

  SELECT string_agg(DISTINCT m[1], ',' ORDER BY m[1]) INTO gen_tokens
  FROM public.ai_prompts p,
       LATERAL regexp_matches(p.user_prompt, '\{\{([a-z_]+)\}\}', 'g') AS m
  WHERE p.key = 'polls.generate' AND p.is_active;

  IF gen_tokens IS DISTINCT FROM 'archetype_instruction,banned_shapes,category_registry,news_items,news_summary,option_pool,subject_context,subject_name,subject_type' THEN
    RAISE EXCEPTION 'polls.generate token drift: got %', gen_tokens;
  END IF;
END $$;
