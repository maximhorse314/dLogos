-- Admin-managed short links: dlogos.xyz/d/<alias> → the page's canonical URL.
--
-- THE TABLE STORES A TARGET, NEVER A PATH (Ankit's decision). An alias points at
-- a ROW — typed refs + a per-kind CHECK, the same shape admin_entity_notes uses —
-- and `pages/d/[alias].tsx` derives the destination from the entity's CURRENT
-- slugs at request time. A stored `/podcasts/old-slug` would rot the moment a
-- podcast is renamed, and the alias exists precisely to be the URL that does not.
--
-- The refs CASCADE: a deleted podcast or profile takes its aliases with it rather
-- than leaving a link that resolves to a 404 nobody can find to remove.

CREATE TABLE IF NOT EXISTS public.url_aliases (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Lowercase kebab, 3–60. Enforced HERE and not only in zod: the alias is the
  -- lookup key of a public URL, so a mixed-case row written by any other path
  -- would be a link that resolves for its author and 404s for everyone else.
  alias       text NOT NULL UNIQUE
                CHECK (alias ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(alias) BETWEEN 3 AND 60),
  entity_type text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  podcast_id  uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id  uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Retire a link without freeing its alias: a disabled row still holds the name,
  -- so a link printed on something cannot be silently re-pointed at another page.
  disabled    boolean NOT NULL DEFAULT false,
  -- auth.users.id, nullable: an admin on the custom-JWT path has no Supabase user
  -- and an unattributed row beats a rejected write (see adminGate.adminUserId).
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT url_aliases_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

-- The hub lists a page's own aliases; the redirect reads by alias (already unique).
CREATE INDEX IF NOT EXISTS url_aliases_entity_idx
  ON public.url_aliases (entity_type, podcast_id, profile_id, created_at DESC);

DROP TRIGGER IF EXISTS url_aliases_updated_at ON public.url_aliases;
CREATE TRIGGER url_aliases_updated_at
  BEFORE UPDATE ON public.url_aliases
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Service-role only. The redirect page reads with the service client; nothing in
-- the browser needs the mapping, and a readable table is a list of every short
-- link we have ever handed out.
REVOKE ALL ON public.url_aliases FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.url_aliases TO service_role;

COMMENT ON TABLE public.url_aliases IS
  'Admin short links served at /d/<alias>. Points at a ROW (typed refs, CHECK-enforced); the destination is derived from current slugs at request time, never stored.';
