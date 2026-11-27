-- ============================================================================
-- Pledging P3: the durable communications outbox.
--
-- D10 asks for two things that look like two tables: an immutable receipt of
-- what a backer was told, and an outbox that keeps trying to deliver it. Two
-- tables would mean two writes and therefore two half-states -- a receipt with
-- no delivery intent, and a delivery with no receipt -- each needing its own
-- reconcile job to find.
--
-- ONE ROW, INSERTED ONCE, IS BOTH. That is the transactional-outbox property:
-- the act of recording what we told the fan and the act of scheduling its
-- delivery are the same INSERT, so they cannot disagree. Immutability is then
-- column-scoped rather than whole-row: the CONTENT columns freeze at insert,
-- the DELIVERY columns mutate as the drainer works, and DELETE is never
-- possible. The repo already has the whole-row version of this mechanism twice
-- (podcast_pledge_consents 20260812100201 section 2, podcast_pledge_events
-- 20260812100103 section 2); this is a small, legible step from it.
--
-- WHY THE CONTENT IS RENDERED BEFORE IT GETS HERE, and it is not an
-- implementation detail: D10 says "stored rendered content", and content that
-- is stored must be rendered before storage. lib/pledging/copy.ts is a Next
-- module that Deno cannot import, so rendering at send time would force the
-- Edge Function to restate sentences that live in TypeScript. PR #1682 did
-- exactly that twice (an expiry body re-typed in PL/pgSQL, a reminder body
-- re-typed in Deno, each with its own hand-rolled escaper) and both TypeScript
-- renderers became dead code as a result. Nothing in SQL or Deno restates a
-- sentence: the drainer sends the subject and bodies sitting in the row.
--
-- The consequence worth having: "which exact words did this fan receive" stays
-- answerable forever, which is the question a dispute actually turns on.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The table.
--
-- NOTE ON THE DEFAULT GRANTS, the same trap 20260812100201:59-64 documents:
-- 20250320224025 sets ALTER DEFAULT PRIVILEGES ... GRANT ALL ON TABLES TO anon,
-- authenticated, service_role in this schema, so a newly created table arrives
-- fully granted to all three. Every grant below is therefore REVOKE-then-GRANT
-- rather than GRANT alone.
--
-- THE GRANT DIFFERS FROM podcast_pledge_consents DELIBERATELY. Consents get
-- SELECT + INSERT only, because nothing about an affirmation ever changes.
-- Communications also get UPDATE, because delivery state genuinely does change
-- (claimed, retried, accepted, failed). DELETE is withheld from both, so a
-- communication can never be erased -- and the column-scoped trigger in section
-- 3 is what stops that granted UPDATE from being used to rewrite the content.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.podcast_pledge_communications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pledge_id UUID NOT NULL REFERENCES public.podcast_pledges(id) ON DELETE CASCADE,

    -- WHAT this is. CHECK-enumerated in section 2 rather than left bare TEXT,
    -- because S13 is exactly that lesson: podcast_pledge_events.event_type was
    -- bare TEXT with the union living only in TypeScript.
    kind TEXT NOT NULL,

    -- Per-event idempotency, reserved by the INSERT itself. The discipline is
    -- podcast_pledge_charge_attempts' (20260812100104:64-70): the key is UNIQUE,
    -- so a duplicate request loses the insert with 23505 and must read the
    -- winner rather than write a second receipt for one event.
    idempotency_key TEXT NOT NULL,

    -- RECIPIENT SNAPSHOT (D12). Deliberately NOT re-resolved through the profile
    -- FK at send time: the address at the time is the fact, and a completed
    -- pledge is retained after account deletion, so the record must not depend
    -- on a row that may be gone.
    --
    -- recipient_email is NULLABLE and the deliverability CHECK in section 2 is
    -- what makes that safe. A backer with no usable address gets a recorded,
    -- readable, SUPPRESSED row carrying its reason, rather than no receipt at
    -- all. That is D10's "readable from the dashboard even if email fails" in
    -- its strongest form: the failure to have an address is itself on the
    -- record.
    recipient_email TEXT,
    recipient_name TEXT,
    recipient_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,

    -- FROZEN CONTENT. Rendered in the Next app at enqueue time; see the header.
    template_key TEXT NOT NULL,
    template_version TEXT NOT NULL,
    subject TEXT NOT NULL,
    body_html TEXT NOT NULL,
    body_text TEXT NOT NULL,
    -- The facts the body was composed from. NOT NULL for the same reason
    -- consent_render_snapshot is (20260812100201:140-144): a hash without its
    -- inputs is a sentence nobody can situate.
    render_snapshot JSONB NOT NULL,
    -- R2. sha256 over a canonical preimage fixed in the phase contract, so the
    -- pgTAP suites and the TypeScript enqueue derive identical bytes. NOT NULL
    -- and in this phase rather than a later one because it CANNOT be added
    -- retroactively: a row already written has no trustworthy hash to backfill.
    content_hash TEXT NOT NULL,

    -- Which affirmed consent this communication speaks for, when it speaks for
    -- one. Constrained in section 2 by a COMPOSITE foreign key.
    consent_id UUID,

    -- DELIVERY (mutable).
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    claimed_at TIMESTAMPTZ,
    accepted_at TIMESTAMPTZ,
    last_error TEXT,
    provider_message_id TEXT,
    suppression_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- No updated_at touch trigger, deliberately, and for the reason
-- 20260812100104:29-32 gives: podcast_pledges, podcast_pledge_transactions and
-- podcast_pledge_charge_attempts all leave updated_at to the writer, and this
-- table sits alongside them. claim_pledge_communications and the drainer's
-- outcome write both set it explicitly.

-- ----------------------------------------------------------------------------
-- 2. The constraints, written as DROP-then-ADD so the file is re-runnable and
--    so each one carries a stable name a test can assert on.
--
-- None of these has a dependent object, so the order among them is not
-- load-bearing.
--
-- THE DEPENDENCY THAT DOES MATTER RUNS THE OTHER WAY, and being the newer file
-- does not settle it. The composite FK below depends on
-- podcast_pledge_consents' UNIQUE (id, pledge_id), and 20260812100201 DROPS AND
-- RECREATES that constraint every time it runs. Owning the constraint is
-- precisely why THAT file has to drop THIS foreign key first: a re-run of it
-- against a database that already carries this table would otherwise abort on
-- the dependency, and IF EXISTS does not suppress that. The drop was added to
-- 20260812100201's drop block alongside this migration. Renaming this
-- constraint means updating it there too.
-- ----------------------------------------------------------------------------

-- status. 'sending' is the mutex, and it is the third instance of one idea in
-- this schema: a non-terminal status that IS the lock, plus a time-cutoff
-- reaper. The other two are 'reserved' in podcast_pledge_charge_attempts and
-- 'charging' in podcast_pledges (20260812100103 section 4). The reaper for this
-- one lives in drain_pledge_communications rather than a boot path, because an
-- Edge Function has no boot -- which is the defect background_jobs has
-- (docs/tech-debt.md: its reaper is boot-only, so a row whose status write
-- failed sits 'running' until the next restart).
ALTER TABLE public.podcast_pledge_communications
  DROP CONSTRAINT IF EXISTS podcast_pledge_communications_status_check;

ALTER TABLE public.podcast_pledge_communications
  ADD CONSTRAINT podcast_pledge_communications_status_check
  CHECK (status IN (
    'pending',
    'sending',
    'accepted',
    'failed',
    'suppressed',
    'canceled'
  ));

-- kind. Two values are live in P3; the other six are DECLARED AND INERT.
--
-- A kind with no renderer cannot produce a row, because the enqueue refuses to
-- render a template_key it has no entry for. So declaring P4's values now costs
-- nothing at all and saves P4 a second drop-and-recreate of a CHECK on a table
-- that by then holds financial records.
ALTER TABLE public.podcast_pledge_communications
  DROP CONSTRAINT IF EXISTS podcast_pledge_communications_kind_check;

ALTER TABLE public.podcast_pledge_communications
  ADD CONSTRAINT podcast_pledge_communications_kind_check
  CHECK (kind IN (
    -- P3-live: the two communications that can fire while charging is dark.
    'pledge_affirmed',
    'pledge_revoked',
    -- Declared for P4, no renderer in this phase. D6's renewal reminders, the
    -- expiry notice, section 8.2's pre-charge notice and decline recovery, and
    -- D9's mandatory admin-close email.
    'pledge_renewal_reminder',
    'pledge_expired',
    'pledge_pre_charge_notice',
    'pledge_charge_succeeded',
    'pledge_charge_failed',
    'pledge_pledging_closed'
  ));

-- Deliverability. THE POINT IS THE SHAPE OF THE FAILURE, not the null-check: a
-- row with no address must be explicitly SUPPRESSED, so "we had nowhere to send
-- this" is a recorded state on a readable row rather than a silently pending
-- one that the drainer would pick up and fail on forever.
--
-- CONSEQUENCE WORTH KNOWING: a suppressed row with a NULL address can never
-- move to another status, because every other status requires an address. That
-- is correct -- there is no address to retry against -- and it means such a row
-- is terminal by construction rather than by convention.
ALTER TABLE public.podcast_pledge_communications
  DROP CONSTRAINT IF EXISTS podcast_pledge_communications_deliverable_check;

ALTER TABLE public.podcast_pledge_communications
  ADD CONSTRAINT podcast_pledge_communications_deliverable_check
  CHECK (status = 'suppressed' OR recipient_email IS NOT NULL);

-- A terminal status must carry the fact that makes it readable.
--
-- These two are the difference between a status and a record. 'suppressed' with
-- no reason tells a backer their receipt was not sent and refuses to say why,
-- which is the shape of silent failure D10 exists to prevent -- and the reason
-- is rendered to them, so its absence is a blank on the dashboard rather than an
-- internal gap. 'accepted' with no timestamp cannot answer "when", which is the
-- first question anyone asks of a receipt and the only one Resend's acceptance
-- actually licenses us to answer.
--
-- Written as implications rather than NOT NULL columns because both are legally
-- empty in every other state: a pending row has not been accepted, and a row
-- that was sent normally was never suppressed.
ALTER TABLE public.podcast_pledge_communications
  DROP CONSTRAINT IF EXISTS podcast_pledge_communications_suppressed_reason_check;

ALTER TABLE public.podcast_pledge_communications
  ADD CONSTRAINT podcast_pledge_communications_suppressed_reason_check
  CHECK (status <> 'suppressed' OR suppression_reason IS NOT NULL);

ALTER TABLE public.podcast_pledge_communications
  DROP CONSTRAINT IF EXISTS podcast_pledge_communications_accepted_at_check;

ALTER TABLE public.podcast_pledge_communications
  ADD CONSTRAINT podcast_pledge_communications_accepted_at_check
  CHECK (status <> 'accepted' OR accepted_at IS NOT NULL);

-- The composite consent pointer, reusing the UNIQUE (id, pledge_id) that
-- 20260812100201:201 already added for podcast_pledges.current_consent_id.
--
-- A single-column FK would say only "this uuid is SOME consent row", which
-- leaves the shape that matters: a receipt for pledge A citing pledge B's
-- affirmed consent. The receipt would then quote an amount and a charity a
-- different person agreed to, and nothing downstream could tell. The composite
-- form makes that a constraint violation rather than a code review finding.
--
-- MATCH SIMPLE is the default and is written out because it is load-bearing: if
-- ANY referencing column is NULL the row is not checked, and consent_id is NULL
-- for every communication that does not speak for a specific affirmation.
--
-- ON DELETE stays NO ACTION: a consent a receipt cites cannot be deleted out
-- from under it. Belt to the consents table's immutability braces.
ALTER TABLE public.podcast_pledge_communications
  DROP CONSTRAINT IF EXISTS podcast_pledge_communications_consent_pledge_fkey;

ALTER TABLE public.podcast_pledge_communications
  ADD CONSTRAINT podcast_pledge_communications_consent_pledge_fkey
  FOREIGN KEY (consent_id, pledge_id)
  REFERENCES public.podcast_pledge_consents (id, pledge_id)
  MATCH SIMPLE;

-- ----------------------------------------------------------------------------
-- 3. Indexes.
-- ----------------------------------------------------------------------------

-- One row per event, forever. This is the constraint the enqueue's 23505 branch
-- depends on, so it is UNIQUE across the whole table rather than per pledge.
CREATE UNIQUE INDEX IF NOT EXISTS podcast_pledge_communications_idem_key
  ON public.podcast_pledge_communications (idempotency_key);

-- The claim path. Partial so it stays small as accepted rows accumulate
-- forever: this table is an archive that is never pruned, and only the live
-- statuses are ever scanned by the drainer.
CREATE INDEX IF NOT EXISTS podcast_pledge_communications_due_idx
  ON public.podcast_pledge_communications (next_attempt_at)
  WHERE status IN ('pending', 'sending');

-- The dashboard read: a backer's own communications for one pledge, newest
-- first.
CREATE INDEX IF NOT EXISTS podcast_pledge_communications_pledge_idx
  ON public.podcast_pledge_communications (pledge_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. Posture: service-role only, RLS on.
--
-- The RLS + service_role FOR ALL policy shape is podcast_pledge_charge_attempts'
-- (20260812100104:54-62). No browser has any business reading another person's
-- receipt: the fan-facing read is a self-scoped API route that returns subject
-- and status and never a body.
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.podcast_pledge_communications FROM anon, authenticated;
REVOKE ALL ON TABLE public.podcast_pledge_communications FROM service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.podcast_pledge_communications TO service_role;

ALTER TABLE public.podcast_pledge_communications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS podcast_pledge_communications_service_role_all
  ON public.podcast_pledge_communications;
CREATE POLICY podcast_pledge_communications_service_role_all
ON public.podcast_pledge_communications
FOR ALL
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

-- ----------------------------------------------------------------------------
-- 5. Column-scoped immutability, enforced twice.
--
-- The REVOKE above stops nothing here, because UPDATE is granted on purpose --
-- which is exactly why this trigger carries the whole load for the content
-- columns. It stops everyone, including the table owner and any future
-- SECURITY DEFINER function.
--
-- ERRCODE 'PLD03' continues the contract P2 minted. PLD01 (unverified org) and
-- PLD02 (beneficiary frozen) exist because two triggers sharing the default
-- P0001 made an API route tell a false story about why a change did not land.
-- P0001 is raised by at least three other triggers reachable from a pledge
-- write, so it cannot carry a specific meaning:
--
--   PLD01  the named organization is not an active, verified recipient
--   PLD02  the beneficiary assignment is frozen by a pledge that names it
--   PLD03  a communication's content cannot be rewritten after insert
--
-- TWO COLUMNS ARE DELIBERATELY NOT FROZEN and the reasons differ:
--
--   recipient_profile_id -- the FK is ON DELETE SET NULL, and that cascade is
--     an UPDATE. Freezing it would make deleting a profile FAIL, which would
--     defeat D12: completed pledges are retained after account deletion, and
--     the point of snapshotting the email and name is precisely that the record
--     survives the profile going away. The snapshot that matters
--     (recipient_email) is frozen and hashed; this column is only the link back
--     to a row that may legitimately vanish.
--
--   recipient_name -- a display convenience, not the addressable fact, and not
--     part of the content_hash preimage. Freezing it would buy nothing the
--     frozen subject/body/hash do not already buy.
--
-- id IS frozen, and it is not in the phase contract's enumerated list. A
-- receipt whose primary key can be rewritten is not an immutable record, no
-- delivery write touches it, and nothing references this table by FK, so the
-- guard is strictly more restrictive and costs nothing.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_podcast_pledge_communications_content_frozen()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id               IS DISTINCT FROM OLD.id
  OR NEW.pledge_id        IS DISTINCT FROM OLD.pledge_id
  OR NEW.kind             IS DISTINCT FROM OLD.kind
  OR NEW.idempotency_key  IS DISTINCT FROM OLD.idempotency_key
  OR NEW.recipient_email  IS DISTINCT FROM OLD.recipient_email
  OR NEW.template_key     IS DISTINCT FROM OLD.template_key
  OR NEW.template_version IS DISTINCT FROM OLD.template_version
  OR NEW.subject          IS DISTINCT FROM OLD.subject
  OR NEW.body_html        IS DISTINCT FROM OLD.body_html
  OR NEW.body_text        IS DISTINCT FROM OLD.body_text
  OR NEW.render_snapshot  IS DISTINCT FROM OLD.render_snapshot
  OR NEW.content_hash     IS DISTINCT FROM OLD.content_hash
  OR NEW.consent_id       IS DISTINCT FROM OLD.consent_id
  OR NEW.created_at       IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION
      'podcast_pledge_communications content is immutable after insert'
      USING ERRCODE = 'PLD03';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_podcast_pledge_communications_content_frozen()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_podcast_pledge_communications_content_frozen
  ON public.podcast_pledge_communications;
CREATE TRIGGER tg_podcast_pledge_communications_content_frozen
  BEFORE UPDATE ON public.podcast_pledge_communications
  FOR EACH ROW EXECUTE FUNCTION public.tg_podcast_pledge_communications_content_frozen();

-- DELETE is refused outright, by everyone. The grant already withholds it from
-- service_role; this stops the owner and any definer function too.
--
-- It raises the DEFAULT P0001 rather than PLD03 on purpose. PLD03 means "you
-- tried to change frozen content", and the phase contract adds exactly one new
-- SQLSTATE. A refused DELETE is a different refusal, and no route can even
-- issue one (no DELETE grant), so nothing needs to branch on it -- the only
-- reachable path is a cascade, which is covered by the message.
--
-- CONSEQUENCE WORTH KNOWING, and it is the same reading P0 gave the events
-- table and P2 gave the consents table: pledge_id is ON DELETE CASCADE, so
-- deleting a podcast_pledges row that has any communication now FAILS. A pledge
-- that once existed is a financial record; the way to retire one is a status,
-- never a DELETE. The cascade clause is kept so the FK still states the
-- intended ownership if deletion ever becomes legal again.
CREATE OR REPLACE FUNCTION public.tg_podcast_pledge_communications_no_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'podcast_pledge_communications rows cannot be deleted';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_podcast_pledge_communications_no_delete()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_podcast_pledge_communications_no_delete
  ON public.podcast_pledge_communications;
CREATE TRIGGER tg_podcast_pledge_communications_no_delete
  BEFORE DELETE ON public.podcast_pledge_communications
  FOR EACH ROW EXECUTE FUNCTION public.tg_podcast_pledge_communications_no_delete();

-- ----------------------------------------------------------------------------
-- 6. Comments.
-- ----------------------------------------------------------------------------
COMMENT ON TABLE public.podcast_pledge_communications IS
  'The durable outbox for money communications about a pledge, and the '
  'immutable record of what the backer was told. ONE INSERT is both: the '
  'receipt and the delivery intent, so the two cannot fall out of sync. '
  'Content columns are frozen after insert by '
  'tg_podcast_pledge_communications_content_frozen (SQLSTATE PLD03); delivery '
  'columns mutate; DELETE is refused by trigger and ungranted. Rows are claimed '
  'by claim_pledge_communications and drained by the '
  'pledge-communications-drainer Edge Function, which sends what the row holds '
  'and renders nothing. Rows are never pruned: the dashboard reads them '
  'whatever their status, which is how D10''s "readable even if email fails" '
  'is satisfied.';

COMMENT ON COLUMN public.podcast_pledge_communications.status IS
  'pending -> sending (the claim mutex) -> accepted | failed, plus suppressed '
  'and canceled as terminal states set at insert or by an operator. '
  '''accepted'' means RESEND ACCEPTED THE API CALL. It does NOT mean delivered: '
  'this repo has no bounce or complaint webhook, so delivery is not knowable '
  'and the word is deliberately not used anywhere in the schema or the UI. '
  'provider_message_id is stored so delivery confirmation can land later.';

COMMENT ON COLUMN public.podcast_pledge_communications.recipient_email IS
  'A SNAPSHOT of the address at the time (D12), never re-resolved through '
  'recipient_profile_id at send time. Nullable ONLY so that a backer with no '
  'usable address still gets a recorded, readable, suppressed row carrying its '
  'reason; podcast_pledge_communications_deliverable_check enforces that any '
  'other status has an address.';

COMMENT ON COLUMN public.podcast_pledge_communications.recipient_profile_id IS
  'The link back to the profile, for admin lookup only. ON DELETE SET NULL, and '
  'deliberately NOT frozen by the content trigger, because that cascade is an '
  'UPDATE: freezing it would make deleting a profile fail and defeat D12''s '
  'retention of completed pledges. The identifying fact is recipient_email, '
  'which is frozen and hashed.';

-- The preimage is restated here in full rather than pointed at, because a hash
-- whose recipe lives only in a plan document is a hash nobody can recompute in
-- two years, and two implementations (SQL and TypeScript) have to agree on it
-- byte for byte.
COMMENT ON COLUMN public.podcast_pledge_communications.content_hash IS
  'sha256 of the frozen content, lowercase hex. PREIMAGE: these nine fields '
  'joined by a single newline (U+000A), in exactly this order, with NO newline '
  'APPENDED after the ninth -- kind, template_key, template_version, '
  'recipient_email, subject, body_text, body_html, render_snapshot, consent_id. '
  'A NULL recipient_email or consent_id contributes the EMPTY STRING, not the '
  'text "null". THOSE TWO RULES INTERACT, and this is the most misreadable part: '
  'when consent_id is NULL the preimage DOES end in a newline, because the '
  'separator before an empty ninth field is still there. An empty trailing field '
  'is joined like any other, never skipped, and the result is never trimmed. '
  'render_snapshot contributes its JSON serialization with OBJECT KEYS SORTED '
  'and no whitespace, because jsonb does not preserve key order and a hash over '
  'an unsorted serialization would differ between the writer and any later '
  'verifier. Note body_text precedes body_html. The golden vectors that pin '
  'this are in supabase/tests/database/pledging/pledge_communications_hash.test.sql '
  'and are asserted identically on the TypeScript side. NOT NULL because it '
  'cannot be added retroactively: hashing a row after the fact proves only that '
  'it has not changed since the backfill.';

COMMENT ON COLUMN public.podcast_pledge_communications.idempotency_key IS
  'One communication per event, forever. pledge_affirmed:<consent_id> gives a '
  'renewal its own receipt because a renewal writes a new consent row; '
  'pledge_revoked:<pledge_id> is one per pledge because revocation is terminal. '
  'UNIQUE, so a replayed enqueue loses the insert with 23505 and must read the '
  'winner (the reserveChargeAttempt shape).';

COMMENT ON COLUMN public.podcast_pledge_communications.render_snapshot IS
  'The facts the subject and bodies were composed from. NOT NULL for the same '
  'reason podcast_pledge_consents.consent_render_snapshot is: stored text '
  'nobody can situate is not evidence.';

COMMENT ON COLUMN public.podcast_pledge_communications.consent_id IS
  'The affirmed consent this communication speaks for, when it speaks for one. '
  'Constrained by the COMPOSITE foreign key (consent_id, pledge_id) -> '
  '(id, pledge_id), so a receipt can only ever cite a consent belonging to ITS '
  'OWN pledge. A single-column FK would let a receipt quote terms a different '
  'person affirmed.';

COMMENT ON COLUMN public.podcast_pledge_communications.next_attempt_at IS
  'When the drainer may next claim this row. Backoff is 2^attempts minutes '
  'capped at 6 hours, applied by whichever writer records the failure.';

COMMENT ON COLUMN public.podcast_pledge_communications.suppression_reason IS
  'Why this communication was never attempted. Set alongside status '
  '''suppressed'' at insert, and rendered to the backer, because a receipt that '
  'silently did not exist is the thing D10 exists to prevent.';
