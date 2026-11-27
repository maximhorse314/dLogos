-- Repairs the active "nomination.catalysts" prompt, which has been FAILING 100% OF
-- GENERATIONS in production — campaign-activate and the admin Seeding modal alike.
--
-- WHAT BROKE. All three 2026-07-29 catalyst migrations
-- (20260729150000_catalysts_prompt_email_company,
--  20260729160000_catalysts_prompt_kind_instruction,
--  20260729180000_catalysts_prompt_drop_attio_fields)
-- rewrote user_prompt WHOLESALE (`SET user_prompt = E'<entire template>'`) from a copy
-- taken BEFORE 20260727140000_seeding_prompts_guest_identity.sql. Each therefore
-- reintroduced the `{{x_handle}}` header token that 07-27 had deliberately removed, and
-- which constants/ai_prompt_registry.ts no longer declares for this key.
-- ops-runner/src/services/prompts/index.ts::interpolate() throws on any template token
-- absent from the hydrated variable map (EXTRA hydrated vars are harmless; a MISSING
-- template var is fatal), so every catalysts generation died with
-- "Missing template variable: x_handle". Observed on both live activations of
-- 2026-07-31 (Gavin Newsom x JRE, Mark Dawson x The British Food History Podcast) —
-- each reported "❌ catalysts: Missing template variable: x_handle".
--
-- The same wholesale overwrite ALSO silently discarded two earlier improvements that had
-- been appended/spliced in by 07-27:
--   * the `{{guest_identity}}` block (name + handle-or-explicit-NONE + website +
--     Wikidata), which exists so an X-less guest does not render a dangling "(@)";
--   * the `{{campaign_context}}` CAMPAIGN RESEARCH block (20260727160000), which grounds
--     generation in the researched Airtable row instead of the model's recollection.
-- So catalysts was not merely broken, it had regressed two prompt-quality fixes.
--
-- WHAT THIS DOES. Restores the template as it should be: 20260729180000's body (the
-- post-Attio field set — name/type/comment/descriptor/social_url/image_url, no
-- email/company/company_domain) with the 07-27 guest-identity header and the 07-27
-- campaign-research block put back. Final token set is EXACTLY this key's declaredVars:
--   nominee_name, podcast_name, guest_identity, podcast_description,
--   catalyst_kind_instruction, campaign_context
--
-- WHY A WHOLESALE SET IS SAFE HERE, unlike the three above: it is paired with the DO
-- block at the bottom, which asserts the resulting token set. That assertion is the
-- whole difference — 20260727140000 and 20260727160000 both carried one and were safe;
-- the 07-29 trio carried none and shipped a broken prompt to production unnoticed.
-- Repo-level enforcement now lives in constants/__tests__/aiPromptTemplateTokens.test.ts.
--
-- ai_prompts has no versioning post-Phase-5 (the admin API upserts the active row in
-- place), so this UPDATEs the active row. A full SET is idempotent under Supabase's
-- --include-all replay.

BEGIN;

UPDATE public.ai_prompts
SET user_prompt = E'NOMINATION: {{nominee_name}} on {{podcast_name}}\nGUEST IDENTITY:\n{{guest_identity}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Identify 3-5 Key Catalysts who could amplify a conversation between {{nominee_name}} and {{podcast_name}}. {{catalyst_kind_instruction}}\n\nConsider, as applicable:\n- Individual thought leaders who engage with the nominee''s ideas or the podcast''s themes.\n- Organizations or institutions whose mission aligns with the conversation.\n- Community leaders (newsletter writers, moderators, adjacent hosts) who influence the relevant audience.\n\nFor each catalyst:\n- "name": full name of the person or organization (<=200 chars).\n- "type": "person" or "org" — matches the kind instruction above.\n- "comment": 1 sentence on the specific, discoverable reason they align with THIS pairing — cite the actual basis, not "they are influential".\n- "descriptor": short role label, e.g. "Tech Journalist", "Policy Think Tank" (<=100 chars).\n- "social_url": one verified public profile URL (X/Twitter preferred; Substack, YouTube, or website acceptable). Use an empty string "" if you cannot verify one.\n- "image_url": leave as an empty string "".\n\nOnly include catalysts with a substantive, citable connection to this nomination. Never fabricate people, handles, or reasons.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary), with 3 to 5 catalysts:\n{"catalysts":[{"name":"...","type":"person","comment":"...","descriptor":"...","social_url":"","image_url":""}]}\n\nCAMPAIGN RESEARCH (may be empty — if so, ignore this section entirely and do not mention it):\n{{campaign_context}}\n\nWhen this section has content, prefer its facts, hooks, angles, and evidence over your own recollection of this guest, and do NOT contradict it. NOTE: much of it is itself model-generated research, so treat it as a strong prior rather than verified ground truth — it does not license inventing anything beyond it, and any URL or quote still has to be real.'
WHERE is_active = true
  AND key = 'nomination.catalysts';

-- Verify. The bug this fixes was invisible precisely because nothing asserted the
-- outcome: `SET` cannot "fail", so a template written against a stale copy deploys
-- clean and only breaks at generation time, in production. Assert the result instead.
DO $$
DECLARE
  v_prompt  TEXT;
  v_count   INT;
  v_missing TEXT;
BEGIN
  -- Existence first: without it every assertion below passes VACUOUSLY if the active
  -- row is missing or the key was renamed, and the migration reports success while
  -- having changed nothing.
  SELECT count(*) INTO v_count
  FROM public.ai_prompts
  WHERE is_active = true AND key = 'nomination.catalysts';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'expected exactly 1 active nomination.catalysts row, found % — key is stale or the row is missing', v_count;
  END IF;

  SELECT user_prompt INTO v_prompt
  FROM public.ai_prompts
  WHERE is_active = true AND key = 'nomination.catalysts';

  -- The actual regression: a token the registry does not declare is fatal at
  -- generation time.
  IF v_prompt LIKE '%{{x_handle}}%' THEN
    RAISE EXCEPTION 'nomination.catalysts still references {{x_handle}}, which is not in its declaredVars — interpolate() would throw on every generation';
  END IF;

  -- Every declared var must actually appear, or the prompt silently loses the grounding
  -- it is supposed to receive (which is how guest_identity and campaign_context were
  -- lost on 2026-07-29 without anyone noticing).
  SELECT string_agg(t, ', ') INTO v_missing
  FROM unnest(ARRAY[
    'nominee_name',
    'podcast_name',
    'guest_identity',
    'podcast_description',
    'catalyst_kind_instruction',
    'campaign_context'
  ]) AS t
  WHERE v_prompt NOT LIKE '%{{' || t || '}}%';
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'nomination.catalysts is missing declared token(s) after the rewrite: %', v_missing;
  END IF;
END $$;

COMMIT;
