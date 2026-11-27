-- Ask both topics/questions prompts for PER-ITEM categories and tags, so an AI-created
-- topic is classified at birth (topics.categories / topics.tags).
--
-- APPEND, NOT A WHOLESALE `SET user_prompt = E'...'`. That distinction is the whole
-- point of this file's shape: a wholesale rewrite authored from a stale copy is exactly
-- what silently reverted two earlier fixes on nomination.catalysts and took that section
-- down (see docs/tech-debt.md and the 2026-07-29 catalyst migrations). Appending cannot
-- drop an instruction it never read.
--
-- IDEMPOTENT the same way 20260727160000 is: append ONLY where the token is absent.
-- Supabase deploys use --include-all, so a replayed append would otherwise duplicate the
-- whole block.
--
-- The cap numbers and the categories-vs-tags philosophy are NOT written here — they
-- arrive via {{taxonomy_guidance}}, generated from constants/taxonomy.ts with the TOPIC
-- surface's caps (2 categories / 3 tags). Both prompts declare `topic` as their
-- taxonomySurface in constants/ai_prompt_registry.ts, deliberately NOT their own prefix:
-- the taxonomy here describes each individual topic, not the podcast or the nomination.

BEGIN;

UPDATE public.ai_prompts
SET user_prompt = user_prompt || E'\n\nCATEGORY REGISTRY (`slug (Label)` pairs — return the SLUG, the value before the parenthesis):\n\n{{category_registry}}\n\n{{taxonomy_guidance}}\n\nApply the categories and tags PER ITEM: each topic or question gets its own, describing that item alone rather than the show or guest overall. Add them as "categories" and "tags" arrays on each item.'
WHERE is_active = true
  AND key IN ('nomination.topics_questions', 'podcast.topics_questions')
  AND user_prompt NOT LIKE '%{{taxonomy_guidance}}%';

-- Self-verifying, mirroring 20260727140000/20260727160000: assert both active rows exist
-- and now carry BOTH tokens. A silent no-op here would leave the schema accepting
-- categories/tags that the model is never asked for, so the section would keep returning
-- untagged topics with nothing to explain why.
DO $$
DECLARE
  v_count INT;
BEGIN
  SELECT COUNT(*) INTO v_count
    FROM public.ai_prompts
    WHERE is_active = true
      AND key IN ('nomination.topics_questions', 'podcast.topics_questions');
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'expected 2 active topics prompts, found % — key set is stale', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count
    FROM public.ai_prompts
    WHERE is_active = true
      AND key IN ('nomination.topics_questions', 'podcast.topics_questions')
      AND user_prompt LIKE '%{{taxonomy_guidance}}%'
      AND user_prompt LIKE '%{{category_registry}}%';
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'expected both topics prompts to carry {{taxonomy_guidance}} and {{category_registry}}, found %', v_count;
  END IF;
END $$;

COMMIT;
