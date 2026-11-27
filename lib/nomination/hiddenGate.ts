import type { NominationPageConfig } from "@/lib/nomination/sections";

/**
 * Returns true when the nomination page should be hidden from the current viewer.
 * Non-admins see a 404 when `pageConfig.hidden` is true; admins always see the page
 * (with a banner rendered client-side).
 */
export function shouldHidePage(
  pageConfig: NominationPageConfig,
  isAdmin: boolean,
): boolean {
  return !!pageConfig?.hidden && !isAdmin;
}
