-- Admin Hub phase 3b, Task 2: fold the LEGACY milestone-tweet tables
-- (20260107220000) into the new milestone tables (20260820100001), and drop the
-- dead vote notifier.
--
-- The legacy system knew exactly one milestone: a nomination crossing a vote
-- threshold. So every row copied here lands under rule_key 'nomination.votes'.
--
-- The legacy tables THEMSELVES stay. The old admin tab still reads them until
-- Task 8 replaces it, and that task's migration drops them. This one only copies.

-- ---------------------------------------------------------------------------
-- 1. Ladder. 20260820100001 already seeded the registry ladder, so this is an
-- override, not a fill: an admin who edited milestone_thresholds in production
-- edited a real setting and their enabled thresholds win. An EMPTY legacy table
-- means nobody ever edited it, and blanking the ladder to NULL there would
-- silently stop the rule from ever firing — hence the EXISTS guard.
-- ---------------------------------------------------------------------------
UPDATE public.milestone_rules
   SET ladder = (SELECT array_agg(DISTINCT t.vote_count ORDER BY t.vote_count)
                   FROM public.milestone_thresholds t
                  WHERE t.enabled)
 WHERE rule_key = 'nomination.votes'
   AND EXISTS (SELECT 1 FROM public.milestone_thresholds t WHERE t.enabled);

-- ---------------------------------------------------------------------------
-- 2. Templates. Copied as ALTERNATES (is_default = false): the registry seed
-- already holds the one default for 'nomination.votes', and
-- milestone_templates_one_default_uidx forbids a second — a copied row claiming
-- is_default would abort the deploy on 23505.
--
-- The new table CHECKs length(btrim(template)) BETWEEN 1 AND 2000; the legacy
-- one does not. A row outside that range is SKIPPED and counted below rather
-- than aborting the migration on 23514 (the 3a hero_order lesson: a NOT EXISTS
-- guard does not catch a CHECK violation).
--
-- The NOT EXISTS keys on the template TEXT, so re-running this migration cannot
-- mint a second copy of the same text.
-- ---------------------------------------------------------------------------
INSERT INTO public.milestone_templates
  (rule_key, name, template, is_default, enabled, created_at, updated_at)
SELECT 'nomination.votes',
       COALESCE(NULLIF(btrim(l.name), ''), 'Legacy ' || l.seq),
       l.template,
       false,
       l.enabled,
       l.created_at,
       l.updated_at
  FROM (
        SELECT t.id, t.name, t.template, t.enabled, t.created_at, t.updated_at,
               row_number() OVER (ORDER BY t.created_at, t.id) AS seq
          FROM public.milestone_tweet_templates t
         WHERE length(btrim(t.template)) BETWEEN 1 AND 2000
       ) l
 WHERE NOT EXISTS (
   SELECT 1 FROM public.milestone_templates m
    WHERE m.rule_key = 'nomination.votes'
      AND m.template = l.template);

DO $$
DECLARE
  v_skipped int;
BEGIN
  SELECT count(*) INTO v_skipped
    FROM public.milestone_tweet_templates t
   WHERE length(btrim(t.template)) NOT BETWEEN 1 AND 2000;
  RAISE NOTICE 'admin_hub milestone_templates backfill: % legacy templates were empty or over 2000 chars and were not migrated', v_skipped;
END $$;

-- ---------------------------------------------------------------------------
-- 3. History -> posts. The legacy row is keyed by (podcast_id, x_handle); the
-- new table is keyed by typed refs, so the handle must resolve to a profile.
--
-- HANDLE SHAPE: the legacy column carries whatever its writer put there. The
-- edge function wrote profiles.x_handle verbatim (canonical '@lowercase'),
-- while the live admin routes that read this table resolve it as
-- '@' + handle.replace(/^@/, '').toLowerCase() — i.e. they already defend
-- against both shapes. This join does the same, rather than the bare-handle
-- join 3a's custom_share_templates uses, because a '@'-prefixed value there
-- would build '@@handle' and match nothing: the migration would report success
-- having copied zero rows. profiles.x_handle is UNIQUE and CHECK-constrained to
-- lowercase (20260429), so this matches at most one profile.
--
-- CONTENT HASH: convert_to(text, 'UTF8'), never text::bytea. The cast is an I/O
-- conversion that runs byteain over the string, so a single backslash in a real
-- tweet raises 22P02 and aborts the whole deploy, and a leading '\x' would be
-- read as hex and hash bytes no Node sha256 would ever produce. convert_to takes
-- the literal UTF-8 bytes, which is what a TS hasher sees.
--
-- Status map: sent -> sent, failed -> failed, test_mode -> test_mode,
-- pending -> failed with error 'legacy pending'. A legacy 'pending' row is a
-- send that was queued and never resolved; the new table's honest state for
-- that is failed, not 'posting' (nothing is going to pick it up).
-- ---------------------------------------------------------------------------
INSERT INTO public.milestone_posts
  (rule_key, entity_type, podcast_id, profile_id, content, content_hash,
   tweet_id, status, is_test, source, error, created_at, updated_at)
SELECT 'nomination.votes',
       'nomination',
       h.podcast_id,
       p.id,
       h.tweet_content,
       encode(sha256(convert_to(h.tweet_content, 'UTF8')), 'hex'),
       h.tweet_id,
       CASE h.status
         WHEN 'sent'      THEN 'sent'
         WHEN 'failed'    THEN 'failed'
         WHEN 'test_mode' THEN 'test_mode'
         ELSE 'failed'
       END,
       h.is_test,
       'auto',
       CASE WHEN h.status = 'pending' THEN 'legacy pending' ELSE h.error_message END,
       h.created_at,
       h.updated_at
  FROM public.milestone_tweet_history h
  JOIN public.profiles p
    ON lower(p.x_handle) = '@' || lower(regexp_replace(h.x_handle, '^@', ''))
 WHERE NOT EXISTS (
   SELECT 1 FROM public.milestone_posts m
    WHERE m.rule_key = 'nomination.votes'
      AND m.entity_type = 'nomination'
      AND m.podcast_id = h.podcast_id
      AND m.profile_id = p.id
      AND m.created_at = h.created_at
      AND m.content_hash = encode(sha256(convert_to(h.tweet_content, 'UTF8')), 'hex'));

-- The join above is an INNER join: a legacy row whose handle resolves to no
-- profile is NOT migrated. Say so in the deploy log rather than dropping it in
-- silence (the count is 0 on a healthy DB).
DO $$
DECLARE
  v_unmapped int;
BEGIN
  SELECT count(*) INTO v_unmapped
    FROM public.milestone_tweet_history h
    LEFT JOIN public.profiles p
      ON lower(p.x_handle) = '@' || lower(regexp_replace(h.x_handle, '^@', ''))
   WHERE p.id IS NULL;
  RAISE NOTICE 'admin_hub milestone_posts backfill: % legacy history rows had no matching profile and were not migrated', v_unmapped;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Drop the dead notifier. podcast_nomination_votes is the DEPRECATED votes
-- table (a3/CLAUDE.md): nothing in app code inserts into it, so this AFTER
-- INSERT trigger has not fired in production for months while looking live.
-- The TABLE stays (historical rows and RPCs still resolve against it); only the
-- trigger and its function go.
--
-- supabase/seed.sql used to DISABLE/ENABLE this trigger around its bulk load;
-- those two lines are removed in the same change, because ALTER TABLE ...
-- DISABLE TRIGGER has no IF EXISTS and would abort every local reset and every
-- Supabase preview branch created after this migration.
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS podcast_nomination_votes_notifier_trigger
  ON public.podcast_nomination_votes;
DROP FUNCTION IF EXISTS public.call_podcast_nomination_votes_notifier();
