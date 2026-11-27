-- ============================================================================
-- Pledging P2: the consent artifact becomes an append-only record with one
-- pointer, instead of a single slot the next draft overwrites.
--
--   S11 recordPledgeConsent is a single-slot .update() on podcast_pledges --
--       calling it twice destroys the prior consent artifact. A renewal or a
--       re-affirmation therefore erases the evidence of what the backer agreed
--       to the first time, which is exactly the artifact counsel relies on.
--   S20 the draft-update branch rewrites consent text/hash/amounts and (before
--       P0) never cleared consent_confirmed_at, so an affirmed-then-redrafted
--       pledge passed a non-null check against terms never agreed to.
--
-- The shape that fixes both: affirmed consents are INSERTED here, never
-- updated, and podcast_pledges.current_consent_id is the ONLY pointer to the
-- operative one. Supersession is expressed by the pointer moving, so every
-- superseded consent survives verbatim. A material redraft NULLs the pointer
-- (alongside P0's consent_confirmed_at clearing), and P4's charge claim will
-- require it non-null.
--
-- THAT LAST SENTENCE ONLY BUYS ANYTHING BECAUSE THE POINTER IS COMPOSITE. A
-- non-null pointer means "terms THIS person affirmed" solely because the FK in
-- section 3 spans (current_consent_id, id) -> (id, pledge_id). Under the
-- single-column FK this migration first shipped with, pledge A could point at
-- pledge B's consent and pass every non-null check in P4 while naming someone
-- else's amount and charity. The property is the database's, not the code's,
-- only in that composite form.
--
-- WHAT DOES NOT MOVE HERE, deliberately: a DRAFT still stages its provisional
-- consent in the existing podcast_pledges.consent_* columns. Those columns are
-- a scratchpad for an unaffirmed draft; this table holds affirmations only. Two
-- different lifetimes, so two different homes, and nothing in this table is
-- ever a guess about what someone agreed to.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. podcast_pledge_consents -- one row per affirmation, forever.
--
-- consent_render_snapshot is NOT NULL on purpose. The hash proves the text was
-- not altered; the snapshot is what lets someone reconstruct WHY that text read
-- the way it did (the amounts, the beneficiary's legal name and EIN, the
-- beneficiary assignment id, the expiry date, the anonymity choice). A consent
-- row without it is a hash of a sentence nobody can situate, so the column is
-- required rather than nullable-and-usually-filled.
--
-- confirmed_at and created_at are separate columns and both default to now().
-- They are the same instant today, because a row is written at the moment of
-- affirmation. They are kept apart because confirmed_at is a FACT ABOUT THE
-- BACKER'S ACT and created_at is a fact about the row -- a later backfill or an
-- import would move one and not the other, and collapsing them would make that
-- distinction unrecoverable.
--
-- Service-role only with RLS on: this is backend plumbing plus legal evidence,
-- and no browser has any business reading another person's consent text. TWO
-- different P0 files are followed here and they are not the same pattern: the
-- RLS + service_role FOR ALL policy shape below is
-- podcast_pledge_charge_attempts' (20260812100104), while the immutability
-- mechanism in section 2 is podcast_pledge_events' (20260812100103, S13b).
--
-- NOTE ON THE DEFAULT GRANTS: 20250320224025 sets ALTER DEFAULT PRIVILEGES ...
-- GRANT ALL ON TABLES TO anon, authenticated, service_role in this schema, so a
-- newly created table arrives fully granted to all three. Every grant below is
-- therefore written as REVOKE-then-GRANT rather than GRANT alone. A bare
-- `GRANT SELECT, INSERT TO service_role` would leave the inherited UPDATE and
-- DELETE in place and this table would not be immutable at all.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.podcast_pledge_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pledge_id UUID NOT NULL REFERENCES public.podcast_pledges(id) ON DELETE CASCADE,
    consent_text_version TEXT NOT NULL,
    consent_text TEXT NOT NULL,
    consent_text_hash TEXT NOT NULL,
    consent_render_snapshot JSONB NOT NULL,
    consent_ip TEXT,
    consent_user_agent TEXT,
    confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_podcast_pledge_consents_pledge_id
  ON public.podcast_pledge_consents (pledge_id);

REVOKE ALL ON TABLE public.podcast_pledge_consents FROM anon, authenticated;
REVOKE ALL ON TABLE public.podcast_pledge_consents FROM service_role;
GRANT SELECT, INSERT ON TABLE public.podcast_pledge_consents TO service_role;

ALTER TABLE public.podcast_pledge_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS podcast_pledge_consents_service_role_all
  ON public.podcast_pledge_consents;
CREATE POLICY podcast_pledge_consents_service_role_all
ON public.podcast_pledge_consents
FOR ALL
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

-- ----------------------------------------------------------------------------
-- 2. Immutable, enforced twice -- the same two-mechanism pattern P0 used for
--    podcast_pledge_events (20260812100103, S13b).
--
-- The REVOKE above stops the API, because service_role is the identity every
-- route runs as. The trigger stops everyone, including the table owner and any
-- future SECURITY DEFINER function, which grants alone cannot.
--
-- TRUNCATE is deliberately not covered: it is owner-only, no app path can reach
-- it, and the pgTAP fixture loader relies on it to reset between tests.
--
-- CONSEQUENCE WORTH KNOWING: pledge_id is ON DELETE CASCADE, so deleting a
-- podcast_pledges row that has an affirmed consent now FAILS -- the consent
-- cannot be cascaded away. That is the same reading P0 gave the events table: a
-- pledge that once existed is a financial record, and the way to retire one is
-- a status, not a DELETE. The cascade clause is kept anyway so the FK states the
-- intended ownership rather than leaving a consent orphanable in some future
-- world where deletion becomes legal again.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_podcast_pledge_consents_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'podcast_pledge_consents is immutable';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_podcast_pledge_consents_immutable() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_podcast_pledge_consents_immutable ON public.podcast_pledge_consents;
CREATE TRIGGER tg_podcast_pledge_consents_immutable
  BEFORE UPDATE OR DELETE ON public.podcast_pledge_consents
  FOR EACH ROW EXECUTE FUNCTION public.tg_podcast_pledge_consents_immutable();

COMMENT ON TABLE public.podcast_pledge_consents IS
  'Append-only record of AFFIRMED pledge consents. UPDATE/DELETE are revoked '
  'from service_role AND blocked by tg_podcast_pledge_consents_immutable, so a '
  'consent artifact cannot be rewritten by the API or by a definer function. '
  'Supersession is expressed ONLY by podcast_pledges.current_consent_id moving; '
  'the superseded row stays verbatim. A draft''s provisional consent still '
  'lives in the podcast_pledges.consent_* columns -- this table holds '
  'affirmations only.';

COMMENT ON COLUMN public.podcast_pledge_consents.consent_render_snapshot IS
  'The values the consent sentence was composed from: amounts, earmark, fee, '
  'the beneficiary''s legal name, EIN and assignment id, the expiry date, the '
  'anonymity choice. NOT NULL because a hash without its inputs is a sentence '
  'nobody can situate.';

COMMENT ON COLUMN public.podcast_pledge_consents.confirmed_at IS
  'When the backer affirmed. Kept separate from created_at (a fact about the '
  'row) so a future import or backfill cannot blur the two.';

-- ----------------------------------------------------------------------------
-- 3. The one pointer to the operative consent, and it can only point at THIS
--    pledge's own consent.
--
-- A single-column FK on current_consent_id says only "this uuid is SOME consent
-- row". That leaves the one shape that defeats the entire table: pledge A
-- pointing at pledge B's affirmed consent. P4's charge claim refuses a pledge
-- whose pointer is NULL, so a cross-pledge pointer would SATISFY that check
-- while naming terms a different person affirmed, for a different amount and a
-- different charity. Nothing downstream could tell.
--
-- The composite FK is what makes the guarantee real rather than a convention.
-- podcast_pledge_consents gets UNIQUE (id, pledge_id) -- redundant as a
-- uniqueness claim, since id is already the primary key, and REQUIRED as an FK
-- target, because a foreign key must reference a unique constraint covering
-- exactly its referenced columns. podcast_pledges then references that pair as
-- (current_consent_id, id), so the consent's pledge_id must equal the pledge's
-- own id. A pointer at another pledge's consent is a constraint violation, not a
-- code review finding.
--
-- MATCH SIMPLE is the default and is written out because it is load-bearing: if
-- ANY referencing column is NULL the row is not checked, and current_consent_id
-- is NULL on every draft and on every materially redrafted pledge. So drafts are
-- unaffected and the column stays nullable with no default.
--
-- ON DELETE stays NO ACTION: a consent that is currently operative cannot be
-- deleted out from under its pledge. Belt to the immutability trigger's braces,
-- and it keeps saying the right thing if that trigger is ever relaxed.
-- ----------------------------------------------------------------------------
-- ORDER IS LOAD-BEARING, and only on a RE-RUN. EVERY foreign key onto the
-- unique constraint is dropped FIRST, before the constraint itself is touched: a
-- re-run would otherwise reach `DROP CONSTRAINT IF EXISTS
-- podcast_pledge_consents_id_pledge_id_key` while a composite FK still
-- references it and abort with a dependency error, which IF EXISTS does not
-- suppress (the constraint exists; something depends on it). The rest of this
-- file is written to be re-runnable, so this statement has to be too.
--
-- The first DROP also retires the single-column FK that an earlier revision of
-- this migration created inline with the column, under the name Postgres
-- generates for it. A re-run must not leave the weaker constraint standing
-- beside the composite one.
--
-- P3 ADDED A SECOND DEPENDENT, and it has to be dropped here for exactly the
-- reason above. 20260812100301 gives podcast_pledge_communications a composite
-- FK onto this same UNIQUE (id, pledge_id), so on a database that has already
-- run P3, a re-run of THIS file would abort on that dependency. The drop cannot
-- live in the newer file: it has to happen before this file touches the
-- constraint, and this is the file that touches it.
--
-- ALTER TABLE IF EXISTS, because on a fresh replay this statement runs long
-- before 20260812100301 creates that table, and the file has to be re-runnable
-- from either starting point.
--
-- DROPPING IT HERE INCURS A DEBT THAT SECTION 4 PAYS: this file must put the
-- foreign key back before it finishes, or a lone re-run against a P3 database
-- completes cleanly having silently removed a guarantee. Do not delete section 4
-- without deleting this statement too.
ALTER TABLE IF EXISTS public.podcast_pledge_communications
  DROP CONSTRAINT IF EXISTS podcast_pledge_communications_consent_pledge_fkey;

ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_current_consent_id_fkey;

ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_current_consent_pledge_fkey;

ALTER TABLE public.podcast_pledge_consents
  DROP CONSTRAINT IF EXISTS podcast_pledge_consents_id_pledge_id_key;

ALTER TABLE public.podcast_pledge_consents
  ADD CONSTRAINT podcast_pledge_consents_id_pledge_id_key UNIQUE (id, pledge_id);

ALTER TABLE public.podcast_pledges
  ADD COLUMN IF NOT EXISTS current_consent_id UUID;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_current_consent_pledge_fkey
  FOREIGN KEY (current_consent_id, id)
  REFERENCES public.podcast_pledge_consents (id, pledge_id)
  MATCH SIMPLE;

COMMENT ON COLUMN public.podcast_pledges.current_consent_id IS
  'THE pointer to the operative affirmed consent in podcast_pledge_consents. '
  'Set when a consent is affirmed; NULLed by any material redraft, alongside '
  'consent_confirmed_at. P4''s charge claim requires it non-null, so an '
  'unaffirmed or stale-consent pledge cannot be charged. Constrained by the '
  'COMPOSITE foreign key podcast_pledges_current_consent_pledge_fkey '
  '(current_consent_id, id) -> (id, pledge_id), so it can only ever point at a '
  'consent belonging to THIS pledge -- a single-column FK would have allowed '
  'pointing at another pledge''s consent and still passing the non-null check.';

-- ----------------------------------------------------------------------------
-- 4. Put P3's dependent foreign key back.
--
-- THIS SECTION EXISTS BECAUSE THE DROP AT THE TOP WOULD OTHERWISE BE A SILENT
-- LOSS OF A GUARANTEE, which is strictly worse than the loud abort it replaced.
-- Section 3 drops podcast_pledge_communications_consent_pledge_fkey so this
-- file can recreate the unique constraint it depends on. Without a matching
-- re-add, a lone re-run of THIS migration against a database that already has
-- P3 would complete successfully and leave that foreign key gone: nothing else
-- recreates it until 20260812100301 happens to run again, and in the meantime
-- "a receipt can only cite a consent belonging to its own pledge" quietly stops
-- being true. A dropped constraint reports nothing.
--
-- THE OBLIGATION THIS CREATES, stated plainly because it is a real cost: the
-- constraint's definition now exists in two files. If 20260812100301 ever
-- changes its columns, its referenced pair, or its MATCH semantics, this copy
-- must change with it. The pgTAP suite asserts the constraint's behaviour
-- rather than its text, so a divergence surfaces as a failing assertion rather
-- than as a diff nobody reads.
--
-- A DO block rather than plain ALTERs for two reasons that both matter:
--   * on a fresh replay this file runs long before P3 creates the table, so the
--     work has to be skipped entirely rather than merely tolerated;
--   * ADD CONSTRAINT has no IF NOT EXISTS, so the drop-then-add inside the
--     guard is what makes a re-run idempotent instead of a duplicate-object
--     error.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.podcast_pledge_communications') IS NOT NULL THEN
    ALTER TABLE public.podcast_pledge_communications
      DROP CONSTRAINT IF EXISTS podcast_pledge_communications_consent_pledge_fkey;

    ALTER TABLE public.podcast_pledge_communications
      ADD CONSTRAINT podcast_pledge_communications_consent_pledge_fkey
      FOREIGN KEY (consent_id, pledge_id)
      REFERENCES public.podcast_pledge_consents (id, pledge_id)
      MATCH SIMPLE;
  END IF;
END $$;
