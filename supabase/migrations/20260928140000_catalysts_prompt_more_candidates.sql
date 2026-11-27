-- nomination.catalysts: ask for 6 to 10 catalysts instead of "up to 10".
-- On testnet (2026-09-28) gemini-3.5-flash-lite returned 3 for Demis Hassabis x
-- Dwarkesh; "up to" reads as permission to stop early. The research brief in
-- constants/ai_prompt_registry.ts now asks for 8 to 12 people, so the notes this
-- template picks from carry enough names.
--
-- Edits only the count phrase with replace(), never the whole template (g78), and
-- does not fail the deploy if an admin has since changed that text in the prompt
-- editor: admins edit this row in place, so a missing phrase is their call to keep.

UPDATE public.ai_prompts
SET user_prompt = replace(
  user_prompt,
  'pick up to 10 Key Catalysts',
  'pick 6 to 10 Key Catalysts (fewer only when the notes name fewer)'
)
WHERE is_active = true
  AND key = 'nomination.catalysts';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.ai_prompts
    WHERE is_active = true
      AND key = 'nomination.catalysts'
      AND user_prompt LIKE '%pick 6 to 10 Key Catalysts%'
  ) THEN
    RAISE NOTICE 'nomination.catalysts: count phrase not found, prompt left as edited';
  END IF;
END $$;
