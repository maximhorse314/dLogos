-- Seed the active ai_prompts rows for the three remaining nomination seeding
-- sections (embedded_media, updates, catalysts). Prompt text is the finalized
-- nomination seeding library (N4 "What People Are Saying" / N6 "Updates" /
-- N7 "Key Catalysts"), trimmed to the four hydrated {{token}} variables that
-- match each prompt key's declaredVars in ai_prompt_registry:
-- {{podcast_name}}, {{podcast_description}}, {{nominee_name}}, {{x_handle}}.
-- Each user_prompt ends with the EXACT JSON output contract the section's
-- output schema (schemas/seeding/*) validates, so generation stays valid.
-- ai_prompts is service-role only (granted at table creation).
--
-- NOTE: tools is left as '[]' for now. Live web/X search (Grok search params,
-- Claude web_search tool) is NOT yet plumbed through the worker providers;
-- enabling it is tracked in docs/tech-debt.md. The prompts say "if web/X search
-- is available" so they degrade to model-knowledge-only generation gracefully.
INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'nomination.embedded_media', 1, true,
    'You discover real, currently-existing social media posts (X/Twitter, YouTube, Reddit, and similar) that show genuine public demand for a specific podcast guest. This is social proof: reference only posts you believe actually exist, prefer recent high-engagement content, and never fabricate posts, URLs, quotes, or engagement numbers. If web/X search is available, use it to verify that links resolve. Respond ONLY with the requested JSON.',
    E'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Surface real social posts that express demand for {{nominee_name}} to appear on {{podcast_name}} — content that proves to a fan of "{{podcast_name}}" that people want this conversation.\n\nSearch strategy (best-effort from your knowledge; use web/X search if available):\n- Exact pairing: "{{nominee_name}} {{podcast_name}}".\n- Demand signals: "get {{nominee_name}} on {{podcast_name}}", "{{nominee_name}} should go on {{podcast_name}}", the host(s) of {{podcast_name}} interviewing {{nominee_name}}.\n- Adjacent demand: recent posts or threads about {{nominee_name}}, or about @{{x_handle}}, or about topics they are associated with, that imply this conversation is wanted.\n\nPrioritise:\n- Real engagement (not zero-like posts) and reply threads where others agree.\n- Recency — last 6 months preferred, last 30 days ideal.\n- A platform mix. Prefer X (Twitter) posts and YouTube clips (they embed as media); Reddit and other links are welcome as link cards.\n\nFor each item:\n- "url": the direct, real URL to the post or clip.\n- "description": 1-2 sentences on what the post is and why it signals demand for this pairing. Plain text, no markdown.\n\nIf you cannot find strong direct posts for this exact pairing, return the best adjacent demand signals you are confident exist rather than inventing any. Never fabricate a URL.\n\nReturn 5-8 items as JSON of EXACTLY this shape (no extra keys, no commentary):\n{"items":[{"url":"https://...","description":"..."}]}',
    'grok', 'grok-4', '[]'::jsonb,
    '{"temperature": 0.5, "max_tokens": 2048}'::jsonb,
    'Nomination: embedded media (What People Are Saying)'
  ),
  (
    'nomination.updates', 1, true,
    'You write the initial seed updates for the "Updates" timeline on a dLogos nomination page. Updates show momentum and make the page feel alive. Keep each update to 1-2 sentences, factual and forward-leaning (report momentum, do not beg for it), and use an emoji sparingly as a category marker. Reference only real, dateable things — never invent events, supporters, or numbers. Respond ONLY with the requested JSON.',
    E'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Generate 2 initial seed updates for this newly-created nomination.\n- Update 1 — Creation announcement: start with "🚀 Nomination created:" then one sentence on why a conversation between {{nominee_name}} and {{podcast_name}} matters right now.\n- Update 2 — Zeitgeist hook: start with "📡 Why now:" then one sentence connecting the nomination to a real, recent event or trend, referencing something dateable. If you cannot cite something real and recent, write a forward-leaning context line without inventing specifics.\n\nFor each update:\n- "title": optional short label, <=200 chars; an empty string "" is fine.\n- "content": 1-2 sentences, plain text, no markdown. The emoji marker at the start is encouraged.\n\nTone: factual and forward-leaning, not breathless. "Things are heating up!" is not an update; a concrete, specific line is.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary), with 1 to 5 updates:\n{"updates":[{"title":"","content":"..."}]}',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.5, "max_tokens": 1024}'::jsonb,
    'Nomination: updates timeline seeds'
  ),
  (
    'nomination.catalysts', 1, true,
    'You identify potential Key Catalysts — individuals or organizations with public platforms who could credibly amplify a dLogos nomination. Only include catalysts with real, discoverable reasons for alignment with THIS specific pairing; never include someone just because they are famous. If web/X search is available, use it to verify that handles resolve to the right person or organization. Respond ONLY with the requested JSON.',
    E'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Identify 3-5 Key Catalysts who could amplify a conversation between {{nominee_name}} and {{podcast_name}}. Draw from a mix of:\n- Individual thought leaders who engage with the nominee ideas or the podcast themes.\n- Organizations or institutions whose mission aligns with the conversation.\n- Community leaders (newsletter writers, moderators, adjacent hosts) who influence the relevant audience.\n\nFor each catalyst:\n- "name": full name of the person or organization (<=200 chars).\n- "comment": 1 sentence on the specific, discoverable reason they align with THIS pairing — cite the actual basis, not "they are influential".\n- "descriptor": short role label, e.g. "Tech Journalist", "Policy Think Tank" (<=100 chars).\n- "social_url": one verified public profile URL (X/Twitter preferred; Substack, YouTube, or website acceptable). Use an empty string "" if you cannot verify one.\n- "image_url": leave as an empty string "".\n\nOnly include catalysts with a substantive, citable connection to this nomination. Never fabricate people, handles, or reasons.\n\nReturn JSON of EXACTLY this shape (no extra keys, no commentary), with 3 to 5 catalysts:\n{"catalysts":[{"name":"...","comment":"...","descriptor":"...","social_url":"","image_url":""}]}',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.5, "max_tokens": 2048}'::jsonb,
    'Nomination: key catalysts'
  )
ON CONFLICT (key, version) DO NOTHING;
