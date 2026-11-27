-- get_nomination_page_beneficiary: a slug-addressed, self-gating RPC that
-- resolves who a nomination's pledges are earmarked for, in ONE round trip --
-- replacing what resolveBeneficiaryBySlug (lib/pledging/beneficiary.ts) did as
-- up to FOUR sequential PostgREST calls: (podcasts ∥ profiles) →
-- nomination_beneficiaries → verified_organizations.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY THIS REIMPLEMENTS THE CHAIN INSTEAD OF DELEGATING TO IT
-- ─────────────────────────────────────────────────────────────────────────────
-- get_nomination_page_pledging (20260917110000) is a thin front door that
-- DELEGATES to the existing, untouched get_nomination_pledge_leaderboard --
-- that was possible because a SQL implementation of the leaderboard already
-- existed to call into. No SQL equivalent of resolveBeneficiary() exists: its
-- multi-tier resolution (nomination assignment -> podcast default -> verified
-- global default, with S21 eligibility enforced at each tier) has only ever
-- lived in TypeScript (lib/pledging/beneficiary.ts). There is nothing to
-- delegate to, so this migration reimplements that chain directly in plpgsql.
--
-- That is a real, deliberately-accepted trade-off: resolveBeneficiary() (the
-- id-addressed TS function, still used unmodified by the id-addressed
-- `/api/v2/podcasts/[id]/beneficiary` route) and this function now encode the
-- SAME business rules TWICE, in two languages, and a change to the resolution
-- order/eligibility rule has to be made in both places or they drift. Logged
-- in docs/tech-debt.md (2026-09-17) rather than silently accepted. The
-- alternative -- making the SSR path call the existing TS resolver over HTTP,
-- or making the API route call this RPC instead of its own TS -- was not taken
-- here; either is a reasonable follow-up once this RPC has run against real
-- traffic.
--
-- Also: this environment has no way to execute this function against real
-- Postgres to verify it (no local Docker/psql, no Supabase access token for a
-- preview branch) -- flagged the same way the other two migrations in this
-- pass are. Money-adjacent code; review the tier logic against
-- lib/pledging/beneficiary.ts's `resolveBeneficiary`/`readAssignment`/
-- `readEligibleOrganization`/`readGlobalDefaultOrganization` line by line
-- before trusting it in production.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHAT IS PRESERVED EXACTLY, AND WHY IT HAS TO BE
-- ─────────────────────────────────────────────────────────────────────────────
--   * Tier order: nomination-specific assignment, then the podcast-level
--     default assignment (nominee_profile_id IS NULL), then the global default
--     (app_configs.pledge_default_organization_id).
--   * S21: every organization read (assignment-tier AND global-default-tier)
--     requires is_active = true AND is_501c3_verified = true. An assignment
--     pointing at an ineligible org does NOT fall through to the global
--     default -- see readEligibleOrganization's own docstring: "this
--     nomination HAS a recipient someone chose; silently redirecting ... is a
--     decision no admin made".
--   * Fail-safe/fail-loud ASYMMETRY: a genuine read failure against
--     nomination_beneficiaries or verified_organizations propagates as a real
--     error (readAssignment: "a read failure is NOT an absent beneficiary").
--     A genuine read failure against app_configs, by contrast, resolves to
--     "no global default" -- getPledgeDefaultOrganizationId's own contract
--     (services/appConfig/pledgeDefaultBeneficiary.ts): "a missing row, an
--     unreadable table, ... or any thrown error all resolve to null ... a
--     database anomaly can only ever narrow the chain back to what shipped".
--     Replicated below with a nested BEGIN/EXCEPTION block around ONLY that
--     one read -- the two tiers are not symmetric on purpose, and only one of
--     them gets swallowed-on-error treatment.
--   * organization_name_snapshot / organization_ein_snapshot: the assignment's
--     frozen snapshot columns win; the live organization row is only the
--     fallback for a pre-snapshot assignment row. The global-default tier has
--     no snapshot to prefer (there is no assignment row yet), so it always
--     uses the live row.
--   * set_by_role defaults to 'admin' unless the column is EXACTLY 'podcaster'
--     -- never trusted as the podcaster's choice on the strength of a NOT NULL
--     default alone (readAssignment / resolveBeneficiary's own comment).
--   * The return shape matches `ResolvedBeneficiary` (interfaces/pledge.ts)
--     field-for-field, so the existing `toPublicBeneficiary()` mapper
--     (lib/pledging/beneficiary.ts, UNCHANGED) can be applied to this RPC's
--     result with no adapter code in between -- one mapping function serves
--     both the TS-resolved and the SQL-resolved beneficiary.
--   * `organization` is `to_jsonb(the whole verified_organizations row)`, not a
--     hand-built object, for the same reason readEligibleOrganization uses
--     `select("*")`: a column added by a migration this database has not
--     applied yet (display_name, backdrop_image_url, ...) is simply absent
--     from the row, matching the TS reader's own tolerance for that case
--     exactly, with no field list here to fall out of sync.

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

  v_assignment      public.nomination_beneficiaries%ROWTYPE;
  v_org             public.verified_organizations%ROWTYPE;

  v_default_org_raw TEXT;
BEGIN
  SELECT id, page_config INTO v_podcast_id, v_podcast_cfg
  FROM public.podcasts
  WHERE slug = p_podcast_slug;

  IF v_podcast_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Same field, same default, as get_nomination_page_core's / pledging's own
  -- read of this flag: podcasts.page_config->>'pledge_enabled', COALESCE
  -- false. A podcast with pledging off has no beneficiary to show, regardless
  -- of what nomination_beneficiaries might otherwise contain.
  v_pledge_enabled := COALESCE((v_podcast_cfg->>'pledge_enabled')::boolean, FALSE);
  IF NOT v_pledge_enabled THEN
    RETURN NULL;
  END IF;

  -- An unresolved nominee slug is NOT a refusal here -- it is the same
  -- "podcast-level default" request shape resolveBeneficiary(supabase,
  -- podcastId, null) already handles, so v_nominee_id is allowed to stay NULL
  -- and fall through to the tier-2 lookup below (matches
  -- resolveBeneficiaryBySlug.test.ts's "resolves a nominee-less nomination as
  -- the podcast-level default lookup" case).
  SELECT id INTO v_nominee_id
  FROM public.profiles
  WHERE slug = p_nominee_slug;

  -- ── Tier 1: the nomination-specific assignment ────────────────────────────
  IF v_nominee_id IS NOT NULL THEN
    SELECT * INTO v_assignment
    FROM public.nomination_beneficiaries
    WHERE podcast_id = v_podcast_id AND nominee_profile_id = v_nominee_id;
  END IF;

  -- ── Tier 2: the podcast-level default assignment ──────────────────────────
  IF v_assignment.id IS NULL THEN
    SELECT * INTO v_assignment
    FROM public.nomination_beneficiaries
    WHERE podcast_id = v_podcast_id AND nominee_profile_id IS NULL;
  END IF;

  IF v_assignment.id IS NOT NULL THEN
    SELECT * INTO v_org
    FROM public.verified_organizations
    WHERE id = v_assignment.organization_id
      AND is_active = TRUE
      AND is_501c3_verified = TRUE;

    -- Deliberately NOT falling through to the global default when the
    -- assigned org fails the eligibility check -- see the S21 note above.
    IF v_org.id IS NULL THEN
      RETURN NULL;
    END IF;

    RETURN jsonb_build_object(
      'assignment_id', v_assignment.id,
      'set_by_role', CASE WHEN v_assignment.set_by_role = 'podcaster' THEN 'podcaster' ELSE 'admin' END,
      'is_podcast_default', v_assignment.nominee_profile_id IS NULL,
      -- Compared against the nominee that was ASKED about (v_nominee_id), not
      -- against whatever tier answered -- a request for the podcast-level
      -- default that finds the podcast-level row is correctly "nomination"
      -- from the caller's point of view when v_nominee_id is itself NULL.
      'source', CASE WHEN v_assignment.nominee_profile_id IS NOT DISTINCT FROM v_nominee_id
                     THEN 'nomination' ELSE 'podcast_default' END,
      'organization', to_jsonb(v_org),
      'organization_name_snapshot', COALESCE(v_assignment.organization_name_snapshot, v_org.name),
      'organization_ein_snapshot', COALESCE(v_assignment.organization_ein_snapshot, v_org.ein)
    );
  END IF;

  -- ── Tier 3: the global default (app_configs.pledge_default_organization_id) ─
  -- Fail-safe by construction: ANY anomaly on THIS read (missing row, an
  -- unreadable table, a genuine query error) resolves to NULL here, never
  -- propagating -- the asymmetry documented above. Tiers 1/2 above do NOT get
  -- this treatment; a genuine failure there is a real error.
  BEGIN
    SELECT value INTO v_default_org_raw
    FROM public.app_configs
    WHERE key = 'pledge_default_organization_id';
  EXCEPTION WHEN OTHERS THEN
    v_default_org_raw := NULL;
  END;

  -- A non-uuid value is refused the same way a missing row is -- validated
  -- before casting rather than letting an invalid `::uuid` cast raise, which
  -- would turn a configuration typo into a hard error instead of the silent
  -- "no default" every other anomaly here resolves to.
  IF v_default_org_raw IS NULL
     OR trim(v_default_org_raw) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;

  -- The organization-eligibility read for the global-default tier is NOT
  -- wrapped in the same fail-safe treatment as the app_configs read above --
  -- matches readEligibleOrganization's own unconditional `if (error) throw`,
  -- called identically from both the assignment-tier and the global-default
  -- path in the TS reference.
  SELECT * INTO v_org
  FROM public.verified_organizations
  WHERE id = trim(v_default_org_raw)::uuid
    AND is_active = TRUE
    AND is_501c3_verified = TRUE;

  IF v_org.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'assignment_id', NULL,
    'set_by_role', 'admin',
    'is_podcast_default', FALSE,
    'source', 'global_default',
    'organization', to_jsonb(v_org),
    'organization_name_snapshot', v_org.name,
    'organization_ein_snapshot', v_org.ein
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_beneficiary(TEXT, TEXT)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_page_beneficiary(TEXT, TEXT) IS
'Slug-addressed, self-gating, SECURITY DEFINER resolution of a nomination''s
pledge beneficiary in one round trip -- nomination assignment -> podcast
default -> verified global default, S21-eligible at every tier. Reimplements
(does not delegate to) lib/pledging/beneficiary.ts''s resolveBeneficiary chain,
because no SQL equivalent existed to delegate to; that TS function is
unmodified and still serves the id-addressed /beneficiary route. Returns NULL
for any unresolved/ineligible/disabled case -- the caller (resolveBeneficiaryBySlug)
maps that to the same pledge_no_beneficiary refusal the TS chain always threw.
See docs/tech-debt.md (2026-09-17) for the duplication trade-off this accepts.';
