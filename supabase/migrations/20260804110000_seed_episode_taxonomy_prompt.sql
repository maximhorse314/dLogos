-- Seed the active `podcast.episode_taxonomy` prompt: classifies the show's most recent
-- episodes INDIVIDUALLY in one generation, writing episodes.categories/episodes.tags.
--
-- Tokens must equal the prompt key's declaredVars in constants/ai_prompt_registry.ts:
--   podcast.episode_taxonomy : {{podcast_name}}, {{podcast_description}},
--                              {{latest_episodes}}, {{category_registry}},
--                              {{taxonomy_guidance}}
-- Any drift here is fatal at runtime, not cosmetic: ops-runner's prompt interpolation
-- throws PromptVarError for a template token the hydrator does not supply (extra
-- hydrated vars are harmless, missing template tokens are not) — the failure mode that
-- took nomination.catalysts down for every generation. Hence the verification block at
-- the bottom.
--
-- THE CAPS ARE NOT WRITTEN HERE. They arrive via {{taxonomy_guidance}}, generated from
-- constants/taxonomy.ts (the `topic` surface: 2 categories / 3 tags per episode), so one
-- code change updates every prompt carrying them and no row can contradict the schema.
--
-- WHY episode_id MUST BE ECHOED VERBATIM: it is the write's match key. Both formatRows
-- implementations drop any returned id that is not a UUID, so an invented id is a
-- silently skipped episode rather than a mis-targeted write — but the prompt still has
-- to ask for the id back, or nothing can be written at all.
--
-- Search is OFF: each episode's title and description are supplied, and the categories
-- must come from the registry rather than from anything found on the web. Mirrors
-- podcast.categories and speaker.categories, whose classification steps are likewise
-- search-off.
--
-- ON CONFLICT (key, version) matches the table's own UNIQUE (key, version) constraint
-- (20260616120000), so re-running never clobbers a prompt an admin has since edited in
-- place — the g78 clobber hazard. The partial unique index enforcing one active row per
-- key is satisfied because the key is new.

INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'podcast.episode_taxonomy', 1, true,
    'You classify individual podcast episodes into a fixed taxonomy of category slugs, and write a few specific freeform tags for each. You may ONLY use category slugs from the provided registry — never invent a slug or return a display label in the categories list. Tags are yours to write. Classify each episode on ITS OWN subject matter, not the show''s general theme: two episodes of the same show routinely belong to different categories, and repeating the show''s overall categories for every episode is a failure. Classify ONLY what an episode''s title and description actually support; prefer fewer categories over a guess. Echo each episode_id back EXACTLY as given. Respond ONLY with the requested JSON.',
    E'PODCAST: {{podcast_name}}\nSHOW DESCRIPTION: {{podcast_description}}\n\nEPISODES TO CLASSIFY:\n\n{{latest_episodes}}\n\nTASK: For EACH episode above, choose the categories that describe that episode specifically, plus tags you write yourself. Return one entry per episode, echoing its episode_id verbatim.\n\nCATEGORY REGISTRY (`slug (Label)` pairs — return the SLUG, the value before the parenthesis):\n\n{{category_registry}}\n\n{{taxonomy_guidance}}\n\nGround every choice in that episode''s own title and description. The show description is context for what the series is about — do not classify every episode as the show. If an episode''s text does not support a category, leave it out.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary):\n{"episodes":[{"episode_id":"<id exactly as given>","categories":["slug1"],"tags":["Tag One"]}]}',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.2, "max_tokens": 2048}'::jsonb,
    'Podcast: per-episode category classification + tags for the latest episodes'
  )
ON CONFLICT (key, version) DO NOTHING;

-- Self-verify the row we just seeded, so a token typo fails the migration instead of
-- surfacing later as a 100%-failing section. Same pattern as 20260727140000.
DO $$
DECLARE
  v_count INT;
  v_prompt TEXT;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM public.ai_prompts
  WHERE key = 'podcast.episode_taxonomy' AND is_active;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'podcast.episode_taxonomy: expected exactly 1 active row, found %', v_count;
  END IF;

  SELECT user_prompt INTO v_prompt
  FROM public.ai_prompts
  WHERE key = 'podcast.episode_taxonomy' AND is_active;

  IF v_prompt NOT LIKE '%{{podcast_name}}%' THEN
    RAISE EXCEPTION 'podcast.episode_taxonomy: missing {{podcast_name}}';
  END IF;
  IF v_prompt NOT LIKE '%{{podcast_description}}%' THEN
    RAISE EXCEPTION 'podcast.episode_taxonomy: missing {{podcast_description}}';
  END IF;
  IF v_prompt NOT LIKE '%{{latest_episodes}}%' THEN
    RAISE EXCEPTION 'podcast.episode_taxonomy: missing {{latest_episodes}}';
  END IF;
  IF v_prompt NOT LIKE '%{{category_registry}}%' THEN
    RAISE EXCEPTION 'podcast.episode_taxonomy: missing {{category_registry}}';
  END IF;
  IF v_prompt NOT LIKE '%{{taxonomy_guidance}}%' THEN
    RAISE EXCEPTION 'podcast.episode_taxonomy: missing {{taxonomy_guidance}}';
  END IF;
  -- No token the hydrator does not resolve for this key.
  IF v_prompt LIKE '%{{x_handle}}%' THEN
    RAISE EXCEPTION 'podcast.episode_taxonomy: unexpected {{x_handle}}';
  END IF;
  IF v_prompt LIKE '%{{nominee_name}}%' THEN
    RAISE EXCEPTION 'podcast.episode_taxonomy: unexpected {{nominee_name}}';
  END IF;
END $$;
