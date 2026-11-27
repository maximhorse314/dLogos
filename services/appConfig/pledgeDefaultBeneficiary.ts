// THE GLOBAL DEFAULT BENEFICIARY.
//
// One `app_configs` row, `pledge_default_organization_id`, naming a
// `verified_organizations` id. It is the LAST tier of the beneficiary chain
// (`lib/pledging/beneficiary.ts`): a nomination with no assignment of its own and
// a show with no default falls through to it instead of to "no beneficiary set".
//
// READ SEMANTICS COPY `pledgeGating.ts`, NOT `getSeedingGuardrails`, and for the
// same reason: this sits on the money path. A missing row, an unreadable table, a
// non-string value, a value that is not a uuid, or any thrown error all resolve to
// `null` — which is EXACTLY today's behaviour, the resolver refusing the pledge.
// So a database anomaly can only ever narrow the chain back to what shipped; it
// can never invent a recipient.
//
// `environment` is deliberately NOT consulted. Unlike the beneficiary-freeze
// override this is not an escape hatch from a rule — it is a configured recipient,
// and production is where it matters most.
//
// WHAT THIS FILE DOES NOT DO: check that the organization is active and
// 501(c)(3)-verified. That check belongs to the resolver, which runs it against
// the live row on every read (S21), because an org can be de-verified after the
// row is written and only a read-time check catches that.
import { eq } from "drizzle-orm";
import { appConfigs } from "@/db/schema";
import type { Db } from "@/db/client";

export const PLEDGE_DEFAULT_ORGANIZATION_KEY = "pledge_default_organization_id";

/**
 * A uuid or nothing. The value is an identifier the resolver hands straight to
 * PostgREST, and a non-uuid there comes back 22P02 (invalid input syntax for type
 * uuid) — a 500 about a request that can never succeed. Refused here as the
 * absent default it is.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function resolvePledgeDefaultOrganizationId(
  rows: Array<{ key: string; value: unknown }> | null | undefined
): string | null {
  if (!Array.isArray(rows)) return null;

  // Last row wins on a duplicate key. Arbitrary but deterministic — the column is
  // unique in the schema, so this only decides the shape of an impossible case.
  const byKey = new Map<string, unknown>();
  for (const row of rows) {
    if (row && typeof row.key === "string") byKey.set(row.key, row.value);
  }

  const raw = byKey.get(PLEDGE_DEFAULT_ORGANIZATION_KEY);
  if (typeof raw !== "string") return null;

  // Trimmed, unlike the kill-switches' exact comparison: those are a spelling of
  // intent ("true" and nothing else), this is an identifier, and an id with a
  // stray newline is the same id. It is still rejected unless it is a uuid.
  const value = raw.trim();
  return UUID_PATTERN.test(value) ? value : null;
}

export async function getPledgeDefaultOrganizationId(db: Db): Promise<string | null> {
  try {
    const rows = await db.select({ key: appConfigs.key, value: appConfigs.value }).from(appConfigs).where(eq(appConfigs.key, PLEDGE_DEFAULT_ORGANIZATION_KEY));
    return resolvePledgeDefaultOrganizationId(rows);
  } catch {
    return null;
  }
}
