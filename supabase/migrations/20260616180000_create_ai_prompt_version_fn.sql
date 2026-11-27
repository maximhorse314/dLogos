-- Atomically create the next version of a prompt for a key and make it the active one.
CREATE OR REPLACE FUNCTION public.create_ai_prompt_version(p_key text, p_fields jsonb)
RETURNS public.ai_prompts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next int;
  v_row public.ai_prompts;
BEGIN
  SELECT COALESCE(MAX(version), 0) + 1 INTO v_next
  FROM public.ai_prompts WHERE key = p_key;

  UPDATE public.ai_prompts SET is_active = false
  WHERE key = p_key AND is_active;

  INSERT INTO public.ai_prompts
    (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
  VALUES (
    p_key, v_next, true,
    p_fields->>'system_prompt',
    p_fields->>'user_prompt',
    COALESCE(p_fields->>'provider', ''),
    p_fields->>'model',
    COALESCE(p_fields->'tools', '[]'::jsonb),
    COALESCE(p_fields->'model_params', '{}'::jsonb),
    p_fields->>'description'
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_ai_prompt_version(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_ai_prompt_version(text, jsonb) TO service_role;
