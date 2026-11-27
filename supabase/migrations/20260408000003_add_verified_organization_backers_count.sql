-- ============================================================================
-- Materialize distinct backer count on verified_organizations so the pledge UI
-- can render "N backers" without recomputing from the transaction ledger on
-- every org list fetch. Mirrors the total_raised_cents pattern.
-- ============================================================================

ALTER TABLE public.verified_organizations
  ADD COLUMN IF NOT EXISTS total_backers_count INTEGER NOT NULL DEFAULT 0;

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
    total_backers_count = COALESCE(ledger.total_backers_count, 0),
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
      )::bigint AS total_raised_cents,
      COUNT(DISTINCT CASE
        WHEN transactions.status = 'succeeded'
         AND transactions.transaction_type IN ('send_now_charge', 'send_later_charge')
        THEN pledges.backer_id
        ELSE NULL
      END)::integer AS total_backers_count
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
    total_backers_count = 0,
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

-- Backfill existing rows so total_backers_count matches the current ledger
SELECT public.refresh_verified_organization_totals();
