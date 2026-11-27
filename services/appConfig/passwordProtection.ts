import type { Db } from "@/db/client";
import { PASSWORD_PROTECTION_CONFIG_KEY, resolvePasswordProtectionEnabled } from "@/constants/passwordProtectionConfig";
import { readConfigValues } from "./config";

/**
 * Whether the site-wide password wall is on (`proxy.ts`): a variant of the config reader. The
 * `app_configs` row is authoritative when present; `envFallback` (`FORCE_PASSWORD_PROTECTION`)
 * answers only when it is missing. A read error throws: the proxy falls back to the env then.
 */
export async function getPasswordProtection(db: Db, { envFallback }: { envFallback: boolean }): Promise<boolean> {
  const values = await readConfigValues(db, [PASSWORD_PROTECTION_CONFIG_KEY]);
  const rows = PASSWORD_PROTECTION_CONFIG_KEY in values ? [{ key: PASSWORD_PROTECTION_CONFIG_KEY, value: values[PASSWORD_PROTECTION_CONFIG_KEY] }] : [];
  return resolvePasswordProtectionEnabled(rows, envFallback);
}
