-- Migration: allow anonymous nomination shares + expand platforms + sharers RPC
-- Makes nomination_shares.sharer_id nullable, adds anonymous identity columns,
-- swaps the unique constraint for an identity-coalescing expression index,
-- expands the platform CHECK, and adds get_campaign_sharers().

-- 1. Expand platform CHECK to include instagram + threads
ALTER TABLE public.nomination_shares
  DROP CONSTRAINT IF EXISTS nomination_shares_platform_check;
ALTER TABLE public.nomination_shares
  ADD CONSTRAINT nomination_shares_platform_check
  CHECK (platform IN ('x','facebook','whatsapp','telegram','text','native','copy_link','instagram','threads'));

-- 2. Allow anonymous sharers
ALTER TABLE public.nomination_shares
  ALTER COLUMN sharer_id DROP NOT NULL;
ALTER TABLE public.nomination_shares
  ADD COLUMN IF NOT EXISTS sharer_email TEXT,
  ADD COLUMN IF NOT EXISTS anon_id TEXT;

COMMENT ON COLUMN public.nomination_shares.sharer_email IS 'Email for anonymous/shallow-login sharers (nullable)';
COMMENT ON COLUMN public.nomination_shares.anon_id IS 'Stable client/PostHog distinct_id for fully anonymous sharers (nullable)';

-- 2b. Guarantee every row carries at least one identity component. RLS is
--     bypassed by the service role (the only writer), so this CHECK — not the
--     RLS policy — is what actually enforces the invariant at the DB level.
ALTER TABLE public.nomination_shares
  DROP CONSTRAINT IF EXISTS nomination_shares_identity_present;
ALTER TABLE public.nomination_shares
  ADD CONSTRAINT nomination_shares_identity_present
  CHECK (sharer_id IS NOT NULL OR sharer_email IS NOT NULL OR anon_id IS NOT NULL);

-- 3. Swap unique constraint for an identity-coalescing expression index.
--    One row per (nomination, identity, platform) whether authed or anonymous.
ALTER TABLE public.nomination_shares
  DROP CONSTRAINT IF EXISTS nomination_shares_podcast_id_x_handle_sharer_id_platform_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_nomination_shares_identity
  ON public.nomination_shares (
    podcast_id,
    lower(replace(x_handle, '@', '')),
    coalesce(sharer_id::text, lower(sharer_email), anon_id),
    platform
  );

-- 4. Service-role inserts: add an RLS policy permitting inserts that carry at
--    least one identity component. (Backend uses service role and bypasses RLS,
--    but this keeps the table coherent if ever hit with anon key.)
DROP POLICY IF EXISTS "Authenticated users can create nomination shares" ON public.nomination_shares;
CREATE POLICY "Anyone can create identified nomination shares"
  ON public.nomination_shares FOR INSERT
  WITH CHECK (
    sharer_id IS NOT NULL OR sharer_email IS NOT NULL OR anon_id IS NOT NULL
  );

-- 5. get_campaign_sharers: the distinct people who shared a campaign.
CREATE OR REPLACE FUNCTION get_campaign_sharers(
  p_podcast_id UUID,
  p_x_handle TEXT
)
RETURNS TABLE (
  sharer_id UUID,
  sharer_email TEXT,
  anon_id TEXT,
  display_name TEXT,
  platforms TEXT[],
  share_count BIGINT,
  first_shared_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    ns.sharer_id,
    ns.sharer_email,
    ns.anon_id,
    p.username AS display_name,
    array_agg(DISTINCT ns.platform) AS platforms,
    COUNT(*) AS share_count,
    MIN(ns.created_at) AS first_shared_at
  FROM public.nomination_shares ns
  LEFT JOIN public.profiles p ON p.id = ns.sharer_id
  WHERE ns.podcast_id = p_podcast_id
    AND lower(replace(ns.x_handle,'@','')) = lower(replace(p_x_handle,'@',''))
  GROUP BY ns.sharer_id, ns.sharer_email, ns.anon_id, p.username
  ORDER BY first_shared_at ASC;
$$;

COMMENT ON FUNCTION get_campaign_sharers IS 'Distinct people (authed or anonymous) who shared a given nomination campaign, with platforms used';
