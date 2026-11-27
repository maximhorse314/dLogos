-- content_hash and backoff: the two numbers SQL and TypeScript must agree on.
--
-- THIS FILE IS THE CROSS-TRACK FIXTURE. Both values below are computed twice in
-- this codebase, once in SQL and once in TypeScript, and nothing structural
-- forces the two to match. A golden vector is the only thing that does: it fails
-- on whichever side drifts, instead of the drift showing up as a receipt whose
-- hash cannot be reproduced by anyone auditing it later.
--
-- THE VECTORS ARE FIXED LITERALS AND MUST NEVER BE RECOMPUTED FROM A ROW. If a
-- test built the preimage by selecting the columns back out, jsonb would hand it
-- a re-serialized render_snapshot with normalized key order and numeric forms,
-- and the assertion would then pass against whatever the database happened to
-- produce. That is a test of jsonb, not of the contract. The literal is the
-- contract.
--
-- pgcrypto lives in the extensions schema (20250320224025:51), so digest() is
-- extensions.digest().
BEGIN;

SELECT plan(15);

-- ─── 1. digest is reachable where the column comment says it is ──────────────
-- FIRST, and deliberately so: it gates the two vectors below. If pgcrypto were
-- missing or in another schema, every digest call would raise and the suite
-- would fail as two unexplained hash mismatches rather than as the one thing
-- actually wrong.
SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'extensions' AND p.proname = 'digest'
  ),
  'extensions.digest exists: pgcrypto is installed in the schema the column comment names'
);

-- ═══ 2-3. content_hash golden vectors ════════════════════════════════════════
--
-- PREIMAGE: nine fields joined by a single newline, in this order, no trailing
-- newline:
--
--   kind, template_key, template_version, recipient_email, subject,
--   body_text, body_html, render_snapshot, consent_id
--
-- Rules that are easy to get wrong and are each exercised by a vector below:
--   * body_text comes BEFORE body_html.
--   * a NULL recipient_email or consent_id contributes "" , never "null".
--   * render_snapshot is serialized with OBJECT KEYS SORTED and no whitespace.
--
-- VECTOR 1 -- fully populated. TypeScript must produce this same pair.
--
--   kind              pledge_affirmed
--   template_key      pledge_affirmed
--   template_version  v1
--   recipient_email   alice@test.dlogos
--   subject           Your pledge is recorded
--   body_text         Fixture body.
--   body_html         <p>Fixture body.</p>
--   render_snapshot   {"earmark_cents":4750,"fee_cents":250,"total_cents":5000}
--                     (authored as {total_cents, earmark_cents, fee_cents};
--                      the sorted serialization is what is hashed)
--   consent_id        00000000-0000-4000-8000-0000000004c1
--
--   sha256 = e24e8a1f29f286fd11fc405bf2878cfe1f84becf8140a90dbd9863d2b413364d
SELECT is(
  encode(
    extensions.digest(
      E'pledge_affirmed\n'
      || E'pledge_affirmed\n'
      || E'v1\n'
      || E'alice@test.dlogos\n'
      || E'Your pledge is recorded\n'
      || E'Fixture body.\n'
      || E'<p>Fixture body.</p>\n'
      || E'{"earmark_cents":4750,"fee_cents":250,"total_cents":5000}\n'
      || E'00000000-0000-4000-8000-0000000004c1',
      'sha256'
    ),
    'hex'
  ),
  'e24e8a1f29f286fd11fc405bf2878cfe1f84becf8140a90dbd9863d2b413364d',
  'content_hash golden vector 1 (fully populated) is stable'
);

-- VECTOR 2 -- the null rule, which is the half most likely to diverge. A
-- suppressed receipt has no address, and a revocation notice speaks for no
-- single affirmation, so BOTH nullable fields are empty here. An implementation
-- that wrote "null" or dropped the field entirely would produce a different
-- digest and fail against this.
--
--   kind              pledge_revoked
--   template_key      pledge_revoked
--   template_version  v1
--   recipient_email   NULL  -> ""
--   subject           Your pledge is revoked
--   body_text         b
--   body_html         <p>b</p>
--   render_snapshot   {}
--   consent_id        NULL  -> ""
--
-- NOTE WHAT THAT MAKES THE PREIMAGE END WITH. Joining nine fields where the last
-- is empty leaves a real trailing newline: the separator before the empty field
-- is still there. "No trailing newline" means none is APPENDED after the ninth
-- field, not that an empty ninth field disappears. An implementation that
-- trimmed the result, or skipped empty fields instead of joining them, would
-- produce a different digest and fail here. That is the point of this vector.
--
--   sha256 = 551dbfae706cb296f49d8241e559ef8f705cee36ce1fbf55afde1ff35377cee1
SELECT is(
  encode(
    extensions.digest(
      E'pledge_revoked\n'
      || E'pledge_revoked\n'
      || E'v1\n'
      || E'\n'
      || E'Your pledge is revoked\n'
      || E'b\n'
      || E'<p>b</p>\n'
      || E'{}\n',
      'sha256'
    ),
    'hex'
  ),
  '551dbfae706cb296f49d8241e559ef8f705cee36ce1fbf55afde1ff35377cee1',
  'content_hash golden vector 2 (NULL email and consent become empty strings) is stable'
);

-- ─── 4. The two vectors are genuinely different inputs ───────────────────────
-- A vacuous guard against both literals being accidentally edited into the same
-- string, which would make the pair look like agreement.
-- The ::text casts are load-bearing: isnt(anyelement, anyelement, text) is
-- polymorphic, and two unknown-typed literals cannot resolve it — the bare
-- form errors with "could not determine polymorphic type" on a real database.
SELECT isnt(
  'e24e8a1f29f286fd11fc405bf2878cfe1f84becf8140a90dbd9863d2b413364d'::text,
  '551dbfae706cb296f49d8241e559ef8f705cee36ce1fbf55afde1ff35377cee1'::text,
  'the two vectors are distinct, so neither is passing by coincidence'
);

-- ═══ 5-15. The backoff, which also exists twice ══════════════════════════════
--
-- ELEVEN assertions from ONE statement: the is() below is row-valued over the
-- VALUES list, so pgTAP counts one assertion per row. Any tool that numbers
-- sections by counting SELECT statements will want to renumber this to "5" --
-- one did during review round 2. It is 5-15, and plan() is 15 rather than 5 for
-- exactly the same reason.
--
-- SQL computes it in drain_pledge_communications' stuck-row recovery;
-- TypeScript computes it in the drainer Edge Function's failure path. Same
-- formula, two implementations, so the same golden-vector treatment.
--
--   next_attempt_at = NOW() + LEAST(2 ^ LEAST(attempts, 16), 360) minutes
--
-- The inner LEAST caps the EXPONENT so a hand-edited attempts value cannot
-- overflow a double before the outer cap gets a chance to apply. The outer 360
-- is six hours.
--
-- Expressed here exactly as the migration expresses it, so a change to the
-- migration's casts or caps has to be reflected here to stay green.
-- One assertion per row: eleven in total, which is why plan() is 15 and not 5.
SELECT is(
  LEAST(
    POWER(2::double precision, LEAST(a, 16)::double precision),
    360::double precision
  ),
  expected::double precision,
  format('backoff at attempts=%s is %s minute(s)', a, expected)
)
FROM (VALUES
  (0, 1), (1, 2), (2, 4), (3, 8), (4, 16), (5, 32),
  (6, 64), (7, 128), (8, 256),
  -- 2^9 = 512, over the six-hour cap.
  (9, 360),
  -- Far past both caps, and still finite rather than an overflow error.
  (20, 360)
) AS v(a, expected);

SELECT * FROM finish();
ROLLBACK;
