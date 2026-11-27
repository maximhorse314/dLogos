import { createHash } from "crypto";
import type {
  AdminReleaseQueueItem,
  ConditionalPledgeStatus,
  PledgeAllowedActions,
  PledgeContract,
  PledgeStatus,
  PledgeTransactionStatus,
} from "@/interfaces/pledge";
import { estimatePledgeFeeCents } from "@/lib/pledging/shared";

// Re-exported, not redefined: the version stamps the render snapshot that `shared.ts`
// builds, and this module imports from there, so owning the constant here would be a
// cycle. Every existing importer of `@/lib/pledging/server` keeps working.
export { PLEDGE_CONSENT_VERSION } from "@/lib/pledging/shared";

interface PledgeRow {
  id: string;
  podcast_id: string;
  nominee_profile_id?: string | null;
  x_handle?: string | null;
  total_amount_cents?: number | null;
  send_now_amount_cents?: number | null;
  send_later_amount_cents?: number | null;
  split_now_percent?: number | null;
  split_later_percent?: number | null;
  fee_cents?: number | null;
  /** D3. Nullable only for rows written before the column existed. */
  earmark_cents?: number | null;
  currency?: string | null;
  recipient_organization_id?: string | null;
  recipient_organization_name_snapshot?: string | null;
  recipient_organization_ein_snapshot?: string | null;
  /** The operative affirmed consent (P2). Null on a draft or after a material redraft. */
  current_consent_id?: string | null;
  status: PledgeStatus;
  conditional_status?: ConditionalPledgeStatus | null;
  expires_at?: string | null;
  created_at: string;
  updated_at?: string | null;
  release_verified_at?: string | null;
  episode_url?: string | null;
  is_public?: boolean | null;
  podcast_name_snapshot?: string | null;
  podcast_slug_snapshot?: string | null;
  guest_name_snapshot?: string | null;
  latest_error_message?: string | null;
  conditional_charge_attempt_count?: number | null;
  /** P4. Absent from a SELECT that did not ask for them; never defaulted to a claim. */
  revocation_requested_at?: string | null;
  renewal_count?: number | null;
  reaffirmation_required_at?: string | null;
  reaffirmation_reason?: string | null;
  send_now_disbursed_at?: string | null;
  send_now_disbursement_reference?: string | null;
  send_later_disbursed_at?: string | null;
  send_later_disbursement_reference?: string | null;
  consent_render_snapshot?:
    | {
        consent_text?: string;
        consent_text_version?: string;
        total_amount_cents?: number;
        earmark_cents?: number;
        send_now_amount_cents?: number;
        send_later_amount_cents?: number;
        fee_cents?: number;
        recipient_organization_name?: string;
        beneficiary_assignment_id?: string;
        beneficiary_ein?: string | null;
        is_public?: boolean;
        expires_at?: string;
        split_now_percent?: number;
        split_later_percent?: number;
      }
    | null;
}

/**
 * `daysFromNowIso` USED TO LIVE HERE AND IS DELETED, not merely unreferenced (P5-R7).
 *
 * It existed to synthesize a missing `expires_at` as `now + PLEDGE_EXPIRY_WINDOW_DAYS`, which is
 * the S23 leak: a null column became a live guess, recomputed on every request, and every surface
 * then rendered it believing the row had said so. The mapper reports null now. An exported
 * "give me now plus N days" helper inside the pledging server module is an invitation to
 * reintroduce exactly that, so it goes with the call site rather than waiting for the next reader
 * to find a use for it. Anything that needs a real window asks the database
 * (`default_podcast_pledge_expires_at`) or `computeRenewedExpiry`.
 */
export function hashConsentText(consentText: string): string {
  return createHash("sha256").update(consentText).digest("hex");
}

/**
 * The conditional statuses that OCCUPY THE NOMINATION SLOT (P5-R3), which is to say: the
 * membership of `pledge_counts_publicly` on the confirmed side.
 *
 * A TypeScript mirror rather than a call, because `getAllowedActions` is a pure mapper with
 * no database. That makes it a second copy of a definition whose whole point is being
 * single, so `lib/pledging/__tests__/p5SlotAgreement.test.ts` reads the membership out of
 * migration 20260812100103 and asserts these are the same set -- the same device
 * `p4UnionAgreement` uses for the state-pair CHECK, and for the same reason: a divergence
 * here is silent in both directions. Too narrow and a fan is offered "pledge more" against
 * a slot the index will refuse with 23505; too wide and the affordance disappears from a
 * pledge that could legitimately be replaced.
 */
export const SLOT_OCCUPYING_CONDITIONAL_STATUSES: ConditionalPledgeStatus[] = [
  "active",
  "scheduled_for_charge",
  "charging",
  "charged",
  "failed",
];

/**
 * The states from which a backer can still swap the card behind a pledge.
 * `scheduled_for_charge` is in the set because the episode is confirmed and the charge has
 * not been claimed yet, which is exactly when replacing a card that is about to fail helps
 * most. `charging` is not: a charge is already at Stripe.
 */
const CARD_REPLACEABLE_CONDITIONAL_STATUSES: ConditionalPledgeStatus[] = [
  "active",
  "scheduled_for_charge",
  "failed",
];

export function getAllowedActions(pledge: {
  status: PledgeStatus;
  conditional_status: ConditionalPledgeStatus;
  /** R4. Absent from a caller that did not select it, which reads as "not renewable yet". */
  renewal_count?: number | null;
  /** R3. While this is set the agreed terms are stale, so nothing money-shaped is offered. */
  reaffirmation_required_at?: string | null;
}): PledgeAllowedActions {
  const reaffirmationOutstanding = Boolean(pledge.reaffirmation_required_at);

  // Both halves, because (confirmed, active) is the only state revocation is defined
  // from: the transition writes (confirmed, canceled), so offering it on a row whose
  // status is not confirmed would advertise an action that cannot legally land.
  //
  // `charging` is deliberately NOT offered. A charge is at Stripe with an unknown outcome, so
  // the honest affordance is not a revoke button: `revoke_pledge` answers that state by
  // RECORDING the request in `revocation_requested_at` and refusing the terminal transition,
  // which the charge-outcome handler then honours. Advertising "revoke" for a request that
  // may not be applied would promise more than the mechanism keeps.
  const canCancelLater = pledge.status === "confirmed" && pledge.conditional_status === "active";
  // Status-blind, this read (failed, failed) as retryable — and a successful retry runs
  // through the unconditional success handler, which would resurrect a dead pledge as
  // (confirmed, charged). Same shape as can_cancel_later: the transition is only defined
  // from a confirmed row.
  const canRetry =
    pledge.status === "confirmed" &&
    pledge.conditional_status === "failed" &&
    !reaffirmationOutstanding;
  // A charge in flight has no settled transaction to refund, so the admin refund route would
  // find nothing to act on. Excluded rather than left advertised.
  const canRefund =
    (pledge.status === "confirmed" && pledge.conditional_status !== "charging") ||
    pledge.status === "refunded";

  /**
   * R4. One renewal, from a live pledge whose terms are current.
   *
   * The 180-day ceiling is NOT checked here, and that is deliberate: it anchors on the
   * earliest consent's `confirmed_at`, which this pure function does not have. So this flag
   * means "renewal is the right action to offer", not "renewal will succeed" — the route
   * does the arithmetic and can still refuse.
   */
  const canRenew =
    pledge.status === "confirmed" &&
    pledge.conditional_status === "active" &&
    (pledge.renewal_count ?? 0) === 0 &&
    !reaffirmationOutstanding;

  /**
   * Post-lapse reactivation, from the both-axes lapse the P4 sweeper writes.
   *
   * The reactivation WINDOW is the route's to enforce, not this function's: a window is a
   * comparison against a clock, and a clock inside a pure mapper is how a cached contract
   * starts disagreeing with the server that issued it.
   */
  const canReactivate = pledge.status === "expired" && pledge.conditional_status === "expired";

  // R3. The one action a pledge with an outstanding re-affirmation should offer.
  const canReaffirm =
    reaffirmationOutstanding &&
    pledge.status === "confirmed" &&
    CARD_REPLACEABLE_CONDITIONAL_STATUSES.includes(pledge.conditional_status);

  const canUpdateCard =
    pledge.status === "confirmed" &&
    CARD_REPLACEABLE_CONDITIONAL_STATUSES.includes(pledge.conditional_status);

  /**
   * P5-R3. This was a hardcoded `true`, which was not a simplification -- it was the only
   * answer available while the database permitted any number of confirmed pledges per
   * (backer, nomination). 20260812100501's slot index settles that, so the flag becomes
   * derived and means something:
   *
   *  - a PENDING draft: yes. "Pledge more" is a REDRAFT of the draft in hand, and that
   *    machinery is already honest, because a material redraft clears the affirmation and
   *    supersedes the consent (P2's S20 fix).
   *  - a pledge OCCUPYING the slot: no. Changing the amount after confirmation is
   *    revoke-plus-new-pledge, stated plainly in the copy rather than implied by a button
   *    that would meet a 23505 the fan cannot interpret.
   *  - anything TERMINAL (expired, canceled, refunded): yes. The slot is released, so a new
   *    pledge is exactly what is available, and this is the affordance that offers it.
   */
  // `!occupiesSlot` alone answers all three cases, because occupying the slot REQUIRES
  // status === "confirmed": a pending draft and every terminal state are outside it by
  // definition. The earlier `status === "pending" || !occupiesSlot` read as though the draft
  // case needed its own clause, which invited a reader to wonder which one was load-bearing.
  const occupiesSlot =
    pledge.status === "confirmed" &&
    SLOT_OCCUPYING_CONDITIONAL_STATUSES.includes(pledge.conditional_status);
  const canPledgeMore = !occupiesSlot;

  return {
    can_cancel_later: canCancelLater,
    can_retry: canRetry,
    can_refund: canRefund,
    can_pledge_more: canPledgeMore,
    can_renew: canRenew,
    can_reactivate: canReactivate,
    can_reaffirm: canReaffirm,
    can_update_card: canUpdateCard,
  };
}

export function mapPledgeRowToContract(row: PledgeRow): PledgeContract {
  // No `amount_cents` fallback: the column is DROPped, so it can never be populated.
  const totalAmountCents = row.total_amount_cents ?? 0;
  const sendNowAmountCents = row.send_now_amount_cents ?? totalAmountCents;
  const sendLaterAmountCents = row.send_later_amount_cents ?? 0;
  const splitNowPercent =
    row.split_now_percent ?? (totalAmountCents > 0 ? Math.round((sendNowAmountCents / totalAmountCents) * 100) : 100);
  const splitLaterPercent = row.split_later_percent ?? 100 - splitNowPercent;
  const feeCents = row.fee_cents ?? estimatePledgeFeeCents(totalAmountCents);

  return {
    id: row.id,
    podcast_id: row.podcast_id,
    podcast_name: row.podcast_name_snapshot ?? "Podcast",
    podcast_slug: row.podcast_slug_snapshot ?? "",
    guest_name: row.guest_name_snapshot ?? row.x_handle ?? "Guest",
    nominee_profile_id: row.nominee_profile_id ?? null,
    guest_x_handle: row.x_handle ?? null,
    total_amount_cents: totalAmountCents,
    send_now_amount_cents: sendNowAmountCents,
    send_later_amount_cents: sendLaterAmountCents,
    split_now_percent: splitNowPercent,
    split_later_percent: splitLaterPercent,
    fee_cents: feeCents,
    // Derived for legacy rows rather than reported as null: the earmark is
    // total - fee by definition (D3), so a row predating the column has one, it just
    // was never written down. Null would read as "no charity portion".
    earmark_cents: row.earmark_cents ?? Math.max(0, totalAmountCents - feeCents),
    currency: row.currency ?? "usd",
    recipient_organization_id: row.recipient_organization_id ?? null,
    recipient_organization_name: row.recipient_organization_name_snapshot ?? null,
    recipient_organization_ein: row.recipient_organization_ein_snapshot ?? null,
    current_consent_id: row.current_consent_id ?? null,
    status: row.status,
    conditional_status: row.conditional_status ?? "none",
    /**
     * P5-R7, the one live S23 leak. This read
     * `row.expires_at ?? daysFromNowIso(PLEDGE_EXPIRY_WINDOW_DAYS)`, so a null column became a
     * 90-day guess measured from whenever the request happened, and it changed every time the
     * page was reloaded. Nothing downstream could tell that date apart from one the fan had
     * actually agreed to, including `PledgeRenewalPanel`, whose whole docblock is about never
     * deriving this.
     *
     * Reported as null, so "we do not know this pledge's deadline" is a state a surface has to
     * answer. `components/pledges/pledgeWindow.ts` is where the answer lives.
     */
    expires_at: row.expires_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at ?? undefined,
    release_verified_at: row.release_verified_at ?? null,
    episode_url: row.episode_url ?? null,
    is_public: row.is_public ?? true,
    latest_error_message: row.latest_error_message ?? null,
    revocation_requested_at: row.revocation_requested_at ?? null,
    // 0 rather than undefined: every pledge has a renewal count, and a row selected
    // without the column has not renewed as far as any caller can tell.
    renewal_count: row.renewal_count ?? 0,
    reaffirmation_required_at: row.reaffirmation_required_at ?? null,
    reaffirmation_reason: row.reaffirmation_reason ?? null,
    retry_required: (row.conditional_status ?? "none") === "failed",
    conditional_charge_attempt_count: row.conditional_charge_attempt_count ?? 0,
    send_now_disbursed_at: row.send_now_disbursed_at ?? null,
    send_now_disbursement_reference: row.send_now_disbursement_reference ?? null,
    send_later_disbursed_at: row.send_later_disbursed_at ?? null,
    send_later_disbursement_reference: row.send_later_disbursement_reference ?? null,
    consent_render_snapshot: row.consent_render_snapshot
      ? {
          consent_text: row.consent_render_snapshot.consent_text ?? "",
          send_now_amount_cents: row.consent_render_snapshot.send_now_amount_cents ?? sendNowAmountCents,
          send_later_amount_cents: row.consent_render_snapshot.send_later_amount_cents ?? sendLaterAmountCents,
          fee_cents: row.consent_render_snapshot.fee_cents ?? feeCents,
          recipient_organization_name:
            row.consent_render_snapshot.recipient_organization_name ??
            row.recipient_organization_name_snapshot ??
            "",
          expires_at: row.consent_render_snapshot.expires_at ?? row.expires_at ?? row.created_at,
          split_now_percent: row.consent_render_snapshot.split_now_percent ?? splitNowPercent,
          split_later_percent: row.consent_render_snapshot.split_later_percent ?? splitLaterPercent,
          // v2 additions. Left UNDEFINED rather than defaulted on a v1 snapshot: a
          // legacy row's affirmation genuinely did not name an assignment or an
          // earmark, and inventing one would put a fact into a legal artifact.
          consent_text_version: row.consent_render_snapshot.consent_text_version,
          total_amount_cents: row.consent_render_snapshot.total_amount_cents,
          earmark_cents: row.consent_render_snapshot.earmark_cents,
          beneficiary_assignment_id: row.consent_render_snapshot.beneficiary_assignment_id,
          beneficiary_ein: row.consent_render_snapshot.beneficiary_ein ?? null,
          is_public: row.consent_render_snapshot.is_public,
        }
      : null,
    allowed_actions: getAllowedActions({
      status: row.status,
      conditional_status: row.conditional_status ?? "none",
      renewal_count: row.renewal_count ?? 0,
      reaffirmation_required_at: row.reaffirmation_required_at ?? null,
    }),
  };
}

/**
 * The admin-side identifier for "one nomination's worth of pledges" (S9).
 *
 * Keyed on `nominee_profile_id`, not `x_handle`: every nominee has a profile row,
 * only some have a handle, so a handle-keyed group silently collapsed every X-less
 * nominee on a show into one bucket called "general" — and the queries that split
 * the key back apart then filtered `.eq("x_handle", null)`, which matches no row in
 * PostgREST, so that bucket could never be acted on at all.
 *
 * The key is opaque to the client: the server mints it in the release queue and the
 * client hands it straight back, so producer and consumer change together.
 */
export function buildNominationKey(pledge: { podcast_id: string; nominee_profile_id?: string | null }) {
  return `${pledge.podcast_id}::${pledge.nominee_profile_id ?? "general"}`;
}

/**
 * Split a nomination key back into its parts. `general` means a podcast-level
 * pledge with no nominee, which callers must match with `.is(col, null)` rather
 * than `.eq(col, null)`.
 */
export function parseNominationKey(nominationKey: string): {
  podcastId: string;
  nomineeProfileId: string | null;
} {
  const [podcastId, nomineePart] = nominationKey.split("::");
  return {
    podcastId,
    nomineeProfileId: !nomineePart || nomineePart === "general" ? null : nomineePart,
  };
}

export function groupReleaseQueue(pledges: PledgeContract[]): AdminReleaseQueueItem[] {
  const groups = new Map<string, AdminReleaseQueueItem>();

  for (const pledge of pledges) {
    const nominationKey = buildNominationKey({
      podcast_id: pledge.podcast_id,
      nominee_profile_id: pledge.nominee_profile_id,
    });

    const existing = groups.get(nominationKey);

    if (!existing) {
      groups.set(nominationKey, {
        nomination_key: nominationKey,
        podcast_id: pledge.podcast_id,
        podcast_name: pledge.podcast_name,
        podcast_slug: pledge.podcast_slug,
        guest_name: pledge.guest_name,
        guest_x_handle: pledge.guest_x_handle ?? null,
        pledge_count: 1,
        active_later_amount_cents:
          pledge.conditional_status === "scheduled_for_charge" ? pledge.send_later_amount_cents : 0,
        release_verified_at: pledge.release_verified_at ?? null,
        episode_url: pledge.episode_url ?? null,
        latest_created_at: pledge.created_at,
        pledge_ids: [pledge.id],
      });
      continue;
    }

    existing.pledge_count += 1;
    existing.pledge_ids.push(pledge.id);
    existing.active_later_amount_cents +=
      pledge.conditional_status === "scheduled_for_charge" ? pledge.send_later_amount_cents : 0;
    if (new Date(pledge.created_at).getTime() > new Date(existing.latest_created_at).getTime()) {
      existing.latest_created_at = pledge.created_at;
    }
    if (pledge.release_verified_at && !existing.release_verified_at) {
      existing.release_verified_at = pledge.release_verified_at;
    }
    if (pledge.episode_url && !existing.episode_url) {
      existing.episode_url = pledge.episode_url;
    }
  }

  return Array.from(groups.values()).sort(
    (a, b) => new Date(b.latest_created_at).getTime() - new Date(a.latest_created_at).getTime()
  );
}

export function getLatestTransactionStatus(statuses: PledgeTransactionStatus[]): PledgeTransactionStatus | undefined {
  return statuses.at(0);
}

export function formatUsd(cents: number) {
  return `$${(cents / 100).toLocaleString()}`;
}
