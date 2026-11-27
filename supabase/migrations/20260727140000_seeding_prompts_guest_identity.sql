-- seeding_prompts_guest_identity.sql
--
-- Replaces the bare `{{x_handle}}` identity header in the four guest-identifying
-- seeding prompts with the composed `{{guest_identity}}` block (name + X handle +
-- website + Wikidata summary), hydrated by
-- ops-runner/src/campaigns/seeding/hydrateVariables.ts.
--
-- WHY: every one of these prompts opened with `(@{{x_handle}})`. For a guest with
-- no X account that rendered a dangling "(@)", and nomination.embedded_media went
-- further — "recent posts or threads ... about @{{x_handle}}" became "about @".
-- The model was being asked to search for a handle that does not exist, so it
-- correctly returned an empty list, and the section was reported as seeded while
-- the page stayed blank. Observed on a real staging activation (Gabriel Petek ×
-- The Ezra Klein Show): media 0 rows.
--
-- The new block always names the guest and states an ABSENT handle explicitly
-- ("NONE — do not guess, invent, or search for one"), rather than leaving a blank
-- slot that invites the model to fabricate a handle or give up.
--
-- ai_prompts has no versioning post-Phase-5 (the admin API edits the active row in
-- place), so we UPDATE the active rows — same pattern as
-- 20260623120000_enable_seeding_web_search.sql.
--
-- `declaredVars` in constants/ai_prompt_registry.ts is updated in the same change;
-- the registry and these templates MUST agree on the token set.

BEGIN;

-- ── 1. Nomination surface: three prompts share the same header ───────────────
UPDATE public.ai_prompts
SET user_prompt = replace(
      user_prompt,
      'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}',
      E'NOMINATION: {{nominee_name}} on {{podcast_name}}\nGUEST IDENTITY:\n{{guest_identity}}'
    )
WHERE is_active = true
  AND key IN (
    'nomination.embedded_media',
    'nomination.catalysts',
    'nomination.updates'
  );

-- ── 2. embedded_media also references the handle inline in its search strategy ─
UPDATE public.ai_prompts
SET user_prompt = replace(
      user_prompt,
      'recent posts or threads about {{nominee_name}}, or about @{{x_handle}}, or about topics they are associated with',
      'recent posts or threads about {{nominee_name}}, or about the work and topics they are associated with (use the website and Wikidata summary above when there is no X handle to search)'
    )
WHERE is_active = true
  AND key = 'nomination.embedded_media';

-- ── 3. Speaker surface ───────────────────────────────────────────────────────
UPDATE public.ai_prompts
SET user_prompt = replace(
      user_prompt,
      'SPEAKER: {{speaker_name}} (@{{x_handle}})',
      E'SPEAKER: {{speaker_name}}\nSPEAKER IDENTITY:\n{{guest_identity}}'
    )
WHERE is_active = true
  AND key = 'speaker.embedded_media';

-- ── 4. Verify. `replace()` silently no-ops when the needle is absent, which would
--       leave a prompt still asking for "@" while the registry no longer declares
--       x_handle — hydration would then reject the unknown token at generation
--       time, in production. Fail the migration here instead.
DO $$
DECLARE
  v_bad TEXT;
  v_count INT;
BEGIN
  -- Existence check first: without it both asserts below pass VACUOUSLY in an
  -- environment where one of these active rows is missing, and the migration would
  -- report success while a prompt was never rewritten.
  SELECT count(*) INTO v_count
  FROM public.ai_prompts
  WHERE is_active = true
    AND key IN (
      'nomination.embedded_media',
      'nomination.catalysts',
      'nomination.updates',
      'speaker.embedded_media'
    );
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'expected 4 active prompt rows to rewrite, found % — key set is stale or a row is missing', v_count;
  END IF;

  SELECT string_agg(key, ', ') INTO v_bad
  FROM public.ai_prompts
  WHERE is_active = true
    AND key IN (
      'nomination.embedded_media',
      'nomination.catalysts',
      'nomination.updates',
      'speaker.embedded_media'
    )
    AND user_prompt LIKE '%{{x_handle}}%';
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'prompt(s) still reference {{x_handle}} after rewrite: % — the replace() needle did not match the stored text', v_bad;
  END IF;

  SELECT string_agg(key, ', ') INTO v_bad
  FROM public.ai_prompts
  WHERE is_active = true
    AND key IN (
      'nomination.embedded_media',
      'nomination.catalysts',
      'nomination.updates',
      'speaker.embedded_media'
    )
    AND user_prompt NOT LIKE '%{{guest_identity}}%';
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'prompt(s) missing {{guest_identity}} after rewrite: %', v_bad;
  END IF;
END $$;

COMMIT;
