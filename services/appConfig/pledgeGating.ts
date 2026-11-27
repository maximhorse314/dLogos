// Pledging kill-switches. Two independent `app_configs` rows, read together:
//
//   pledge_saving_enabled    — may a pledge be created or its consent recorded?
//   pledge_charging_enabled  — may money actually move?
//
// They are SEPARATE because the phases they gate are separate: P0–P6 all ship
// with charging off, so a pledge can be saved (card stored, nothing captured)
// long before custody exists to charge against. One combined flag would force
// those two decisions to be made together, which is exactly the decision the
// phasing exists to avoid.
//
// READ SEMANTICS DELIBERATELY INVERT `getSeedingGuardrails` (services/appConfig/index.ts),
// and the reason is the blast radius, not taste. That resolver fails SAFE —
// assuming production-and-enabled — because a config read failure there must not
// block an admin's own seed, and the worst case is a wasted LLM call. Here the
// worst case is taking a stranger's money. So this fails CLOSED: a missing row,
// an unreadable table, a value that is not exactly "true", a non-string value, or
// any thrown error all resolve to `false`. Pledging stays off until somebody
// deliberately turns it on, and it cannot be switched on by a database anomaly.
//
// There is no production carve-out either — unlike the seeding guardrails,
// `environment` is not consulted. Production is the environment where being wrong
// costs the most, so it gets the same closed default as everywhere else.
import { inArray } from "drizzle-orm";
import { appConfigs } from "@/db/schema";
import type { Db } from "@/db/client";

export const PLEDGE_SAVING_ENABLED_KEY = "pledge_saving_enabled";
export const PLEDGE_CHARGING_ENABLED_KEY = "pledge_charging_enabled";

/**
 * P3. A THIRD independent switch, gating the ENQUEUE side of the communications outbox.
 *
 * Third rather than folded into `pledge_saving_enabled` for the same reason saving and
 * charging are separate: they are turned on at different times by different decisions.
 * Pledges are saved today with charging dark; receipts can be armed before or after that,
 * and arming them is a copy-review decision (the affirmation receipt names a dollar figure
 * and a charity in the same sentence, and that clause set is with counsel) rather than a
 * money decision.
 *
 * Note what it does NOT gate: the drainer. That is armed separately by
 * `app_configs.pledge_communications_settings.enabled`, which the SQL side reads
 * fail-closed. Two switches because they fail in different directions — with enqueue on
 * and the drainer off, rows accumulate as readable receipts and nothing sends, which is a
 * safe and useful state to sit in.
 */
export const PLEDGE_COMMUNICATIONS_ENABLED_KEY = "pledge_communications_enabled";

/**
 * A FOURTH switch (2026-10-12): what a show with NO pledging switch of its own gets.
 *
 * `podcasts.page_config.pledge_enabled` is unset on almost every show, and unset has
 * read as off, so pledging only reached shows an admin had switched on one by one.
 * Turning this on makes every such show take pledges (each nomination still needs a
 * cause, and the global default cause covers that). A show switched off explicitly
 * stays off. Fail-closed like the others: shipping the code changes nothing until an
 * admin turns it on. The SQL twin reads the same row in `nomination_pledge_enabled`.
 */
export const PLEDGE_ENABLED_BY_DEFAULT_KEY = "pledge_enabled_by_default";

export const PLEDGE_GATING_KEYS = [
  PLEDGE_SAVING_ENABLED_KEY,
  PLEDGE_CHARGING_ENABLED_KEY,
  PLEDGE_COMMUNICATIONS_ENABLED_KEY,
  PLEDGE_ENABLED_BY_DEFAULT_KEY,
] as const;

export interface PledgeGating {
  /** Create a pledge draft, reserve an attempt, record consent. */
  savingEnabled: boolean;
  /** Charge a stored card: conditional charge, retry, release. */
  chargingEnabled: boolean;
  /** Write a receipt or confirmation row into the communications outbox. */
  communicationsEnabled: boolean;
  /** A show with no pledging switch of its own takes pledges. */
  enabledByDefault: boolean;
}

/** What every anomaly resolves to. */
const CLOSED: PledgeGating = {
  savingEnabled: false,
  chargingEnabled: false,
  communicationsEnabled: false,
  enabledByDefault: false,
};

/**
 * The ONLY string that reads as on. Not trimmed, not lower-cased, not coerced:
 * a value the seeder did not write is a value nobody chose, and guessing at
 * "TRUE" or "1" would mean guessing at intent on the money path.
 */
function isEnabled(value: unknown): boolean {
  return value === "true";
}

export function resolvePledgeGating(
  rows: Array<{ key: string; value: unknown }> | null | undefined
): PledgeGating {
  if (!Array.isArray(rows)) return CLOSED;

  // Last row wins on a duplicate key. Arbitrary but deterministic — the column
  // is unique in the schema, so this only decides the shape of an impossible case.
  const byKey = new Map<string, unknown>();
  for (const row of rows) {
    if (row && typeof row.key === "string") byKey.set(row.key, row.value);
  }

  return {
    savingEnabled: isEnabled(byKey.get(PLEDGE_SAVING_ENABLED_KEY)),
    chargingEnabled: isEnabled(byKey.get(PLEDGE_CHARGING_ENABLED_KEY)),
    communicationsEnabled: isEnabled(byKey.get(PLEDGE_COMMUNICATIONS_ENABLED_KEY)),
    enabledByDefault: isEnabled(byKey.get(PLEDGE_ENABLED_BY_DEFAULT_KEY)),
  };
}

export async function getPledgeGating(db: Db): Promise<PledgeGating> {
  return (await readPledgeGating(db)) ?? CLOSED;
}

/** The switches' rows (`resolvePledgeGating`'s input): unawaited, for a runner or as a page bundle's column (`jsonRows`). */
export function pledgeGatingQuery(db: Db) {
  return db.select({ key: appConfigs.key, value: appConfigs.value }).from(appConfigs).where(inArray(appConfigs.key, [...PLEDGE_GATING_KEYS]));
}

/**
 * The same read, telling a failed read (null) apart from switches that are off, for a caller
 * that caches the answer and must not hold a failure as long as a real "off".
 */
export async function readPledgeGating(db: Db): Promise<PledgeGating | null> {
  try {
    return resolvePledgeGating(await pledgeGatingQuery(db));
  } catch {
    return null;
  }
}
