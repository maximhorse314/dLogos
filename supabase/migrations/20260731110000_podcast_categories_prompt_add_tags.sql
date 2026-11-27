-- Rewrite the active `podcast.categories` prompt so it returns TAGS alongside
-- categories, and so its cap wording stops fighting itself.
--
-- Two changes, both deliberate:
--
-- 1. TAGS. The section now writes podcasts.categories AND podcasts.tags from one
--    generation (schemas/seeding/taxonomy.ts). The prompt body does not describe the
--    categories/tags relationship itself — that block is injected as
--    {{taxonomy_guidance}} from constants/taxonomy.ts, so the philosophy and the cap
--    numbers live in code and cannot drift across the rows that carry them. The prompt
--    key is unchanged (`podcast.categories`) even though it now returns both: renaming
--    it would rewrite this row's primary key, and any deploy window where the app asks
--    for a key the DB does not have yet 404s every generation.
--
-- 2. THE QUOTA. The previous body said "Choose the 3-5 categories that best describe X"
--    three lines above "Prefer precision over breadth - do not pad the list with
--    loosely-related categories". Those contradict, and with an LLM the explicit count
--    wins, which is the likely reason existing podcasts carry loosely-related
--    categories. The count is now stated once, as a ceiling, by the injected guidance.
--
-- Only the active row is touched, and only its prompt text — provider/model/tools/
-- model_params are left exactly as they were. This is an in-place UPDATE, matching the
-- no-versioning rule (the admin API upserts the active row; there is no version branch).
--
-- max_tokens is raised 512 -> 768 because the response now carries a second array.

UPDATE public.ai_prompts
SET
  system_prompt = 'You classify a podcast into a fixed taxonomy of category slugs, and write a few specific freeform tags alongside them. You may ONLY use category slugs from the provided registry — never invent a slug or return a display label in the categories list. Tags are yours to write. Be sparing with both: include something only when it genuinely describes the show. Respond ONLY with the requested JSON.',
  user_prompt = E'PODCAST: {{podcast_name}}\nDESCRIPTION: {{podcast_description}}\n\nTASK: Describe "{{podcast_name}}" with categories drawn from the registry below, plus tags you write yourself.\n\nCATEGORY REGISTRY (`slug (Label)` pairs — return the SLUG, the value before the parenthesis):\n\n{{category_registry}}\n\n{{taxonomy_guidance}}\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary):\n{"categories":["slug1","slug2"],"tags":["Tag One","Tag Two"]}',
  model_params = '{"temperature": 0.2, "max_tokens": 768}'::jsonb,
  description = 'Podcast: category classification + tags'
WHERE key = 'podcast.categories'
  AND is_active = true;
