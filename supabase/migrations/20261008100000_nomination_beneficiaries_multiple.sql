-- ============================================================================
-- Pledging: up to THREE beneficiaries per nomination, each with its own
-- "chosen by" attribution. Rulings (Ankit, 2026-10-07):
--
--   * An admin sets 1-3 beneficiaries per nomination (or per show default).
--   * A fan picks ONE of them per pledge. The pledge row, its consent text and
--     its EIN still name exactly one organization, so the money model, the
--     receipts and remittance are unchanged.
--   * Each beneficiary says who chose it: dLogos, the speaker, the show or the
--     fans (chosen_by). An admin sets it; NULL keeps the old derivation from
--     set_by_role (podcaster -> show, otherwise dLogos).
--   * Once real pledges exist, only ADDING is allowed: a beneficiary that a
--     freezing pledge names cannot be moved, re-keyed or removed. The freeze is
--     now PER ROW (per organization) instead of per nomination.
--
-- Shape:
--   position   1-3, the order surfaces show them in. Position 1 is the default
--              a pledge falls back to when the client names none.
--   chosen_by  'dlogos' | 'speaker' | 'show' | 'fans', or NULL (derived).
--
-- The one-per-nomination unique index is replaced by two: one org per
-- nomination at most once, and one row per position. The position CHECK caps a
-- nomination at three rows.
-- ============================================================================

ALTER TABLE public.nomination_beneficiaries
  ADD COLUMN IF NOT EXISTS position SMALLINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS chosen_by TEXT;

ALTER TABLE public.nomination_beneficiaries
  DROP CONSTRAINT IF EXISTS nomination_beneficiaries_position_check;
ALTER TABLE public.nomination_beneficiaries
  ADD CONSTRAINT nomination_beneficiaries_position_check
  CHECK (position BETWEEN 1 AND 3);

ALTER TABLE public.nomination_beneficiaries
  DROP CONSTRAINT IF EXISTS nomination_beneficiaries_chosen_by_check;
ALTER TABLE public.nomination_beneficiaries
  ADD CONSTRAINT nomination_beneficiaries_chosen_by_check
  CHECK (chosen_by IS NULL OR chosen_by IN ('dlogos', 'speaker', 'show', 'fans'));

DROP INDEX IF EXISTS public.nomination_beneficiaries_nomination_key;

CREATE UNIQUE INDEX IF NOT EXISTS nomination_beneficiaries_position_key
  ON public.nomination_beneficiaries (
    podcast_id,
    (COALESCE(nominee_profile_id::text, 'general')),
    position
  );

CREATE UNIQUE INDEX IF NOT EXISTS nomination_beneficiaries_organization_key
  ON public.nomination_beneficiaries (
    podcast_id,
    (COALESCE(nominee_profile_id::text, 'general')),
    organization_id
  );

COMMENT ON COLUMN public.nomination_beneficiaries.position IS
  'Display order, 1-3. A nomination (or show default) holds at most three '
  'beneficiaries. Position 1 is the one a pledge uses when the client names none.';

COMMENT ON COLUMN public.nomination_beneficiaries.chosen_by IS
  'Who chose this beneficiary, as the fan-facing "Chosen by" label states it: '
  'dlogos, speaker, show or fans. Set by a dLogos admin. NULL derives from '
  'set_by_role (podcaster -> show, otherwise dlogos).';

-- ─── The freeze, per row ─────────────────────────────────────────────────────
-- A freezing pledge pins the row whose organization it names. A pledge with no
-- recipient recorded (pre-snapshot rows) pins every row on its nomination,
-- which is the conservative reading: we cannot tell which charity it named.
-- An UPDATE that changes only position, chosen_by or the snapshots is not a
-- move and passes, as before.
CREATE OR REPLACE FUNCTION public.tg_nomination_beneficiaries_freeze()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_has_freezing_pledge BOOLEAN;
BEGIN
  -- Nested on purpose: NEW is not assigned in a DELETE trigger.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
       AND NEW.podcast_id IS NOT DISTINCT FROM OLD.podcast_id
       AND NEW.nominee_profile_id IS NOT DISTINCT FROM OLD.nominee_profile_id THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.podcast_pledges pp
    WHERE pp.podcast_id = OLD.podcast_id
      AND COALESCE(pp.nominee_profile_id::text, 'general')
          = COALESCE(OLD.nominee_profile_id::text, 'general')
      AND (pp.recipient_organization_id IS NULL
           OR pp.recipient_organization_id = OLD.organization_id)
      AND public.pledge_freezes_beneficiary(pp.id, pp.status, pp.conditional_status)
  ) INTO v_has_freezing_pledge;

  IF v_has_freezing_pledge
     AND NOT public.pledge_beneficiary_freeze_override_active() THEN
    RAISE EXCEPTION
      'nomination_beneficiaries: the beneficiary % for podcast % / nominee % is frozen because a pledge naming it is still live or was charged',
      OLD.organization_id, OLD.podcast_id, COALESCE(OLD.nominee_profile_id::text, 'general')
      USING ERRCODE = 'PLD02';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_nomination_beneficiaries_freeze()
  FROM PUBLIC, anon, authenticated;

-- ─── Freeze counts per organization, for the admin pane ─────────────────────
-- out_organization_id NULL is the pre-snapshot case above: it counts against
-- every row on the nomination. Defined through pledge_freezes_beneficiary so the
-- pane and the trigger cannot disagree.
CREATE OR REPLACE FUNCTION public.nomination_beneficiary_freeze_counts_by_org(
  p_podcast_ids UUID[]
)
RETURNS TABLE (
  out_podcast_id UUID,
  out_nominee_key TEXT,
  out_organization_id UUID,
  out_freezing_pledge_count BIGINT
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    pp.podcast_id,
    COALESCE(pp.nominee_profile_id::text, 'general'),
    pp.recipient_organization_id,
    COUNT(*)
  FROM public.podcast_pledges pp
  WHERE pp.podcast_id = ANY(p_podcast_ids)
    AND public.pledge_freezes_beneficiary(pp.id, pp.status, pp.conditional_status)
  GROUP BY pp.podcast_id, COALESCE(pp.nominee_profile_id::text, 'general'), pp.recipient_organization_id;
$$;

REVOKE ALL ON FUNCTION public.nomination_beneficiary_freeze_counts_by_org(UUID[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nomination_beneficiary_freeze_counts_by_org(UUID[]) TO service_role;

COMMENT ON FUNCTION public.nomination_beneficiary_freeze_counts_by_org(UUID[]) IS
  'Per (nomination, organization) count of pledges that freeze a beneficiary row. '
  'A NULL out_organization_id is a pledge with no recipient recorded, which freezes '
  'every row on its nomination (tg_nomination_beneficiaries_freeze).';

-- ─── The page read: every beneficiary, primary first ────────────────────────
-- Same signature and the same top-level shape as before (the primary, i.e. the
-- lowest position that is eligible), plus `beneficiaries`: every eligible row in
-- position order. Ineligible rows are skipped; if a tier has rows but none is
-- eligible the function returns NULL rather than falling to the next tier, the
-- same S21 rule as before.
CREATE OR REPLACE FUNCTION public.get_nomination_page_beneficiary(
  p_podcast_slug TEXT,
  p_nominee_slug TEXT
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id      UUID;
  v_podcast_cfg     JSONB;
  v_pledge_enabled  BOOLEAN;
  v_nominee_id      UUID;
  v_tier_nominee    UUID;
  v_tier_found      BOOLEAN := FALSE;
  v_list            JSONB;
  v_org             public.verified_organizations%ROWTYPE;
  v_default_org_raw TEXT;
BEGIN
  SELECT id, page_config INTO v_podcast_id, v_podcast_cfg
  FROM public.podcasts
  WHERE slug = p_podcast_slug;

  IF v_podcast_id IS NULL THEN
    RETURN NULL;
  END IF;

  v_pledge_enabled := COALESCE((v_podcast_cfg->>'pledge_enabled')::boolean, FALSE);
  IF NOT v_pledge_enabled THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_nominee_id
  FROM public.profiles
  WHERE slug = p_nominee_slug;

  -- Tier 1 (the nomination's own rows), then tier 2 (the show default rows).
  IF v_nominee_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.nomination_beneficiaries
    WHERE podcast_id = v_podcast_id AND nominee_profile_id = v_nominee_id
  ) THEN
    v_tier_nominee := v_nominee_id;
    v_tier_found := TRUE;
  ELSIF EXISTS (
    SELECT 1 FROM public.nomination_beneficiaries
    WHERE podcast_id = v_podcast_id AND nominee_profile_id IS NULL
  ) THEN
    v_tier_nominee := NULL;
    v_tier_found := TRUE;
  END IF;

  IF v_tier_found THEN
    SELECT jsonb_agg(item ORDER BY pos)
      INTO v_list
    FROM (
      SELECT
        nb.position AS pos,
        jsonb_build_object(
          'assignment_id', nb.id,
          'position', nb.position,
          'chosen_by', COALESCE(
            nb.chosen_by,
            CASE WHEN nb.set_by_role = 'podcaster' THEN 'show' ELSE 'dlogos' END
          ),
          'set_by_role', CASE WHEN nb.set_by_role = 'podcaster' THEN 'podcaster' ELSE 'admin' END,
          'is_podcast_default', nb.nominee_profile_id IS NULL,
          'source', CASE WHEN nb.nominee_profile_id IS NOT DISTINCT FROM v_nominee_id
                         THEN 'nomination' ELSE 'podcast_default' END,
          'organization', to_jsonb(vo),
          'organization_name_snapshot', COALESCE(nb.organization_name_snapshot, vo.name),
          'organization_ein_snapshot', COALESCE(nb.organization_ein_snapshot, vo.ein)
        ) AS item
      FROM public.nomination_beneficiaries nb
      JOIN public.verified_organizations vo
        ON vo.id = nb.organization_id
       AND vo.is_active = TRUE
       AND vo.is_501c3_verified = TRUE
      WHERE nb.podcast_id = v_podcast_id
        AND nb.nominee_profile_id IS NOT DISTINCT FROM v_tier_nominee
    ) ranked;

    -- Rows exist but none is eligible: refuse, never fall to the global default.
    IF v_list IS NULL OR jsonb_array_length(v_list) = 0 THEN
      RETURN NULL;
    END IF;

    RETURN (v_list->0) || jsonb_build_object('beneficiaries', v_list);
  END IF;

  -- Tier 3: the global default, fail-safe exactly as before.
  BEGIN
    SELECT value INTO v_default_org_raw
    FROM public.app_configs
    WHERE key = 'pledge_default_organization_id';
  EXCEPTION WHEN OTHERS THEN
    v_default_org_raw := NULL;
  END;

  IF v_default_org_raw IS NULL
     OR trim(v_default_org_raw) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_org
  FROM public.verified_organizations
  WHERE id = trim(v_default_org_raw)::uuid
    AND is_active = TRUE
    AND is_501c3_verified = TRUE;

  IF v_org.id IS NULL THEN
    RETURN NULL;
  END IF;

  v_list := jsonb_build_array(jsonb_build_object(
    'assignment_id', NULL,
    'position', 1,
    'chosen_by', 'dlogos',
    'set_by_role', 'admin',
    'is_podcast_default', FALSE,
    'source', 'global_default',
    'organization', to_jsonb(v_org),
    'organization_name_snapshot', v_org.name,
    'organization_ein_snapshot', v_org.ein
  ));

  RETURN (v_list->0) || jsonb_build_object('beneficiaries', v_list);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_beneficiary(TEXT, TEXT)
  TO authenticated, anon, service_role;

COMMENT ON TABLE public.nomination_beneficiaries IS
  'The charities a nomination''s earmarked portion can be directed to: up to three '
  'per (podcast_id, nominee key), ordered by position, where a NULL '
  'nominee_profile_id is the podcast-level default set. A fan picks one per '
  'pledge; the pledge names exactly that organization. chosen_by is the '
  'fan-facing attribution. Each row is frozen by tg_nomination_beneficiaries_freeze '
  '(SQLSTATE PLD02) while a pledge naming its organization is LIVE, and forever '
  'once one was EVER CHARGED (see pledge_freezes_beneficiary); adding rows is '
  'always allowed up to three. Only active, 501(c)(3)-verified organizations can '
  'be named (SQLSTATE PLD01).';
