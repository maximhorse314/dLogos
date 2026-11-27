-- expire_overdue_podcast_pledges, rewritten (20260812100405).
--
-- Four changes, and three of them are the kind that fail silently.
--
--   BOTH AXES. The original wrote conditional_status alone, so a lapsed pledge
--   still read status = 'confirmed' and any surface looking at one column called
--   it live. Staging holds 10 rows of exactly that shape.
--
--   'failed' JOINS THE SWEEP. R2 lets a curable decline keep counting publicly so
--   a transient failure does not make a public total flap. That concession is only
--   bounded because something eventually terminalizes the pledge, and this is that
--   something. Without it, a decline that never cures overstates the pot forever.
--
--   'charging' STAYS OUT. Expiring a charge in flight would free a second run to
--   charge the same card while the first is unresolved. This is the one assertion
--   in the file where a false pass costs money rather than accuracy.
--
--   R8: THE EM DASH. The original writes 'Later charge expired -- episode did not
--   ship...' into podcast_pledge_events.description, and
--   components/pledges/PledgesDashboard.tsx renders that column VERBATIM to the
--   backer, so it is a live d7 violation on a fan-facing surface. The table is
--   append-only, so history keeps its dash and the dashboard render-maps it; what
--   is asserted here is that the WRITER has stopped producing new ones.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(14);

-- ─── fixture: one row per conditional state, all past their deadline ──────────
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id,
   total_amount_cents, send_now_amount_cents, send_later_amount_cents,
   split_now_percent, split_later_percent, fee_cents, earmark_cents,
   status, conditional_status, expires_at, latest_error_message)
VALUES
  ('00000000-0000-4000-8000-000000000901',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
   5000, 0, 5000, 0, 100, 250, 4750, 'confirmed', 'active',
   NOW() - INTERVAL '1 day', NULL),
  ('00000000-0000-4000-8000-000000000902',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
   4000, 0, 4000, 0, 100, 200, 3800, 'confirmed', 'scheduled_for_charge',
   NOW() - INTERVAL '2 days', NULL),
  ('00000000-0000-4000-8000-000000000903',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000005',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000003',
   3000, 0, 3000, 0, 100, 150, 2850, 'confirmed', 'failed',
   NOW() - INTERVAL '3 days', 'Your card was declined.'),
  ('00000000-0000-4000-8000-000000000904',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000005',
   2000, 0, 2000, 0, 100, 100, 1900, 'confirmed', 'charging',
   NOW() - INTERVAL '4 days', NULL),
  -- Not yet due, so it must be left alone however tempting the sweep is.
  ('00000000-0000-4000-8000-000000000905',
   'aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000002',
   'aaaaaaaa-aaaa-aaaa-aaaa-000000000006',
   1000, 0, 1000, 0, 100, 50, 950, 'confirmed', 'active',
   NOW() + INTERVAL '5 days', NULL);

-- A dormant renewal reminder and the expiry notice, on the pledge that will lapse.
INSERT INTO public.podcast_pledge_communications
  (id, pledge_id, kind, idempotency_key, recipient_email, template_key,
   template_version, subject, body_html, body_text, render_snapshot, content_hash,
   status, next_attempt_at)
VALUES
  ('00000000-0000-4000-8000-000000000911', '00000000-0000-4000-8000-000000000901',
   'pledge_renewal_reminder', 'sw:rem:901', 'alice@test.dlogos',
   'pledge-renewal-reminder', 'v1', 'Your window closes soon',
   '<p>b</p>', 'b', '{}'::jsonb, 'sh1', 'pending', NOW() + INTERVAL '1 day'),
  -- DATED AN HOUR BEFORE THE DEADLINE, deliberately, because that is the case that
  -- broke the first version of this design. The sweep must keep this notice; a rule
  -- that only compared next_attempt_at against expires_at would have cancelled it,
  -- which made the property depend on a scheduling margin Track C owns rather than
  -- on anything this schema controls.
  ('00000000-0000-4000-8000-000000000912', '00000000-0000-4000-8000-000000000901',
   'pledge_expired', 'sw:exp:901', 'alice@test.dlogos',
   'pledge-expired', 'v1', 'Your pledge has lapsed, and nothing was charged',
   '<p>b</p>', 'b', '{}'::jsonb, 'sh2', 'pending',
   (SELECT expires_at - INTERVAL '1 hour' FROM public.podcast_pledges
     WHERE id = '00000000-0000-4000-8000-000000000901'));

-- The fixture's own two pledges are (confirmed, expired), the legacy shape whose
-- writer this rewrite removes.
CREATE TEMP TABLE swept AS SELECT * FROM public.expire_overdue_podcast_pledges();

-- ─── 1-2. What the sweep took ────────────────────────────────────────────────
SELECT is(
  (SELECT expired_count FROM swept), 3::bigint,
  'exactly the three live conditional legs past their deadline are swept'
);

SELECT ok(
  (SELECT count(*) = 3 FROM public.podcast_pledges
    WHERE id IN ('00000000-0000-4000-8000-000000000901',
                 '00000000-0000-4000-8000-000000000902',
                 '00000000-0000-4000-8000-000000000903')
      AND status = 'expired' AND conditional_status = 'expired'),
  'BOTH axes are written on every one: the PLEDGE lapsed, not merely its leg'
);

-- ─── 3-5. What it must not touch ─────────────────────────────────────────────
-- THE ONE WHERE A FALSE PASS COSTS MONEY.
SELECT ok(
  (SELECT status = 'confirmed' AND conditional_status = 'charging'
     FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000904'),
  'a charge in flight is NOT expired out from under Stripe, however overdue it is'
);

SELECT ok(
  (SELECT status = 'confirmed' AND conditional_status = 'active'
     FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-000000000905'),
  'a pledge inside its window is left alone'
);

-- The legacy pair keeps its rows and loses only its writer, which is why the pair
-- CHECK still admits it.
SELECT ok(
  (SELECT count(*) = 2 FROM public.podcast_pledges
    WHERE id IN ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001','aaaaaaaa-aaaa-aaaa-aaaa-600000000002')
      AND status = 'confirmed' AND conditional_status = 'expired'),
  'the legacy (confirmed, expired) rows are not rewritten: this sweep does not tidy history'
);

-- ─── 6-9. The events, and R8 ─────────────────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM public.podcast_pledge_events
    WHERE event_type = 'later_charge_expired'),
  3,
  'one later_charge_expired event per swept pledge, so the backer timeline shows it'
);

SELECT is(
  (SELECT DISTINCT description FROM public.podcast_pledge_events
    WHERE event_type = 'later_charge_expired'),
  'Later charge expired. The episode did not ship within the conditional window.',
  'and the description is the em-dash-free sentence (R8), which the dashboard renders verbatim'
);

-- Asserted as an absence too, because the equality above reads the DISTINCT
-- wording and would still pass if a second writer somewhere produced the old
-- sentence for a different pledge.
--
-- The em dash is matched at the BYTE level rather than with chr(8212) or a
-- literal: chr() of a multi-byte codepoint raises on a SQL_ASCII database, and a
-- test that only runs on one server encoding is a test that will one day be
-- deleted rather than fixed. E2 80 94 is the UTF-8 encoding of U+2014, which is
-- what the historical rows actually hold.
SELECT is(
  (SELECT count(*)::int FROM public.podcast_pledge_events
    WHERE position('\xe28094'::bytea IN convert_to(description, 'UTF8')) > 0),
  0,
  'no event description written by this sweep contains an em dash, byte for byte'
);

SELECT ok(
  (SELECT bool_and(actor_type = 'system' AND actor_id IS NULL
                   AND (payload->>'both_axes_written') = 'true')
     FROM public.podcast_pledge_events WHERE event_type = 'later_charge_expired'),
  'each event is attributed to the system and records that both axes moved'
);

-- ─── 10-11. The reminders it calls off, and the one it must not ──────────────
SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000911'),
  'canceled',
  'the dormant renewal reminder is called off: its sentence is no longer true'
);

-- THE ASSERTION THAT KEEPS THE SWEEP HONEST, and the one whose fixture is dated an
-- hour EARLY on purpose. A blanket cancellation here would suppress the one email
-- this sweep makes true, and the backer would never learn their pledge lapsed and
-- nothing was charged. cancel_pending_pledge_reminders exempts the expiry notice
-- whenever the pledge's status is 'expired', and the sweeper writes that status
-- before it calls the canceller, so the exemption does not depend on when Track C
-- decided to date the notice.
SELECT is(
  (SELECT status FROM public.podcast_pledge_communications
    WHERE id = '00000000-0000-4000-8000-000000000912'),
  'pending',
  'the expiry notice is left to send itself, EVEN dated an hour before the deadline'
);

-- ─── 12-13. Idempotency and the cleared error ────────────────────────────────
SELECT is(
  (SELECT expired_count FROM public.expire_overdue_podcast_pledges()), 0::bigint,
  'a second sweep in the same day takes nothing: the rows it swept are out of its match'
);

-- Preserved behaviour from the original, and its consequence is larger now that
-- 'failed' is swept: the decline history stays in podcast_pledge_events, where
-- later_charge_failed recorded it, and the row's CURRENT error is nothing.
SELECT is(
  (SELECT latest_error_message FROM public.podcast_pledges
    WHERE id = '00000000-0000-4000-8000-000000000903'),
  NULL,
  'a swept failed pledge has its stale decline message cleared'
);

-- ─── 14. Grants ──────────────────────────────────────────────────────────────
SELECT ok(
  NOT has_function_privilege('anon', 'public.expire_overdue_podcast_pledges()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.expire_overdue_podcast_pledges()', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.expire_overdue_podcast_pledges()', 'EXECUTE'),
  'the sweeper stays service-role only after the rewrite'
);

SELECT * FROM finish();
ROLLBACK;
