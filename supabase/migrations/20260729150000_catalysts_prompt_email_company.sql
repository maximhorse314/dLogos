-- Extends the "nomination.catalysts" prompt's per-catalyst output to also ask
-- for a verified email + company (+ company domain), matching the new fields
-- on CatalystItemSchema (schemas/seeding/catalysts.ts). Same anti-fabrication
-- discipline the prompt already applies to social_url/handles: verified-public
-- only, empty string when uncertain — never a guessed/constructed email.
--
-- Plain UPDATE on the active row, same pattern as 20260623120000's tools-column
-- update — prompt content is not versioned, PUT upserts the active row in place.

BEGIN;

UPDATE public.ai_prompts
SET user_prompt = E'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Identify 3-5 Key Catalysts who could amplify a conversation between {{nominee_name}} and {{podcast_name}}. Draw from a mix of:\n- Individual thought leaders who engage with the nominee ideas or the podcast themes.\n- Organizations or institutions whose mission aligns with the conversation.\n- Community leaders (newsletter writers, moderators, adjacent hosts) who influence the relevant audience.\n\nFor each catalyst:\n- "name": full name of the person or organization (<=200 chars).\n- "comment": 1 sentence on the specific, discoverable reason they align with THIS pairing — cite the actual basis, not "they are influential".\n- "descriptor": short role label, e.g. "Tech Journalist", "Policy Think Tank" (<=100 chars).\n- "social_url": one verified public profile URL (X/Twitter preferred; Substack, YouTube, or website acceptable). Use an empty string "" if you cannot verify one.\n- "image_url": leave as an empty string "".\n- "email": a real, publicly-listed contact or work email for this person ONLY if you found one published somewhere verifiable (a company contact/team page, an author bio, a verified profile) — never construct a plausible-looking guess like firstname.lastname@company.com. Use an empty string "" if you did not find a verified one.\n- "company": the organization they are affiliated with, if any and if discoverable (<=200 chars). Use an empty string "" if none or unknown.\n- "company_domain": that organization''s primary website domain (e.g. "example.com"), ONLY if you verified it — never guess. Use an empty string "" if unknown.\n\nOnly include catalysts with a substantive, citable connection to this nomination. Never fabricate people, handles, emails, or reasons.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary), with 3 to 5 catalysts:\n{"catalysts":[{"name":"...","comment":"...","descriptor":"...","social_url":"","image_url":"","email":"","company":"","company_domain":""}]}'
WHERE is_active = true
  AND key = 'nomination.catalysts';

COMMIT;
