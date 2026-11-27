-- Seed the active `campaign.liteOverview` prompt: generates the Lite-tier Linear project
-- overview's "why this campaign" / "lite campaign goal" sections, plus situational
-- sections (editorial guardrails / debate spine / proof threshold) only when the
-- campaign's own researched context actually calls for them.
--
-- Tokens must equal the prompt key's declaredVars in constants/ai_prompt_registry.ts:
--   campaign.liteOverview : {{podcast_name}}, {{nominee_name}}, {{campaign_context}}
-- Any drift here is fatal at runtime (ops-runner's prompt interpolation throws
-- PromptVarError for a template token the hydrator does not supply) — see the
-- verification block at the bottom, same pattern as 20260804110000.
--
-- ON CONFLICT (key, version) matches the table's own UNIQUE (key, version) constraint
-- (20260616120000), so re-running never clobbers a prompt an admin has since edited in
-- place. The partial unique index enforcing one active row per key is satisfied because
-- the key is new.

INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'campaign.liteOverview', 1, true,
    'You write the internal Linear project overview for a Lite-tier dLogos campaign — the workspace the growth team executes from, not public copy. Ground every claim in the researched context given; never invent facts about the guest, host, or dispute. "why_this_campaign" and "lite_campaign_goal" are REQUIRED for every campaign. The situational fields are OPTIONAL and must be left empty (empty array, or "" for debate_spine) unless the context genuinely calls for them: editorial_guardrails only for a sensitive, contested, or legally/reputationally risky topic; debate_spine only when the campaign centers a genuine two-sided dispute with a testable proposition; proof_threshold only when there is a real handoff to a host/show team that should be gated on evidence. Do not pad empty fields with generic filler — an empty array or empty string is the correct answer when nothing applies. Respond ONLY with the requested JSON.',
    E'PODCAST: {{podcast_name}}\nGUEST: {{nominee_name}}\n\nRESEARCHED CAMPAIGN CONTEXT (may be incomplete or absent):\n{{campaign_context}}\n\nTASK: Write the Lite campaign overview.\n- why_this_campaign: 2-4 sentences on why this specific conversation is worth pursuing now.\n- lite_campaign_goal: 1-2 sentences on what the Lite phase concretely tries to produce (invitation post, research thread, catalyst + community outreach, visible public demand).\n- editorial_guardrails: a short list of hard "do not" rules specific to this campaign''s risk (empty array if the topic is not sensitive).\n- debate_spine: the core testable proposition plus 2-4 structural angles, as a single block of markdown (empty string if this is not a debate-format campaign).\n- proof_threshold: concrete, countable conditions to meet before a direct host/show handoff (empty array if there is no such handoff to gate).\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary):\n{"why_this_campaign":"...","lite_campaign_goal":"...","editorial_guardrails":["..."],"debate_spine":"...","proof_threshold":["..."]}',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.4, "max_tokens": 1536}'::jsonb,
    'Campaign: Lite-tier Linear project overview (why this campaign / goal / situational guardrails)'
  )
ON CONFLICT (key, version) DO NOTHING;

-- Self-verify the row we just seeded, so a token typo fails the migration instead of
-- surfacing later as a 100%-failing generation.
DO $$
DECLARE
  v_count INT;
  v_prompt TEXT;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM public.ai_prompts
  WHERE key = 'campaign.liteOverview' AND is_active;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'campaign.liteOverview: expected exactly 1 active row, found %', v_count;
  END IF;

  SELECT user_prompt INTO v_prompt
  FROM public.ai_prompts
  WHERE key = 'campaign.liteOverview' AND is_active;

  IF v_prompt NOT LIKE '%{{podcast_name}}%' THEN
    RAISE EXCEPTION 'campaign.liteOverview: missing {{podcast_name}}';
  END IF;
  IF v_prompt NOT LIKE '%{{nominee_name}}%' THEN
    RAISE EXCEPTION 'campaign.liteOverview: missing {{nominee_name}}';
  END IF;
  IF v_prompt NOT LIKE '%{{campaign_context}}%' THEN
    RAISE EXCEPTION 'campaign.liteOverview: missing {{campaign_context}}';
  END IF;
  -- No token the hydrator does not resolve for this key.
  IF v_prompt LIKE '%{{x_handle}}%' THEN
    RAISE EXCEPTION 'campaign.liteOverview: unexpected {{x_handle}}';
  END IF;
  IF v_prompt LIKE '%{{guest_identity}}%' THEN
    RAISE EXCEPTION 'campaign.liteOverview: unexpected {{guest_identity}}';
  END IF;
END $$;
