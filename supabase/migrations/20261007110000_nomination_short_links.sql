-- Nomination short links (t202).
-- Spec: docs/superpowers/specs/2026-09-28-nomination-short-links-design.md
-- Doc:  docs/architecture/short-links.md
--
-- Every nomination gets one readable /d/<speaker>-on-<show> alias on its first
-- vote. The naming lives HERE because votes arrive from several writers (the
-- vote route, the OAuth callback, create_nomination_signature callers,
-- ops-runner's campaign activation, admin seeding) and only a trigger covers all
-- of them. The UNIQUE alias index decides collisions; the ladder below only
-- offers candidates in order.

-- The backfill (section 7) loops over every nomination. Lift the role-level
-- statement timeout (~2 min on prod) for this migration's session. A plain SET:
-- this file has no BEGIN of its own for SET LOCAL to live in.
SET statement_timeout = '15min';

-- ── 1. Who made the alias ──────────────────────────────────────────────────
ALTER TABLE public.url_aliases
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'admin';

DO $$ BEGIN
  ALTER TABLE public.url_aliases
    ADD CONSTRAINT url_aliases_source_check CHECK (source IN ('admin', 'auto'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- At most one auto alias per nomination: two first votes racing each other
-- cannot mint two.
CREATE UNIQUE INDEX IF NOT EXISTS url_aliases_one_auto_per_nomination
  ON public.url_aliases (podcast_id, profile_id)
  WHERE source = 'auto' AND entity_type = 'nomination';

-- ── 2. Naming ──────────────────────────────────────────────────────────────
-- Lowercase, accents folded, split on anything that is not a-z0-9.
CREATE OR REPLACE FUNCTION public.alias_tokens(p_text text)
RETURNS text[]
LANGUAGE sql STABLE
SET search_path = public, extensions, pg_catalog
AS $$
  SELECT coalesce(array_agg(t ORDER BY ord), '{}'::text[])
  FROM regexp_split_to_table(lower(unaccent(coalesce(p_text, ''))), '[^a-z0-9]+') WITH ORDINALITY AS s(t, ord)
  WHERE t <> '';
$$;

-- Whole words joined by '-', stopping before the word that would pass p_max.
CREATE OR REPLACE FUNCTION public.alias_join_capped(p_tokens text[], p_max int)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  v text := '';
  t text;
BEGIN
  FOREACH t IN ARRAY coalesce(p_tokens, '{}'::text[]) LOOP
    IF v = '' THEN
      v := left(t, p_max);
      CONTINUE;
    END IF;
    EXIT WHEN length(v) + 1 + length(t) > p_max;
    v := v || '-' || t;
  END LOOP;
  RETURN v;
END;
$$;

-- The speaker half: first name and full name, honorifics dropped, falling back
-- through username, handle and slug when the name has no Latin letters.
CREATE OR REPLACE FUNCTION public.nomination_alias_speaker(p_profile_id uuid, OUT first_part text, OUT full_part text)
LANGUAGE plpgsql STABLE
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  r record;
  src text;
  toks text[] := '{}'::text[];
  honorifics text[] := ARRAY['dr', 'mr', 'mrs', 'ms', 'sir', 'prof', 'professor', 'rev'];
BEGIN
  SELECT first_name, last_name, username, x_handle, slug INTO r FROM public.profiles WHERE id = p_profile_id;
  FOREACH src IN ARRAY ARRAY[
    trim(coalesce(r.first_name, '') || ' ' || coalesce(r.last_name, '')),
    coalesce(r.username, ''),
    replace(coalesce(r.x_handle, ''), '@', ''),
    regexp_replace(coalesce(r.slug, ''), '-[0-9a-f]{6}$', '')
  ] LOOP
    toks := ARRAY(
      SELECT u.t FROM unnest(public.alias_tokens(src)) WITH ORDINALITY AS u(t, o)
      WHERE NOT (u.t = ANY (honorifics)) ORDER BY u.o
    );
    EXIT WHEN cardinality(toks) > 0;
  END LOOP;
  IF cardinality(toks) = 0 THEN
    toks := ARRAY['guest'];
  END IF;
  first_part := left(toks[1], 28);
  full_part := public.alias_join_capped(toks, 28);
END;
$$;

-- The show half: cut at the FIRST subtitle separator that has text before it,
-- drop a leading article and a trailing generic word, whole words up to 20
-- chars, then no trailing stopword.
--
-- The pattern starts with the lazy `(.*?)` on purpose: in PostgreSQL a regex's
-- overall greediness is that of its first quantified atom, so a leading greedy
-- atom (e.g. `\s*`) would make the whole match as LONG as possible and cut at
-- the last separator ("Theo Von: This Past Weekend w/ …" would keep too much).
-- "in"/"on" are deliberately not trailing stopwords: they end real names ("All-In").
CREATE OR REPLACE FUNCTION public.nomination_alias_show(p_podcast_id uuid)
RETURNS text
LANGUAGE plpgsql STABLE
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_name text;
  v_slug text;
  v_cut text;
  toks text[];
  kept text[];
  lead_words text[] := ARRAY['the', 'a', 'an'];
  trailing_generic text[] := ARRAY['podcast', 'pod', 'show'];
  trailing_stop text[] := ARRAY['of', 'and', 'the', 'a', 'an', 'with', 'for', 'to'];
BEGIN
  SELECT name, slug INTO v_name, v_slug FROM public.podcasts WHERE id = p_podcast_id;
  v_name := coalesce(v_name, '');
  v_cut := (regexp_match(v_name, '^(.*?)\s*(?::|\||–|—|\s-\s|\(|\sw/\s|\swith\s)', 'i'))[1];
  IF v_cut IS NULL OR btrim(v_cut) = '' THEN
    v_cut := v_name;
  END IF;

  toks := public.alias_tokens(v_cut);
  WHILE cardinality(toks) > 1 AND toks[1] = ANY (lead_words) LOOP
    toks := toks[2:];
  END LOOP;
  IF cardinality(toks) > 1 AND toks[cardinality(toks)] = ANY (trailing_generic) THEN
    toks := toks[1:cardinality(toks) - 1];
  END IF;

  kept := string_to_array(public.alias_join_capped(toks, 20), '-');
  WHILE cardinality(kept) > 1 AND kept[cardinality(kept)] = ANY (trailing_stop) LOOP
    kept := kept[1:cardinality(kept) - 1];
  END LOOP;
  IF cardinality(kept) > 0 AND kept[1] <> '' THEN
    RETURN array_to_string(kept, '-');
  END IF;

  toks := public.alias_tokens(v_name);
  IF cardinality(toks) > 0 THEN
    RETURN left(toks[1], 20);
  END IF;
  toks := public.alias_tokens(regexp_replace(coalesce(v_slug, ''), '-[0-9a-f]{8}$', ''));
  IF cardinality(toks) > 0 THEN
    RETURN public.alias_join_capped(toks, 20);
  END IF;
  RETURN 'show';
END;
$$;

-- ── 3. Ensure ──────────────────────────────────────────────────────────────
-- Returns the pair's auto alias, minting it if it has none. Candidates are tried
-- shortest first; ON CONFLICT DO NOTHING against BOTH unique indexes (the alias,
-- and one-auto-per-nomination) is the collision check. A conflict on the second
-- index means a concurrent first vote won, so its alias is read back and returned.
-- Longest candidate: 28 (name) + 4 ("-on-") + 20 (show) + 7 ("-" + 6 hex) = 59,
-- inside url_aliases' 3..60 CHECK.
CREATE OR REPLACE FUNCTION public.ensure_nomination_alias(p_podcast_id uuid, p_profile_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_existing text;
  v_inserted text;
  v_first text;
  v_full text;
  v_show text;
  v_candidate text;
  n int;
BEGIN
  IF p_podcast_id IS NULL OR p_profile_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT alias INTO v_existing FROM public.url_aliases
   WHERE source = 'auto' AND entity_type = 'nomination'
     AND podcast_id = p_podcast_id AND profile_id = p_profile_id;
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.podcasts WHERE id = p_podcast_id)
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_profile_id) THEN
    RETURN NULL;
  END IF;

  SELECT s.first_part, s.full_part INTO v_first, v_full FROM public.nomination_alias_speaker(p_profile_id) AS s;
  v_show := public.nomination_alias_show(p_podcast_id);

  FOR n IN 0..100 LOOP
    CONTINUE WHEN n = 1 AND v_full = v_first;
    v_candidate := CASE
      WHEN n = 0 THEN v_first || '-on-' || v_show
      WHEN n = 1 THEN v_full || '-on-' || v_show
      WHEN n < 100 THEN v_full || '-on-' || v_show || '-' || n::text
      ELSE v_full || '-on-' || v_show || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6)
    END;

    v_inserted := NULL;
    INSERT INTO public.url_aliases (alias, entity_type, podcast_id, profile_id, source)
    VALUES (v_candidate, 'nomination', p_podcast_id, p_profile_id, 'auto')
    ON CONFLICT DO NOTHING
    RETURNING alias INTO v_inserted;
    IF v_inserted IS NOT NULL THEN
      RETURN v_inserted;
    END IF;

    SELECT alias INTO v_existing FROM public.url_aliases
     WHERE source = 'auto' AND entity_type = 'nomination'
       AND podcast_id = p_podcast_id AND profile_id = p_profile_id;
    IF v_existing IS NOT NULL THEN
      RETURN v_existing;
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_nomination_alias(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_nomination_alias(uuid, uuid) TO service_role;

-- ── 4. The trigger: mint on the first vote, never fail the vote ────────────
-- Statement-level with a transition table, like milestone_signatures_crossed
-- (20260820100003): a bulk insert is one pass, and an existing-alias check is an
-- index probe, so only a pair's FIRST vote does real work.
CREATE OR REPLACE FUNCTION public.nomination_signatures_ensure_alias()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT DISTINCT i.podcast_id, i.nominee_profile_id
      FROM ins AS i
     WHERE i.podcast_id IS NOT NULL
       AND i.nominee_profile_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM public.url_aliases AS a
          WHERE a.source = 'auto' AND a.entity_type = 'nomination'
            AND a.podcast_id = i.podcast_id AND a.profile_id = i.nominee_profile_id
       )
  LOOP
    BEGIN
      PERFORM public.ensure_nomination_alias(r.podcast_id, r.nominee_profile_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'nomination_signatures_ensure_alias: no alias for (%, %) (%): %',
        r.podcast_id, r.nominee_profile_id, SQLSTATE, SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'nomination_signatures_ensure_alias: skipped for this statement (%): %', SQLSTATE, SQLERRM;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS nomination_signatures_ensure_alias ON public.nomination_signatures;
CREATE TRIGGER nomination_signatures_ensure_alias
  AFTER INSERT ON public.nomination_signatures
  REFERENCING NEW TABLE AS ins
  FOR EACH STATEMENT EXECUTE FUNCTION public.nomination_signatures_ensure_alias();

COMMENT ON FUNCTION public.nomination_signatures_ensure_alias() IS
  'Mints the auto short link (url_aliases source=auto) for a nomination on its first vote. Never raises: a naming failure must not roll back the vote.';

-- ── 5. The one share link per entity ───────────────────────────────────────
CREATE OR REPLACE VIEW public.share_link_aliases
WITH (security_invoker = true) AS
SELECT DISTINCT ON (entity_type, podcast_id, profile_id)
       entity_type, podcast_id, profile_id, alias, source
  FROM public.url_aliases
 WHERE NOT disabled
 ORDER BY entity_type, podcast_id, profile_id, (source = 'admin') DESC, created_at DESC, alias;

REVOKE ALL ON public.share_link_aliases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.share_link_aliases TO service_role;

COMMENT ON VIEW public.share_link_aliases IS
  'The one share link per entity: the newest enabled admin alias, else the nomination''s auto alias. Every reader (share-links route, vote response, release re-render) uses this.';

-- ── 6. The regen queue ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.share_card_regen_queue (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('podcast', 'speaker', 'nomination')),
  podcast_id  uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id  uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason      text NOT NULL,
  enqueued_at timestamptz NOT NULL DEFAULT now(),
  attempts    int NOT NULL DEFAULT 0,
  last_error  text,
  CONSTRAINT share_card_regen_queue_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

-- NULLS NOT DISTINCT: a podcast or speaker row carries one NULL ref, and a plain
-- unique index would let the same entity queue twice.
CREATE UNIQUE INDEX IF NOT EXISTS share_card_regen_queue_entity
  ON public.share_card_regen_queue (entity_type, podcast_id, profile_id) NULLS NOT DISTINCT;

REVOKE ALL ON public.share_card_regen_queue FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.share_card_regen_queue TO service_role;

COMMENT ON TABLE public.share_card_regen_queue IS
  'Entities whose stored share cards may print the wrong link. Filled by this migration and by the admin links route; drained by scripts/share-cards/regen-queued.ts after each deploy.';

-- ── 7. Backfill ────────────────────────────────────────────────────────────
-- Most-voted first, so the most-supported nominations get the plainest names.
DO $$
DECLARE
  r record;
  n int := 0;
BEGIN
  FOR r IN
    SELECT podcast_id, nominee_profile_id
      FROM public.nomination_signatures
     WHERE podcast_id IS NOT NULL AND nominee_profile_id IS NOT NULL
     GROUP BY podcast_id, nominee_profile_id
     ORDER BY count(*) DESC, min(created_at) ASC
  LOOP
    PERFORM public.ensure_nomination_alias(r.podcast_id, r.nominee_profile_id);
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'nomination short links: ensured % nominations', n;
END $$;

INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, profile_id, reason)
SELECT DISTINCT 'nomination', podcast_id, nominee_profile_id, 'short-links backfill'
  FROM public.nomination_signatures
 WHERE podcast_id IS NOT NULL AND nominee_profile_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO public.share_card_regen_queue (entity_type, podcast_id, profile_id, reason)
SELECT DISTINCT entity_type, podcast_id, profile_id, 'short-links backfill'
  FROM public.url_aliases
 WHERE source = 'admin' AND NOT disabled AND entity_type IN ('podcast', 'speaker')
ON CONFLICT DO NOTHING;
