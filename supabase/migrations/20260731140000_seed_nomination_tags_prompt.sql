-- Seed the active `nomination.tags` prompt: the nomination surface's taxonomy section.
--
-- TAGS ONLY, and that is a structural rule rather than a scoping choice. A nomination's
-- categories are DERIVED on read from podcast ∩ guest (resolveNominationCategories in
-- constants/categories.ts) and are never stored, so there is no categories column to
-- write and the zod schema for this surface REJECTS any category the model returns.
-- Hence no {{category_registry}} token here — the model is not picking categories.
--
-- Tokens must equal the prompt key's declaredVars in constants/ai_prompt_registry.ts:
--   nomination.tags : {{podcast_name}}, {{nominee_name}}, {{nomination_categories}},
--                     {{campaign_context}}, {{taxonomy_guidance}}
--
-- {{nomination_categories}} is the already-derived category set, passed in as grounding
-- so the tags COMPLEMENT the broad framing instead of restating it. Without it a model
-- asked for "3 specific tags" with no view of the categories reliably returns
-- near-synonyms of them. {{taxonomy_guidance}} carries the cap and the restraint rule,
-- generated from constants/taxonomy.ts, and for a zero-category surface it switches to
-- a tags-only block that explains the categories are settled elsewhere.
--
-- {{campaign_context}} is allowEmpty: only the campaign-activate path has an Airtable
-- record, and the admin Seeding modal passes nothing.
--
-- Search is OFF: the pairing is described by the inputs, and tags are a labelling task,
-- not a lookup.

INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'nomination.tags', 1, true,
    'You write a few short, specific tags describing what a proposed podcast conversation would actually be about. Tags are freeform display names you write yourself — there is no registry to pick from. Be sparing and concrete: a tag earns its place only when it tells a reader something the broad categories do not. Respond ONLY with the requested JSON.',
    E'PROPOSED CONVERSATION: {{nominee_name}} on "{{podcast_name}}"\n\nBROAD CATEGORIES ALREADY ASSIGNED TO THIS PAIRING: {{nomination_categories}}\n\n{{campaign_context}}\n\nTASK: Write tags for the conversation between {{nominee_name}} and "{{podcast_name}}" — the specific subjects this particular pairing would cover, which the broad categories above cannot express on their own.\n\n{{taxonomy_guidance}}\n\nWrite about THIS pairing, not about the guest in general and not about the show in general. If the categories above already say everything true about it, return fewer tags, or none.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary):\n{"tags":["Tag One","Tag Two"]}',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.3, "max_tokens": 512}'::jsonb,
    'Nomination: tags'
  )
ON CONFLICT (key, version) DO NOTHING;
