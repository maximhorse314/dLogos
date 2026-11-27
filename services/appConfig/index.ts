// Server-side reader for the `app_configs` key/value table. Owns the seeding /
// admin-management guardrails used by the admin API routes to decide whether to
// call ops-runner at all and whether to run generation in debug mode.
//
// Semantics (deliberate):
//   • PRODUCTION  — everything is enabled and REAL. All guardrail/debug configs
//     are ignored; seeding on (real LLM), admin-management on. No overrides.
//   • NON-PROD    — the configs are OPTIONAL OVERRIDES on top of these defaults:
//       seeding: always ENABLED, in DEBUG by default (dummy data, no LLM cost);
//                set ops_runner_seeding_debug=false to use the real LLM
//       admin-management: ENABLED by default
//     so a fresh non-prod env (e.g. testnet) with no app_configs rows already
//     seeds in debug and lets admins manage, with zero setup.
//
// There is intentionally NO seeding kill-switch: debug mode already gives a
// zero-cost, no-real-write way to run seeding in non-prod, so disabling it
// entirely is unnecessary.
//
// Production-safe by construction: a missing/unreadable config can never disable
// anything or flip on debug in prod.
//
// The resolution logic itself (environment + per-key defaults/overrides) is the
// single canonical source at constants/appConfigGuardrails.ts — shared with
// ops-runner (see ops-runner/src/services/appConfig.ts, which applies the SAME
// gates directly, since campaign activation and a direct ops-runner call have no
// upstream Next-app chokepoint to rely on). This file owns only the app's read
// (through the one config reader, ./config.ts) and the fail-safe around it.
import type { Db } from "@/db/client";
import {
  resolveAppConfigGuardrails,
  APP_CONFIG_GUARDRAIL_KEYS,
  type AppConfigGuardrails,
} from "@/constants/appConfigGuardrails";
import { readConfigValues } from "./config";

export type SeedingGuardrails = AppConfigGuardrails;

export { configJson, readConfig, readConfigValues, writeConfig } from "./config";

/**
 * A variant of the config reader. Fails SAFE by design (the header): a read error resolves like
 * "no environment row", i.e. production, so it can never block a legitimate seed or save or turn
 * debug on in prod.
 */
export async function getSeedingGuardrails(db: Db): Promise<SeedingGuardrails> {
  try {
    const values = await readConfigValues(db, Object.values(APP_CONFIG_GUARDRAIL_KEYS));
    return resolveAppConfigGuardrails(Object.entries(values).map(([key, value]) => ({ key, value })));
  } catch {
    return resolveAppConfigGuardrails([]);
  }
}

export {
  getBeneficiaryFreezeOverride,
  type BeneficiaryFreezeOverride,
} from "./beneficiaryFreeze";

export {
  getPledgeDefaultOrganizationId,
  resolvePledgeDefaultOrganizationId,
  PLEDGE_DEFAULT_ORGANIZATION_KEY,
} from "./pledgeDefaultBeneficiary";

export {
  DEFAULT_POLLS_SETTINGS,
  getPollsSettings,
  isRunDue,
  parsePollsSettings,
  POLLS_SETTINGS_KEY,
  PollsSettingsSchema,
  type PollsSettings,
} from "./pollsSettings";

export { getShareCardCta, parseShareCardCta, saveShareCardCta, SHARE_CARD_CTA_KEY } from "./shareCardCta";

export { getPasswordProtection } from "./passwordProtection";

export { getPodcastIndexSettings } from "./podcastIndexSettings";

export {
  EPISODE_CATALOG_SYNC_MODE_KEY,
  getEpisodeCatalogSyncMode,
  parseEpisodeCatalogSyncMode,
  type EpisodeCatalogSyncMode,
} from "./episodeCatalogSync";
