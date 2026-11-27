// The two refusals every pledging chokepoint returns when its kill-switch is off,
// in one place so a fan reads the same sentence whichever surface they hit and a
// client can branch on one stable code per switch.
//
// `error` is the developer-facing code (stable, safe to log and branch on);
// `message` is what the client may display verbatim. Both switches state plainly
// that nothing happened, because "paused" on its own leaves a fan wondering whether
// their card was touched.

/** Dev-facing codes. Stable: clients and logs branch on these. */
export const PLEDGE_SAVING_DISABLED = "pledge_saving_disabled";
export const PLEDGE_CHARGING_DISABLED = "pledge_charging_disabled";

/** User-facing copy (d7 register: mechanism over mood, no em dashes, no exclamation marks). */
export const PLEDGE_SAVING_DISABLED_MESSAGE =
  "Pledging is paused right now. Nothing was saved and nothing was charged.";
export const PLEDGE_CHARGING_DISABLED_MESSAGE =
  "Pledge charging is paused right now. Nothing was charged.";

/** HTTP status for both: the capability exists and is temporarily withdrawn. */
export const PLEDGE_GATE_STATUS = 503;

/**
 * True when an error came from the charging gate rather than from Stripe or the
 * database. `chargeLaterPledge` enforces the switch itself (defense in depth), so
 * its callers need to tell a deliberate refusal apart from a real failure and must
 * not record a refusal as a failed charge on the pledge.
 */
export function isChargingDisabledError(error: unknown): boolean {
  return error instanceof Error && error.message === PLEDGE_CHARGING_DISABLED;
}
