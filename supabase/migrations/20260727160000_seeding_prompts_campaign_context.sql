-- seeding_prompts_campaign_context.sql
--
-- Adds the `{{campaign_context}}` block to the five nomination seeding prompts, so
-- generation is grounded in the researched Airtable NOMINATIONS row (working topic
-- title, why-now hook, conversation angles, news + public-demand evidence, demand
-- driver, timeliness window, brand-risk notes, STP segments) instead of inferring
-- everything from a name and a podcast title.
--
-- WHY: on a real staging activation the model described California's Legislative
-- Analyst as an expert on "housing, zoning, and urban development" while the campaign
-- was about a SaaS tax. The correct facts were sitting on the Airtable row the whole
-- time; the prompts just never received them. `nomination.embedded_media` benefits
-- most concretely — "[AI] E3 Public Evidence" names the actual Reddit/X demand
-- threads it is being asked to find.
--
-- The block is OPTIONAL. Only campaign-activate has an Airtable record; the admin
-- Seeding modal has none, so `campaign_context` is declared allowEmpty in
-- ops-runner/src/campaigns/seeding/hydrateVariables.ts and the wording below tells the
-- model to ignore the section when it is empty. Composition + per-field/total
-- truncation live in ops-runner/src/campaigns/seeding/campaignContext.ts.
--
-- ai_prompts has no versioning post-Phase-5 (the admin API edits the active row in
-- place), so we UPDATE the active rows — same pattern as
-- 20260623120000_enable_seeding_web_search.sql and 20260727140000.

BEGIN;

-- Appended (not inserted mid-prompt) so it lands after the TASK and before the model
-- starts composing, without disturbing any existing instruction text.
-- IDEMPOTENT: append only where the token is absent. An APPEND (unlike a replace)
-- would otherwise duplicate the whole block on a replay, and Supabase deploys use
-- --include-all.
UPDATE public.ai_prompts
SET user_prompt = user_prompt || E'\n\nCAMPAIGN RESEARCH (may be empty — if so, ignore this section entirely and do not mention it):\n{{campaign_context}}\n\nWhen this section has content, prefer its facts, hooks, angles, and evidence over your own recollection of this guest, and do NOT contradict it. NOTE: much of it is itself model-generated research, so treat it as a strong prior rather than verified ground truth — it does not license inventing anything beyond it, and any URL or quote still has to be real.'
WHERE is_active = true
  AND key IN (
    'nomination.why_this_matters',
    'nomination.topics_questions',
    'nomination.embedded_media',
    'nomination.updates',
    'nomination.catalysts'
  )
  AND user_prompt NOT LIKE '%{{campaign_context}}%';

-- Verify: `declaredVars` in constants/ai_prompt_registry.ts now lists
-- campaign_context for these five keys, and hydrateVariables rejects a declared var
-- with no matching token usage. If the append silently failed (e.g. a key was renamed
-- and matched no row) the registry and the template would disagree at generation
-- time, in production. Fail here instead.
DO $$
DECLARE
  v_missing TEXT;
  v_count   INT;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.ai_prompts
  WHERE is_active = true
    AND key IN (
      'nomination.why_this_matters',
      'nomination.topics_questions',
      'nomination.embedded_media',
      'nomination.updates',
      'nomination.catalysts'
    );
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'expected 5 active nomination prompts, found % — key set is stale', v_count;
  END IF;

  SELECT string_agg(key, ', ') INTO v_missing
  FROM public.ai_prompts
  WHERE is_active = true
    AND key IN (
      'nomination.why_this_matters',
      'nomination.topics_questions',
      'nomination.embedded_media',
      'nomination.updates',
      'nomination.catalysts'
    )
    AND user_prompt NOT LIKE '%{{campaign_context}}%';
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'prompt(s) missing {{campaign_context}} after append: %', v_missing;
  END IF;
END $$;

COMMIT;
