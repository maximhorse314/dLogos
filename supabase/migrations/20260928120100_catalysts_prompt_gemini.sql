-- nomination.catalysts moves to Gemini (grounded, two-call) and asks for X handles.
-- Spec: docs/superpowers/specs/2026-09-28-catalyst-research-design.md §4.2.
-- The research question itself lives in constants/ai_prompt_registry.ts (researchBrief);
-- this template is the SECOND call: it reads the research notes ops-runner appends and
-- returns JSON. Token set must equal the key's declaredVars exactly (asserted below, g78).

BEGIN;

-- tools is set here, not assumed: admins edit this row in place (staging's had been
-- moved to DeepSeek with no tools), and the grounded search call only runs when the
-- row carries web_search.
UPDATE public.ai_prompts
SET provider = 'google', model = 'gemini-3.5-flash-lite', tools = '[{"type": "web_search"}]'::jsonb
WHERE is_active = true
  AND key = 'nomination.catalysts';

UPDATE public.ai_prompts
SET system_prompt = 'You pick Key Catalysts for a dLogos nomination from research notes you are given: people and organizations whose audience would care about this specific guest on this specific show. Use only people and X handles the notes support. Never invent people, handles, or reasons. Respond ONLY with the requested JSON.'
WHERE is_active = true
  AND key = 'nomination.catalysts';

UPDATE public.ai_prompts
SET user_prompt = E'NOMINATION: {{nominee_name}} on {{podcast_name}}\nGUEST IDENTITY:\n{{guest_identity}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: From the research notes below, pick up to 10 Key Catalysts who could amplify a conversation between {{nominee_name}} and {{podcast_name}}, most relevant first. {{catalyst_kind_instruction}}\n\nA good catalyst has an audience that would care about this pairing: people who write or talk about the guest''s work or the show''s subject, adjacent hosts, community leaders, and organizations whose mission fits. Fame alone is not a reason.\n\nFor each catalyst:\n- "name": full name of the person or organization (<=200 chars).\n- "type": "person" or "org".\n- "x_handle": their X handle exactly as the research notes show it, without the @. Leave out anyone whose handle the notes do not show.\n- "descriptor": a short role label, e.g. "Bitcoin journalist" (<=100 chars).\n- "comment": one sentence on the specific reason they would care about THIS pairing. Plain and factual: no em dashes, no exclamation marks, no words like "amazing" or "powerful".\n- "social_url": "".\n- "image_url": "".\n- "catalyst_profile_id": null.\n\nDo not include {{nominee_name}}. If the notes support nobody, return {"catalysts": []}.\n\nReturn JSON of exactly this shape (no extra keys, no commentary):\n{"catalysts":[{"name":"...","type":"person","x_handle":"...","descriptor":"...","comment":"...","social_url":"","image_url":"","catalyst_profile_id":null}]}\n\nCAMPAIGN RESEARCH (may be empty; if so, ignore this section and do not mention it):\n{{campaign_context}}\n\nWhen this section has content, prefer its facts and angles over your own recollection of this guest, and do not contradict it. Much of it is itself model-generated research, so treat it as a strong prior rather than verified ground truth.'
WHERE is_active = true
  AND key = 'nomination.catalysts';

DO $$
DECLARE
  v_row     public.ai_prompts%ROWTYPE;
  v_count   INT;
  v_missing TEXT;
  v_extra   TEXT;
  v_declared TEXT[] := ARRAY['nominee_name', 'podcast_name', 'guest_identity',
                             'podcast_description', 'catalyst_kind_instruction', 'campaign_context'];
BEGIN
  SELECT count(*) INTO v_count FROM public.ai_prompts WHERE is_active = true AND key = 'nomination.catalysts';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'expected exactly 1 active nomination.catalysts row, found %', v_count;
  END IF;

  SELECT * INTO v_row FROM public.ai_prompts WHERE is_active = true AND key = 'nomination.catalysts';

  IF v_row.provider <> 'google' THEN
    RAISE EXCEPTION 'nomination.catalysts provider is %, expected google', v_row.provider;
  END IF;
  -- The two-call split only happens when the row asks for web search.
  IF NOT (v_row.tools @> '[{"type": "web_search"}]'::jsonb) THEN
    RAISE EXCEPTION 'nomination.catalysts lost its web_search tool';
  END IF;

  SELECT string_agg(t, ', ') INTO v_missing
    FROM unnest(v_declared) AS t
   WHERE v_row.user_prompt NOT LIKE '%{{' || t || '}}%';
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'nomination.catalysts is missing declared token(s): %', v_missing;
  END IF;

  SELECT string_agg(DISTINCT m[1], ', ') INTO v_extra
    FROM regexp_matches(v_row.user_prompt, '\{\{\s*(\w+)\s*\}\}', 'g') AS m
   WHERE NOT (m[1] = ANY (v_declared));
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'nomination.catalysts uses undeclared token(s): %', v_extra;
  END IF;
END $$;

COMMIT;
