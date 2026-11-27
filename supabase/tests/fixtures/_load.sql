-- Idempotent fixture loader. Wrap each test with BEGIN; \i _load.sql; ... ROLLBACK;
TRUNCATE TABLE
  public.podcast_pledges,
  public.topics,
  public.podcast_nomination_metadata,
  public.nomination_catalysts,
  public.nomination_signatures,
  public.podcasts,
  public.profiles
RESTART IDENTITY CASCADE;

\i supabase/tests/fixtures/nominee_migration_seed.sql
