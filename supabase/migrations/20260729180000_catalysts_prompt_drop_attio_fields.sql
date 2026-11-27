-- Reverts 20260729150000's addition of email/company/company_domain to the
-- "nomination.catalysts" prompt's output — those fields only ever existed to
-- drive the campaign-ops Attio catalyst push (campaigns/attio), which has
-- been disabled (see docs/tech-debt.md). Keeps 20260729160000's
-- {{catalyst_kind_instruction}} token + "type" field, which are unrelated
-- (they control the public nomination page's catalysts section).
--
-- Plain UPDATE on the active row, same pattern as 20260729150000/160000.

BEGIN;

UPDATE public.ai_prompts
SET user_prompt = E'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Identify 3-5 Key Catalysts who could amplify a conversation between {{nominee_name}} and {{podcast_name}}. {{catalyst_kind_instruction}}\n\nConsider, as applicable:\n- Individual thought leaders who engage with the nominee''s ideas or the podcast''s themes.\n- Organizations or institutions whose mission aligns with the conversation.\n- Community leaders (newsletter writers, moderators, adjacent hosts) who influence the relevant audience.\n\nFor each catalyst:\n- "name": full name of the person or organization (<=200 chars).\n- "type": "person" or "org" — matches the kind instruction above.\n- "comment": 1 sentence on the specific, discoverable reason they align with THIS pairing — cite the actual basis, not "they are influential".\n- "descriptor": short role label, e.g. "Tech Journalist", "Policy Think Tank" (<=100 chars).\n- "social_url": one verified public profile URL (X/Twitter preferred; Substack, YouTube, or website acceptable). Use an empty string "" if you cannot verify one.\n- "image_url": leave as an empty string "".\n\nOnly include catalysts with a substantive, citable connection to this nomination. Never fabricate people, handles, or reasons.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary), with 3 to 5 catalysts:\n{"catalysts":[{"name":"...","type":"person","comment":"...","descriptor":"...","social_url":"","image_url":""}]}'
WHERE is_active = true
  AND key = 'nomination.catalysts';

COMMIT;
