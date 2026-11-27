-- Seed the active ai_prompts rows for the three speaker-page seeding sections
-- (bio, socials, embedded_media). Prompt templates use ONLY the {{token}}
-- variables that match each prompt key's declaredVars in ai_prompt_registry:
--   speaker.bio             : {{speaker_name}}, {{speaker_bio}}, {{speaker_context}}
--   speaker.socials          : {{speaker_name}}, {{speaker_website}}, {{speaker_socials}}
--   speaker.embedded_media   : {{speaker_name}}, {{x_handle}}
-- The worker (generateStructured) appends the EXACT structured-output JSON schema
-- (schemas/seeding/*) at generation time, so the prompt body carries only a short
-- human-readable shape reminder, never the formal schema.
--
-- tools: web_search enabled for socials + embedded_media (both are factual
-- lookup — real, currently-existing profiles/posts, must not fabricate URLs).
-- bio runs search-off (a rewrite of the supplied bio + grounding context, not a
-- lookup task) — mirrors podcast.description.
INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'speaker.bio', 1, true,
    'You write concise, compelling public biographies for speakers (podcast guests / hosts / public figures) on dLogos. The bio tells a reader who this person is and why their perspective is worth hearing. Be specific and concrete; never invent credentials, roles, or accomplishments the input does not support. Respond ONLY with the requested JSON.',
    E'SPEAKER: {{speaker_name}}\nCURRENT BIO: {{speaker_bio}}\nGROUNDING (verified facts, use these — do not contradict them):\n{{speaker_context}}\n\nTASK: Write an improved public bio for "{{speaker_name}}". Keep, and sharpen, what is accurate in the current bio; do not contradict it or invent specifics beyond what the grounding supports. If the current bio is empty or generic, write a strong one from the name + grounding alone.\n\nGuidelines:\n- 2-4 sentences, plain text, no markdown, no hashtags.\n- Lead with who they are and what they are known for.\n- Concrete and distinctive over generic ("a thought leader in tech" beats nothing specific).\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary):\n{"bio":"..."}',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.5, "max_tokens": 1024}'::jsonb,
    'Speaker: public bio'
  ),
  (
    'speaker.socials', 1, true,
    'You find a person''s real, currently-existing public social media profiles and website. This is factual lookup: reference only handles and URLs you believe actually exist, and never fabricate a handle or URL. If web search is available, use it to verify profiles resolve to the right person. Respond ONLY with the requested JSON.',
    E'SPEAKER: {{speaker_name}}\nKNOWN WEBSITE: {{speaker_website}}\nCURRENT SOCIALS ON FILE: {{speaker_socials}}\n\nTASK: Find {{speaker_name}}''s official social profiles and website — the links a fan would want on their public speaker page.\n\nFor each item:\n- "name": short label like "X" / "Website" / "YouTube" / "LinkedIn" / "Instagram".\n- "url": the direct, real URL.\n\nInclude only links you are confident belong to this specific person; an empty list is better than a fabricated or misattributed link. Prefer 2-5 items.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary):\n{"items":[{"name":"X","url":"https://..."}]}',
    'claude', 'claude-opus-4-8', '[{"type": "web_search"}]'::jsonb,
    '{"temperature": 0.3, "max_tokens": 1024}'::jsonb,
    'Speaker: social links'
  ),
  (
    'speaker.embedded_media', 1, true,
    'You discover real, currently-existing social media posts (X/Twitter, YouTube, Reddit, and similar) where people discuss, praise, or reference a specific speaker — genuine public commentary, not demand for a specific appearance. This is social proof: reference only posts you believe actually exist, prefer recent high-engagement content, and never fabricate posts, URLs, quotes, or engagement numbers. If web/X search is available, use it to verify that links resolve. Respond ONLY with the requested JSON.',
    E'SPEAKER: {{speaker_name}} (@{{x_handle}})\n\nTASK: Surface real posts where people are talking about {{speaker_name}} — praise, notable quotes, reactions to their work, or commentary that shows what people are saying about them.\n\nPrioritise:\n- Real engagement (not zero-like posts) and reply threads where others agree.\n- Recency — last 6 months preferred, last 30 days ideal.\n- A platform mix. Prefer X (Twitter) posts and YouTube clips (they embed as media); Reddit and other links are welcome as link cards.\n\nFor each item:\n- "url": the direct, real URL to the post or clip.\n- "description": 1-2 sentences on what the post says and why it is worth surfacing. Plain text, no markdown.\n\nIf you cannot find strong posts, return the best adjacent commentary you are confident exists rather than inventing any. Never fabricate a URL.\n\nReturn 5-8 items as JSON of EXACTLY this shape (no extra keys, no commentary):\n{"items":[{"url":"https://...","description":"..."}]}',
    'grok', 'grok-4', '[{"type": "web_search"}]'::jsonb,
    '{"temperature": 0.5, "max_tokens": 2048}'::jsonb,
    'Speaker: what people are saying'
  )
ON CONFLICT (key, version) DO NOTHING;
