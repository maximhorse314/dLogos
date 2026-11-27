-- ============================================================================
-- episodes.guid: strip the CDATA wrapper that the RSS parser stored verbatim.
--
-- lib/episodes/rssParser.ts read <guid> with a bare .text.trim() and never
-- applied the stripCdata() helper it already used for title and description, so
-- every feed that wraps its guid in CDATA (Megaphone does, which is a large
-- share of the top US shows) has been stored as the literal
--   <![CDATA[7c0a5244-a0db-11f1-bbe3-13e22537d5bb]]>
-- while every external system holds the bare uuid. That makes episodes.guid
-- unjoinable, which is invisible until something actually tries to join it.
--
-- ORDER IS LOAD-BEARING. This migration must land BEFORE the parser fix reaches
-- production. episodes has UNIQUE(podcast_id, guid): once the parser emits the
-- bare value, the next syncPodcastEpisodes upsert stops matching the stored
-- dirty row and INSERTS a duplicate of the entire back catalogue, which then
-- fights UNIQUE(podcast_id, slug).
--
-- THIS MIGRATION NEVER DELETES A ROW. Seven tables cascade off episodes
-- (episode_saves, episode_ratings, episode_comments, episode_transcript_segments,
-- episode_takeaways, episode_chapters, episode_claims) plus
-- nomination_episode_confirmations on SET NULL, so "resolve the duplicate by
-- deleting the loser" would silently destroy fan saves, ratings, comments and
-- completed transcript work. Where a normalised twin already exists the dirty
-- row is LEFT ALONE and reported; that collision needs a human, not a DELETE
-- inside a normalisation migration.
-- ============================================================================

BEGIN;

-- The unwrap is inlined rather than wrapped in a helper: a pg_temp function adds a
-- search_path dependency to a migration whose whole job is to be boring and idempotent.
-- The wrapper only counts when it encloses the WHOLE value, so a guid that merely
-- contains the literal text is never touched.

DO $$
DECLARE
  v_total    integer;
  v_collided integer;
  v_updated  integer;
BEGIN
  SELECT count(*) INTO v_total
  FROM public.episodes
  WHERE guid ~ '^<!\[CDATA\[[\s\S]*\]\]>$';

  -- Rows whose normalised form is already taken by a different row on the same
  -- podcast. Reported, never touched.
  SELECT count(*) INTO v_collided
  FROM public.episodes e
  WHERE e.guid ~ '^<!\[CDATA\[[\s\S]*\]\]>$'
    AND EXISTS (
      SELECT 1 FROM public.episodes t
      WHERE t.podcast_id = e.podcast_id
        AND t.id <> e.id
        AND t.guid = btrim(regexp_replace(e.guid, '^<!\[CDATA\[([\s\S]*)\]\]>$', '\1'))
    );

  UPDATE public.episodes e
  SET guid = btrim(regexp_replace(e.guid, '^<!\[CDATA\[([\s\S]*)\]\]>$', '\1'))
  WHERE e.guid ~ '^<!\[CDATA\[[\s\S]*\]\]>$'
    AND NOT EXISTS (
      SELECT 1 FROM public.episodes t
      WHERE t.podcast_id = e.podcast_id
        AND t.id <> e.id
        AND t.guid = btrim(regexp_replace(e.guid, '^<!\[CDATA\[([\s\S]*)\]\]>$', '\1'))
    );
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  RAISE NOTICE 'episodes.guid CDATA normalisation: % wrapped, % normalised, % left for review (collision with an existing row)',
    v_total, v_updated, v_collided;

  IF v_collided > 0 THEN
    RAISE WARNING 'episodes.guid: % row(s) could not be normalised because the bare guid already exists on the same podcast. Resolve by hand; the dirty rows are still queryable via the CDATA pattern.', v_collided;
  END IF;
END $$;

COMMIT;
