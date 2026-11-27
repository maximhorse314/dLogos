/**
 * Format an ISO date into a human-readable "Last updated" label
 * (e.g. "May 15, 2026"), shared by the evergreen foundation pages so the
 * visible date signal renders identically everywhere. Pair the returned
 * string with a `<time dateTime={iso}>` element for a machine-readable signal.
 */
export function formatLastUpdated(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}
