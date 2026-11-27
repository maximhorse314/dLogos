-- Admin Hub phase 3b, Task 8: retire the LEGACY milestone-tweet tables, and give
-- the master switch an atomic flip.
--
-- Task 2 copied everything worth keeping out of the legacy tables
-- (20260107220000) into the new milestone tables. This drops the three that are
-- now dead, and adds the one function the settings tab needs.
--
-- `milestone_tweet_config` STAYS. It is no longer purely legacy: 20260820100001
-- put `x_posting_enabled` on that same singleton row, and the new admin settings
-- tab reads all three flags from it.
--
-- ALSO DEAD, DELIBERATELY LEFT ALONE: the `podcast-nomination-votes-notifier`
-- Edge Function still selects `milestone_thresholds` / `milestone_tweet_templates`
-- and inserts `milestone_tweet_history`. Task 2 dropped the trigger that was its
-- only caller, so nothing invokes it and dropping these tables cannot break a
-- live path. Removing the function itself is a deploy-surface change, not a
-- schema one, and is not this migration's business.

-- ---------------------------------------------------------------------------
-- 1. REFUSE THE DROP IF IT WOULD DESTROY TEXT NOBODY COPIED.
--
-- 20260820100002 copies `milestone_tweet_templates` into `milestone_templates`,
-- whose CHECK bounds a template at 1..2000 characters. The legacy table has no
-- such bound, so rows outside it were SKIPPED rather than truncated (a NOT
-- EXISTS guard cannot catch a 23514, and copying one over-length row would have
-- aborted that whole deploy). It reported the count in a RAISE NOTICE.
--
-- On a healthy DB that count is 0: the three seeded legacy templates are short
-- and nothing else has ever written the table. If it is not 0, this DROP is the
-- moment that text stops existing anywhere, so the deploy STOPS and a person
-- decides. The guard costs nothing in the expected case, and the one case where
-- it fires is exactly the case that needs a human.
--
-- Empty / whitespace-only rows are counted too and are the cheap half of the
-- remedy: a template with no text posts nothing, so deleting them is safe.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_skipped int;
BEGIN
  -- A REPLAY IS A NO-OP, like every DROP IF EXISTS below it. Once the table is
  -- gone the guard has nothing to protect, and an unguarded count would raise
  -- 42P01 and make re-running this migration an error instead of a nothing.
  IF to_regclass('public.milestone_tweet_templates') IS NULL THEN
    RETURN;
  END IF;

  SELECT count(*) INTO v_skipped
    FROM public.milestone_tweet_templates t
   WHERE length(btrim(t.template)) NOT BETWEEN 1 AND 2000;

  IF v_skipped > 0 THEN
    RAISE EXCEPTION
      'milestone_tweet_templates still holds % row(s) that were never migrated (empty, or over 2000 chars). Dropping the table would destroy the only copy. Remedy: copy them by hand into public.milestone_templates for rule_key ''nomination.votes'' with left(btrim(template), 2000) (or DELETE the empty ones), then re-run this migration.',
      v_skipped;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. The atomic flip.
--
-- Turning `x_posting_enabled` false -> true must, IN THE SAME TRANSACTION, write
-- off the pending backlog as history. Otherwise a day's worth of milestones
-- detected while the system was dark all post the moment the switch flips.
--
-- This is the buckle. The belt is already in 20260820100003:
-- `dispatch_milestone_events()` claims only the last 24 hours, and the nightly
-- reconcile expires older pending rows to `baseline, error = 'expired unposted'`.
-- The belt narrows the window; only the buckle closes it.
--
-- A FUNCTION RATHER THAN TWO CALLS FROM THE ROUTE, because two PostgREST calls
-- are two transactions: between the config write and the baseline write the
-- dispatcher can wake, see a live switch and a full backlog, and post it. The
-- function body is one statement to the caller, so there is no such window.
--
-- Only `pending` is rewritten. `claimed` rows are already in the dispatcher's
-- hands and rewriting them under it would race the poster for the same row.
-- `error` is stamped so the reason a rung shows as history is legible later —
-- 'flip baseline' is a different fact from 'expired unposted'.
--
-- Flipping true -> false, or true -> true, baselines nothing: there is no
-- backlog problem when posting was already live.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.flip_x_posting(p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_was        boolean;
  v_baselined  int := 0;
BEGIN
  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'flip_x_posting: p_enabled must not be null';
  END IF;

  -- FOR UPDATE, so two admins flipping at once cannot both read `false` and
  -- both decide there is no backlog to write off.
  SELECT x_posting_enabled INTO v_was
    FROM public.milestone_tweet_config
   ORDER BY created_at
   LIMIT 1
     FOR UPDATE;

  IF NOT FOUND THEN
    -- The singleton row is seeded by 20260107220000, but a DB restored without
    -- it must not leave the switch unwritable. The unique index on ((true))
    -- keeps this a singleton.
    INSERT INTO public.milestone_tweet_config (enabled, test_mode, x_posting_enabled)
    VALUES (false, true, p_enabled);
    v_was := false;
  ELSE
    UPDATE public.milestone_tweet_config
       SET x_posting_enabled = p_enabled
     WHERE x_posting_enabled IS DISTINCT FROM p_enabled;
  END IF;

  IF p_enabled AND NOT COALESCE(v_was, false) THEN
    UPDATE public.milestone_events
       SET status = 'baseline',
           error  = 'flip baseline',
           done_at = now()
     WHERE status = 'pending';
    GET DIAGNOSTICS v_baselined = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'enabled',   p_enabled,
    'was',       COALESCE(v_was, false),
    'baselined', v_baselined);
END $$;

COMMENT ON FUNCTION public.flip_x_posting(boolean) IS
  'Sets milestone_tweet_config.x_posting_enabled and, on a false -> true flip only, writes every pending milestone_events row off as baseline/''flip baseline'' in the same transaction, so switching posting on does not release the backlog accumulated while it was dark. Returns {enabled, was, baselined}.';

-- Service-role only, like every other admin-hub surface: this is a kill switch,
-- and EXECUTE on a SECURITY DEFINER function is the whole authorisation story.
REVOKE ALL ON FUNCTION public.flip_x_posting(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.flip_x_posting(boolean) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Drop the legacy tables. History first: it carries an FK to templates.
--
-- WHAT THIS DESTROYS, ACCEPTED AND RECORDED: 20260820100002 copies
-- `milestone_tweet_history` with an INNER join on `profiles.x_handle`, so a
-- legacy row whose handle resolves to no profile is NOT migrated — it only
-- RAISE NOTICEs the count. Both migrations ship in the same deploy, so those
-- rows are read out and dropped minutes apart and no human sees the notice in
-- between.
--
-- Deliberate. They are unmappable by construction (the guest they name has no
-- profile row, so there is no typed ref to write them against), they are a
-- record of tweets already sent rather than anything the new pipeline acts on,
-- and the expected count on a healthy DB is 0. The guard above covers the case
-- that IS recoverable — template TEXT that exists nowhere else — and stops the
-- deploy for a person. This one has nowhere to be recovered to.
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS public.milestone_tweet_history;
DROP TABLE IF EXISTS public.milestone_tweet_templates;
DROP TABLE IF EXISTS public.milestone_thresholds;
