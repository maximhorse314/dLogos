/**
 * S7: the immediate client-side pledge mirror.
 *
 * A pledge is confirmed by a Stripe webhook, so between the fan finishing the flow and the
 * server agreeing there is a window in which every read still says "no pledge". This mirrors
 * the amount locally so the rail card and the section can say "you pledged $X" straight away,
 * and it is written from ONE place (`commitPledge`) rather than from each surface.
 *
 * IT IS DELIBERATELY NOT A COPY OF `lib/nomination/localBoost.ts`. That module's two
 * documented properties are both defects this one corrects:
 *
 *  1. ONE KEY FORM, and it is the PROFILE ID. `readLocalBoostCents` builds two HANDLE-form
 *     keys and takes the max, but `ChangeOrgChipInStep` now writes an ID-keyed entry that
 *     reader cannot construct -- so a real paid boost made through the engage chip-in reads
 *     $0 and the boosted card never appears, which is the exact failure that reader's own
 *     docblock claims to have fixed. A handle is also an optional attribute of a nominee: an
 *     X-less nominee has none, so a handle-keyed mirror cannot describe their pledge at all.
 *
 *  2. IT EXPIRES. The boost mirror has no TTL -- one writer stamps `t: Date.now()` and
 *     nothing reads it -- so a mirror can outlive what it describes indefinitely, and a
 *     revoked pledge would keep rendering "you pledged $X" until the browser is cleared.
 *
 * Key:   `dlogos.pledge.{podcastId}.{nomineeProfileId}`
 * Value: JSON `{ amount_cents: number, t: number }`
 *
 * The boost-side defect is logged in docs/tech-debt.md and deliberately NOT fixed here:
 * changing which boosts a live share surface can see is its own change with its own
 * verification, not a side effect of building the pledge mirror.
 */

/**
 * How long the mirror is believed.
 *
 * Long enough to cover a slow webhook (the confirmation poll gives up at ~14s, and a
 * genuinely lagging webhook can take minutes), short enough that it cannot survive as the
 * only evidence of a pledge. If the server still does not know about the pledge after this,
 * the honest thing is to stop claiming it exists and let the real read speak -- a fan whose
 * pledge silently failed is better served by a surface that says nothing than by one that
 * keeps congratulating them.
 */
export const LOCAL_PLEDGE_TTL_MS = 15 * 60 * 1000;

export function localPledgeStorageKey(podcastId: string, nomineeProfileId: string): string {
  return `dlogos.pledge.${podcastId}.${nomineeProfileId}`;
}

interface StoredPledgeMirror {
  amount_cents?: unknown;
  t?: unknown;
}

/**
 * The fan's own pledge on this nomination in cents, or 0 when there is no usable mirror.
 *
 * THE ONLY READER. Every surface goes through this, so there is no second place that has to
 * know the key form or the expiry rule.
 */
export function readLocalPledgeCents(
  podcastId?: string | null,
  nomineeProfileId?: string | null
): number {
  if (typeof window === "undefined" || !podcastId || !nomineeProfileId) return 0;

  const key = localPledgeStorageKey(podcastId, nomineeProfileId);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return 0;

    const parsed = JSON.parse(raw) as StoredPledgeMirror;
    const amount = parsed?.amount_cents;
    const stamped = parsed?.t;

    // A mirror with no timestamp cannot be aged. Treating it as fresh forever is the boost
    // behaviour this module rejects, so it reads as absent.
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return 0;
    if (typeof stamped !== "number" || !Number.isFinite(stamped)) return 0;

    if (Date.now() - stamped > LOCAL_PLEDGE_TTL_MS) {
      // Removed rather than left behind: an expired entry that stays is one a future bug can
      // start believing again.
      window.localStorage.removeItem(key);
      return 0;
    }

    return amount;
  } catch {
    // Malformed JSON, a storage that throws in private mode, a quota error. None of them are
    // a reason for a page to fail to render a pledge section.
    return 0;
  }
}

/** Mirror a just-confirmed pledge. Called from `commitPledge`, not from a surface. */
export function writeLocalPledge(
  podcastId: string | null | undefined,
  nomineeProfileId: string | null | undefined,
  amountCents: number
): void {
  if (typeof window === "undefined" || !podcastId || !nomineeProfileId) return;
  if (!Number.isFinite(amountCents) || amountCents <= 0) return;

  try {
    window.localStorage.setItem(
      localPledgeStorageKey(podcastId, nomineeProfileId),
      JSON.stringify({ amount_cents: Math.round(amountCents), t: Date.now() })
    );
  } catch {
    /* storage unavailable; the server read is the source of truth regardless */
  }
}

/**
 * Drop the mirror.
 *
 * Called on revocation. The TTL is the backstop, not the mechanism: a fan who revokes and
 * stays on the page must not keep reading "you pledged $X" for the rest of the window.
 */
export function clearLocalPledge(
  podcastId?: string | null,
  nomineeProfileId?: string | null
): void {
  if (typeof window === "undefined" || !podcastId || !nomineeProfileId) return;
  try {
    window.localStorage.removeItem(localPledgeStorageKey(podcastId, nomineeProfileId));
  } catch {
    /* nothing to do */
  }
}
