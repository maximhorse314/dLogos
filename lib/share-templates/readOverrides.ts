/**
 * `page_config.share_overrides` — the one place it is read out of a page_config
 * blob (`overridesFromPageConfig`, pure: the page loaders and `services/shareCards`, whose
 * `readShareOverrides(db, { ref })` is the one read of a page's overrides).
 *
 * Worth one module because `page_config` is a single JSONB column with several
 * independent writers (layout, hero, pledge config, sections). Narrowing to ONE
 * key is what makes reading it with the service-role client safe on a public
 * route, so the narrowing lives here rather than being re-typed per caller.
 */

import type { ShareOverrides } from "./effectiveImages";

/** The override object, or null. Never the rest of the blob. */
export function overridesFromPageConfig(config: unknown): ShareOverrides | null {
  if (!config || typeof config !== "object") return null;
  const value = (config as { share_overrides?: unknown }).share_overrides;
  return value && typeof value === "object" ? (value as ShareOverrides) : null;
}
