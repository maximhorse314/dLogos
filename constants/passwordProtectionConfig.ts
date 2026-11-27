// constants/passwordProtectionConfig.ts
// Single source of truth for resolving the site-wide password-protection gate
// (proxy.ts) from the `app_configs` key/value table. Same table + pattern
// as constants/appConfigGuardrails.ts, but this flag is unrelated to seeding/
// admin-management, so it gets its own key + resolver rather than overloading
// that one.
//
// Semantics: the DB row is authoritative when present. `FORCE_PASSWORD_PROTECTION`
// (env) is now an OPTIONAL fallback, only consulted when the row is missing or
// unreadable — so a fresh environment with no app_configs row (or a DB hiccup)
// behaves exactly like it always has, and no env var is required anymore.

export const PASSWORD_PROTECTION_CONFIG_KEY = "password_protection_enabled";

/** Pure resolver: an app_configs row (if any) -> whether to gate the site.
 *  `envFallback` is used only when no row for this key was found. */
export function resolvePasswordProtectionEnabled(
  rows: Array<{ key: string; value: string }>,
  envFallback: boolean,
): boolean {
  const row = rows.find((r) => r.key === PASSWORD_PROTECTION_CONFIG_KEY);
  if (!row) return envFallback;
  return row.value.trim().toLowerCase() === "true";
}
