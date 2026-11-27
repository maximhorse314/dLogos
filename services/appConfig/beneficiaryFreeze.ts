// The server-side read behind D9's non-production beneficiary-freeze override.
//
// Same split as every other guardrail in this directory: the RULE is the pure,
// zero-dependency resolver in constants/appConfigGuardrails.ts (which the SQL
// function `pledge_beneficiary_freeze_override_active()` mirrors), and this file
// owns only the Supabase read and the fail-safe wrapper around it.
//
// FAILS SAFE IN THE PROD-LIKE DIRECTION, exactly like getSeedingGuardrails: an
// unreadable app_configs resolves to environment 'production' with the override
// OFF, so a database anomaly can only ever produce the STRICT behaviour. That is
// the opposite of getPledgeGating's closed-means-off default only in wording —
// both mean "when in doubt, do the thing that cannot touch a fan's consent".
//
// WHY THE ROUTE READS THIS AT ALL when the trigger already enforces it: the
// clients need one server answer for `freeze_active` so that flipping the toggle
// unlocks the admin controls without a redeploy, and so that no client re-derives
// "is this frozen" from pledge counts it happens to have loaded. The database
// stays the authority — the 409 it raises is still surfaced verbatim.
import { inArray } from "drizzle-orm";
import { appConfigs } from "@/db/schema";
import type { Db } from "@/db/client";
import {
  APP_CONFIG_GUARDRAIL_KEYS,
  BENEFICIARY_FREEZE_OVERRIDE_KEYS,
  resolveBeneficiaryFreezeOverride,
} from "@/constants/appConfigGuardrails";

export interface BeneficiaryFreezeOverride {
  /** The database's own `environment` row; 'production' when absent or unreadable. */
  environment: string;
  /** True only in a non-production environment whose override row reads exactly 'true'. */
  overrideActive: boolean;
  /**
   * Can this environment turn the override on at all? False in production, where
   * the row is ignored by both the resolver and the trigger — so the admin UI can
   * say why the control is unavailable instead of offering a switch that does
   * nothing.
   */
  overrideAvailable: boolean;
}

/** What every anomaly resolves to: production, no override, not offerable. */
const PRODUCTION_LIKE: BeneficiaryFreezeOverride = {
  environment: "production",
  overrideActive: false,
  overrideAvailable: false,
};

function fromRows(rows: Array<{ key: string; value: unknown }>): BeneficiaryFreezeOverride {
  const environment =
    rows.find((row) => row?.key === APP_CONFIG_GUARDRAIL_KEYS.environment)?.value ?? null;
  const resolvedEnvironment = typeof environment === "string" ? environment : "production";

  return {
    environment: resolvedEnvironment,
    overrideActive: resolveBeneficiaryFreezeOverride(rows),
    overrideAvailable: resolvedEnvironment !== "production",
  };
}

export async function getBeneficiaryFreezeOverride(db: Db): Promise<BeneficiaryFreezeOverride> {
  try {
    const rows = await db.select({ key: appConfigs.key, value: appConfigs.value }).from(appConfigs).where(inArray(appConfigs.key, [...BENEFICIARY_FREEZE_OVERRIDE_KEYS]));
    return fromRows(rows);
  } catch {
    return PRODUCTION_LIKE;
  }
}
