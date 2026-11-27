-- Seed the active `speaker.categories` prompt: the speaker surface's counterpart to
-- `podcast.categories`, returning categories AND tags for a person rather than a show.
--
-- Tokens must equal the prompt key's declaredVars in constants/ai_prompt_registry.ts:
--   speaker.categories : {{speaker_name}}, {{speaker_bio}}, {{speaker_context}},
--                        {{category_registry}}, {{taxonomy_guidance}}
--
-- The categories/tags relationship and the cap numbers are NOT written here — they
-- arrive via {{taxonomy_guidance}}, generated from constants/taxonomy.ts, so one code
-- change updates every prompt that carries them and no row can contradict the schema.
--
-- WHY THE GROUNDING IS NOT OPTIONAL: classifying a person from a bare name is exactly
-- the situation where a model invents a plausible-but-wrong identity (the same failure
-- that motivated speaker.bio's speaker_context block). So this prompt is given the
-- existing bio plus the compact grounding block, and is told to classify only what the
-- input supports.
--
-- Search is OFF: the inputs already describe the person, and the categories must come
-- from the registry rather than from anything found on the web. Mirrors
-- podcast.categories, whose classification step is likewise search-off.
--
-- ON CONFLICT (key, version) matches the table's own UNIQUE (key, version) constraint
-- (20260616120000), the same target the existing speaker-prompt seed uses — so
-- re-running never clobbers a prompt an admin has since edited in place. There is also
-- a partial unique index enforcing one active row per key, which this insert satisfies
-- because the key is new.

INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'speaker.categories', 1, true,
    'You classify a person into a fixed taxonomy of category slugs, and write a few specific freeform tags alongside them. You may ONLY use category slugs from the provided registry — never invent a slug or return a display label in the categories list. Tags are yours to write. Classify ONLY what the supplied bio and context actually support: if you are unsure what someone is known for, prefer fewer categories over a guess, and never infer a field from a name alone. Respond ONLY with the requested JSON.',
    E'SPEAKER: {{speaker_name}}\nBIO: {{speaker_bio}}\n\nCONTEXT:\n{{speaker_context}}\n\nTASK: Describe what {{speaker_name}} is known for — the subjects they would speak about on a podcast — using categories drawn from the registry below, plus tags you write yourself.\n\nCATEGORY REGISTRY (`slug (Label)` pairs — return the SLUG, the value before the parenthesis):\n\n{{category_registry}}\n\n{{taxonomy_guidance}}\n\nGround every choice in the BIO and CONTEXT above. If they do not support a category, leave it out.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary):\n{"categories":["slug1","slug2"],"tags":["Tag One","Tag Two"]}',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.2, "max_tokens": 768}'::jsonb,
    'Speaker: category classification + tags'
  )
ON CONFLICT (key, version) DO NOTHING;
