// constants/appConfigGuardrails.ts
// Single source of truth for resolving the app_configs seeding/admin-management
// guardrails (environment, admin_management_disabled, ops_runner_seeding_debug),
// shared by the Next app (services/appConfig) and ops-runner (services/appConfig.ts,
// imported via ops-runner/src/shared.ts). Zero dependencies so it stays import-clean
// for the shared contract boundary; each caller owns its own Supabase read + the
// fail-safe wrapper around it (a read error must resolve like production).
//
// Semantics (deliberate, matches services/appConfig's existing doc comment):
//   • PRODUCTION — everything enabled and REAL, overrides ignored.
//   • NON-PROD   — configs are OPTIONAL OVERRIDES on top of: seeding always
//     enabled in DEBUG by default, admin-management enabled by default.
// There is intentionally NO seeding kill-switch — debug mode is already a
// zero-cost way to run seeding in non-prod.

export interface AppConfigGuardrails {
  environment: string;
  /** When true, admin-management (save/write) requests must not run. */
  adminManagementDisabled: boolean;
  /** When true, generation requests must run in debug mode (dummy data, no LLM cost). */
  opsRunnerSeedingDebug: boolean;
}

export const APP_CONFIG_GUARDRAIL_KEYS = {
  environment: "environment",
  adminManagementDisabled: "admin_management_disabled",
  opsRunnerSeedingDebug: "ops_runner_seeding_debug",
} as const;

/**
 * D9's beneficiary freeze, and the ONE thing that may bypass it.
 *
 * The freeze (migration 20260812100202) refuses to move, re-key or remove a
 * nomination's beneficiary once a pledge names it, because the backer's consent
 * sentence names that charity by legal name and EIN. On a demo or test database
 * none of that is true — the pledges are ours and the cards are Stripe test
 * cards — so an operator ends up permanently pinned to a charity they picked
 * while testing.
 *
 * PRODUCTION IGNORES THIS ROW ENTIRELY, and that is a legal position rather than
 * a preference: an admin who can re-point a named earmark after affirmation is
 * dLogos choosing on the backer's behalf, which is the posture the whole
 * earmark design exists to avoid, and it would happen silently (the pledge row
 * keeps its own recipient snapshot, so the fan would never see it). Where real
 * money lives the only way to change course is P4's admin-close, which revokes
 * every open pledge and mandatorily emails every pledger.
 */
export const PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY = "pledge_beneficiary_freeze_override";

export const BENEFICIARY_FREEZE_OVERRIDE_KEYS = [
  APP_CONFIG_GUARDRAIL_KEYS.environment,
  PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY,
] as const;

/**
 * Pure resolver, and the exact counterpart of the SQL function
 * `public.pledge_beneficiary_freeze_override_active()`
 * (20260817120000_pledge_beneficiary_freeze_override.sql). The two must agree:
 * this one decides what the admin route REPORTS, that one decides what the
 * database ALLOWS, and a UI that says "unlocked" over a trigger that refuses is
 * worse than no UI at all.
 *
 * True only when BOTH:
 *   (a) an `environment` row is PRESENT and is not 'production' — absent is
 *       treated as production, because a database that has not said what it is
 *       does not get to be treated as a toy; and
 *   (b) a `pledge_beneficiary_freeze_override` row reads exactly 'true'.
 *
 * Everything else — a missing row either side, a non-string value, any other
 * spelling — resolves to false, i.e. the freeze stands. Callers pass `[]` on a
 * read error to get the same answer, which is why this fails SAFE in the
 * prod-like direction like its siblings above.
 *
 * The comparison is EXACT, matching services/appConfig/pledgeGating.ts's rule
 * for the money-path switches rather than the trim-and-lower-case used for the
 * seeding guardrails: a value the toggle did not write is a value nobody chose.
 */
export function resolveBeneficiaryFreezeOverride(
  rows: Array<{ key: string; value: unknown }> | null | undefined,
): boolean {
  if (!Array.isArray(rows)) return false;

  const byKey = new Map<string, unknown>();
  for (const row of rows) {
    if (row && typeof row.key === "string") byKey.set(row.key, row.value);
  }

  const environment = byKey.get(APP_CONFIG_GUARDRAIL_KEYS.environment);
  if (typeof environment !== "string" || environment === "production") return false;

  return byKey.get(PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY) === "true";
}

function productionGuardrails(environment: string): AppConfigGuardrails {
  return { environment, adminManagementDisabled: false, opsRunnerSeedingDebug: false };
}

/** Pure resolver: app_configs rows -> resolved guardrails. Absent/production
 *  environment short-circuits to productionGuardrails; callers pass `[]` on a
 *  read error or missing data to get that same fail-safe result. */
export function resolveAppConfigGuardrails(
  rows: Array<{ key: string; value: string }>,
): AppConfigGuardrails {
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const environment = map.get(APP_CONFIG_GUARDRAIL_KEYS.environment) ?? "production";
  if (environment === "production") return productionGuardrails(environment);

  const boolConfig = (key: string, defaultValue: boolean): boolean => {
    const raw = map.get(key);
    if (raw == null) return defaultValue;
    return raw.trim().toLowerCase() === "true";
  };

  return {
    environment,
    adminManagementDisabled: boolConfig(APP_CONFIG_GUARDRAIL_KEYS.adminManagementDisabled, false),
    opsRunnerSeedingDebug: boolConfig(APP_CONFIG_GUARDRAIL_KEYS.opsRunnerSeedingDebug, true),
  };
}
