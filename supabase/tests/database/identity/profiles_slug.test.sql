-- profiles slug generator + auto-slug trigger + profile_type constraints.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(9);

SELECT matches(
  public.generate_profile_slug('Elon Musk'),
  '^elon-musk-[0-9a-f]{6}$',
  'kebab name + 6-hex suffix'
);

SELECT matches(
  public.generate_profile_slug('Łukasz Żółć'),
  '^lukasz-zolc-[0-9a-f]{6}$',
  'unaccent folds non-ASCII'
);

SELECT matches(
  public.generate_profile_slug('@@@'),
  '^profile-[0-9a-f]{6}$',
  'symbols-only input falls back to "profile"'
);

SELECT is(
  (SELECT count(*)::int FROM public.profiles WHERE slug IS NULL),
  0,
  'every inserted profile got a slug from the trigger'
);

SELECT matches(
  (SELECT slug FROM public.profiles WHERE email = 'alice@test.dlogos'),
  '^alice-signer-[0-9a-f]{6}$',
  'auto-slug uses first/last name'
);

SELECT is(
  (SELECT profile_type FROM public.profiles WHERE email = 'alice@test.dlogos'),
  'user',
  'profile_type defaults to user'
);

SELECT lives_ok(
  $$ INSERT INTO public.profiles (first_name, last_name, profile_type, node_type)
     VALUES ('No', 'Handle', 'reserved', 'kol') $$,
  'reserved profile without email or x_handle is allowed'
);

SELECT lives_ok(
  $$ INSERT INTO public.profiles (first_name, last_name, profile_type, dynamic_user_id)
     VALUES ('Wallet', 'Only', 'user', gen_random_uuid()) $$,
  'wallet-only user profile (no email, no x_handle) stays allowed'
);

SELECT throws_ok(
  $$ INSERT INTO public.profiles (first_name, last_name, profile_type)
     VALUES ('Ghost', 'User', 'user') $$,
  '23514', NULL,
  'user profile with no email, x_handle, or wallet anchor is rejected'
);

SELECT * FROM finish();
ROLLBACK;
