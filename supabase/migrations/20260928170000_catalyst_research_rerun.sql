-- Let nominations researched under the old catalyst rules run once more.
--
-- Until now a run asked the model for people only (its notes are mostly outlets and
-- institutions, so two or three names survived) and stopped linking a nomination's
-- existing catalysts at 3. A finished ('done') run is never claimed again by
-- claim_catalyst_research, so those nominations would keep showing 3 tags.
--
-- Clearing the finished run records lets each nomination run once more under the new
-- rules the next time a fan opens a share step. Saved catalysts are untouched: a new
-- run only links and adds. Running, failed and skipped records are left alone (the
-- last two already retry on their own).

DELETE FROM public.nomination_catalyst_research
WHERE status = 'done';
