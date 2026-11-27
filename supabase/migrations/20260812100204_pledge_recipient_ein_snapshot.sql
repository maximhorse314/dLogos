-- ============================================================================
-- Pledging P2: the pledge row snapshots the recipient's EIN, not just its name.
--
-- podcast_pledges has carried recipient_organization_name_snapshot since
-- 20260407000002 and no EIN alongside it. That was survivable while the FAN
-- picked the charity and the pledge was a payment. It is not survivable under
-- D4/D3: the consent sentence names the beneficiary by LEGAL NAME AND EIN, and
-- the EIN is what identifies the organization in the recipient-of-record chain
-- when a remittance is reconciled. A name is not an identifier -- two
-- organizations share one, and a rename or a correction to
-- verified_organizations would otherwise rewrite what a backer agreed to,
-- because the only durable link back would be a live join.
--
-- FOUND BY READING THE OTHER TRACK'S WORKING TREE, not by the plan: the P2
-- server track already selects and writes recipient_organization_ein_snapshot
-- (lib/pledging/service.ts DEDUPE_COLUMNS and the draft write). Supabase select
-- strings are opaque to TypeScript and to every mocked test, so the missing
-- column would have surfaced as a 42703 on the first real request and nowhere
-- earlier. The shared contract for this phase listed the column on
-- nomination_beneficiaries but not on podcast_pledges; this closes that gap on
-- the side that owns schema.
--
-- NO BACKFILL, deliberately. A snapshot that was never taken cannot be
-- reconstructed. Copying today's EIN off the live org would assert that those
-- backers saw it, which is exactly the kind of claim a snapshot column exists
-- to prevent. NULL means "not captured", and every write from now on captures
-- it.
-- ============================================================================

ALTER TABLE public.podcast_pledges
  ADD COLUMN IF NOT EXISTS recipient_organization_ein_snapshot TEXT;

COMMENT ON COLUMN public.podcast_pledges.recipient_organization_ein_snapshot IS
  'The recipient organization''s EIN as it read when the pledge was drafted, '
  'written from the server-side beneficiary resolver (D4) and never from client '
  'input. Pairs with recipient_organization_name_snapshot: the name is what the '
  'backer read, the EIN is what identifies the charity in the '
  'recipient-of-record chain. NULL on rows written before 20260812100204, which '
  'is honest -- no snapshot was taken and today''s value is not evidence of what '
  'was shown then.';
