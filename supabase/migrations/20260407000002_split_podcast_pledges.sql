-- ============================================================================
-- Split podcast pledges: organizations, ledger, and later-charge support
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;

CREATE TABLE IF NOT EXISTS public.verified_organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    website_url TEXT NOT NULL,
    display_description TEXT NOT NULL,
    cause_category TEXT,
    ein TEXT,
    is_501c3_verified BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    total_raised_cents BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.verified_organizations (
    id,
    name,
    website_url,
    display_description,
    cause_category,
    ein,
    is_501c3_verified,
    is_active
) VALUES
    ('00000000-0000-4000-8000-000000000101', 'National Alliance on Mental Illness', 'https://www.nami.org', 'Mental health education, advocacy, and community care.', 'Mental health', '43-1201653', true, true),
    ('00000000-0000-4000-8000-000000000102', 'DonorsChoose', 'https://www.donorschoose.org', 'Direct classroom funding for teachers and students.', 'Education', '13-4129457', true, true),
    ('00000000-0000-4000-8000-000000000103', 'Girls Who Code', 'https://girlswhocode.com', 'Closing the gender gap in technology.', 'STEM access', '46-3130243', true, true),
    ('00000000-0000-4000-8000-000000000104', 'Equal Justice Initiative', 'https://eji.org', 'Legal defense and justice reform.', 'Justice', '63-1135091', true, true)
ON CONFLICT (name) DO NOTHING;

ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_status_check;

ALTER TABLE public.podcast_pledges
  ADD COLUMN IF NOT EXISTS total_amount_cents INTEGER,
  ADD COLUMN IF NOT EXISTS send_now_amount_cents INTEGER,
  ADD COLUMN IF NOT EXISTS send_later_amount_cents INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS split_now_percent INTEGER,
  ADD COLUMN IF NOT EXISTS split_later_percent INTEGER,
  ADD COLUMN IF NOT EXISTS fee_cents INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS recipient_organization_id UUID REFERENCES public.verified_organizations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recipient_organization_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS conditional_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS release_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS release_verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS episode_url TEXT,
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_payment_method_id TEXT,
  ADD COLUMN IF NOT EXISTS immediate_payment_intent_id TEXT,
  ADD COLUMN IF NOT EXISTS conditional_payment_intent_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_setup_intent_id TEXT,
  ADD COLUMN IF NOT EXISTS consent_text_version TEXT,
  ADD COLUMN IF NOT EXISTS consent_text_hash TEXT,
  ADD COLUMN IF NOT EXISTS consent_text_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS consent_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consent_ip TEXT,
  ADD COLUMN IF NOT EXISTS consent_user_agent TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS latest_error_message TEXT,
  ADD COLUMN IF NOT EXISTS podcast_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS podcast_slug_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS guest_name_snapshot TEXT;

UPDATE public.podcast_pledges
SET
    total_amount_cents = COALESCE(total_amount_cents, amount_cents),
    send_now_amount_cents = COALESCE(send_now_amount_cents, amount_cents),
    send_later_amount_cents = COALESCE(send_later_amount_cents, 0),
    split_now_percent = COALESCE(split_now_percent, 100),
    split_later_percent = COALESCE(split_later_percent, 0),
    fee_cents = CASE
        WHEN COALESCE(fee_cents, 0) > 0 THEN fee_cents
        ELSE GREATEST(50, ROUND(COALESCE(amount_cents, 0) * 0.05))
    END,
    conditional_status = COALESCE(NULLIF(conditional_status, ''), 'none'),
    expires_at = COALESCE(expires_at, created_at + INTERVAL '180 days')
WHERE total_amount_cents IS NULL
   OR send_now_amount_cents IS NULL
   OR split_now_percent IS NULL
   OR expires_at IS NULL;

UPDATE public.podcast_pledges pp
SET
    podcast_name_snapshot = COALESCE(pp.podcast_name_snapshot, p.name),
    podcast_slug_snapshot = COALESCE(pp.podcast_slug_snapshot, p.slug)
FROM public.podcasts p
WHERE p.id = pp.podcast_id
  AND (pp.podcast_name_snapshot IS NULL OR pp.podcast_slug_snapshot IS NULL);

ALTER TABLE public.podcast_pledges
  ALTER COLUMN total_amount_cents SET NOT NULL,
  ALTER COLUMN send_now_amount_cents SET NOT NULL,
  ALTER COLUMN split_now_percent SET NOT NULL,
  ALTER COLUMN split_later_percent SET NOT NULL,
  ALTER COLUMN expires_at SET NOT NULL;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_status_check
  CHECK (status IN ('pending', 'confirmed', 'failed', 'expired', 'canceled', 'refunded'));

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_conditional_status_check
  CHECK (conditional_status IN ('none', 'active', 'scheduled_for_charge', 'charged', 'failed', 'expired', 'canceled', 'refunded'));

CREATE TABLE IF NOT EXISTS public.organization_suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submitted_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    podcast_id UUID REFERENCES public.podcasts(id) ON DELETE SET NULL,
    x_handle TEXT,
    organization_name TEXT NOT NULL,
    website_url TEXT NOT NULL,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'approved', 'rejected')),
    slack_notified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.podcast_pledge_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pledge_id UUID NOT NULL REFERENCES public.podcast_pledges(id) ON DELETE CASCADE,
    transaction_type TEXT NOT NULL
      CHECK (transaction_type IN ('send_now_charge', 'send_later_charge', 'refund')),
    amount_cents INTEGER NOT NULL,
    status TEXT NOT NULL
      CHECK (status IN ('pending', 'succeeded', 'failed')),
    stripe_payment_intent_id TEXT,
    stripe_refund_id TEXT,
    failure_code TEXT,
    failure_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.podcast_pledge_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pledge_id UUID NOT NULL REFERENCES public.podcast_pledges(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    description TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    actor_type TEXT,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verified_organizations_active
  ON public.verified_organizations(is_active);

CREATE INDEX IF NOT EXISTS idx_podcast_pledges_conditional_status
  ON public.podcast_pledges(conditional_status);

CREATE INDEX IF NOT EXISTS idx_podcast_pledges_release_verified_at
  ON public.podcast_pledges(release_verified_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_podcast_pledge_transactions_payment_intent
  ON public.podcast_pledge_transactions(stripe_payment_intent_id)
  WHERE stripe_payment_intent_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_podcast_pledge_transactions_refund
  ON public.podcast_pledge_transactions(stripe_refund_id)
  WHERE stripe_refund_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_podcast_pledge_transactions_pledge_id
  ON public.podcast_pledge_transactions(pledge_id);

CREATE INDEX IF NOT EXISTS idx_podcast_pledge_events_pledge_id
  ON public.podcast_pledge_events(pledge_id);

GRANT SELECT ON public.verified_organizations TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.organization_suggestions TO authenticated, service_role;
GRANT SELECT ON public.podcast_pledge_transactions TO authenticated, service_role;
GRANT SELECT ON public.podcast_pledge_events TO authenticated, service_role;
