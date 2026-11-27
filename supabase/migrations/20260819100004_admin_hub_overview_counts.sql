-- Momentum snapshot for ONE page (spec §3.1). Every COUNT reads nomination_signatures
-- (the vote source of truth) and nomination_shares, and nothing else; profiles and
-- podcasts are joined only to resolve the top_guest_name / top_show_name display
-- string. Anything not computable is JSON null.
CREATE OR REPLACE FUNCTION public.hub_overview_counts(p_kind text, p_podcast_id uuid, p_profile_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  IF p_kind = 'nomination' THEN
    SELECT jsonb_build_object(
      'votes',    (SELECT count(*) FROM public.nomination_signatures WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_profile_id),
      'votes_7d', (SELECT count(*) FROM public.nomination_signatures WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_profile_id AND created_at > now() - interval '7 days'),
      'comments', (SELECT count(*) FROM public.nomination_signatures WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_profile_id AND comment IS NOT NULL AND LENGTH(TRIM(comment)) > 0),
      'shares',   (SELECT count(*) FROM public.nomination_shares WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_profile_id)
    ) INTO r;
    RETURN r;
  ELSIF p_kind = 'podcast' THEN
    SELECT jsonb_build_object(
      'votes',       (SELECT count(*) FROM public.nomination_signatures WHERE podcast_id = p_podcast_id),
      'votes_7d',    (SELECT count(*) FROM public.nomination_signatures WHERE podcast_id = p_podcast_id AND created_at > now() - interval '7 days'),
      'nominations', (SELECT count(DISTINCT nominee_profile_id) FROM public.nomination_signatures WHERE podcast_id = p_podcast_id),
      'top_guest_name', t.name, 'top_guest_votes', t.votes
    ) INTO r
    FROM (
      SELECT COALESCE(NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.last_name)), ''), p.username, p.x_handle) AS name, count(*) AS votes
      FROM public.nomination_signatures s JOIN public.profiles p ON p.id = s.nominee_profile_id
      WHERE s.podcast_id = p_podcast_id GROUP BY p.id, p.first_name, p.last_name, p.username, p.x_handle
      ORDER BY votes DESC, name ASC LIMIT 1
    ) t RIGHT JOIN (SELECT 1) one ON true;
    RETURN COALESCE(r, jsonb_build_object('votes', 0, 'votes_7d', 0, 'nominations', 0, 'top_guest_name', null, 'top_guest_votes', null));
  ELSIF p_kind = 'speaker' THEN
    SELECT jsonb_build_object(
      'votes',    (SELECT count(*) FROM public.nomination_signatures WHERE nominee_profile_id = p_profile_id),
      'votes_7d', (SELECT count(*) FROM public.nomination_signatures WHERE nominee_profile_id = p_profile_id AND created_at > now() - interval '7 days'),
      'shows',    (SELECT count(DISTINCT podcast_id) FROM public.nomination_signatures WHERE nominee_profile_id = p_profile_id),
      'top_show_name', t.name, 'top_show_votes', t.votes
    ) INTO r
    FROM (
      SELECT pc.name, count(*) AS votes FROM public.nomination_signatures s JOIN public.podcasts pc ON pc.id = s.podcast_id
      WHERE s.nominee_profile_id = p_profile_id GROUP BY pc.id, pc.name ORDER BY votes DESC, name ASC LIMIT 1
    ) t RIGHT JOIN (SELECT 1) one ON true;
    RETURN COALESCE(r, jsonb_build_object('votes', 0, 'votes_7d', 0, 'shows', 0, 'top_show_name', null, 'top_show_votes', null));
  END IF;
  RAISE EXCEPTION 'hub_overview_counts: unknown kind %', p_kind USING ERRCODE = 'P0001';
END $$;
REVOKE EXECUTE ON FUNCTION public.hub_overview_counts(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hub_overview_counts(text, uuid, uuid) TO service_role;
COMMENT ON FUNCTION public.hub_overview_counts(text, uuid, uuid) IS 'Admin Hub momentum snapshot for one page. Counts come from nomination_signatures + nomination_shares only; profiles/podcasts are joined solely for the top_guest_name / top_show_name label.';
