/**
 * THE PLEDGING BLOCK OF THE ERROR REGISTRY (registry.ts spreads it into `ERRORS`): every refusal the
 * pledge and boost services throw, with its status and default sentence. A service throws the code
 * (`new AppError("pledging_closed")`), never text; an action's `effects` may word it for its surface.
 *
 * Import-free on purpose, like the rest of `lib/errors` (ops-runner loads it under plain Node), so
 * the few sentences that state a constant (the amount bounds, the reactivation window, the contact
 * address) restate it, and `lib/errors/__tests__/pledging.test.ts` pins each against its source.
 *
 * The copy register (docs/features/pledging): each sentence says exactly what did and did not
 * happen to the money. "Nothing was charged" appears only where it is true.
 */
export const PLEDGE_ERRORS = {
  // ── the show, the nominee, the cause ─────────────────────────────────────────────────────
  podcast_not_found: { status: 404, message: "We could not find that show." },
  nominee_not_found: { status: 404, message: "We could not find that guest." },
  pledge_not_enabled_for_podcast: { status: 400, message: "This show is not accepting pledges yet." },
  pledging_closed: { status: 409, message: "Pledging is closed for this nomination. Nothing was charged, and any pledge you had is revoked." },
  pledge_nominee_required: {
    status: 400,
    message: "We could not tell which nomination this pledge is for. Open the nomination page and pledge from there.",
  },
  pledge_vote_required: { status: 409, message: "Vote for this nomination first, then you can pledge." },
  pledge_no_beneficiary: { status: 404, message: "This nomination is not accepting pledges yet." },
  pledge_beneficiary_not_offered: {
    status: 409,
    message: "That cause is no longer one of this nomination's beneficiaries. Reload the page and pick again.",
  },
  organization_unavailable: { status: 400, message: "That organization is not available to receive pledges. Please choose another." },
  pledge_amount_out_of_range: { status: 400, message: "Pledges run from $1 to $250,000. Enter an amount in that range." },
  active_pledge_exists: {
    status: 409,
    message: "You already have an active pledge for this nomination. Nothing was charged. Change or revoke it from your pledges page.",
  },

  // ── the switches ─────────────────────────────────────────────────────────────────────────
  pledge_saving_disabled: { status: 503, message: "Pledging is paused right now. Nothing was saved and nothing was charged." },
  pledge_charging_disabled: { status: 503, message: "Pledge charging is paused right now. Nothing was charged." },

  // ── the backer's own pledge ──────────────────────────────────────────────────────────────
  pledge_not_found: { status: 404, message: "We could not find that pledge." },
  pledge_not_yours: { status: 403, message: "That pledge is not on your account." },
  revocation_not_available: {
    status: 409,
    message: "This pledge can no longer be revoked. Contact team@dlogos.xyz if that is unexpected.",
  },

  // ── consent ──────────────────────────────────────────────────────────────────────────────
  consent_not_open: { status: 409, message: "This pledge is closed, so its terms cannot be confirmed." },
  consent_already_confirmed: { status: 409, message: "This pledge is already confirmed, so there is nothing left to sign." },
  consent_terms_unavailable: {
    status: 409,
    message: "These pledge terms need to be rebuilt before you can confirm them. Start the pledge again.",
  },
  consent_payload_mismatch: {
    status: 400,
    message: "Those terms do not match your pledge any more. Please review it and confirm again.",
  },
  consent_race_lost: {
    status: 409,
    message:
      "This pledge changed while you were confirming it, so nothing was recorded and nothing was charged. Reload the page to see where it stands, and contact team@dlogos.xyz if that looks wrong.",
  },
  consent_pointer_not_updated: {
    status: 500,
    message: "Your confirmation was recorded but not attached to this pledge. Confirm once more, and contact team@dlogos.xyz if it happens again.",
  },

  // ── renew, reaffirm, reactivate ──────────────────────────────────────────────────────────
  pledge_not_renewable: { status: 409, message: "This pledge cannot be renewed. Only a live pledge waiting on its episode can be extended." },
  renewal_limit_reached: { status: 409, message: "This pledge has already been renewed once, which is the limit you agreed to." },
  pledge_window_closed: { status: 409, message: "This pledge's window has already closed. You can start a new pledge for this nomination." },
  reaffirmation_required: {
    status: 409,
    message: "Your card details changed, so we need you to confirm your pledge terms again before extending the window.",
  },
  first_affirmation_missing: {
    status: 409,
    message:
      "We could not find the confirmation this pledge was created from, so its window cannot be extended. Start a new pledge for this nomination.",
  },
  renewal_would_not_extend: {
    status: 409,
    message: "Renewing now would not add any time to this pledge. Try again closer to the deadline shown on it.",
  },
  renewal_race_lost: {
    status: 409,
    message: "This pledge changed while you were confirming, so we did not extend it twice. Refresh the page to see where it stands.",
  },
  renewal_window_not_written: {
    status: 500,
    message: "Your confirmation was recorded but the new date was not saved. Confirm once more, and contact team@dlogos.xyz if it happens again.",
  },
  reaffirmation_not_required: { status: 409, message: "This pledge does not need confirming again. Nothing has changed on it." },
  reaffirmation_race_lost: { status: 409, message: "This pledge changed while you were confirming. Refresh the page to see where it stands." },
  reaffirmation_flag_not_cleared: {
    status: 500,
    message:
      "Your confirmation was recorded but this pledge still shows as needing it. Confirm once more, and contact team@dlogos.xyz if it happens again.",
  },
  pledge_not_reactivatable: {
    status: 409,
    message: "This pledge cannot be restarted. Only a pledge whose window has closed can be brought back.",
  },
  reactivation_window_closed: {
    status: 409,
    message: "This pledge closed more than 30 days ago, so it cannot be brought back. You can start a new pledge for this nomination.",
  },
  total_window_exhausted: {
    status: 409,
    message:
      "This pledge has reached the longest it can stay open, which is the limit you agreed to. You can start a new pledge for this nomination.",
  },
  reactivation_race_lost: {
    status: 409,
    message: "This pledge changed while you were confirming, so we did not reopen it. Refresh the page to see where it stands.",
  },
  reactivation_not_written: {
    status: 500,
    message: "Your confirmation was recorded but this pledge is still closed. Confirm once more, and contact team@dlogos.xyz if it happens again.",
  },
  intent_missing_client_secret: { status: 500, message: "We could not start that pledge. Please try again." },

  // ── charging: the claim's ladder (`claimPledgeForCharge`), then decline recovery and the card ─
  charge_already_settled: { status: 409, message: "This pledge has already been charged. It was not charged again." },
  charge_outcome_unknown: {
    status: 409,
    message: "We could not confirm whether that charge went through. Do not try again yet. We are checking it and will email you.",
  },
  revocation_requested: { status: 409, message: "The backer revoked this pledge. Nothing was charged." },
  consent_missing: { status: 409, message: "This pledge has no confirmed agreement on file, so it cannot be charged. Nothing was charged." },
  consent_superseded: {
    status: 409,
    message: "This pledge's terms changed after it was confirmed, so it needs confirming again. Nothing was charged.",
  },
  consent_version_mismatch: {
    status: 409,
    message: "This pledge was confirmed under an older version of the terms, so it needs a fresh confirmation. Nothing was charged.",
  },
  consent_terms_mismatch: {
    status: 409,
    message: "This pledge's amounts or recipient no longer match what the backer agreed to. Nothing was charged.",
  },
  pledge_state_not_chargeable: { status: 409, message: "This pledge is not in a state that can be charged. Nothing was charged." },
  episode_not_confirmed: {
    status: 409,
    message: "The episode for this nomination is not confirmed, so there is nothing to charge yet. Nothing was charged.",
  },
  attempt_budget_exhausted: { status: 409, message: "This pledge has used all of its charge attempts. Nothing was charged." },
  attempt_key_conflict: { status: 409, message: "Another charge attempt is already using that key. Nothing was charged." },
  charge_refused: { status: 409, message: "This pledge could not be charged. Nothing was charged." },
  pledge_grace_window_closed: {
    status: 409,
    message: "The window to fix the card on this pledge has closed, so it can no longer be charged. Nothing was charged.",
  },
  retry_intent_created_pledge_state_write_failed: {
    status: 500,
    message: "We prepared the retry but could not record it against your pledge. Nothing has been charged. Please contact support before trying again.",
  },
  pledge_card_not_replaceable: {
    status: 409,
    message: "This pledge is not in a state where its card can be replaced. Nothing was charged.",
  },
  pledge_missing_customer: {
    status: 409,
    message: "This pledge has no payment record to attach a card to. Contact team@dlogos.xyz and we will sort it out.",
  },

  episode_already_confirmed: { status: 409, message: "This nomination's episode is already confirmed." },

  // ── causes and switches (admin) ──────────────────────────────────────────────────────────
  organization_not_eligible: { status: 400, message: "That organization is not active and 501c3-verified, so it cannot receive pledges." },
  beneficiary_frozen: { status: 409, message: "Pledges already name this beneficiary, so it cannot be removed. You can still add others." },
  beneficiary_slot_frozen: {
    status: 409,
    message: "Pledges already name the beneficiary in this slot, so it cannot be replaced. Add the new one in a free slot, or close pledging for the nomination to change it.",
  },
  beneficiary_conflict: {
    status: 409,
    message: "That organization is already one of this nomination's beneficiaries, or someone filled this slot a moment ago. Reload and check.",
  },
  beneficiary_not_found: { status: 404, message: "That beneficiary was already removed. Reload the list." },
  pledge_nomination_not_found: { status: 404, message: "That nomination could not be found. Reload and try again." },

  // ── boosts ───────────────────────────────────────────────────────────────────────────────
  boost_not_found: { status: 404, message: "We could not find that boost." },
  boost_not_configured: { status: 503, message: "Boosting is not available here yet." },
} as const satisfies Record<string, { status: number; message: string }>;

export type PledgeErrorCode = keyof typeof PLEDGE_ERRORS;

/**
 * A charge claim's refusal, said in the claim's terms where they differ from the code's default
 * (the retry screen): every claim refusal happens BEFORE Stripe is called, so "Nothing was charged"
 * is true of each one. `claimRefusalLadder.test.ts` holds every claim code to that.
 */
export const CLAIM_REFUSAL_SENTENCES: Partial<Record<PledgeErrorCode, string>> = {
  pledge_not_found: "We could not find that pledge. Nothing was charged.",
  // The registry's default is the retry's own transport failure (this charge's outcome is open); a
  // claim refusing on an EARLIER open charge moved nothing now.
  charge_outcome_unknown: "An earlier charge on this pledge has an unknown outcome. Check it against Stripe before charging again. Nothing was charged now.",
  pledge_window_closed: "This pledge's window has closed, so it can no longer be charged. Nothing was charged.",
  reaffirmation_required: "This pledge is waiting for the backer to confirm it again, so it cannot be charged. Nothing was charged.",
};

/**
 * Why revocation is unavailable, by the pledge's `conditional_status` (`details.state` on a
 * `revocation_not_available`). The honesty rule that matters most on this path: "Nothing was
 * charged" only where it is true; a charged or refunded pledge is told plainly that money moved.
 */
const REVOCATION_UNAVAILABLE: Record<string, string> = {
  none: "This pledge is not active yet, so there is nothing to revoke. Nothing was charged.",
  canceled: "This pledge has already been revoked. Nothing was charged.",
  expired: "This pledge has already expired. Nothing was charged.",
  scheduled_for_charge: "This episode is published and this pledge is queued for its charge, so it can no longer be revoked.",
  charged: "This pledge has already been charged, so it can no longer be revoked.",
  refunded: "This pledge was already refunded, so there is nothing left to revoke.",
  failed: "The charge on this pledge already failed, so there is nothing to revoke.",
};

export function revocationUnavailableMessage(state: unknown): string {
  return (typeof state === "string" && REVOCATION_UNAVAILABLE[state]) || PLEDGE_ERRORS.revocation_not_available.message;
}
