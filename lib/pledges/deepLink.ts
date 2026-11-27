/**
 * The `/pledges` deep-link contract, in one place because it has two ends that
 * must agree: `components/notifications/notificationCopy.ts` BUILDS the href for
 * a pledge notification, and `components/pledges/PledgesDashboard.tsx` READS the
 * param to preselect that pledge.
 *
 * Held as a shared constant rather than two matching string literals so a rename
 * cannot land on one end only. Half a rename is not a crash: the link still
 * resolves, the dashboard just silently ignores it and opens on whichever pledge
 * happens to be first, which looks like the notification pointing at the wrong
 * row rather than like a bug.
 */
export const PLEDGE_DEEP_LINK_PARAM = "pledge";

/** The dashboard, opened on one specific pledge. */
export function pledgeDeepLinkHref(pledgeId: string): string {
  return `/pledges?${PLEDGE_DEEP_LINK_PARAM}=${encodeURIComponent(pledgeId)}`;
}

/**
 * Next's `router.query` gives `string | string[] | undefined`. A repeated param
 * (`?pledge=a&pledge=b`) is a caller error, so the first value wins rather than
 * the request being refused: this only selects a row, and an empty selection is
 * a worse answer than an arbitrary one of the two they asked for.
 */
export function readPledgeDeepLinkId(
  value: string | string[] | undefined
): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && raw.length > 0 ? raw : null;
}
