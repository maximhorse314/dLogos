-- Legacy milestone migration (20260820100002).
--
-- TRIMMED BY TASK 8. This file used to assert the whole copy: the ladder taken
-- from `milestone_thresholds`, the templates copied out of
-- `milestone_tweet_templates`, and the history mapped into `milestone_posts`.
-- 20260820100004 DROPS all three source tables, and pgTAP runs against a DB
-- with every migration applied — so those 21 assertions could no longer seed
-- their own inputs, and the file errored on its first reference rather than
-- failing on a claim.
--
-- What is left is what the copy migration did that is still observable: the
-- dead vote notifier it dropped. The copy itself is a one-shot whose inputs no
-- longer exist anywhere, so there is nothing left to re-derive it from; the
-- outcome lives on in `milestone_posts` and `milestone_templates`, which
-- 20260820100001's own test covers.
--
-- The drop itself and the flip it added are covered by
-- milestones_drop_legacy.test.sql. THE REFUSE-GUARD IS NOT COVERED ANYWHERE:
-- it counts rows in a table that no longer exists by the time any test runs, so
-- it can only be exercised against a DB caught mid-deploy. It is desk-checked.
BEGIN;
SELECT plan(3);

-- ===========================================================================
-- The dead notifier is gone. podcast_nomination_votes is the deprecated votes
-- table; nothing writes it, so this AFTER INSERT trigger looked live and had
-- not fired in months. The TABLE stays: historical rows and RPCs still resolve
-- against it.
-- ===========================================================================
SELECT hasnt_trigger('public', 'podcast_nomination_votes', 'podcast_nomination_votes_notifier_trigger',
  'the dead vote notifier trigger is dropped');
SELECT hasnt_function('public', 'call_podcast_nomination_votes_notifier', '{}'::name[],
  'the notifier trigger function is dropped');
SELECT has_table('public', 'podcast_nomination_votes', 'the deprecated votes table itself stays');

SELECT * FROM finish();
ROLLBACK;
