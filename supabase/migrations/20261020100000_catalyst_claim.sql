-- Catalyst claim (docs/architecture/catalyst-claim.md).
--
-- A catalyst row becomes an INVITE when ops attach the person's own post to it
-- (invited_at + the post) and give it a rally code. The person CLAIMS it by signing
-- in with X; ops can also mark it claimed by hand. A claim sets `supported`, which is
-- what "Championed by" reads. No new tables: votes already carry `referrer_code`
-- (indexed by idx_nomination_signatures_referrer_code), so "people brought" is a
-- count of signatures whose referrer_code is the row's ref_code.

BEGIN;

ALTER TABLE public.nomination_catalysts
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS claim_source TEXT,
  ADD COLUMN IF NOT EXISTS ref_code TEXT,
  ADD COLUMN IF NOT EXISTS support_quote TEXT,
  ADD COLUMN IF NOT EXISTS support_posted_at TIMESTAMPTZ;

ALTER TABLE public.nomination_catalysts
  DROP CONSTRAINT IF EXISTS nomination_catalysts_claim_source_check,
  DROP CONSTRAINT IF EXISTS nomination_catalysts_claim_pair_check,
  DROP CONSTRAINT IF EXISTS nomination_catalysts_claim_supported_check,
  DROP CONSTRAINT IF EXISTS nomination_catalysts_ref_code_check,
  DROP CONSTRAINT IF EXISTS nomination_catalysts_support_quote_check;

ALTER TABLE public.nomination_catalysts
  ADD CONSTRAINT nomination_catalysts_claim_source_check
    CHECK (claim_source IS NULL OR claim_source IN ('x', 'admin')),
  -- claimed_at and claim_source are set and cleared together.
  ADD CONSTRAINT nomination_catalysts_claim_pair_check
    CHECK ((claimed_at IS NULL) = (claim_source IS NULL)),
  -- A claimed catalyst is a champion: "Championed by" reads `supported`.
  ADD CONSTRAINT nomination_catalysts_claim_supported_check
    CHECK (claimed_at IS NULL OR supported),
  -- The vote API takes a referrer_code of at most 10 letters and digits; ours are
  -- 8 lowercase, which never equals a signature invite code (6 uppercase hex).
  ADD CONSTRAINT nomination_catalysts_ref_code_check
    CHECK (ref_code IS NULL OR ref_code ~ '^[a-z0-9]{8}$'),
  ADD CONSTRAINT nomination_catalysts_support_quote_check
    CHECK (support_quote IS NULL OR char_length(support_quote) <= 1000);

CREATE UNIQUE INDEX IF NOT EXISTS nomination_catalysts_ref_code_unique
  ON public.nomination_catalysts (ref_code)
  WHERE ref_code IS NOT NULL;

-- The catalyst page reads every row of one person.
CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_catalyst_profile
  ON public.nomination_catalysts (catalyst_profile_id)
  WHERE catalyst_profile_id IS NOT NULL;

COMMENT ON COLUMN public.nomination_catalysts.invited_at IS
  'When ops invited this person to claim the nomination. Only invited rows can be claimed, and only they get a public catalyst page before a claim.';
COMMENT ON COLUMN public.nomination_catalysts.claimed_at IS
  'When the catalyst claimed it (Sign in with X) or ops marked it claimed. Set together with claim_source; implies supported.';
COMMENT ON COLUMN public.nomination_catalysts.claim_source IS
  'x = the person verified with X; admin = ops marked it after the person confirmed elsewhere.';
COMMENT ON COLUMN public.nomination_catalysts.ref_code IS
  'Rally code: votes through this catalyst''s links store it as nomination_signatures.referrer_code.';
COMMENT ON COLUMN public.nomination_catalysts.support_quote IS
  'Snapshot of the post where the person asked for this conversation (support_proof_url is its link).';
COMMENT ON COLUMN public.nomination_catalysts.support_posted_at IS
  'When that post was published.';

COMMIT;
