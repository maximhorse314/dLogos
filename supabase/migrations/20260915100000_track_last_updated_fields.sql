-- last_updated_fields: per-column "when was this field last edited" map for
-- speakers (profiles), podcasts, and nominations (podcast_nomination_metadata).
-- Complements the whole-row updated_at with field-level freshness, e.g. for an
-- admin reviewing seeded content to see which pieces are stale.
--
-- Existing rows are left NULL on purpose (Ankit's call, BLD-2462): we have no
-- real per-field history for anything written before this shipped, so we
-- don't fabricate one via a backfill. The trigger only fires on UPDATE, never
-- INSERT, so a freshly created row also starts at NULL/{} and only gains
-- entries once a tracked field is later changed — the same rule applied
-- consistently rather than backfilling new rows and leaving old ones null.
--
-- One shared trigger function does the diffing (to_jsonb(OLD) vs
-- to_jsonb(NEW)) so the three tables can't drift into three different
-- notions of "a field changed". Each table's trigger passes its own extra
-- skip-list via TG_ARGV on top of the columns always skipped (id, created_at,
-- updated_at, last_updated_fields): identity/FK columns and columns a
-- background job writes (RSS/iTunes/PodcastIndex/YouTube sync, follower
-- counts, view counters) are excluded so the map reflects content someone
-- actually edited, not sync noise.

CREATE OR REPLACE FUNCTION public.track_last_updated_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  skip_cols text[] := ARRAY['id', 'created_at', 'updated_at', 'last_updated_fields'] || TG_ARGV;
  old_json jsonb := to_jsonb(OLD);
  new_json jsonb := to_jsonb(NEW);
  merged jsonb := COALESCE(NEW.last_updated_fields, '{}'::jsonb);
  now_json jsonb := to_jsonb(now());
  key text;
BEGIN
  FOR key IN SELECT jsonb_object_keys(new_json) LOOP
    IF key = ANY(skip_cols) THEN
      CONTINUE;
    END IF;
    IF (old_json -> key) IS DISTINCT FROM (new_json -> key) THEN
      merged := jsonb_set(merged, ARRAY[key], now_json);
    END IF;
  END LOOP;

  NEW.last_updated_fields := merged;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.track_last_updated_fields() IS
  'BEFORE UPDATE trigger: merges {changed_column: now()} into NEW.last_updated_fields for every column not in the trigger''s skip-list (id/created_at/updated_at/last_updated_fields always skipped, plus each table''s own TG_ARGV list).';

-- speakers (profiles)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_updated_fields jsonb;

COMMENT ON COLUMN public.profiles.last_updated_fields IS
  'Per-field last-edited timestamps, e.g. {"bio": "2026-09-15T00:00:00Z"}. NULL for rows/fields never touched since this shipped (BLD-2462) — no backfilled history.';

CREATE OR REPLACE TRIGGER track_profiles_last_updated_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.track_last_updated_fields(
    'supabase_user_id', 'dynamic_user_id', 'merged_by', 'stripe_customer_id',
    'legacy_reserved_profile_id', 'ai_updated_at', 'x_follower_count'
  );

-- podcasts
ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS last_updated_fields jsonb;

COMMENT ON COLUMN public.podcasts.last_updated_fields IS
  'Per-field last-edited timestamps, e.g. {"hero_title": "2026-09-15T00:00:00Z"}. NULL for rows/fields never touched since this shipped (BLD-2462) — no backfilled history.';

CREATE OR REPLACE TRIGGER track_podcasts_last_updated_fields
  BEFORE UPDATE ON public.podcasts
  FOR EACH ROW
  EXECUTE FUNCTION public.track_last_updated_fields(
    'total_episodes_count', 'itunes_id', 'spotify_rank', 'featured_index',
    'source', 'feed_last_updated_time', 'link', 'last_http_status', 'is_dead',
    'content_type', 'feed_url', 'original_feed_url', 'newest_episode_pub_at',
    'oldest_episode_pub_at', 'pi_popularity_score', 'pi_priority_score',
    'pi_update_frequency', 'pi_chash', 'episode_auto_process',
    'last_episodes_synced_at', 'episode_watch', 'podchaser_id',
    'youtube_channel_id'
  );

-- nominations (podcast_nomination_metadata)
ALTER TABLE public.podcast_nomination_metadata
  ADD COLUMN IF NOT EXISTS last_updated_fields jsonb;

COMMENT ON COLUMN public.podcast_nomination_metadata.last_updated_fields IS
  'Per-field last-edited timestamps, e.g. {"why_this_matters": "2026-09-15T00:00:00Z"}. NULL for rows/fields never touched since this shipped (BLD-2462) — no backfilled history.';

CREATE OR REPLACE TRIGGER track_podcast_nomination_metadata_last_updated_fields
  BEFORE UPDATE ON public.podcast_nomination_metadata
  FOR EACH ROW
  EXECUTE FUNCTION public.track_last_updated_fields(
    'podcast_id', 'nominee_profile_id', 'x_handle', 'page_views_count'
  );
