-- BLD-2138: Nomination boosts (Stripe Checkout)
-- Lets supporters pay to amplify a nomination on external platforms.
-- One row per Stripe Checkout session; status tracks the payment lifecycle.

CREATE TABLE IF NOT EXISTS public.nomination_boosts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  email TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 100 AND amount_cents <= 100000),
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'refunded')),
  stripe_checkout_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ,
  CONSTRAINT nomination_boosts_x_handle_canonical
    CHECK (x_handle ~ '^@[a-z0-9_]+$')
);

CREATE INDEX IF NOT EXISTS idx_nomination_boosts_podcast_handle_status
  ON public.nomination_boosts (podcast_id, x_handle, status);

CREATE INDEX IF NOT EXISTS idx_nomination_boosts_session
  ON public.nomination_boosts (stripe_checkout_session_id)
  WHERE stripe_checkout_session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_nomination_boosts_profile
  ON public.nomination_boosts (profile_id)
  WHERE profile_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.touch_nomination_boosts_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_nomination_boosts_touch ON public.nomination_boosts;
CREATE TRIGGER trg_nomination_boosts_touch
BEFORE UPDATE ON public.nomination_boosts
FOR EACH ROW EXECUTE FUNCTION public.touch_nomination_boosts_updated_at();

ALTER TABLE public.nomination_boosts ENABLE ROW LEVEL SECURITY;

-- Service role manages writes and reads via the API layer.
CREATE POLICY nomination_boosts_service_role_all
ON public.nomination_boosts
FOR ALL
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

-- Aggregated summary for a given (podcast, x_handle) — public read via RPC.
-- Returns paid boost count and total cents. Defensive normalization for
-- x_handle to match storage convention (@-prefixed lowercase).
CREATE OR REPLACE FUNCTION public.get_nomination_boost_summary(
  p_podcast_id UUID,
  p_x_handle TEXT
)
RETURNS TABLE (
  boost_count BIGINT,
  total_amount_cents BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COUNT(*)::BIGINT AS boost_count,
    COALESCE(SUM(amount_cents), 0)::BIGINT AS total_amount_cents
  FROM nomination_boosts
  WHERE podcast_id = p_podcast_id
    AND x_handle = '@' || lower(regexp_replace(COALESCE(p_x_handle, ''), '^@', ''))
    AND status = 'paid';
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_boost_summary(UUID, TEXT) TO anon, authenticated;
