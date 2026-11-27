-- Phase 5 simplification of ai_prompts:
--  1. No versioning — the admin API updates the active row in place. Drop the
--     version-management RPC (the worker's only caller is removed in this phase).
--  2. output_structure is vestigial: the output contract is derived from the Zod
--     schema in promptRegistry at generation time (generateStructured appends
--     zodToJsonSchema(outputSchema)). The column has zero readers and was never
--     populated. Drop it.

BEGIN;

DROP FUNCTION IF EXISTS public.create_ai_prompt_version(text, jsonb);

ALTER TABLE public.ai_prompts DROP COLUMN IF EXISTS output_structure;

COMMIT;
