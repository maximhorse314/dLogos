-- Re-ship the get_nomination_signer_stats fix from 20260916120002 as its own
-- migration.
--
-- 20260916120002 already applied to staging (an earlier deploy) BEFORE its
-- referrer_code fix was written. Editing that file's body afterwards had no
-- effect on the live DB: `supabase db push` tracks applied migrations by
-- filename/version in supabase_migrations.schema_migrations, not by content
-- hash, so a version already recorded as applied is skipped even when its
-- file changes underneath it (confirmed via the 2026-09-17T13:58Z staging
-- deploy log, which applied only 20260917120000_get_nomination_page_
-- beneficiary.sql -- 20260916120002 never ran). The live function kept
-- referencing the nonexistent nomination_shares.invite_code column, so every
-- already-signed caller of get_nomination_page_viewer still hit 42703. A
-- migration file must never be edited once applied; ship the fix as a new
-- one instead. Body is otherwise verbatim from 20260916120002.

CREATE OR REPLACE FUNCTION get_nomination_signer_stats(
  p_podcast_id UUID,
  p_x_handle TEXT DEFAULT NULL,
  p_email VARCHAR(255) DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL
)
RETURNS TABLE (
  signature_id UUID,
  signature_number INTEGER,
  total_signatures INTEGER,
  signatures_since_you INTEGER,
  invite_code VARCHAR(10),
  share_views INTEGER,
  signed_at TIMESTAMPTZ,
  next_milestone INTEGER,
  signatures_to_milestone INTEGER
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_signature RECORD;
  v_total INTEGER;
  v_since_you INTEGER;
  v_share_views INTEGER;
  v_next_milestone INTEGER;
  v_milestones INTEGER[] := ARRAY[100, 250, 500, 1000, 2500, 5000, 10000];
BEGIN
  SELECT * INTO v_signature
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.email = p_email
    AND (
      (p_nominee_profile_id IS NOT NULL AND ns.nominee_profile_id = p_nominee_profile_id)
      OR (p_nominee_profile_id IS NULL AND p_x_handle IS NOT NULL AND ns.x_handle = p_x_handle)
    )
  ORDER BY ns.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_total
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND (
      (p_nominee_profile_id IS NOT NULL AND ns.nominee_profile_id = p_nominee_profile_id)
      OR (p_nominee_profile_id IS NULL AND p_x_handle IS NOT NULL AND ns.x_handle = p_x_handle)
    );

  SELECT COUNT(*) INTO v_since_you
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.created_at > v_signature.created_at
    AND (
      (p_nominee_profile_id IS NOT NULL AND ns.nominee_profile_id = p_nominee_profile_id)
      OR (p_nominee_profile_id IS NULL AND p_x_handle IS NOT NULL AND ns.x_handle = p_x_handle)
    );

  -- "Share views" is really a referral count: how many OTHER signatures named this
  -- signer's invite_code as their referrer_code. invite_code is globally UNIQUE
  -- (20260116000001), so no podcast/nominee scoping is needed here.
  SELECT COUNT(*) INTO v_share_views
  FROM public.nomination_signatures ns
  WHERE ns.referrer_code = v_signature.invite_code;

  SELECT m INTO v_next_milestone
  FROM unnest(v_milestones) m
  WHERE m > v_total
  ORDER BY m ASC
  LIMIT 1;

  RETURN QUERY SELECT
    v_signature.id,
    v_signature.signature_number,
    v_total,
    v_since_you,
    v_signature.invite_code,
    COALESCE(v_share_views, 0),
    v_signature.created_at,
    v_next_milestone,
    CASE WHEN v_next_milestone IS NULL THEN NULL
         ELSE v_next_milestone - v_total END;
END;
$$;

GRANT EXECUTE ON FUNCTION get_nomination_signer_stats(UUID, TEXT, VARCHAR, UUID)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nomination_signer_stats(UUID, TEXT, VARCHAR, UUID) IS
'A signer''s own signature number, invite code, share views and milestone
progress. Prefer p_nominee_profile_id: it is the nominee identity and it works
for an X-less nominee, which p_x_handle cannot. Fixed the referrer_code join
here (20260917130000) because 20260916120002''s in-place edit never reached
staging -- its version was already recorded as applied.';
