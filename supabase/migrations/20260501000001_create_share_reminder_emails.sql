-- BLD-1556: Share reminder email tracking table
-- Tracks which 48hr share reminder emails have been sent to prevent duplicates.
-- Polymorphic: covers both nomination_signatures and campaign_signatures.

CREATE TABLE IF NOT EXISTS public.share_reminder_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signature_id UUID NOT NULL,
  signature_type TEXT NOT NULL CHECK (signature_type IN ('nomination', 'campaign')),
  email TEXT NOT NULL,
  status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'suppressed')),
  suppression_reason TEXT,
  resend_email_id TEXT, -- Resend API response ID for tracking
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- One reminder per signature, ever
CREATE UNIQUE INDEX idx_share_reminder_unique
ON public.share_reminder_emails (signature_id, signature_type);

CREATE INDEX idx_share_reminder_created_at
ON public.share_reminder_emails (created_at DESC);

CREATE INDEX idx_share_reminder_status
ON public.share_reminder_emails (status);

-- RLS: service_role only (edge functions write, admin reads)
ALTER TABLE public.share_reminder_emails ENABLE ROW LEVEL SECURITY;

-- Admin read via service_role client, no public access
CREATE POLICY share_reminder_emails_service_role_all
ON public.share_reminder_emails
FOR ALL
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');
