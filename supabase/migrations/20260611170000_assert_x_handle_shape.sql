-- Guard the nominee/speaker sync triggers against slug-shaped x_handles.
--
-- The five tg_sync_*_profile triggers auto-create a reserved profile for any
-- x_handle they have never seen. They normalize ('@' + lowercase) but never
-- validate, so a profile SLUG leaking into a handle field (e.g. an admin tool
-- passing the guest-URL segment) silently mints a duplicate profile with
-- x_handle = '@<slug>' and attaches content to it. This happened on the
-- deployed DB on 2026-06-11 via the admin seed endpoints.
--
-- Fix: a shared BEFORE trigger that rejects caller-provided handle values
-- whose normalized form contains characters outside [a-z0-9_]. Profile slugs
-- ALWAYS contain '-' (generator appends '-<6hex>'); real X handles never do.
-- No length cap: legacy seeded handles longer than X's 15-char limit exist
-- (e.g. '@michaelclimatescience') and must keep working.
--
-- Ordering: same-event triggers fire in name order, so 'assert_x_handle_shape'
-- runs BEFORE every sync trigger ('sync_*', 'tg_sync_*'). The sync triggers'
-- own derive-from-profile writes happen after this check and are not re-fired,
-- so values derived from existing profiles are never rejected — only values
-- the caller supplied.

CREATE OR REPLACE FUNCTION public.tg_assert_x_handle_shape()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_col    TEXT := COALESCE(TG_ARGV[0], 'x_handle');
  v_raw    TEXT;
  v_handle TEXT;
BEGIN
  v_raw := to_jsonb(NEW) ->> v_col;
  IF v_raw IS NULL THEN
    RETURN NEW;
  END IF;

  -- Mirror the sync triggers' normalization, then require a handle-shaped value.
  v_handle := lower(regexp_replace(v_raw, '^[@/]+', ''));
  IF v_handle !~ '^[a-z0-9_]+$' THEN
    RAISE EXCEPTION '%.%: ''%'' is not a valid X handle (did a profile slug leak into a handle field?)',
      TG_TABLE_NAME, v_col, v_raw
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_assert_x_handle_shape() FROM PUBLIC, anon, authenticated;

-- nomination_signatures (sync trigger: sync_nominee_profile)
DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.nomination_signatures;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.nomination_signatures
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

-- Content children (sync trigger: sync_content_nominee_profile)
DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.nomination_videos;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.nomination_videos
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.nomination_catalysts;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.nomination_catalysts
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.nomination_updates;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.nomination_updates
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.podcast_nomination_metadata;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.podcast_nomination_metadata
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.podcast_embedded_media;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.podcast_embedded_media
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.nomination_shares;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.nomination_shares
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.podcast_nomination_research;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.podcast_nomination_research
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

-- topics (sync trigger: tg_sync_topic_speaker_profile; column differs)
DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.topics;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF speaker_x_handle ON public.topics
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape('speaker_x_handle');

-- pledges / boosts (sync triggers: tg_sync_pledge/boost_nominee_profile)
DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.podcast_pledges;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.podcast_pledges
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

DROP TRIGGER IF EXISTS assert_x_handle_shape ON public.nomination_boosts;
CREATE TRIGGER assert_x_handle_shape
  BEFORE INSERT OR UPDATE OF x_handle ON public.nomination_boosts
  FOR EACH ROW EXECUTE FUNCTION public.tg_assert_x_handle_shape();

COMMENT ON FUNCTION public.tg_assert_x_handle_shape() IS
  'Rejects caller-provided x_handle values that cannot be real X handles (anything outside [a-z0-9_] after @-normalization, e.g. profile slugs). Runs before the tg_sync_*_profile triggers so bad identifiers fail loudly instead of auto-creating bogus reserved profiles.';
