-- ============================================================================
-- Harden split podcast pledges: RLS, admin role, and consent snapshot fields
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

UPDATE public.profiles
SET is_admin = true
WHERE COALESCE(is_admin, false) = false
  AND email IS NOT NULL
  AND lower(email) LIKE '%@dlogos.xyz';

ALTER TABLE public.podcast_pledges
  ADD COLUMN IF NOT EXISTS consent_render_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS conditional_charge_attempt_count INTEGER NOT NULL DEFAULT 0;

REVOKE ALL ON TABLE public.podcast_pledges FROM anon, authenticated;
REVOKE ALL ON TABLE public.organization_suggestions FROM anon, authenticated;
REVOKE ALL ON TABLE public.podcast_pledge_transactions FROM anon, authenticated;
REVOKE ALL ON TABLE public.podcast_pledge_events FROM anon, authenticated;
REVOKE ALL ON TABLE public.verified_organizations FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.podcast_pledges TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.organization_suggestions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.podcast_pledge_transactions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.podcast_pledge_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.verified_organizations TO service_role;

ALTER TABLE public.podcast_pledges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.podcast_pledge_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.podcast_pledge_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verified_organizations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS podcast_pledges_owner_read ON public.podcast_pledges;
DROP POLICY IF EXISTS organization_suggestions_owner_read ON public.organization_suggestions;
DROP POLICY IF EXISTS podcast_pledge_transactions_owner_read ON public.podcast_pledge_transactions;
DROP POLICY IF EXISTS podcast_pledge_events_owner_read ON public.podcast_pledge_events;
DROP POLICY IF EXISTS verified_organizations_public_read ON public.verified_organizations;

CREATE OR REPLACE FUNCTION public.refresh_verified_organization_totals(p_organization_ids UUID[] DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.verified_organizations AS organizations
  SET
    total_raised_cents = COALESCE(ledger.total_raised_cents, 0),
    updated_at = NOW()
  FROM (
    SELECT
      pledges.recipient_organization_id AS organization_id,
      SUM(
        CASE
          WHEN transactions.status <> 'succeeded' THEN 0
          WHEN transactions.transaction_type = 'refund' THEN -transactions.amount_cents
          ELSE transactions.amount_cents
        END
      )::bigint AS total_raised_cents
    FROM public.podcast_pledges AS pledges
    LEFT JOIN public.podcast_pledge_transactions AS transactions
      ON transactions.pledge_id = pledges.id
    WHERE pledges.recipient_organization_id IS NOT NULL
      AND (p_organization_ids IS NULL OR pledges.recipient_organization_id = ANY(p_organization_ids))
    GROUP BY pledges.recipient_organization_id
  ) AS ledger
  WHERE organizations.id = ledger.organization_id
    AND (p_organization_ids IS NULL OR organizations.id = ANY(p_organization_ids));

  UPDATE public.verified_organizations AS organizations
  SET
    total_raised_cents = 0,
    updated_at = NOW()
  WHERE (p_organization_ids IS NULL OR organizations.id = ANY(p_organization_ids))
    AND NOT EXISTS (
      SELECT 1
      FROM public.podcast_pledges AS pledges
      WHERE pledges.recipient_organization_id = organizations.id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_verified_organization_totals(UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_verified_organization_totals(UUID[]) TO service_role;

CREATE OR REPLACE FUNCTION public.get_recent_pledge_totals()
RETURNS TABLE(total_fans BIGINT, total_amount_cents BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COUNT(DISTINCT backer_id)::bigint AS total_fans,
    COALESCE(SUM(total_amount_cents), 0)::bigint AS total_amount_cents
  FROM public.podcast_pledges
  WHERE status = 'confirmed';
$$;

REVOKE ALL ON FUNCTION public.get_recent_pledge_totals() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_recent_pledge_totals() TO service_role;

CREATE OR REPLACE FUNCTION public.get_public_podcast_pledge_stats(
  p_podcast_id UUID,
  p_x_handle TEXT DEFAULT NULL
)
RETURNS TABLE(total_amount_cents BIGINT, pledge_count BIGINT, unique_backers BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(SUM(total_amount_cents), 0)::bigint AS total_amount_cents,
    COUNT(*)::bigint AS pledge_count,
    COUNT(DISTINCT backer_id)::bigint AS unique_backers
  FROM public.podcast_pledges
  WHERE podcast_id = p_podcast_id
    AND status = 'confirmed'
    AND (p_x_handle IS NULL OR x_handle = p_x_handle);
$$;

REVOKE ALL ON FUNCTION public.get_public_podcast_pledge_stats(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_podcast_pledge_stats(UUID, TEXT) TO service_role;
