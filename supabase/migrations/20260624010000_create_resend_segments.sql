-- supabase/migrations/20260624010000_create_resend_segments.sql
-- Local cache mapping a stable dLogos segment key -> the Resend segment UUID.
-- Service-role only (written by the server-side Resend sync; never client-reachable).

CREATE TABLE IF NOT EXISTS public.resend_segments (
  key               text PRIMARY KEY,
  name              text NOT NULL,
  resend_segment_id text NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.resend_segments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.resend_segments FROM public, anon, authenticated;
GRANT ALL ON public.resend_segments TO service_role;

COMMENT ON TABLE public.resend_segments IS
  'Cache of dLogos segment key -> Resend segment id (rebuildable; our DB/registry is the source of truth).';
