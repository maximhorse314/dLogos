-- Catalyst research: link catalysts to profiles, record one research run per nomination,
-- and claim runs atomically under a daily cap.
-- Spec: docs/superpowers/specs/2026-09-28-catalyst-research-design.md §4.1.

BEGIN;

-- 1. The catalyst's own profile. Handle, photo, bio and followers live there.
ALTER TABLE public.nomination_catalysts
  ADD COLUMN IF NOT EXISTS catalyst_profile_id UUID
    REFERENCES public.profiles(id) ON DELETE SET NULL;

-- One person once per nomination.
CREATE UNIQUE INDEX IF NOT EXISTS nomination_catalysts_catalyst_profile_unique
  ON public.nomination_catalysts (podcast_id, nominee_profile_id, catalyst_profile_id)
  WHERE catalyst_profile_id IS NOT NULL;

COMMENT ON COLUMN public.nomination_catalysts.catalyst_profile_id IS
  'The catalyst''s profile. A catalyst is taggable when this profile has an x_handle.';

-- 2. One research record per nomination: the claim, the daily cap and the retry clock.
CREATE TABLE IF NOT EXISTS public.nomination_catalyst_research (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  nominee_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'failed', 'skipped')),
  found INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  rejections JSONB NOT NULL DEFAULT '[]'::jsonb,
  searches INTEGER,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  error TEXT,
  CONSTRAINT nomination_catalyst_research_pair_unique UNIQUE (podcast_id, nominee_profile_id)
);

CREATE INDEX IF NOT EXISTS idx_nomination_catalyst_research_started_at
  ON public.nomination_catalyst_research (started_at);

ALTER TABLE public.nomination_catalyst_research ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nomination_catalyst_research FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.nomination_catalyst_research TO service_role;

-- 3. Claim a research run. One global advisory lock makes the daily cap exact: without it
--    two concurrent claims could both read 49 and both start.
CREATE OR REPLACE FUNCTION public.claim_catalyst_research(
  p_podcast_id UUID,
  p_nominee_profile_id UUID,
  p_daily_cap INTEGER,
  p_stale_running_minutes INTEGER DEFAULT 15,
  p_retry_failed_hours INTEGER DEFAULT 6,
  p_retry_empty_days INTEGER DEFAULT 30
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_row public.nomination_catalyst_research%ROWTYPE;
  v_started_24h INTEGER;
  v_reclaimable BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('claim_catalyst_research'));

  SELECT * INTO v_row
    FROM public.nomination_catalyst_research
   WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_nominee_profile_id;

  IF FOUND THEN
    v_reclaimable := CASE v_row.status
      WHEN 'running' THEN v_row.started_at < now() - make_interval(mins => p_stale_running_minutes)
      WHEN 'failed'  THEN COALESCE(v_row.finished_at, v_row.started_at) < now() - make_interval(hours => p_retry_failed_hours)
      WHEN 'skipped' THEN COALESCE(v_row.finished_at, v_row.started_at) < now() - make_interval(hours => p_retry_failed_hours)
      WHEN 'done'    THEN v_row.found = 0
                          AND COALESCE(v_row.finished_at, v_row.started_at) < now() - make_interval(days => p_retry_empty_days)
      ELSE false
    END;
    IF NOT v_reclaimable THEN
      RETURN CASE v_row.status WHEN 'running' THEN 'running' WHEN 'done' THEN 'done' ELSE 'cooldown' END;
    END IF;
  END IF;

  SELECT count(*) INTO v_started_24h
    FROM public.nomination_catalyst_research
   WHERE started_at > now() - interval '24 hours';
  IF v_started_24h >= p_daily_cap THEN
    RETURN 'capped';
  END IF;

  INSERT INTO public.nomination_catalyst_research (podcast_id, nominee_profile_id, status, started_at)
  VALUES (p_podcast_id, p_nominee_profile_id, 'running', now())
  ON CONFLICT (podcast_id, nominee_profile_id) DO UPDATE
    SET status = 'running', started_at = now(), finished_at = NULL, found = 0, rejected = 0,
        rejections = '[]'::jsonb, searches = NULL, error = NULL;
  RETURN 'claimed';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_catalyst_research(UUID, UUID, INTEGER, INTEGER, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_catalyst_research(UUID, UUID, INTEGER, INTEGER, INTEGER, INTEGER)
  TO service_role;

-- 4. Profile merges and claims move the new references too. Recreated from
--    20260610100012 with three additions, each placed BEFORE the move that could collide
--    with a unique index and abort the merge.
CREATE OR REPLACE FUNCTION public.reparent_nominee_content(
  p_from_profile_id UUID,
  p_to_profile_id   UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
  IF p_from_profile_id IS NULL OR p_to_profile_id IS NULL OR p_from_profile_id = p_to_profile_id THEN
    RAISE EXCEPTION 'reparent_nominee_content: distinct non-null profile ids required';
  END IF;

  -- Primary source-of-truth table
  UPDATE public.nomination_signatures        SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;

  -- NEW: a catalyst linked under both nominees would violate the per-person unique index
  -- once the nominee rows move; keep the target's row.
  DELETE FROM public.nomination_catalysts f
   WHERE f.nominee_profile_id = p_from_profile_id
     AND f.catalyst_profile_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.nomination_catalysts t
                  WHERE t.nominee_profile_id = p_to_profile_id
                    AND t.podcast_id = f.podcast_id
                    AND t.catalyst_profile_id = f.catalyst_profile_id);

  -- 7 nomination-content children (ON DELETE RESTRICT FKs added in 100010)
  UPDATE public.nomination_videos            SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_catalysts         SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_updates           SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_nomination_metadata  SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_embedded_media       SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.nomination_shares            SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;
  UPDATE public.podcast_nomination_research  SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;

  -- NEW: the research record follows the nominee; the target's record wins.
  DELETE FROM public.nomination_catalyst_research f
   WHERE f.nominee_profile_id = p_from_profile_id
     AND EXISTS (SELECT 1 FROM public.nomination_catalyst_research t
                  WHERE t.nominee_profile_id = p_to_profile_id AND t.podcast_id = f.podcast_id);
  UPDATE public.nomination_catalyst_research SET nominee_profile_id = p_to_profile_id WHERE nominee_profile_id = p_from_profile_id;

  -- NEW: a catalyst link follows the person too; drop the moving link where the target
  -- person is already a catalyst on the same nomination.
  DELETE FROM public.nomination_catalysts f
   WHERE f.catalyst_profile_id = p_from_profile_id
     AND EXISTS (SELECT 1 FROM public.nomination_catalysts t
                  WHERE t.catalyst_profile_id = p_to_profile_id
                    AND t.podcast_id = f.podcast_id
                    AND t.nominee_profile_id = f.nominee_profile_id);
  UPDATE public.nomination_catalysts SET catalyst_profile_id = p_to_profile_id WHERE catalyst_profile_id = p_from_profile_id;

  -- topics, pledges and boosts follow the person too
  -- (SET NULL FKs, but orphaning them would lose attribution)
  UPDATE public.topics            SET speaker_profile_id  = p_to_profile_id WHERE speaker_profile_id  = p_from_profile_id;
  UPDATE public.podcast_pledges   SET nominee_profile_id  = p_to_profile_id WHERE nominee_profile_id  = p_from_profile_id;
  UPDATE public.nomination_boosts SET nominee_profile_id  = p_to_profile_id WHERE nominee_profile_id  = p_from_profile_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reparent_nominee_content(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.reparent_nominee_content(UUID, UUID) TO service_role;

COMMIT;
