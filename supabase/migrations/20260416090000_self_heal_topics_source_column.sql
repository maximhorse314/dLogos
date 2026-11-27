-- Self-heal migration: 20260401000001_add_topic_recommendations_cache and
-- 20260401000003_ai_topic_first_voter_claims_creator are recorded as applied
-- on prod, but the actual DDL never landed:
--   * topics.source column missing → get_topics_with_stats RPC errors with
--     "column t.source does not exist" on every call (so every topics list
--     returns empty), and the recommendations API can't INSERT new AI topics.
--   * ai_topic_first_voter_claims_creator trigger missing → first-voter
--     "claim" never fires.
-- All statements use IF NOT EXISTS / DROP TRIGGER IF EXISTS guards so this
-- is safe to re-run on any environment that already has the bits.

-- 1. Add the missing column (no-op where it already exists)
ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'user';

-- The original migration declared `CHECK (source IN ('user','ai'))` inline
-- with the ADD COLUMN. ADD COLUMN IF NOT EXISTS skips the constraint when
-- the column already exists, so add it as a separate named constraint with
-- its own existence guard.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'topics_source_check'
      AND conrelid = 'public.topics'::regclass
  ) THEN
    ALTER TABLE public.topics
      ADD CONSTRAINT topics_source_check CHECK (source IN ('user', 'ai'));
  END IF;
END $$;

COMMENT ON COLUMN public.topics.source IS
  'Origin of the topic: user-created or ai-seeded. First upvoter of an ai topic becomes its champion.';

-- 2. Index for filtering by source
CREATE INDEX IF NOT EXISTS idx_topics_source ON public.topics (source);

-- 3. Install the missing trigger (function already exists on prod, just the
--    trigger binding was lost). Drop-and-recreate so this is idempotent.
DROP TRIGGER IF EXISTS ai_topic_first_voter_claims_creator ON public.topic_votes;
CREATE TRIGGER ai_topic_first_voter_claims_creator
  AFTER INSERT ON public.topic_votes
  FOR EACH ROW
  EXECUTE FUNCTION claim_ai_topic_on_first_vote();
