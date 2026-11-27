-- profiles becomes the single identity table:
--  * slug: durable URL-safe identifier for every profile (replaces x_handle as key)
--  * profile_type: 'user' (claimed) vs 'reserved' (scraped/imported public figure)
--  * scraped columns moved over from reserved_profiles
-- See docs/superpowers/specs/2026-06-10-profiles-consolidation-slug-migration-design.md

-- 1. Slug generator: "<kebab-name>-<6 hex chars>".
-- search_path includes extensions: unaccent + pgcrypto's gen_random_bytes live there on Supabase.
CREATE OR REPLACE FUNCTION public.generate_profile_slug(p_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_base    TEXT;
  v_suffix  TEXT;
  v_slug    TEXT;
  v_attempt INT := 0;
BEGIN
  v_base := lower(unaccent(coalesce(NULLIF(trim(p_name), ''), 'profile')));
  v_base := regexp_replace(v_base, '[^a-z0-9]+', '-', 'g');
  v_base := regexp_replace(v_base, '^-+|-+$', '', 'g');
  IF v_base = '' THEN
    v_base := 'profile';
  END IF;
  IF length(v_base) > 50 THEN
    v_base := substring(v_base FROM 1 FOR 50);
    v_base := regexp_replace(v_base, '-+$', '', 'g');
  END IF;
  LOOP
    v_suffix := substring(encode(gen_random_bytes(8), 'hex'), 1, 6);
    v_slug := v_base || '-' || v_suffix;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE slug = v_slug);
    v_attempt := v_attempt + 1;
    IF v_attempt > 10 THEN
      RAISE EXCEPTION 'generate_profile_slug: no unique slug after 10 attempts for %', p_name;
    END IF;
  END LOOP;
  RETURN v_slug;
END;
$$;

-- 2. New columns (IF NOT EXISTS — x_follower_count may already exist on profiles).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS profile_type TEXT NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS x_follower_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS wikidata_metadata JSONB,
  ADD COLUMN IF NOT EXISTS ai_research JSONB,
  ADD COLUMN IF NOT EXISTS ai_updated_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_profile_type_check CHECK (profile_type IN ('user', 'reserved'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Identity-anchor CHECK. The original profiles_contact_not_null was dropped
-- by 20250601000024 because the Dynamic wallet flow creates profiles with
-- neither email nor x_handle. Prod confirmed to have no anchorless rows
-- (2026-06-10), so we re-add the guard with the wallet anchor included:
-- a 'user' row must have email OR x_handle OR dynamic_user_id; 'reserved'
-- rows (scraped/imported public figures, possibly X-less) are exempt.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_contact_not_null;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_contact_not_null
  CHECK (
    profile_type = 'reserved'
    OR email IS NOT NULL
    OR x_handle IS NOT NULL
    OR dynamic_user_id IS NOT NULL
  );

-- 4. Auto-slug on INSERT when the writer didn't provide one.
CREATE OR REPLACE FUNCTION public.tg_profiles_auto_slug()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
  IF NEW.slug IS NULL THEN
    NEW.slug := public.generate_profile_slug(
      coalesce(
        NULLIF(trim(coalesce(NEW.first_name, '') || ' ' || coalesce(NEW.last_name, '')), ''),
        NULLIF(NEW.username, ''),
        NULLIF(regexp_replace(coalesce(NEW.x_handle, ''), '^@', ''), ''),
        'profile'
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_auto_slug ON public.profiles;
CREATE TRIGGER profiles_auto_slug
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_profiles_auto_slug();

-- 5. Create the unique index BEFORE the backfill so the generator's
-- collision probe (EXISTS … WHERE slug = v_slug) is indexed — O(P log P)
-- instead of O(P²). NULL slugs don't violate a UNIQUE constraint.
DO $$ BEGIN
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_slug_unique UNIQUE (slug);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 6. Backfill every existing row, then lock the column down.
UPDATE public.profiles
SET slug = public.generate_profile_slug(
  coalesce(
    NULLIF(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''),
    NULLIF(username, ''),
    NULLIF(regexp_replace(coalesce(x_handle, ''), '^@', ''), ''),
    'profile'
  ))
WHERE slug IS NULL;

ALTER TABLE public.profiles ALTER COLUMN slug SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_reserved
  ON public.profiles (profile_type) WHERE profile_type = 'reserved';

COMMENT ON COLUMN public.profiles.slug IS
  'Durable URL-safe identifier, e.g. "elon-musk-a7b2c9". Auto-generated; immutable by convention. Replaces x_handle as the public key for profiles.';
COMMENT ON COLUMN public.profiles.profile_type IS
  '''user'' = claimed account; ''reserved'' = scraped/imported public figure (no auth attached). Claim flow flips reserved -> user.';
