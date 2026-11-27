-- ============================================================================
-- Pledging P5 (P5-R3): ONE active pledge per (backer, nomination).
--
-- P0 shipped exactly half of this rule. `podcast_pledges_pending_draft_key`
-- (20260812100104) is `WHERE status = 'pending'`, so a backer can hold at most
-- one open DRAFT per nomination -- and any number of CONFIRMED ones. That is
-- what made `getAllowedActions`'s `can_pledge_more: true` a hardcoded literal
-- rather than a derived fact, and it is why the rail banner could not say
-- "you pledged $X" without a footnote explaining which of several it meant.
--
-- P5-R3 settles the product rule: while the pledge is pending, "pledge more" is
-- a REDRAFT of the existing draft (the machinery already exists and is already
-- honest, because a material redraft clears the affirmation and supersedes the
-- consent). After confirmation and before any charge, changing the amount is
-- revoke-plus-new-pledge. So at most one pledge may OCCUPY THE SLOT at a time.
--
-- WHY THE PREDICATE IS `pledge_counts_publicly` AND NOT A STATUS LIST.
-- Reusing it is the point, not a shortcut: the slot and the public pot then
-- agree by construction. Its membership is
--   confirmed x {active, scheduled_for_charge, charging, charged, failed}
-- so a curable decline HOLDS the slot (correct -- the backer has not withdrawn
-- their commitment, and P4-R2 keeps that pledge counting publicly), and every
-- terminal state (expired, canceled, refunded) RELEASES it (correct -- that is
-- the revoke-plus-new path P5-R3 names). Pillar 5, one predicate many readers:
-- inlining the status list here would be a second definition of "does this
-- pledge count", which is the divergence the predicate was created to end.
--
-- WHY A PARTIAL UNIQUE INDEX AND NOT A TRIGGER.
-- The index raises 23505, which every writer already handles as a uniqueness
-- conflict, so P5 mints NO new SQLSTATE. A BEFORE INSERT trigger would have
-- needed one (PLD05 was reserved for exactly that and is deliberately left
-- unminted). The index is also the only form that holds under concurrency
-- without a lock: two simultaneous confirmations of two drafts race into the
-- same slot, and one of them loses at the index rather than both passing a
-- read-then-write check.
--
-- THE COUPLING THIS CREATES, WHICH POSTGRES WILL NOT WARN ABOUT.
-- An index whose predicate calls a user-defined function is pinned to that
-- function's body AS IT WAS WHEN THE INDEX WAS BUILT. A later
-- `CREATE OR REPLACE FUNCTION public.pledge_counts_publicly(...)` that changes
-- the membership does NOT rebuild this index: rows that should now be in it are
-- missing, rows that should not be are still there, and the uniqueness it
-- enforces silently stops matching the predicate's current meaning. So:
--
--   CHANGING `pledge_counts_publicly` REQUIRES
--     REINDEX INDEX public.podcast_pledges_active_nomination_slot;
--   IN THE SAME MIGRATION.
--
-- That obligation is restated in the index comment (so `\d+ podcast_pledges`
-- carries it) and belongs in docs/architecture/pledging.md's predicate section.
--
-- backer_id IS NULLABLE and `ON DELETE SET NULL`, and NULLs are DISTINCT in a
-- unique index. That is the behaviour we want: a deleted account leaves its
-- pledges intact with a null backer, and two such orphans must not collide with
-- each other over a slot neither of them can occupy any more.
-- ============================================================================

-- Precondition survey. Real rows may violate this, and a violation is a
-- decision (which extra pledge is retired) rather than something to work
-- around, so the migration names the count and stops.
DO $$
DECLARE
  v_violating_groups INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_violating_groups
  FROM (
    SELECT 1
    FROM public.podcast_pledges
    WHERE backer_id IS NOT NULL
      AND public.pledge_counts_publicly(status, conditional_status)
    GROUP BY backer_id, podcast_id, COALESCE(nominee_profile_id::text, 'general')
    HAVING COUNT(*) > 1
  ) AS violations;

  IF v_violating_groups > 0 THEN
    RAISE EXCEPTION
      'podcast_pledges already holds % (backer, podcast, nominee) group(s) with more than one slot-occupying pledge; retire the extras before podcast_pledges_active_nomination_slot can be created',
      v_violating_groups;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS podcast_pledges_active_nomination_slot
  ON public.podcast_pledges (
    backer_id,
    podcast_id,
    (COALESCE(nominee_profile_id::text, 'general'))
  )
  WHERE public.pledge_counts_publicly(status, conditional_status);

COMMENT ON INDEX public.podcast_pledges_active_nomination_slot IS
  'P5-R3: at most one slot-occupying pledge per (backer, podcast, nominee). '
  'Slot membership IS pledge_counts_publicly(), so the slot and the public pot '
  'cannot disagree: a curable decline holds the slot, every terminal state '
  'releases it. Raises 23505, which lib/pledging maps to "you already have a '
  'pledge here". COUPLING: this index is pinned to the body '
  'pledge_counts_publicly had when it was built, so any CREATE OR REPLACE that '
  'changes that membership MUST run REINDEX INDEX '
  'public.podcast_pledges_active_nomination_slot in the same migration. '
  'backer_id is nullable and NULLs are distinct here on purpose -- orphaned '
  'pledges from a deleted account must not collide over a slot.';
