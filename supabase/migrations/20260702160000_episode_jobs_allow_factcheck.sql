-- Allow the new 'factcheck' job type in episode_jobs.
-- The original pipeline migration (20260612200000) constrained job_type to
-- ('transcript','breakdown'); the worker's breakdown job auto-enqueues
-- 'factcheck' since episode engagement round 2, and the CHECK made that
-- insert fail (silently, per the old enqueueJob 23xxx swallow — fixed in the
-- same PR). Drop whatever CHECK currently guards job_type by definition
-- lookup (name-proof against manual-patch drift), then re-add with the
-- full set.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'episode_jobs'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%job_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.episode_jobs DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.episode_jobs
  ADD CONSTRAINT episode_jobs_job_type_check
  CHECK (job_type IN ('transcript', 'breakdown', 'factcheck'));
