/**
 * Deep links into /admin. The page keeps its active tab in state, so a link names the tab in
 * the query (`?tab=`) and the Pledges section its sub-tab (`&pledges=`). Only the values listed
 * here are honoured; anything else opens the page as it always has.
 */
export const ADMIN_LINKABLE_TABS = ["pledges"] as const;
export type AdminLinkableTab = (typeof ADMIN_LINKABLE_TABS)[number];

export const PLEDGES_ADMIN_TABS = [
  "release",
  "switches",
  "beneficiaries",
  "ledger",
  "disbursements",
  "refunds",
  "organizations",
  "suggestions",
  "reconcile",
  "settings",
] as const;
export type PledgesAdminTab = (typeof PLEDGES_ADMIN_TABS)[number];

export function isAdminLinkableTab(value: unknown): value is AdminLinkableTab {
  return typeof value === "string" && (ADMIN_LINKABLE_TABS as readonly string[]).includes(value);
}

export function isPledgesAdminTab(value: unknown): value is PledgesAdminTab {
  return typeof value === "string" && (PLEDGES_ADMIN_TABS as readonly string[]).includes(value);
}

/** Where an organization is imported from every.org before it can be picked as a cause. */
export const ADMIN_PLEDGE_ORGANIZATIONS_HREF = "/admin?tab=pledges&pledges=organizations";
