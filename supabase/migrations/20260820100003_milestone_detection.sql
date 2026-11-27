-- Admin Hub phase 3b, Task 3: milestone DETECTION in Postgres.
--
-- Five moving parts, all writing public.milestone_events and nothing else:
--
--   1. A STATEMENT-level trigger on nomination_signatures that enqueues every
--      ladder value a bulk insert CROSSED, not just the one it landed on.
--   2. Row triggers for the two event rules (featured comment, catalyst) and
--      for question upvotes.
--   3. detect_milestone_windows()  — hourly; the rules whose metric is a rolling
--      window or a distinct-count that no single row-write can observe.
--   4. reconcile_milestone_events() — nightly; backfills anything the above
--      missed and reclaims stale claims.
--   5. dispatch_milestone_events() — every 5 minutes; claims up to 20 pending
--      events and hands their ids to the milestone-dispatch Edge Function.
--
-- Plus a LAUNCH BASELINE at the bottom: every threshold an entity has already
-- passed is written as status='baseline', so switching the system on posts the
-- present, not a year of history.
--
-- WHAT THE RULES TABLE IS FOR. Detection reads milestone_rules.enabled and
-- milestone_rules.ladder at fire time, never constants/milestone_registry.ts.
-- The registry seeds those columns once; after that an admin owns them, and a
-- detector reading the registry would keep firing a rule the admin turned off.
--
-- WHAT A ROW RECORDS. `threshold` is the rung crossed and `metric_value` is the
-- count at the moment of detection, and on a bulk crossing they differ: the
-- 5-rung row from a 30-vote import carries threshold 5 and metric_value 30. Both
-- are kept because both are true and neither can be derived from the other. The
-- poster should render the THRESHOLD for a ladder rule — that is the milestone —
-- and metric_value is there for the admin hub and for anyone asking what the
-- number actually was.
--
-- TWO THINGS THE ADMIN UI MUST HOLD (Task 6 locks both).
-- `podcast.new_nomination` has to stay a SINGLE-RUNG ladder. It means "a new
-- guest reached their first N votes"; give it a second rung and the same guest
-- announces themselves as new twice. And `speaker.momentum` / `podcast.momentum`
-- RE-FIRE while a level holds — "50 votes this week" is a fresh fact each week
-- it is true — so the hub labels them weekly rather than showing them as
-- duplicates.
--
-- nomination.pledge_total is deliberately NOT detected here. It ships disabled
-- (enabledByDefault: false) because pledging is not live, and its metric is
-- cents in podcast_pledges, which has its own lifecycle (a pledge can be
-- revoked, expire, or fail) that a monotone ladder would misreport. It gets
-- detection when pledging does.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ===========================================================================
-- 1. Key helpers
-- ===========================================================================

-- The ISO week a timestamp falls in, resolved in UTC.
--
-- 20260820100001's column comment writes this as to_char(created_at,'IYYY-IW').
-- Fixing the zone is a deliberate tightening: to_char over a timestamptz reads
-- the session TimeZone GUC, so pg_cron (UTC) and a psql session in another zone
-- would compute DIFFERENT weeks for the same row near a boundary and mint a
-- second key for a milestone that already posted. AT TIME ZONE 'UTC' makes the
-- expression IMMUTABLE as well as agreed-upon.
CREATE OR REPLACE FUNCTION public.milestone_iso_week(p_at timestamptz)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$ SELECT to_char(p_at AT TIME ZONE 'UTC', 'IYYY-IW') $$;

-- The entity half of a dedupe key. A nomination is a PAIR, so it needs both ids.
CREATE OR REPLACE FUNCTION public.milestone_entity_key(
  p_entity_type text, p_podcast_id uuid, p_profile_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_entity_type
           WHEN 'podcast'    THEN p_podcast_id::text
           WHEN 'speaker'    THEN p_profile_id::text
           WHEN 'nomination' THEN p_podcast_id::text || '/' || p_profile_id::text
         END
$$;

-- dedupe_key. The third segment is what a repeat of this milestone would have
-- to match to be suppressed, and it differs by trigger shape:
--
--   ladder rule   -> the threshold          ('50')
--   event rule    -> the source row id      (a signature or catalyst uuid)
--   window ladder -> threshold + ISO week   ('50:2026-33')
--   cadence rule  -> ISO week + set hash    ('2026-33:9f2c…')
--
-- The COALESCE(threshold, week) in the table comment covers the first and last
-- shapes; the middle two are why this is a function taking an explicit suffix
-- rather than a generated column. An event rule keyed on the week would let one
-- featured comment per nomination per week through and silently drop the rest,
-- and a window ladder keyed on the threshold alone would fire 'momentum 50'
-- once in the product's lifetime.
CREATE OR REPLACE FUNCTION public.milestone_dedupe_key(
  p_rule_key text, p_entity_type text, p_podcast_id uuid, p_profile_id uuid, p_suffix text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_rule_key || ':' ||
         public.milestone_entity_key(p_entity_type, p_podcast_id, p_profile_id) || ':' ||
         p_suffix
$$;

COMMENT ON FUNCTION public.milestone_iso_week(timestamptz) IS
  'ISO year-week of a timestamp in UTC. Fixed zone so two sessions cannot disagree about which week a cadence event belongs to.';
COMMENT ON FUNCTION public.milestone_dedupe_key(text, text, uuid, uuid, text) IS
  'milestone_events.dedupe_key: rule_key : entity key : suffix, where suffix is the threshold (ladder), the source row id (event), threshold:week (window ladder) or week:set_hash (cadence).';

-- Keep the column comment honest about the two shapes it did not describe.
COMMENT ON COLUMN public.milestone_events.dedupe_key IS
  'Built by public.milestone_dedupe_key(): rule_key || '':'' || entity key || '':'' || suffix. Suffix is the threshold for a ladder rule, the source row id for an event rule, threshold:ISO-week for a rolling-window ladder, and ISO-week:set_hash for a cadence rule. Written by the caller: to_char over a timestamptz is not IMMUTABLE, so this cannot be a generated column.';

-- ===========================================================================
-- 2. The crossing trigger
-- ===========================================================================
--
-- THE POINT OF A STATEMENT-LEVEL TRIGGER WITH A TRANSITION TABLE. A row trigger
-- sees one signature at a time and can only ever ask "does the new total EQUAL a
-- ladder value". Import 30 signatures for a nomination in one statement and that
-- test is true for 30 and false for 5, 10, 15 and 20 — four milestones the
-- product passed and never announced, and no error anywhere to say so.
--
-- With NEW TABLE AS ins the trigger knows how many rows this statement added, so
-- it can reconstruct the count BEFORE the statement (prev = cur - added) and
-- enqueue every ladder value in the half-open interval (prev, cur]. Thirty rows
-- in one statement enqueue 5, 10, 15, 20 and 30. That interval is the whole of
-- the crossing math; everything below is the same expression against a different
-- grouping.
--
-- Every enqueue is ON CONFLICT (dedupe_key) DO NOTHING, so a replayed statement,
-- a concurrent writer, or the nightly reconcile arriving first all collapse to
-- one event.
--
-- AND IT MUST NEVER ABORT THE VOTE. This trigger fires inside the user's INSERT.
-- An unhandled error here rolls that INSERT back, so a broken milestone would
-- become a fan unable to vote. The body is wrapped: on any failure it warns and
-- the vote stands. A missed milestone is recoverable (reconcile_milestone_events
-- picks it up that night); a refused vote is not.
CREATE OR REPLACE FUNCTION public.milestone_signatures_crossed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  BEGIN
    -- 2a. nomination.votes — signatures on one (show, guest) pair.
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'nomination.votes' AND enabled AND ladder IS NOT NULL
    ),
    touched AS (
      SELECT podcast_id, nominee_profile_id, count(*)::int AS added
        FROM ins GROUP BY 1, 2
    ),
    counted AS (
      SELECT t.podcast_id, t.nominee_profile_id, t.added,
             (SELECT count(*)::int FROM public.nomination_signatures s
               WHERE s.podcast_id = t.podcast_id
                 AND s.nominee_profile_id = t.nominee_profile_id) AS cur
        FROM touched t
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'nomination.votes', 'nomination', c.podcast_id, c.nominee_profile_id,
           lv.t, c.cur,
           public.milestone_dedupe_key('nomination.votes', 'nomination',
             c.podcast_id, c.nominee_profile_id, lv.t::text),
           'pending', v_now
      FROM counted c
      CROSS JOIN r
      CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t > c.cur - c.added AND lv.t <= c.cur
    ON CONFLICT (dedupe_key) DO NOTHING;

    -- 2b. speaker.votes — the same nominee's total across every show.
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'speaker.votes' AND enabled AND ladder IS NOT NULL
    ),
    touched AS (
      SELECT nominee_profile_id, count(*)::int AS added FROM ins GROUP BY 1
    ),
    counted AS (
      SELECT t.nominee_profile_id, t.added,
             (SELECT count(*)::int FROM public.nomination_signatures s
               WHERE s.nominee_profile_id = t.nominee_profile_id) AS cur
        FROM touched t
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'speaker.votes', 'speaker', NULL, c.nominee_profile_id,
           lv.t, c.cur,
           public.milestone_dedupe_key('speaker.votes', 'speaker',
             NULL, c.nominee_profile_id, lv.t::text),
           'pending', v_now
      FROM counted c
      CROSS JOIN r
      CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t > c.cur - c.added AND lv.t <= c.cur
    ON CONFLICT (dedupe_key) DO NOTHING;

    -- 2c. podcast.votes — the show's total across every nomination on it.
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'podcast.votes' AND enabled AND ladder IS NOT NULL
    ),
    touched AS (
      SELECT podcast_id, count(*)::int AS added FROM ins GROUP BY 1
    ),
    counted AS (
      SELECT t.podcast_id, t.added,
             (SELECT count(*)::int FROM public.nomination_signatures s
               WHERE s.podcast_id = t.podcast_id) AS cur
        FROM touched t
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'podcast.votes', 'podcast', c.podcast_id, NULL,
           lv.t, c.cur,
           public.milestone_dedupe_key('podcast.votes', 'podcast',
             c.podcast_id, NULL, lv.t::text),
           'pending', v_now
      FROM counted c
      CROSS JOIN r
      CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t > c.cur - c.added AND lv.t <= c.cur
    ON CONFLICT (dedupe_key) DO NOTHING;

    -- 2d. podcast.new_nomination — a guest on this show reaches their first 5.
    --
    -- THE ROW IS WRITTEN AS entity_type='nomination', not 'podcast', and that is
    -- deliberate. The registry files this rule under the podcast because it
    -- belongs on the show's page, but milestone_events_refs_match_type forbids a
    -- profile_id on a podcast-typed row, and its template says
    -- "{{guest_name}} is now nominated for {{podcast_name}}" — a podcast-typed
    -- row could not name the guest. Worse, its dedupe key would be
    -- 'podcast.new_nomination:<show>:5', which fires for the FIRST guest a show
    -- ever gets and never again, on a rule whose whole subject is each new guest.
    -- Writing the pair keeps both the guest and the per-guest dedupe.
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'podcast.new_nomination' AND enabled AND ladder IS NOT NULL
    ),
    touched AS (
      SELECT podcast_id, nominee_profile_id, count(*)::int AS added
        FROM ins GROUP BY 1, 2
    ),
    counted AS (
      SELECT t.podcast_id, t.nominee_profile_id, t.added,
             (SELECT count(*)::int FROM public.nomination_signatures s
               WHERE s.podcast_id = t.podcast_id
                 AND s.nominee_profile_id = t.nominee_profile_id) AS cur
        FROM touched t
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'podcast.new_nomination', 'nomination', c.podcast_id, c.nominee_profile_id,
           lv.t, c.cur,
           public.milestone_dedupe_key('podcast.new_nomination', 'nomination',
             c.podcast_id, c.nominee_profile_id, lv.t::text),
           'pending', v_now
      FROM counted c
      CROSS JOIN r
      CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t > c.cur - c.added AND lv.t <= c.cur
    ON CONFLICT (dedupe_key) DO NOTHING;

  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'milestone_signatures_crossed: milestone detection skipped for this statement (%): %',
      SQLSTATE, SQLERRM;
  END;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS milestone_signatures_crossed ON public.nomination_signatures;
CREATE TRIGGER milestone_signatures_crossed
  AFTER INSERT ON public.nomination_signatures
  REFERENCING NEW TABLE AS ins
  FOR EACH STATEMENT EXECUTE FUNCTION public.milestone_signatures_crossed();

COMMENT ON FUNCTION public.milestone_signatures_crossed() IS
  'Statement-level vote-milestone detector. Uses the NEW TABLE transition table to reconstruct the pre-statement count, so a bulk insert enqueues every ladder value it crossed rather than only the one it landed on. Never raises: a milestone failure must not roll back the vote that caused it.';

-- ===========================================================================
-- 3. Row triggers: the two event rules, and question upvotes
-- ===========================================================================

-- nomination.comment_featured. An admin stars one comment; the milestone is that
-- comment, so the dedupe suffix is the SIGNATURE ID. Keyed on the ISO week
-- instead — which is what COALESCE(threshold, week) would give an event rule
-- whose threshold is NULL — a second featured comment in the same week would
-- collide with the first and be dropped without a trace.
--
-- The WHEN clause carries three conditions and each one earns its place:
-- is_featured actually became true (not an unrelated UPDATE touching the row),
-- it was not already true (unstarring and restarring is not a new milestone),
-- and there is a comment to feature (the post's whole subject is what the fan
-- wrote; a starred blank signature would render a card quoting nothing).
CREATE OR REPLACE FUNCTION public.milestone_signature_featured()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'nomination.comment_featured', 'nomination',
           NEW.podcast_id, NEW.nominee_profile_id, NULL, NULL,
           public.milestone_dedupe_key('nomination.comment_featured', 'nomination',
             NEW.podcast_id, NEW.nominee_profile_id, NEW.id::text),
           'pending', now()
      FROM public.milestone_rules r
     WHERE r.rule_key = 'nomination.comment_featured' AND r.enabled
    ON CONFLICT (dedupe_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'milestone_signature_featured: skipped (%): %', SQLSTATE, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS milestone_signature_featured ON public.nomination_signatures;
CREATE TRIGGER milestone_signature_featured
  AFTER UPDATE OF is_featured ON public.nomination_signatures
  FOR EACH ROW
  WHEN (NEW.is_featured IS TRUE
        AND OLD.is_featured IS DISTINCT FROM TRUE
        AND btrim(COALESCE(NEW.comment, '')) <> '')
  EXECUTE FUNCTION public.milestone_signature_featured();

-- nomination.catalyst_joined. Same shape, keyed on the catalyst row id: two
-- catalysts joining in one week are two milestones.
CREATE OR REPLACE FUNCTION public.milestone_catalyst_joined()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'nomination.catalyst_joined', 'nomination',
           NEW.podcast_id, NEW.nominee_profile_id, NULL, NULL,
           public.milestone_dedupe_key('nomination.catalyst_joined', 'nomination',
             NEW.podcast_id, NEW.nominee_profile_id, NEW.id::text),
           'pending', now()
      FROM public.milestone_rules r
     WHERE r.rule_key = 'nomination.catalyst_joined' AND r.enabled
    ON CONFLICT (dedupe_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'milestone_catalyst_joined: skipped (%): %', SQLSTATE, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS milestone_catalyst_joined ON public.nomination_catalysts;
CREATE TRIGGER milestone_catalyst_joined
  AFTER INSERT ON public.nomination_catalysts
  FOR EACH ROW EXECUTE FUNCTION public.milestone_catalyst_joined();

-- nomination.top_question. One upvote lands, so added = 1 and prev = cur - 1;
-- the crossing test is the same half-open interval as the vote trigger.
--
-- THE DEDUPE IS PER NOMINATION, NOT PER TOPIC, and that is what makes the rule
-- match its name. The milestone is "the top question for this guest crossed N
-- upvotes" — announced once. Keyed per topic, a nomination with six popular
-- questions would post "the top question has 10 upvotes" six times, each about a
-- different question and only one of them actually the top.
--
-- Statements only: a podcast-level topic (no speaker) and a statement-type topic
-- both fail the join and enqueue nothing, because neither has a nomination page
-- for the post to point at.
CREATE OR REPLACE FUNCTION public.milestone_topic_vote_added()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'nomination.top_question' AND enabled AND ladder IS NOT NULL
    ),
    topic AS (
      SELECT t.podcast_id, t.speaker_profile_id,
             (SELECT count(*)::int FROM public.topic_votes tv WHERE tv.topic_id = t.id) AS cur
        FROM public.topics t
       WHERE t.id = NEW.topic_id
         AND t.type = 'question'
         AND t.podcast_id IS NOT NULL
         AND t.speaker_profile_id IS NOT NULL
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'nomination.top_question', 'nomination', tp.podcast_id, tp.speaker_profile_id,
           lv.t, tp.cur,
           public.milestone_dedupe_key('nomination.top_question', 'nomination',
             tp.podcast_id, tp.speaker_profile_id, lv.t::text),
           'pending', now()
      FROM topic tp
      CROSS JOIN r
      CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t > tp.cur - 1 AND lv.t <= tp.cur
    ON CONFLICT (dedupe_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'milestone_topic_vote_added: skipped (%): %', SQLSTATE, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS milestone_topic_vote_added ON public.topic_votes;
CREATE TRIGGER milestone_topic_vote_added
  AFTER INSERT ON public.topic_votes
  FOR EACH ROW EXECUTE FUNCTION public.milestone_topic_vote_added();

-- ===========================================================================
-- 4. Ladder backfill: one implementation, three callers
-- ===========================================================================
--
-- "Every ladder threshold at or below the current count that has no event row"
-- is needed three times, at three different moments, and it must mean the same
-- thing every time or the three drift:
--
--   launch baseline           status 'baseline', all ladder rules
--   hourly window sweep       status 'pending',  the two distinct-count rules
--   nightly reconcile         status 'pending',  all ladder rules
--
-- so it is written once and parameterised by status and rule set. Every INSERT
-- is ON CONFLICT (dedupe_key) DO NOTHING, which is what makes the whole thing
-- idempotent: after the baseline has claimed a threshold, reconcile's identical
-- SELECT inserts nothing, and a second reconcile inserts nothing again.
--
-- The HAVING clause is the bound. Grouping over the source table only ever
-- yields entities that have at least one row, and HAVING drops everything below
-- the ladder's first rung, so a table full of one-vote nominations produces no
-- candidate rows at all rather than one row per pair per rung.
--
-- WHICH ROWS ARE 'pending' AND WHICH ARE 'baseline'. The caller asks for one
-- status and gets it only for rungs ABOVE the highest already recorded for that
-- (rule, entity); anything at or below is written as 'baseline' whatever the
-- caller asked. That is what makes a late-arriving LOWER rung safe. Two ways it
-- happens, both real: a concurrent statement means the trigger records 20 and
-- misses 10, and an admin adds a rung of 25 to a ladder whose entities are
-- already past it. In either case the count has moved on, and posting "10 fans
-- want X" under a board reading 40 is not a milestone, it is a wrong number. It
-- is still recorded, because it did happen.
--
-- Rolling-window rules (speaker.momentum, podcast.momentum) are NOT here. Their
-- key carries an ISO week, so "already passed" is not a fact about the past —
-- next week's key does not exist yet and backfilling it would be inventing one.
-- detect_milestone_windows owns them. Cadence and event rules have no ladder.
CREATE OR REPLACE FUNCTION public.milestone_backfill_ladders(
  p_status text, p_rule_keys text[] DEFAULT NULL)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now   timestamptz := now();
  v_total int := 0;
  v_n     int;
BEGIN
  IF p_status NOT IN ('baseline', 'pending') THEN
    RAISE EXCEPTION 'milestone_backfill_ladders: status must be baseline or pending, got %', p_status;
  END IF;

  -- 4a. nomination.votes — signatures per (show, guest).
  IF p_rule_keys IS NULL OR 'nomination.votes' = ANY (p_rule_keys) THEN
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'nomination.votes' AND enabled AND ladder IS NOT NULL
    ),
    lo AS (SELECT min(lv.t) AS min_rung FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)),
    prev AS (
      SELECT podcast_id, profile_id, max(threshold) AS mx
        FROM public.milestone_events
       WHERE rule_key = 'nomination.votes'
       GROUP BY 1, 2
    ),
    agg AS (
      SELECT podcast_id, nominee_profile_id, count(*)::int AS c
        FROM public.nomination_signatures
       GROUP BY 1, 2
      HAVING count(*) >= (SELECT min_rung FROM lo)
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'nomination.votes', 'nomination', a.podcast_id, a.nominee_profile_id,
           lv.t, a.c,
           public.milestone_dedupe_key('nomination.votes', 'nomination',
             a.podcast_id, a.nominee_profile_id, lv.t::text),
           CASE WHEN lv.t > COALESCE(pv.mx, 0) THEN p_status ELSE 'baseline' END,
           v_now
      FROM agg a
      LEFT JOIN prev pv ON pv.podcast_id = a.podcast_id AND pv.profile_id = a.nominee_profile_id
      CROSS JOIN r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t <= a.c
    ON CONFLICT (dedupe_key) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;

  -- 4b. podcast.new_nomination — same metric, own (single-rung) ladder. Written
  -- as a nomination-typed row for the reason given at 2d.
  IF p_rule_keys IS NULL OR 'podcast.new_nomination' = ANY (p_rule_keys) THEN
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'podcast.new_nomination' AND enabled AND ladder IS NOT NULL
    ),
    lo AS (SELECT min(lv.t) AS min_rung FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)),
    prev AS (
      SELECT podcast_id, profile_id, max(threshold) AS mx
        FROM public.milestone_events
       WHERE rule_key = 'podcast.new_nomination'
       GROUP BY 1, 2
    ),
    agg AS (
      SELECT podcast_id, nominee_profile_id, count(*)::int AS c
        FROM public.nomination_signatures
       GROUP BY 1, 2
      HAVING count(*) >= (SELECT min_rung FROM lo)
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'podcast.new_nomination', 'nomination', a.podcast_id, a.nominee_profile_id,
           lv.t, a.c,
           public.milestone_dedupe_key('podcast.new_nomination', 'nomination',
             a.podcast_id, a.nominee_profile_id, lv.t::text),
           CASE WHEN lv.t > COALESCE(pv.mx, 0) THEN p_status ELSE 'baseline' END,
           v_now
      FROM agg a
      LEFT JOIN prev pv ON pv.podcast_id = a.podcast_id AND pv.profile_id = a.nominee_profile_id
      CROSS JOIN r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t <= a.c
    ON CONFLICT (dedupe_key) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;

  -- 4c. speaker.votes — the guest's total across every show.
  IF p_rule_keys IS NULL OR 'speaker.votes' = ANY (p_rule_keys) THEN
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'speaker.votes' AND enabled AND ladder IS NOT NULL
    ),
    lo AS (SELECT min(lv.t) AS min_rung FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)),
    prev AS (
      SELECT podcast_id, profile_id, max(threshold) AS mx
        FROM public.milestone_events
       WHERE rule_key = 'speaker.votes'
       GROUP BY 1, 2
    ),
    agg AS (
      SELECT nominee_profile_id, count(*)::int AS c
        FROM public.nomination_signatures
       GROUP BY 1
      HAVING count(*) >= (SELECT min_rung FROM lo)
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'speaker.votes', 'speaker', NULL, a.nominee_profile_id,
           lv.t, a.c,
           public.milestone_dedupe_key('speaker.votes', 'speaker',
             NULL, a.nominee_profile_id, lv.t::text),
           CASE WHEN lv.t > COALESCE(pv.mx, 0) THEN p_status ELSE 'baseline' END,
           v_now
      FROM agg a
      LEFT JOIN prev pv ON pv.profile_id = a.nominee_profile_id
      CROSS JOIN r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t <= a.c
    ON CONFLICT (dedupe_key) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;

  -- 4d. podcast.votes — the show's total across every nomination on it.
  IF p_rule_keys IS NULL OR 'podcast.votes' = ANY (p_rule_keys) THEN
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'podcast.votes' AND enabled AND ladder IS NOT NULL
    ),
    lo AS (SELECT min(lv.t) AS min_rung FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)),
    prev AS (
      SELECT podcast_id, profile_id, max(threshold) AS mx
        FROM public.milestone_events
       WHERE rule_key = 'podcast.votes'
       GROUP BY 1, 2
    ),
    agg AS (
      SELECT podcast_id, count(*)::int AS c
        FROM public.nomination_signatures
       GROUP BY 1
      HAVING count(*) >= (SELECT min_rung FROM lo)
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'podcast.votes', 'podcast', a.podcast_id, NULL,
           lv.t, a.c,
           public.milestone_dedupe_key('podcast.votes', 'podcast',
             a.podcast_id, NULL, lv.t::text),
           CASE WHEN lv.t > COALESCE(pv.mx, 0) THEN p_status ELSE 'baseline' END,
           v_now
      FROM agg a
      LEFT JOIN prev pv ON pv.podcast_id = a.podcast_id
      CROSS JOIN r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t <= a.c
    ON CONFLICT (dedupe_key) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;

  -- 4e. speaker.new_show — how many distinct shows want this guest. No single
  -- row-write can see this crossing (the vote that adds a show looks like every
  -- other vote), so it is detected by counting, hourly.
  IF p_rule_keys IS NULL OR 'speaker.new_show' = ANY (p_rule_keys) THEN
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'speaker.new_show' AND enabled AND ladder IS NOT NULL
    ),
    lo AS (SELECT min(lv.t) AS min_rung FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)),
    prev AS (
      SELECT podcast_id, profile_id, max(threshold) AS mx
        FROM public.milestone_events
       WHERE rule_key = 'speaker.new_show'
       GROUP BY 1, 2
    ),
    agg AS (
      SELECT nominee_profile_id, count(DISTINCT podcast_id)::int AS c
        FROM public.nomination_signatures
       GROUP BY 1
      HAVING count(DISTINCT podcast_id) >= (SELECT min_rung FROM lo)
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'speaker.new_show', 'speaker', NULL, a.nominee_profile_id,
           lv.t, a.c,
           public.milestone_dedupe_key('speaker.new_show', 'speaker',
             NULL, a.nominee_profile_id, lv.t::text),
           CASE WHEN lv.t > COALESCE(pv.mx, 0) THEN p_status ELSE 'baseline' END,
           v_now
      FROM agg a
      LEFT JOIN prev pv ON pv.profile_id = a.nominee_profile_id
      CROSS JOIN r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t <= a.c
    ON CONFLICT (dedupe_key) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;

  -- 4f. podcast.nominations — how many distinct guests are nominated on a show.
  -- A guest counts as nominated once they have a signature: nomination_signatures
  -- is the source of truth for a nomination existing at all, so the first vote
  -- and the nomination are the same event.
  IF p_rule_keys IS NULL OR 'podcast.nominations' = ANY (p_rule_keys) THEN
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'podcast.nominations' AND enabled AND ladder IS NOT NULL
    ),
    lo AS (SELECT min(lv.t) AS min_rung FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)),
    prev AS (
      SELECT podcast_id, profile_id, max(threshold) AS mx
        FROM public.milestone_events
       WHERE rule_key = 'podcast.nominations'
       GROUP BY 1, 2
    ),
    agg AS (
      SELECT podcast_id, count(DISTINCT nominee_profile_id)::int AS c
        FROM public.nomination_signatures
       GROUP BY 1
      HAVING count(DISTINCT nominee_profile_id) >= (SELECT min_rung FROM lo)
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'podcast.nominations', 'podcast', a.podcast_id, NULL,
           lv.t, a.c,
           public.milestone_dedupe_key('podcast.nominations', 'podcast',
             a.podcast_id, NULL, lv.t::text),
           CASE WHEN lv.t > COALESCE(pv.mx, 0) THEN p_status ELSE 'baseline' END,
           v_now
      FROM agg a
      LEFT JOIN prev pv ON pv.podcast_id = a.podcast_id
      CROSS JOIN r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t <= a.c
    ON CONFLICT (dedupe_key) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;

  -- 4g. nomination.top_question — the highest upvote count among this guest's
  -- questions on this show. max() per pair, matching the per-nomination dedupe
  -- the row trigger uses.
  IF p_rule_keys IS NULL OR 'nomination.top_question' = ANY (p_rule_keys) THEN
    WITH r AS (
      SELECT ladder FROM public.milestone_rules
       WHERE rule_key = 'nomination.top_question' AND enabled AND ladder IS NOT NULL
    ),
    lo AS (SELECT min(lv.t) AS min_rung FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)),
    prev AS (
      SELECT podcast_id, profile_id, max(threshold) AS mx
        FROM public.milestone_events
       WHERE rule_key = 'nomination.top_question'
       GROUP BY 1, 2
    ),
    per_topic AS (
      SELECT t.id, t.podcast_id, t.speaker_profile_id, count(tv.id)::int AS c
        FROM public.topics t
        JOIN public.topic_votes tv ON tv.topic_id = t.id
       WHERE t.type = 'question'
         AND t.podcast_id IS NOT NULL
         AND t.speaker_profile_id IS NOT NULL
       GROUP BY t.id, t.podcast_id, t.speaker_profile_id
    ),
    agg AS (
      SELECT podcast_id, speaker_profile_id, max(c)::int AS c
        FROM per_topic
       GROUP BY 1, 2
      HAVING max(c) >= (SELECT min_rung FROM lo)
    )
    INSERT INTO public.milestone_events
      (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
       dedupe_key, status, created_at)
    SELECT 'nomination.top_question', 'nomination', a.podcast_id, a.speaker_profile_id,
           lv.t, a.c,
           public.milestone_dedupe_key('nomination.top_question', 'nomination',
             a.podcast_id, a.speaker_profile_id, lv.t::text),
           CASE WHEN lv.t > COALESCE(pv.mx, 0) THEN p_status ELSE 'baseline' END,
           v_now
      FROM agg a
      LEFT JOIN prev pv ON pv.podcast_id = a.podcast_id AND pv.profile_id = a.speaker_profile_id
      CROSS JOIN r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
     WHERE lv.t <= a.c
    ON CONFLICT (dedupe_key) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END IF;

  RETURN v_total;
END;
$$;

COMMENT ON FUNCTION public.milestone_backfill_ladders(text, text[]) IS
  'Inserts one event per (enabled ladder rule, entity, threshold <= current metric) that has no event yet. Rungs above the highest already recorded for that entity get the requested status; rungs at or below it are always baseline, because a late lower rung is history and not news. Shared by the launch baseline, the hourly window sweep and the nightly reconcile. Idempotent via ON CONFLICT (dedupe_key).';

-- ===========================================================================
-- 5. Hourly window sweep
-- ===========================================================================
--
-- The rules no write can observe: a rolling 7-day count that falls as well as
-- rises, two distinct-counts, and a weekly board.
CREATE OR REPLACE FUNCTION public.detect_milestone_windows()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now   timestamptz := now();
  -- ONE clock read, used for both created_at and the week in the dedupe key.
  -- Reading it twice around a Sunday midnight writes a key for one week onto a
  -- row stamped in another, and the duplicate that follows is a second post.
  v_week  text := public.milestone_iso_week(v_now);
  v_since timestamptz := v_now - interval '7 days';
  v_total int := 0;
  v_n     int;
BEGIN
  -- 5a/5b. Momentum. ONLY THE HIGHEST RUNG REACHED, unlike every other ladder
  -- here, and the difference is in the metric rather than in taste. A total
  -- crosses each rung once ever, so emitting all of them is emitting history. A
  -- 7-day count re-enters the same rungs every week, so "every rung at or below
  -- the count" would post 25 AND 50 AND 100 every single week for a speaker
  -- holding steady at 120. The highest rung is also the truer sentence: a
  -- speaker on 60 this week had a 50-vote week, not a 25-vote week.
  --
  -- Ratchets within the week: once 50 is recorded, only 100 can still fire, so a
  -- dip to 30 and a climb back to 60 cannot post a smaller number afterwards.
  --
  -- THE ISO WEEK IN THE KEY IS NOT ENOUGH ON ITS OWN. The metric is a ROLLING
  -- seven days and the key is a CALENDAR week, so they disagree at the boundary:
  -- a speaker sitting on 60 votes posts '50' at 23:07 on Sunday under
  -- 50:2026-33 and posts it again at 00:07 on Monday under 50:2026-34, an hour
  -- later, about the same seven days. The NOT EXISTS puts a real seven days
  -- between two posts of the same rung, which is what the calendar week was
  -- standing in for. A rung the speaker has NOT posted recently still fires the
  -- moment they reach it.
  --
  -- A level that holds does re-fire each week, by design: "50 votes this week"
  -- is a fresh fact every week it is true. The hub labels the rule as weekly
  -- re-firing so that reads as cadence rather than as a duplicate.
  WITH r AS (
    SELECT ladder FROM public.milestone_rules
     WHERE rule_key = 'speaker.momentum' AND enabled AND ladder IS NOT NULL
  ),
  agg AS (
    SELECT nominee_profile_id AS pid, count(*)::int AS c
      FROM public.nomination_signatures
     WHERE created_at >= v_since
     GROUP BY 1
  ),
  pick AS (
    SELECT a.pid, a.c,
           (SELECT max(lv.t) FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
             WHERE lv.t <= a.c) AS t
      FROM agg a
  )
  INSERT INTO public.milestone_events
    (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
     dedupe_key, status, created_at)
  SELECT 'speaker.momentum', 'speaker', NULL, p.pid, p.t, p.c,
         public.milestone_dedupe_key('speaker.momentum', 'speaker',
           NULL, p.pid, p.t::text || ':' || v_week),
         'pending', v_now
    FROM pick p
   WHERE p.t IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.milestone_events e
        WHERE e.rule_key = 'speaker.momentum'
          AND e.profile_id = p.pid
          AND e.threshold = p.t
          AND e.created_at >= v_since)
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  WITH r AS (
    SELECT ladder FROM public.milestone_rules
     WHERE rule_key = 'podcast.momentum' AND enabled AND ladder IS NOT NULL
  ),
  agg AS (
    SELECT podcast_id AS pid, count(*)::int AS c
      FROM public.nomination_signatures
     WHERE created_at >= v_since
     GROUP BY 1
  ),
  pick AS (
    SELECT a.pid, a.c,
           (SELECT max(lv.t) FROM r CROSS JOIN LATERAL unnest(r.ladder) AS lv(t)
             WHERE lv.t <= a.c) AS t
      FROM agg a
  )
  INSERT INTO public.milestone_events
    (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
     dedupe_key, status, created_at)
  SELECT 'podcast.momentum', 'podcast', p.pid, NULL, p.t, p.c,
         public.milestone_dedupe_key('podcast.momentum', 'podcast',
           p.pid, NULL, p.t::text || ':' || v_week),
         'pending', v_now
    FROM pick p
   WHERE p.t IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.milestone_events e
        WHERE e.rule_key = 'podcast.momentum'
          AND e.podcast_id = p.pid
          AND e.threshold = p.t
          AND e.created_at >= v_since)
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- 5c. EVERY ladder rule, through the shared implementation.
  --
  -- Two of them (the distinct-counts) have no write-time detector at all and
  -- can only be found by counting. The other five do have one, and are swept
  -- here anyway so that a rung the trigger missed heals within the hour instead
  -- of waiting for the nightly reconcile. A milestone found a day late is a
  -- post about a number that has already moved on.
  --
  -- Nothing is posted twice for the cost: every insert collides on dedupe_key,
  -- and a rung at or below one already recorded is written as history, not as
  -- something to post (see milestone_backfill_ladders).
  v_total := v_total + public.milestone_backfill_ladders('pending');

  -- 5d. podcast.leaderboard. Fires when the top three genuinely CHANGES, and at
  -- most once a week for a board that does not.
  --
  -- THE HASH COVERS THE ORDERED NOMINEE IDS AND NOTHING ELSE. Hashing the vote
  -- counts alongside them looks more precise and is the difference between a
  -- weekly post and an hourly one: every single vote for any of the three
  -- changes a count, changes the hash, mints a new week:hash key, and posts the
  -- same three names again. Rank order is what the post is about ("this week's
  -- most requested guests"), so rank order is what the hash is of.
  --
  -- The dedupe key still carries the ISO week, so a genuinely new board in the
  -- same week is a new key and posts at once. The NOT EXISTS is what stops the
  -- week ROLLING OVER from reposting a board nobody changed: the same hash
  -- inside seven days is the same board, whatever the calendar says.
  --
  -- Under three nominees there is no top three, so nothing is posted rather
  -- than a board of two padded out to look like three.
  WITH r AS (
    SELECT 1 AS ok FROM public.milestone_rules
     WHERE rule_key = 'podcast.leaderboard' AND enabled
  ),
  ranked AS (
    SELECT podcast_id, nominee_profile_id, count(*)::int AS c,
           row_number() OVER (PARTITION BY podcast_id
                              ORDER BY count(*) DESC, nominee_profile_id) AS rn
      FROM public.nomination_signatures
     GROUP BY 1, 2
  ),
  top3 AS (
    SELECT podcast_id, count(*)::int AS n,
           string_agg(nominee_profile_id::text, ',' ORDER BY rn) AS sig
      FROM ranked
     WHERE rn <= 3
     GROUP BY 1
  ),
  hashed AS (
    SELECT podcast_id, encode(sha256(convert_to(sig, 'UTF8')), 'hex') AS h
      FROM top3 WHERE n >= 3
  )
  INSERT INTO public.milestone_events
    (rule_key, entity_type, podcast_id, profile_id, threshold, metric_value,
     set_hash, dedupe_key, status, created_at)
  SELECT 'podcast.leaderboard', 'podcast', hs.podcast_id, NULL, NULL, NULL,
         hs.h,
         public.milestone_dedupe_key('podcast.leaderboard', 'podcast',
           hs.podcast_id, NULL, v_week || ':' || hs.h),
         'pending', v_now
    FROM hashed hs CROSS JOIN r
   WHERE NOT EXISTS (
     SELECT 1 FROM public.milestone_events e
      WHERE e.rule_key = 'podcast.leaderboard'
        AND e.podcast_id = hs.podcast_id
        AND e.set_hash = hs.h
        AND e.created_at >= v_since)
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- 5e. Cheap, and it shortens the worst case a great deal: a claim abandoned
  -- by a bridge that never answered is back in the queue within the hour rather
  -- than at 04:20 tomorrow.
  PERFORM public.reclaim_stale_claims();

  RETURN v_total;
END;
$$;

COMMENT ON FUNCTION public.detect_milestone_windows() IS
  'Hourly. Detects the milestones no row-write can see: 7-day momentum (highest rung reached, deduped per ISO week), the shows-count and guests-count ladders, and the weekly top-3 board (deduped on ISO week + set hash, so it fires on the cadence AND on a change).';

-- ===========================================================================
-- 6. Reclaim + nightly reconcile
-- ===========================================================================

-- A claimed event is one handed to the bridge that never came back. That happens
-- for reasons detection cannot distinguish (the Edge Function is not deployed,
-- app_configs.project_id is unset, the function died mid-flight), so after an
-- hour the event goes back in the queue rather than sitting claimed forever.
--
-- Called from the HOURLY window sweep and again from the nightly reconcile. The
-- hourly call is what makes the one-hour threshold mean something: on the
-- nightly schedule alone, "reclaimed after an hour" would in practice have meant
-- reclaimed at 04:20 whenever that happened to fall.
--
-- attempts is incremented but nothing is ever marked failed here. A reclaim
-- means "we do not know what happened", and an environment that is merely
-- misconfigured for a day would otherwise permanently fail a backlog of
-- perfectly good milestones. Giving up is a decision for the poster, which knows
-- why it failed.
CREATE OR REPLACE FUNCTION public.reclaim_stale_claims()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n int;
BEGIN
  UPDATE public.milestone_events
     SET status = 'pending', claimed_at = NULL, attempts = attempts + 1
   WHERE status = 'claimed'
     AND claimed_at < now() - interval '1 hour';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

-- Nightly safety net. The triggers are the fast path and the windows sweep is
-- the hourly one; this exists because both can miss. A statement that errored
-- inside the trigger's exception block, a bulk load that ran while a rule was
-- disabled, a restore from backup: all leave a threshold passed with no event,
-- and nothing else would ever notice.
--
-- It inserts at 'pending', so a threshold genuinely missed still posts. The
-- launch baseline is what stops that from meaning "post everything ever": every
-- threshold passed before the system existed already has a 'baseline' row, and
-- ON CONFLICT (dedupe_key) DO NOTHING makes this a no-op against it.
--
-- IT ALSO EXPIRES. A pending event older than 24 hours has missed its moment:
-- the dispatcher will not claim it (same 24-hour window), and posting "10 fans
-- want X" days after the number passed 40 is worse than not posting. Those rows
-- become 'baseline' with error='expired unposted' — kept as the record that the
-- milestone happened, marked as never sent. This is the half of the flip guard
-- that lives here; the other half (an admin turning posting on baselines the
-- whole backlog in the same transaction) is the admin route's, see
-- task-6-notes.md.
CREATE OR REPLACE FUNCTION public.reconcile_milestone_events()
RETURNS TABLE(inserted int, reclaimed int, expired int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted  int;
  v_reclaimed int;
  v_expired   int;
BEGIN
  v_inserted  := public.milestone_backfill_ladders('pending');
  v_reclaimed := public.reclaim_stale_claims();

  -- After the reclaim, so a claim abandoned days ago is returned to pending and
  -- then judged too old in the same pass, rather than lingering a further night.
  UPDATE public.milestone_events
     SET status = 'baseline', error = 'expired unposted'
   WHERE status = 'pending'
     AND created_at < now() - interval '24 hours';
  GET DIAGNOSTICS v_expired = ROW_COUNT;

  RETURN QUERY SELECT v_inserted, v_reclaimed, v_expired;
END;
$$;

COMMENT ON FUNCTION public.reclaim_stale_claims() IS
  'Returns events claimed more than an hour ago to pending and counts the attempt. Run hourly by detect_milestone_windows and again by the nightly reconcile. Never marks an event failed: a reclaim means the outcome is unknown, not that the milestone is bad.';
COMMENT ON FUNCTION public.reconcile_milestone_events() IS
  'Nightly. Backfills any ladder threshold already passed that has no event row, reclaims stale claims, and expires pending events older than 24 hours to baseline. Idempotent: a second run inserts nothing.';

-- ===========================================================================
-- 7. Dispatcher
-- ===========================================================================
--
-- Every 5 minutes: claim a bounded batch and hand the IDS to the
-- milestone-dispatch Edge Function, which owns rendering and posting. Ids, not
-- payloads: the function re-reads each event, so a payload cannot go stale
-- between the claim and the post, and the request stays small.
--
-- Claiming is the queue discipline. FOR UPDATE SKIP LOCKED means two overlapping
-- runs take disjoint batches instead of blocking or double-posting, and the
-- status change is what stops the next run from picking the same event up.
--
-- IT CHECKS THE KILL SWITCH BEFORE IT CLAIMS. Claiming while posting is off
-- would move every pending event to claimed, where the hourly reclaim returns it
-- to pending, where the next dispatch claims it again: a permanent churn that
-- inflates `attempts` on milestones nobody ever tried to post. Reading the
-- switch first means the system ships dark and the queue simply accumulates.
CREATE OR REPLACE FUNCTION public.dispatch_milestone_events()
RETURNS TABLE(dispatched boolean, claimed int, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now        timestamptz := now();
  v_enabled    boolean;
  v_project_id text;
  v_ids        uuid[];
BEGIN
  -- Fail closed: no config row is "off", never "on with defaults".
  SELECT c.x_posting_enabled INTO v_enabled FROM public.milestone_tweet_config c LIMIT 1;
  IF NOT COALESCE(v_enabled, false) THEN
    RETURN QUERY SELECT false, 0, 'posting disabled'; RETURN;
  END IF;

  WITH picked AS (
    SELECT id
      FROM public.milestone_events
     WHERE status = 'pending'
       -- MAX AGE. Half of the guard against a queue that has been filling while
       -- posting was off: whatever is in there, only the last day of it is
       -- still news. Without this, turning x_posting_enabled on would drain
       -- months of backlog to X at twenty every five minutes. The nightly
       -- reconcile retires what falls out of this window.
       AND created_at >= v_now - interval '24 hours'
     ORDER BY created_at
     LIMIT 20
     FOR UPDATE SKIP LOCKED
  ),
  upd AS (
    UPDATE public.milestone_events e
       SET status = 'claimed', claimed_at = v_now
      FROM picked p
     WHERE e.id = p.id
    RETURNING e.id
  )
  SELECT COALESCE(array_agg(u.id), '{}'::uuid[]) INTO v_ids FROM upd u;

  IF cardinality(v_ids) = 0 THEN
    RETURN QUERY SELECT false, 0, 'nothing pending'; RETURN;
  END IF;

  SELECT value INTO v_project_id FROM public.app_configs WHERE key = 'project_id';
  IF v_project_id IS NULL THEN
    -- The batch stays CLAIMED on purpose. Rolling it back here would re-claim
    -- and re-abandon the same rows every five minutes; leaving it lets
    -- reclaim_stale_claims return it once, an hour later, and the NOTICE says
    -- why the queue looks stuck.
    RAISE NOTICE 'dispatch_milestone_events: app_configs.project_id is not set; % events left claimed for reclaim',
      cardinality(v_ids);
    RETURN QUERY SELECT false, cardinality(v_ids)::int, 'no project_id'; RETURN;
  END IF;

  PERFORM net.http_post(
    url := format('https://%s.supabase.co/functions/v1/milestone-dispatch', v_project_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object('eventIds', to_jsonb(v_ids), 'requestedBy', 'schedule')
  );

  RETURN QUERY SELECT true, cardinality(v_ids)::int, 'dispatched';
END;
$$;

COMMENT ON FUNCTION public.dispatch_milestone_events() IS
  'Every 5 minutes. Claims up to 20 pending events created in the last 24 hours (FOR UPDATE SKIP LOCKED) and posts their ids to the milestone-dispatch Edge Function. Returns early without claiming when milestone_tweet_config.x_posting_enabled is false, so the queue accumulates instead of churning through claim/reclaim.';

-- ===========================================================================
-- 8. Grants. Detection is service-role only, like the tables it writes.
-- ===========================================================================
-- The four trigger functions. A trigger needs no EXECUTE grant to fire, so the
-- only thing a grant here could buy is a caller invoking one outside a trigger
-- context, where TG_OP and NEW are undefined. Same treatment as
-- tg_sync_nominee_profile [20260610100003].
REVOKE EXECUTE ON FUNCTION public.milestone_signatures_crossed()  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.milestone_signature_featured()  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.milestone_catalyst_joined()     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.milestone_topic_vote_added()    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.milestone_iso_week(timestamptz)                 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.milestone_entity_key(text, uuid, uuid)          FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.milestone_dedupe_key(text, text, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.milestone_backfill_ladders(text, text[])        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.detect_milestone_windows()                      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reclaim_stale_claims()                          FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reconcile_milestone_events()                    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_milestone_events()                     FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.milestone_iso_week(timestamptz)                 TO service_role;
GRANT EXECUTE ON FUNCTION public.milestone_entity_key(text, uuid, uuid)          TO service_role;
GRANT EXECUTE ON FUNCTION public.milestone_dedupe_key(text, text, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.milestone_backfill_ladders(text, text[])        TO service_role;
GRANT EXECUTE ON FUNCTION public.detect_milestone_windows()                      TO service_role;
GRANT EXECUTE ON FUNCTION public.reclaim_stale_claims()                          TO service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_milestone_events()                    TO service_role;
GRANT EXECUTE ON FUNCTION public.dispatch_milestone_events()                     TO service_role;

-- ===========================================================================
-- 9. Schedules. Same guard shape as generate-polls-batch: unschedule if present,
-- then schedule, so re-running this file is safe.
-- ===========================================================================
SELECT cron.unschedule('milestone-detect-windows')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'milestone-detect-windows');
SELECT cron.schedule('milestone-detect-windows', '7 * * * *',
  $$SELECT public.detect_milestone_windows();$$);

SELECT cron.unschedule('milestone-reconcile')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'milestone-reconcile');
SELECT cron.schedule('milestone-reconcile', '20 4 * * *',
  $$SELECT public.reconcile_milestone_events();$$);

SELECT cron.unschedule('milestone-dispatch')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'milestone-dispatch');
SELECT cron.schedule('milestone-dispatch', '*/5 * * * *',
  $$SELECT public.dispatch_milestone_events();$$);

-- ===========================================================================
-- 10. LAUNCH BASELINE
-- ===========================================================================
--
-- Everything above this line detects milestones as they happen. This runs once,
-- now, against a database that has been collecting votes for a year — so
-- without it the first reconcile would find thousands of passed thresholds with
-- no event row, insert them all as 'pending', and the queue's first act would be
-- to announce the entire history of the product.
--
-- Baseline rows say "this already happened and needs no post". They occupy the
-- dedupe keys, so every later insert for the same threshold collides and does
-- nothing. The poster must never pick a baseline row up; that is enforced by it
-- selecting 'pending', not by anything here.
--
-- Idempotent (ON CONFLICT DO NOTHING inside milestone_backfill_ladders), so a
-- replay of this migration adds nothing, and bounded by the HAVING floor, so
-- entities below the first rung produce no rows at all.
DO $$
DECLARE
  v_n int;
BEGIN
  v_n := public.milestone_backfill_ladders('baseline');
  RAISE NOTICE 'admin_hub milestone baseline: % already-passed thresholds recorded as baseline (never posted)', v_n;
END $$;
