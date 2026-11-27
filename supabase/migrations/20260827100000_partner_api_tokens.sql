-- Partner API tokens: per-consumer bearer tokens for the partner episode API,
-- minted and revoked from the admin dashboard (API Tokens tab).
--
-- Only a sha256 HASH of the token is stored - the plaintext is shown exactly
-- once at creation and never persisted, so a read of this table cannot mint a
-- working credential. `token_prefix` (the first few characters) exists purely
-- so an admin can tell tokens apart in the list.
--
-- `partner_api_requests` is the usage ledger: one row per processing request a
-- token successfully enqueued. It exists for attribution AND to enforce
-- `daily_request_cap` - each processing request triggers paid transcription +
-- LLM work in the episode worker, so an uncapped token is an open wallet.

CREATE TABLE public.partner_api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  token_prefix text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT ARRAY['episodes:process'],
  daily_request_cap integer NOT NULL DEFAULT 25 CHECK (daily_request_cap > 0),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);

CREATE TABLE public.partner_api_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id uuid NOT NULL REFERENCES public.partner_api_tokens(id) ON DELETE CASCADE,
  episode_id uuid REFERENCES public.episodes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX partner_api_requests_token_window_idx
  ON public.partner_api_requests (token_id, created_at);

-- Service-role only, same convention as other sensitive/ops tables
-- (see 20260729170000_lock_down_app_configs.sql): the project carries a blanket
-- default-privileges GRANT to anon/authenticated, so the REVOKE is required.
REVOKE ALL ON public.partner_api_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.partner_api_tokens TO service_role;
REVOKE ALL ON public.partner_api_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.partner_api_requests TO service_role;
