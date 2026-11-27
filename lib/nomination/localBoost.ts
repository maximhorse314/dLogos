/**
 * Immediate client-side boost mirror.
 *
 * The boost flows (ChangeOrgChipInStep embedded checkout, NominationBoostCard
 * hosted-checkout return) write the user's cumulative contribution to
 * localStorage the moment payment completes — before the Stripe webhook marks
 * the row paid and before the boost-summary refetch reflects it. Share surfaces
 * read this so the boosted card appears right away, regardless of which entry
 * point was used or how far the webhook has caught up.
 *
 * Key:   `dlogos.boost.{podcastId}.{handle}`
 * Value: JSON `{ amount_cents: number }`
 *
 * Writers are NOT consistent about the handle form: the engage embedded
 * checkout (`ChangeOrgChipInStep`) writes the @-stripped, lowercased handle,
 * while the guest-page widget and `NominationBoostCard` write the canonical
 * @-prefixed handle (`formatTwitterHandle`). Reading only the stripped key
 * therefore misses every boost made via the guest-page entry point — the
 * mirror is present but under `…@handle`, so a real paid boost reads $0 and
 * the boosted card never appears. We read BOTH key forms and take the max.
 */
export function readLocalBoostCents(
  podcastId?: string | null,
  xHandle?: string | null
): number {
  if (typeof window === "undefined" || !podcastId || !xHandle) return 0;
  try {
    const stripped = xHandle.replace(/^@/, "").toLowerCase();
    const keys = [
      `dlogos.boost.${podcastId}.${stripped}`,
      `dlogos.boost.${podcastId}.@${stripped}`,
    ];
    let maxCents = 0;
    for (const key of keys) {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { amount_cents?: number };
      if (typeof parsed?.amount_cents === "number" && parsed.amount_cents > maxCents) {
        maxCents = parsed.amount_cents;
      }
    }
    return maxCents;
  } catch {
    return 0;
  }
}


/**
 * Write the mirror the readers above look for, from the boost takeover's own
 * confirm (t123). One writer for BOTH key shapes ends the drift this file's
 * docblock describes: the handle-keyed pair (`@handle` canonical, plus the
 * stripped form the engage flow used to write) covers `readLocalBoostCents`,
 * and the id-keyed entry covers `NominationBoostCard`'s profile-id read — the
 * key the guest page never wrote, which is why that read never matched.
 *
 * Cumulative, like the guest-page writer it replaces: a second boost adds to
 * the first rather than overwriting it.
 */
export function writeLocalBoostCents(
  podcastId: string | null | undefined,
  nomineeProfileId: string | null | undefined,
  xHandle: string | null | undefined,
  amountCents: number
): void {
  if (typeof window === "undefined" || !podcastId || amountCents <= 0) return;
  const stripped = xHandle ? xHandle.replace(/^@/, "").toLowerCase() : null;
  const keys = [
    nomineeProfileId ? `dlogos.boost.${podcastId}.${nomineeProfileId}` : null,
    stripped ? `dlogos.boost.${podcastId}.@${stripped}` : null,
  ].filter((key): key is string => key !== null);
  for (const key of keys) {
    try {
      const raw = window.localStorage.getItem(key);
      const previous = raw
        ? Number((JSON.parse(raw) as { amount_cents?: number })?.amount_cents ?? 0)
        : 0;
      window.localStorage.setItem(
        key,
        JSON.stringify({ amount_cents: previous + amountCents, t: Date.now() })
      );
    } catch {
      /* quota / parse errors: the mirror is a convenience, never load-bearing */
    }
  }
}
